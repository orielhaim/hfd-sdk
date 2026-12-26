import ky, { isResponseSizeError, isTimeoutError } from "ky";
import { z } from "zod";
import { HfdError, invalid, malformed, type Attempt } from "./errors.js";
import { decodeResponse, type ResponseFormat } from "./internal/response.js";
import { accountNumber, parseInput } from "./internal/validation.js";

export type HfdFetch = (
  request: Request,
  init?: RequestInit,
) => Promise<Response>;
export interface HfdOptions {
  /** Raw token issued by HFD, without the Bearer prefix. */
  token: string;
  clientNumber: number;
  /** Defaults to sandbox. Select production explicitly for live shipments. */
  environment?: "sandbox" | "production";
  /** Trusted server origin, e.g. a private proxy. HTTP is limited to loopback. */
  baseUrl?: string;
  fetch?: HfdFetch;
  /** Per-attempt deadline including reading the body. Default 15 seconds. */
  timeoutMs?: number;
  /** Extra attempts for safe operations only. Defaults to two. */
  readRetries?: number;
  /** Maximum response bytes per attempt, before Base64 decoding. Default 32 MiB. */
  maxResponseBytes?: number;
}
export interface RequestOptions {
  signal?: AbortSignal | undefined;
  timeoutMs?: number | undefined;
}

export type Operation<I, O> = (
  input: I,
  options?: RequestOptions,
) => Promise<O>;

const timeout = z.int().min(1).max(2_147_483_647);
const configuration = z.strictObject({
  token: z.string().regex(/^[a-zA-Z0-9._~+/-]+=*$/),
  clientNumber: accountNumber,
  environment: z.enum(["production", "sandbox"]).default("sandbox"),
  baseUrl: z.string().optional(),
  fetch: z.custom<HfdFetch>((value) => typeof value === "function").optional(),
  timeoutMs: timeout.default(15_000),
  readRetries: z.int().min(0).max(5).default(2),
  maxResponseBytes: z
    .int()
    .positive()
    .default(32 * 1024 * 1024),
});

const origins = {
  sandbox: "https://api-test.hfd.co.il",
  production: "https://api.hfd.co.il",
};

function endpoint(
  environment: keyof typeof origins,
  custom: string | undefined,
) {
  if (custom === undefined) return origins[environment];
  try {
    const url = new URL(custom);
    const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
    const protocol =
      url.protocol === "https:" || (local && url.protocol === "http:");
    const mismatch =
      url.origin ===
      origins[environment === "sandbox" ? "production" : "sandbox"];
    if (
      protocol &&
      !mismatch &&
      url.pathname === "/" &&
      !url.search &&
      !url.hash &&
      !url.username &&
      !url.password
    )
      return url.origin;
  } catch {
    // A bad URL may itself contain credentials.
  }
  throw invalid("configure", "baseUrl");
}

export interface RequestSpec {
  method: "GET" | "POST" | "PUT" | "DELETE";
  /** Relative to the HFD v2 API. Dynamic segments are encoded by the caller. */
  path: string;
  query?: Record<string, string | number | boolean | undefined>;
  json?: unknown;
  body?: FormData | URLSearchParams;
  /** Only used for POST operations documented to retrieve data. */
  readOnly?: true;
  /** Suppress credentials on operations without a bearer scheme. */
  anonymous?: true;
  format?: ResponseFormat;
}

function failure(
  context: Attempt,
  kind: "timeout" | "aborted" | "network" | "response-too-large",
  sent: boolean,
) {
  return new HfdError(kind, {
    operation: context.operation,
    outcome: !sent ? "not-sent" : context.read ? "read" : "unknown",
    retryable: context.read && (kind === "network" || kind === "timeout"),
  });
}

function pause(
  ms: number,
  context: Attempt,
  signal?: AbortSignal,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const onAbort = () => {
      clearTimeout(timer);
      reject(failure(context, "aborted", true));
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    if (signal?.aborted) onAbort();
    else signal?.addEventListener("abort", onAbort, { once: true });
  });
}

// Keep the reader so an aborted custom transport can release even a stalled
// stream. Response.arrayBuffer() would lock it away from the abort handler.
async function readBody(response: Response, signal: AbortSignal) {
  const reader = response.body?.getReader();
  if (!reader) return new Uint8Array();
  const cancel = () => {
    void reader.cancel().catch(() => {});
  };
  signal.addEventListener("abort", cancel, { once: true });
  try {
    if (signal.aborted) {
      cancel();
      signal.throwIfAborted();
    }
    const chunks: Uint8Array[] = [];
    let length = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.length;
      chunks.push(value);
    }
    signal.throwIfAborted();
    const bytes = new Uint8Array(length);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.length;
    }
    return bytes;
  } finally {
    signal.removeEventListener("abort", cancel);
    reader.releaseLock();
  }
}

export function createTransport(input: HfdOptions) {
  const config = parseInput(configuration, input, "configure");
  const origin = endpoint(config.environment, config.baseUrl);
  const fetchRequest = config.fetch ?? globalThis.fetch.bind(globalThis);
  // Own retries here. In particular, Ky's default retry methods include DELETE.
  const http = ky.create({
    redirect: "error",
    credentials: "omit",
    cache: "no-store",
    throwHttpErrors: false,
    timeout: false,
    retry: 0,
    maxResponseSize: config.maxResponseBytes,
  });

  async function attempt<O>(
    context: Attempt,
    url: URL,
    spec: RequestSpec,
    output: z.ZodType<O>,
    signal: AbortSignal | undefined,
    timeoutMs: number,
  ): Promise<O> {
    if (signal?.aborted) throw failure(context, "aborted", false);
    const controller = new AbortController();
    let sent = false;
    let expired = false;
    let rejectAbort: (reason: HfdError) => void;
    const cancelled = new Promise<never>((_, reject) => {
      rejectAbort = reject;
    });
    const abort = () => {
      if (controller.signal.aborted) return;
      rejectAbort(failure(context, expired ? "timeout" : "aborted", sent));
      controller.abort();
    };
    const timer = setTimeout(() => {
      expired = true;
      abort();
    }, timeoutMs);
    signal?.addEventListener("abort", abort, { once: true });
    const send = async () => {
      const headers = new Headers({
        Accept:
          spec.format === "application/pdf" || spec.format === "image/jpeg"
            ? spec.format
            : "application/json",
      });
      if (!spec.anonymous)
        headers.set("Authorization", "Bearer " + config.token);
      const response = await http(url, {
        method: spec.method,
        headers,
        signal: controller.signal,
        ...(spec.body
          ? { body: spec.body }
          : spec.json !== undefined
            ? { json: spec.json }
            : {}),
        fetch: (request, init) => {
          controller.signal.throwIfAborted();
          sent = true;
          // Bun 1.5 reports include on a constructed Request even when omit
          // was supplied. Carry the policy through the Fetch init as well.
          return fetchRequest(request, { ...init, credentials: "omit" });
        },
      });
      const bytes = await readBody(response, controller.signal);
      controller.signal.throwIfAborted();
      const body = decodeResponse(
        context,
        response,
        bytes,
        spec.format ?? "json",
        config.token,
      );
      const parsed = output.safeParse(body);
      if (!parsed.success) throw malformed(context, response.status);
      return parsed.data;
    };
    try {
      return await Promise.race([send(), cancelled]);
    } catch (error) {
      if (error instanceof HfdError) throw error;
      if (controller.signal.aborted)
        throw failure(context, expired ? "timeout" : "aborted", sent);
      if (isResponseSizeError(error))
        throw failure(context, "response-too-large", sent);
      if (
        isTimeoutError(error) ||
        (error instanceof Error && error.name === "TimeoutError")
      )
        throw failure(context, "timeout", sent);
      if (error instanceof Error && error.name === "AbortError")
        throw failure(context, "aborted", sent);
      if (!sent) throw invalid(context.operation);
      throw failure(context, "network", true);
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener("abort", abort);
    }
  }

  function operation<I, O>(
    name: string,
    schema: z.ZodType<I>,
    encode: (input: I) => RequestSpec,
    output: z.ZodType<O>,
    matchesRequest?: (input: I, output: O) => boolean,
  ): Operation<I, O> {
    return async (input, options = {}) => {
      const timeoutMs = parseInput(
        timeout,
        options.timeoutMs ?? config.timeoutMs,
        name,
      );
      const validated = parseInput(schema, input, name);
      const spec = encode(validated);
      const reply = matchesRequest
        ? output.refine((value) => matchesRequest(validated, value))
        : output;
      const context = {
        operation: name,
        read: spec.method === "GET" || spec.readOnly === true,
      };
      const url = new URL("/rest/v2/" + spec.path, origin);
      for (const [key, value] of Object.entries(spec.query ?? {})) {
        if (value !== undefined) url.searchParams.set(key, String(value));
      }
      for (let retry = 0; ; retry++) {
        try {
          return await attempt(
            context,
            url,
            spec,
            reply,
            options.signal,
            timeoutMs,
          );
        } catch (error) {
          if (
            !(error instanceof HfdError) ||
            !context.read ||
            !error.retryable ||
            retry >= config.readRetries
          )
            throw error;
          const wait =
            error.retryAfterMs ??
            Math.round((0.5 + Math.random() * 0.5) * 300 * 2 ** retry);
          // Never shorten a provider-requested wait or keep a job asleep indefinitely.
          if (wait > 30_000) throw error;
          await pause(wait, context, options.signal);
        }
      }
    };
  }
  return {
    operation,
    clientNumber: config.clientNumber,
    environment: config.environment,
  };
}

export type Transport = ReturnType<typeof createTransport>;

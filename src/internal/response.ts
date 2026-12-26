import { z } from "zod";
import { checkProvider, malformed, type Attempt } from "../errors.js";

const envelope = z.looseObject({
  Base64String: z.string(),
  TrackingName: z.string().nullish(),
  TrackingNum1: z.string().nullish(),
  TrackingNum2: z.string().nullish(),
});

export function documentSchema<Media extends "application/pdf" | "image/jpeg">(
  contentType: Media,
) {
  return z.object({
    bytes: z.instanceof(Uint8Array),
    contentType: z.literal(contentType),
    metadata: envelope.optional(),
  });
}
export type HfdDocument = z.output<ReturnType<typeof documentSchema>>;
export type ResponseFormat =
  HfdDocument["contentType"] | "json" | "opaque" | "text";

function signature(
  bytes: Uint8Array,
  format: HfdDocument["contentType"],
): boolean {
  if (format === "image/jpeg")
    return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  return (
    bytes[0] === 0x25 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x44 &&
    bytes[3] === 0x46 &&
    bytes[4] === 0x2d
  );
}

function parseJson(text: string): unknown {
  // Recent engines provide the original token. Never silently round an identifier
  // on an engine that lacks JSON.parse source context.
  return JSON.parse(
    text,
    (_key: string, value: unknown, context?: { source?: string }) => {
      if (
        typeof value === "number" &&
        (!Number.isFinite(value) ||
          (Number.isInteger(value) && !Number.isSafeInteger(value)))
      ) {
        if (context?.source && /^-?\d+$/.test(context.source))
          return context.source;
        throw new RangeError("Unsafe JSON number");
      }
      return value;
    },
  );
}

export function decodeResponse(
  attempt: Attempt,
  response: Response,
  bytes: Uint8Array,
  format: ResponseFormat,
  token: string,
): unknown {
  const binary = format === "application/pdf" || format === "image/jpeg";
  if (binary && response.ok && signature(bytes, format))
    return { bytes, contentType: format };

  const media = response.headers
    .get("content-type")
    ?.split(";")[0]
    ?.trim()
    .toLowerCase();
  let body: unknown;
  try {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    if (text.trim()) {
      if (/^\s*</.test(text) && response.ok)
        throw malformed(attempt, response.status);
      const plain = !media?.includes("json") && !/^\s*[[{"]/.test(text);
      body =
        plain && (format === "opaque" || format === "text")
          ? text
          : parseJson(text);
    }
  } catch {
    if (response.ok) throw malformed(attempt, response.status);
  }

  checkProvider(attempt, response, body, token);
  if (binary) {
    const parsed = envelope.safeParse(body);
    if (!parsed.success) throw malformed(attempt, response.status);
    let decoded: Uint8Array;
    try {
      const contents = atob(parsed.data.Base64String);
      decoded = Uint8Array.from(contents, (character) =>
        character.charCodeAt(0),
      );
    } catch {
      throw malformed(attempt, response.status);
    }
    if (!signature(decoded, format)) throw malformed(attempt, response.status);
    return { bytes: decoded, contentType: format, metadata: parsed.data };
  }
  if (body === undefined && format !== "opaque")
    throw malformed(attempt, response.status);
  return body;
}

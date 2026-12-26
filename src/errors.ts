import { creationErrors } from "./reference/errors.js";

const messages = {
  authentication: "HFD did not accept the credentials",
  authorization: "The account is not allowed to perform this operation",
  validation: "Invalid HFD request",
  business: "HFD rejected the operation",
  conflict: "A conflicting or duplicate request was reported",
  "not-found": "HFD could not find the requested resource",
  "rate-limit": "HFD rate limit reached",
  network: "Could not complete the HFD request",
  timeout: "HFD request timed out",
  aborted: "HFD request cancelled",
  "malformed-response": "HFD returned an invalid or unexpected response",
  "response-too-large": "HFD response exceeded the configured size limit",
  provider: "Unexpected HFD provider failure",
} as const;

export type HfdErrorKind = keyof typeof messages;
export type HfdOutcome = "not-sent" | "read" | "rejected" | "unknown";

interface Failure {
  operation: string;
  outcome: HfdOutcome;
  retryable?: boolean;
  httpStatus?: number | undefined;
  retryAfterMs?: number | undefined;
  field?: string | undefined;
  providerCode?: string | undefined;
  providerMessage?: string | undefined;
  existingShipmentNumber?: string | undefined;
}

/** Safe default diagnostics. Treat the explicit provider getters as sensitive. */
export class HfdError extends Error {
  readonly kind: HfdErrorKind;
  readonly operation: string;
  readonly outcome: HfdOutcome;
  readonly retryable: boolean;
  readonly httpStatus: number | undefined;
  readonly retryAfterMs: number | undefined;
  readonly field: string | undefined;
  readonly #code: string | undefined;
  readonly #message: string | undefined;
  readonly #existing: string | undefined;

  constructor(kind: HfdErrorKind, failure: Failure) {
    const field = failure.field ? " (" + failure.field + ")" : "";
    const uncertain =
      failure.outcome === "unknown" ? ". Reconcile before resubmitting" : "";
    super(failure.operation + ": " + messages[kind] + field + uncertain);
    this.name = "HfdError";
    this.kind = kind;
    this.operation = failure.operation;
    this.outcome = failure.outcome;
    this.retryable = failure.retryable ?? false;
    this.httpStatus = failure.httpStatus;
    this.retryAfterMs = failure.retryAfterMs;
    this.field = failure.field;
    this.#code = failure.providerCode;
    this.#message = failure.providerMessage;
    this.#existing = failure.existingShipmentNumber;
  }

  get providerCode() {
    return this.#code;
  }
  /** May contain customer data. Never log this indiscriminately. */
  get providerMessage() {
    return this.#message;
  }
  /** A duplicate response supplies a candidate, not confirmation of identity. */
  get existingShipmentNumber() {
    return this.#existing;
  }
}

export function invalid(operation: string, field?: string): HfdError {
  return new HfdError("validation", { operation, outcome: "not-sent", field });
}

export interface Attempt {
  operation: string;
  read: boolean;
}

export function malformed(attempt: Attempt, httpStatus?: number) {
  return new HfdError("malformed-response", {
    operation: attempt.operation,
    httpStatus,
    outcome: attempt.read ? "read" : "unknown",
  });
}

function httpKind(status: number): HfdErrorKind {
  switch (status) {
    case 400:
    case 422:
      return "validation";
    case 401:
      return "authentication";
    case 403:
      return "authorization";
    case 404:
      return "not-found";
    case 408:
      return "timeout";
    case 409:
      return "conflict";
    case 429:
      return "rate-limit";
    default:
      return "provider";
  }
}

function retryAfter(header: string | null): number | undefined {
  if (!header) return;
  const ms = /^\d+$/.test(header)
    ? Number(header) * 1000
    : Date.parse(header) - Date.now();
  return Number.isFinite(ms) ? Math.max(0, ms) : undefined;
}

function scalar(value: unknown) {
  if (typeof value === "string" || typeof value === "number")
    return String(value);
  return undefined;
}

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function providerDetails(data: Record<string, unknown>) {
  const detail = data.detail;
  if (Array.isArray(detail)) {
    const errors = detail.flatMap((entry) =>
      record(entry) && typeof entry.msg === "string" ? [entry.msg] : [],
    );
    if (errors.length) return errors.join(", ");
  }
  return [
    data.errorMessage,
    data.ErrorMessage,
    data.errorMsg,
    data.ErrorMsg,
    data.status_desc,
    data.details,
    detail,
    data.message,
  ]
    .map(scalar)
    .find((text) => text?.trim());
}

function redacted(value: string | undefined, token: string) {
  return value
    ?.replaceAll(token, "[redacted]")
    .replace(/\bBearer\s+[^\s,;]+/gi, "Bearer [redacted]");
}

/** Evaluate business envelopes before success schemas, including on non-2xx replies. */
export function checkProvider(
  attempt: Attempt,
  response: Response,
  body: unknown,
  token: string,
): void {
  const { operation, read } = attempt;
  const data = record(body) ? body : {};
  const code = scalar(
    data.errorCode ?? data.ErrorCode ?? data.status_kod,
  )?.trim();
  const message = providerDetails(data);
  const existing = scalar(data.existingShipmentNumber);
  const isCreation = operation === "createShipment";
  const duplicate = isCreation && ["500", "600", "1000"].includes(code ?? "");
  const failureCode = code !== undefined && code !== "" && code !== "0";
  const unknownCreationCode =
    isCreation && failureCode && !Object.hasOwn(creationErrors, code);
  const success = data.success ?? data.Success;
  const indicator = scalar(success)?.trim().toLowerCase() ?? "";
  const statusText = scalar(data.status)?.trim().toUpperCase();
  const hasId =
    isCreation &&
    /^\d*[1-9]\d*$/.test(
      scalar(data.shipmentNumber ?? data.ShipmentNumber) ?? "",
    );
  // The ERP table also uses zero for an unspecified failure. A positive
  // shipment number and the absence of an error are both significant.
  const ambiguousZero = isCreation && code === "0" && !hasId;
  const signalledSuccess =
    hasId ||
    statusText === "OK" ||
    success === true ||
    ["true", "y", "yes", "1"].includes(indicator);
  const explicitError = !!scalar(
    data.errorMessage ?? data.ErrorMessage ?? data.errorMsg ?? data.ErrorMsg,
  )?.trim();
  const invalidFlag =
    success === false || ["false", "n", "no", "0"].includes(indicator);
  const validationDetail =
    Array.isArray(data.detail) && data.detail.some(record);
  const errorEnvelope =
    !signalledSuccess &&
    !("ship_no" in data) &&
    (!!scalar(data.details)?.trim() ||
      !!scalar(data.detail)?.trim() ||
      validationDetail);
  const rejected =
    failureCode ||
    ambiguousZero ||
    invalidFlag ||
    statusText === "ERROR" ||
    scalar(data.shgiya_yn)?.trim().toLowerCase() === "y" ||
    errorEnvelope ||
    ((isCreation || operation === "updateShipment") && explicitError);
  if (response.ok && !rejected) return;

  const status = response.status;
  const transient = [408, 429, 500, 502, 503, 504].includes(status);
  const contradictory = signalledSuccess && rejected;
  let kind = httpKind(status);
  if (duplicate && (response.ok || status === 409 || status === 400))
    kind = "conflict";
  else if (response.ok || (status === 400 && isCreation && failureCode)) {
    if (unknownCreationCode || ambiguousZero || contradictory)
      kind = "provider";
    else kind = validationDetail ? "validation" : "business";
  }
  const uncertain =
    duplicate ||
    unknownCreationCode ||
    ambiguousZero ||
    contradictory ||
    status >= 500 ||
    status === 408 ||
    status === 409 ||
    (status >= 300 && status < 400);
  throw new HfdError(kind, {
    operation,
    httpStatus: status,
    outcome: read ? "read" : uncertain ? "unknown" : "rejected",
    retryable: read && transient,
    retryAfterMs: retryAfter(response.headers.get("retry-after")),
    providerCode: redacted(code, token),
    providerMessage: redacted(message, token),
    existingShipmentNumber:
      existing && /^[0-9]*[1-9][0-9]*$/.test(existing)
        ? redacted(existing, token)
        : undefined,
  });
}

import { statusData } from "./status-data.js";

export type KnownStatusCode = (typeof statusData)[number][0];
export type EpostStage = NonNullable<(typeof statusData)[number][1]>;
export type StatusCategory = (typeof statusData)[number][2];
export type StatusCode = string | number;

/** Optional private display text supplied by the caller. Never loaded implicitly. */
export interface StatusLabels {
  readonly code: number;
  readonly labelHe: string;
  readonly shortLabelHe: string;
  /** Verbatim long field, which may include a translation or have only Hebrew. */
  readonly description: string;
}

export interface StatusDefinition {
  readonly code: KnownStatusCode;
  readonly epostStage: EpostStage | null;
  /** SDK classification of this event, not an HFD lifecycle state. */
  readonly category: StatusCategory;
  /** These two descriptions are SDK wording. */
  readonly hebrew: string;
  readonly english: string;
  readonly original?: Readonly<StatusLabels>;
}

export type InterpretedStatus =
  | {
      readonly code: StatusCode;
      readonly known: true;
      readonly definition: StatusDefinition;
    }
  | {
      readonly code: StatusCode;
      readonly known: false;
      readonly definition: undefined;
    };

export interface StatusCatalog {
  readonly all: readonly StatusDefinition[];
  get(this: void, code: KnownStatusCode): StatusDefinition;
  get(this: void, code: StatusCode): StatusDefinition | undefined;
  interpret(this: void, code: StatusCode): InterpretedStatus;
}

function catalog(definitions: StatusDefinition[]): StatusCatalog {
  const all = Object.freeze(definitions);
  const lookup = new Map<number, StatusDefinition>(
    all.map((entry) => [entry.code, entry]),
  );
  function get(code: KnownStatusCode): StatusDefinition;
  function get(code: StatusCode): StatusDefinition | undefined;
  function get(code: StatusCode) {
    if (typeof code === "string" && !/^\d+$/.test(code.trim())) return;
    return lookup.get(Number(code));
  }
  function interpret(code: StatusCode): InterpretedStatus {
    const definition = get(code);
    return definition
      ? { known: true, code, definition }
      : { known: false, code, definition: undefined };
  }
  return Object.freeze({ all, get, interpret });
}

export const statuses: StatusCatalog = catalog(
  statusData.map(([code, epostStage, category, hebrew, english]) =>
    Object.freeze({ code, epostStage, category, hebrew, english }),
  ),
);
export const getStatus = statuses.get;
export const interpretStatus = statuses.interpret;

/** Add authorized originals to a new catalog, leaving the built-in data untouched. */
export function withStatusLabels(
  labels: readonly StatusLabels[],
): StatusCatalog {
  const byCode = new Map<number, StatusLabels>();
  for (const entry of labels) {
    if (
      !Number.isSafeInteger(entry.code) ||
      !getStatus(entry.code) ||
      byCode.has(entry.code) ||
      ![entry.labelHe, entry.shortLabelHe, entry.description].every(
        (s) => typeof s === "string" && s.trim(),
      )
    ) {
      throw new TypeError(
        "Expected one set of nonempty labels per known status code",
      );
    }
    byCode.set(
      entry.code,
      Object.freeze({
        code: entry.code,
        labelHe: entry.labelHe,
        shortLabelHe: entry.shortLabelHe,
        description: entry.description,
      }),
    );
  }
  return catalog(
    statuses.all.map((definition) => {
      const original = byCode.get(definition.code);
      return original ? Object.freeze({ ...definition, original }) : definition;
    }),
  );
}

type StatusInput = StatusCode | { readonly code: StatusCode };
function categoryOf(input: StatusInput) {
  return getStatus(typeof input === "object" ? input.code : input)?.category;
}

/** Positive delivery evidence in a single status. Code 99 alone is insufficient. */
export function isDeliveredStatus(input: StatusInput) {
  return categoryOf(input) === "delivered";
}
export function isReturnStatus(input: StatusInput) {
  const category = categoryOf(input);
  return category === "return" || category === "returned";
}
export function isFailedDeliveryAttempt(input: StatusInput) {
  return categoryOf(input) === "delivery-failed";
}
const active: readonly StatusCategory[] = [
  "registered",
  "collecting",
  "preparing",
  "in-transit",
  "warehouse",
  "sorting",
  "out-for-delivery",
  "pickup-ready",
  "rescheduled",
  "return",
];
/** Conservative positive match. False does not establish that a parcel is closed. */
export function isActiveStatus(input: StatusInput) {
  const category = categoryOf(input);
  return category !== undefined && active.includes(category);
}

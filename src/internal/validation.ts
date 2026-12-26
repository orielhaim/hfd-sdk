import { z } from "zod";
import { invalid } from "../errors.js";

export const nonBlank = z.string().refine((s) => s.trim().length > 0);
export const positive = z.int().positive();
/** For operations whose wire contract requires an integer. Refuse lossy conversions. */
export const numericId = z.union([
  positive,
  z
    .string()
    .regex(/^[1-9]\d*$/)
    .transform(Number)
    .pipe(positive),
]);
export const accountNumber = positive.max(99_999_999);
export const code = z.union([nonBlank, z.int()]);
export const numberOrText = z.union([z.int(), z.string()]);
export const shipmentNumber = z.union([
  positive,
  z.string().regex(/^\d*[1-9]\d*$/),
]);
export const randomCode = z.string().regex(/^\d*[1-9]\d*$/);
export const direction = z.enum(["מסירה", "איסוף"]);
export const flag = z
  .string()
  .regex(/^\s*[yYnN]?\s*$/)
  .nullish();
export const date = z.iso.date();

export const pathSegment = nonBlank.refine(
  (s) =>
    s !== "." &&
    s !== ".." &&
    !/[\\/]/.test(s) &&
    !/%(?:2f|5c|2e|25)/i.test(s) &&
    !Array.from(s).some((c) => c < " " || c === "\x7f") &&
    !/[\uD800-\uDFFF]/u.test(s),
);
export const lookup = z.union([pathSegment, positive]);

export function parseInput<T>(
  schema: z.ZodType<T>,
  input: unknown,
  operation: string,
): T {
  const parsed = schema.safeParse(input);
  if (parsed.success) return parsed.data;
  // Only schema-defined paths, never input values or unrecognized keys.
  const field = parsed.error.issues[0]?.path.join(".");
  throw invalid(operation, field);
}

export function fromFlag(
  value: string | undefined | null,
): boolean | undefined {
  switch (value?.trim().toUpperCase()) {
    case "Y":
      return true;
    case "N":
      return false;
    default:
      return undefined;
  }
}

export function asText(value: number | string | null | undefined) {
  return value == null ? undefined : String(value);
}

/** HFD fills unset point and random number fields with blanks or zeroes. */
export function assignedId(value: number | string | null | undefined) {
  const text = asText(value);
  return text && !/^0*$/.test(text.trim()) ? text : undefined;
}

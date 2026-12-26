import { z } from "zod";
import { date } from "./validation.js";

export interface TrackingTimestamp {
  /** Only an offset-bearing timestamp identifies an instant unambiguously. */
  readonly kind: "instant" | "local" | "date";
  readonly iso: string;
}

const isoLocal = z.iso.datetime({ local: true, offset: true });
export function calendarDay(value?: string | null) {
  return date.safeParse(
    value?.trim().replace(/^(\d{2})\/(\d{2})\/(\d{4})$/, "$3-$2-$1"),
  ).data;
}

export function timestamp(
  dateTime?: string | null,
  day?: string | null,
  time?: string | null,
  zone?: string | null,
): TrackingTimestamp | undefined {
  let iso = dateTime?.trim();
  if (!iso) {
    const parsedDay = calendarDay(day);
    if (!parsedDay) return;
    if (!time?.trim()) return { kind: "date", iso: parsedDay };
    iso = parsedDay + "T" + time.trim();
  }
  if (date.safeParse(iso).success) return { kind: "date", iso };
  if (!isoLocal.safeParse(iso).success) return;
  if (/(?:Z|[+-]\d{2}:\d{2})$/.test(iso)) return { kind: "instant", iso };
  const offset = zone
    ?.trim()
    .match(/^(?:GMT|UTC)?([+-])(\d{1,2})(?::?(\d{2}))?$/i);
  if (offset) {
    const [, sign, hours, minutes = "00"] = offset;
    const withOffset = iso + sign + hours?.padStart(2, "0") + ":" + minutes;
    if (isoLocal.safeParse(withOffset).success)
      return { kind: "instant", iso: withOffset };
  }
  return { kind: "local", iso };
}

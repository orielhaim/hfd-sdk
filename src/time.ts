import { Temporal } from "temporal-polyfill";
import {
  calendarDay,
  timestamp,
  type TrackingTimestamp,
} from "./internal/timestamp.js";
import type { TrackingEvent, TrackingPush } from "./tracking.js";

export interface TrackingTimeOptions {
  /** Explicit zone for local readings and calendar dates, e.g. Asia/Jerusalem. */
  timeZone: string;
  /** Inclusive year limits, useful for excluding placeholder dates. */
  minYear?: number;
  maxYear?: number;
}

type Observation = TrackingEvent | TrackingPush | TrackingTimestamp;

/** Interpret HFD date fields without changing the shipment, the process time zone or global Temporal. */
export function createTrackingTime({
  timeZone,
  minYear = 0,
  maxYear = 9999,
}: TrackingTimeOptions) {
  if (
    !Number.isInteger(minYear) ||
    !Number.isInteger(maxYear) ||
    minYear < 0 ||
    maxYear > 9999 ||
    minYear > maxYear
  )
    throw new RangeError("Invalid tracking year range");
  if (typeof timeZone !== "string" || !timeZone.trim())
    throw new RangeError("A tracking time zone is required");
  // Fail at configuration time, independently of the first provider value.
  Temporal.Instant.fromEpochMilliseconds(0).toZonedDateTimeISO(timeZone);

  function inRange(iso: string) {
    const year = Number(iso.slice(0, 4));
    return year >= minYear && year <= maxYear;
  }

  function instant(stamp: TrackingTimestamp) {
    if (stamp.kind === "date" || !inRange(stamp.iso)) return;
    try {
      return stamp.kind === "instant"
        ? Temporal.Instant.from(stamp.iso)
        : Temporal.PlainDateTime.from(stamp.iso)
            .toZonedDateTime(timeZone, { disambiguation: "reject" })
            .toInstant();
    } catch {
      // Local times in a DST gap or overlap have no unique instant.
      return;
    }
  }

  /** A date without a time cannot establish when an event happened. */
  function occurrence(value: Observation | null | undefined): Date | undefined {
    if (!value || typeof value !== "object") return;
    const supplied = "kind" in value ? value : value.timestamp;
    if (typeof supplied?.iso !== "string") return;
    const stamp = timestamp(supplied.iso);
    if (!stamp || stamp.kind !== supplied.kind) return;
    // A bad explicit offset on a split event is different from an omitted offset.
    if (
      stamp.kind === "local" &&
      "raw" in value &&
      !("shipmentNumber" in value) &&
      value.raw.status_timezone?.trim() &&
      !value.raw.status_dt?.trim()
    )
      return;
    const resolved = instant(stamp);
    return resolved && new Date(resolved.epochMilliseconds);
  }

  /** Normalize a due date or a known instant to YYYY-MM-DD in the configured zone. */
  function calendarDate(
    value: string | Date | null | undefined,
  ): string | undefined {
    let resolved: Temporal.Instant | undefined;
    if (value instanceof Date) {
      if (!Number.isFinite(value.getTime())) return;
      resolved = Temporal.Instant.fromEpochMilliseconds(value.getTime());
    } else {
      if (typeof value !== "string") return;
      const day = calendarDay(value);
      if (day) return inRange(day) ? day : undefined;
      const stamp = timestamp(value);
      if (!stamp) return;
      resolved = instant(stamp);
    }
    if (!resolved) return;
    const date = resolved.toZonedDateTimeISO(timeZone).toPlainDate();
    if (date.year >= minYear && date.year <= maxYear) return date.toString();
  }

  return Object.freeze({ occurrence, calendarDate });
}

import { expect, test } from "bun:test";
import { parseTrackingPush } from "../src/index.js";
import { createTrackingTime } from "../src/time.js";
import { client, reply } from "./support.js";

const local = createTrackingTime({ timeZone: "Asia/Jerusalem" });
const utc = createTrackingTime({ timeZone: "UTC" });

test("the caller chooses a zone independently of the process and other consumers", () => {
  const wall = { kind: "local", iso: "2026-07-01T12:00:00" } as const;
  expect(local.occurrence(wall)?.toISOString()).toBe(
    "2026-07-01T09:00:00.000Z",
  );
  expect(utc.occurrence(wall)?.toISOString()).toBe("2026-07-01T12:00:00.000Z");
  expect(
    local.occurrence({ ...wall, iso: "2026-01-01T12:00:00" })?.toISOString(),
  ).toBe("2026-01-01T10:00:00.000Z");
  expect(
    local
      .occurrence({ kind: "instant", iso: "2026-07-01T12:00:00.123456+05:30" })
      ?.toISOString(),
  ).toBe("2026-07-01T06:30:00.123Z");
  expect(local.occurrence({ kind: "date", iso: "2026-07-01" })).toBeUndefined();
  expect(local.occurrence(undefined)).toBeUndefined();
  expect(local.occurrence(null)).toBeUndefined();
});

test("unqualified skipped or repeated times are rejected, explicit offsets identify both occurrences", () => {
  for (const iso of ["2026-03-27T02:30:00", "2026-10-25T01:30:00"]) {
    expect(local.occurrence({ kind: "local", iso })).toBeUndefined();
    expect(local.calendarDate(iso)).toBeUndefined();
    expect(utc.occurrence({ kind: "local", iso })).toBeDefined();
  }
  const first = local.occurrence({
    kind: "instant",
    iso: "2026-10-25T01:30:00+03:00",
  });
  const second = local.occurrence({
    kind: "instant",
    iso: "2026-10-25T01:30:00+02:00",
  });
  expect(first?.toISOString()).toBe("2026-10-24T22:30:00.000Z");
  expect(second?.toISOString()).toBe("2026-10-24T23:30:00.000Z");
});

test("due dates preserve calendar days and convert instants before selecting the day", () => {
  for (const value of [
    "29/02/2028",
    " 2028-02-29 ",
    "2028-02-29T00:00:00",
    "2028-02-29T13:45:00",
  ])
    expect(local.calendarDate(value)).toBe("2028-02-29");
  for (const instant of [
    "2026-12-31T23:30:00Z",
    new Date("2026-12-31T23:30:00Z"),
  ]) {
    expect(local.calendarDate(instant)).toBe("2027-01-01");
    expect(utc.calendarDate(instant)).toBe("2026-12-31");
  }
  expect(utc.calendarDate("2027-01-01T01:15:00+02:00")).toBe("2026-12-31");
  for (const value of [
    "",
    undefined,
    null,
    new Date(NaN),
    "31/04/2026",
    "2027-02-29",
    "2027-01-01T25:20:00",
    "2027-01-01 13:42",
    "not-a-date",
    "2027-01-01T12:00:00+29:00",
  ])
    expect(local.calendarDate(value)).toBeUndefined();
  expect(
    local.occurrence({ kind: "instant", iso: "2026-01-01T00:00:00" }),
  ).toBeUndefined();
  expect(
    local.occurrence({ kind: "local", iso: "2026-01-01T00:00:00Z" }),
  ).toBeUndefined();
  expect(
    local.occurrence({ kind: "local", iso: "2026-02-29T12:00:00" }),
  ).toBeUndefined();
});

test("limits are per consumer and apply before and after calendar conversion", () => {
  const time = createTrackingTime({
    timeZone: "Asia/Jerusalem",
    minYear: 2024,
    maxYear: 2026,
  });
  expect(time.calendarDate("01/01/2024")).toBe("2024-01-01");
  expect(time.calendarDate("2026-12-31")).toBe("2026-12-31");
  expect(time.calendarDate("2023-12-31T23:00:00Z")).toBeUndefined();
  expect(time.calendarDate("2026-12-31T23:00:00Z")).toBeUndefined();
  expect(time.calendarDate("0001-01-01")).toBeUndefined();
  expect(utc.calendarDate("0001-01-01")).toBe("0001-01-01");
  expect(
    time.occurrence({ kind: "local", iso: "2027-01-01T08:00:00" }),
  ).toBeUndefined();
  expect(
    time.occurrence({ kind: "instant", iso: "2023-12-31T23:00:00Z" }),
  ).toBeUndefined();
});

test("invalid configuration fails before any provider input is read", () => {
  for (const timeZone of ["", "  ", "Somewhere/Invalid"])
    expect(() => createTrackingTime({ timeZone })).toThrow(RangeError);
  for (const options of [
    { minYear: 50, maxYear: 49 },
    { minYear: -1 },
    { maxYear: 10_000 },
    { minYear: 1.5 },
    { maxYear: NaN },
  ])
    expect(() => createTrackingTime({ timeZone: "UTC", ...options })).toThrow(
      RangeError,
    );
});

test("history and PUSH use the same rules without changing raw provider values", async () => {
  const fields = {
    status_code: 27,
    status_date: "03/02/2027",
    status_time: "09:00:00",
  };
  const sdk = client(() =>
    reply({
      ship_no: "123",
      due_date: "04/02/2027",
      status: [
        { ...fields, status_timezone: "GMT+5:30" },
        { ...fields, status_timezone: "invalid" },
        fields,
        {
          ...fields,
          status_dt: "2027-02-03T09:00:00Z",
          status_timezone: "invalid",
        },
        { ...fields, status_time: "" },
      ],
    }),
  );
  const detail = await sdk.tracking.get("123");
  const push = parseTrackingPush({
    shipmentId: 123,
    customerId: 1,
    mainCustomerId: 2,
    statusCode: 27,
    statusDate: "2027-02-03T09:00:00",
  });
  const original = structuredClone({ detail, push });
  expect(
    detail.history.map((event) => local.occurrence(event)?.toISOString()),
  ).toEqual([
    "2027-02-03T03:30:00.000Z",
    undefined,
    "2027-02-03T07:00:00.000Z",
    "2027-02-03T09:00:00.000Z",
    undefined,
  ]);
  expect(local.occurrence(push)).toEqual(local.occurrence(detail.history[2]));
  expect(local.calendarDate(detail.dueDate)).toBe("2027-02-04");
  expect({ detail, push }).toEqual(original);
});

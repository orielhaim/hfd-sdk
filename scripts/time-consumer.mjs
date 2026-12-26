import assert from "node:assert/strict";
import { parseTrackingPush } from "hfd-sdk";
import { createTrackingTime } from "hfd-sdk/time";

const time = createTrackingTime({ timeZone: "Asia/Jerusalem" });
const message = parseTrackingPush({
  shipmentId: 42,
  customerId: 123,
  mainCustomerId: 100,
  statusCode: 27,
  statusDate: "2026-07-01T12:00:00",
  dueDate: "02/07/2026",
});
assert.equal(
  time.occurrence(message)?.toISOString(),
  "2026-07-01T09:00:00.000Z",
);
assert.equal(time.calendarDate(message.dueDate), "2026-07-02");
assert.equal(time.calendarDate("2026-06-30T23:30:00Z"), "2026-07-01");
assert.equal(time.calendarDate(1770000000), undefined);
assert.equal(
  time.occurrence({ kind: "local", iso: "2026-10-25T01:30:00" }),
  undefined,
);
console.log("Packed time helpers passed.");

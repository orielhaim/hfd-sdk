# Tracking and reference data

## Use the catalog without a client

```ts
import {
  statuses,
  getStatus,
  interpretStatus,
  isActiveStatus,
  isDeliveredStatus,
  isFailedDeliveryAttempt,
  isReturnStatus,
  type KnownStatusCode,
} from "hfd-sdk/reference";

const filterCodes: KnownStatusCode[] = [27, 60, 90, 99];
const labels = filterCodes.map((code) => getStatus(code).hebrew);
const options = statuses.all.map(({ code, english }) => ({
  value: code,
  label: english,
}));
const observed = interpretStatus("0005");
const future = interpretStatus("FUTURE-1");
```

The reference entry point makes no requests and loads no credentials. The catalog has 173 distinct HFD codes, sorted numerically. Each entry contains the provider code, nullable E-Post stage and independently written English and Hebrew meanings. Its `category` is an SDK interpretation. The catalog and its entries are frozen.

`getStatus` returns a definition for a known number or decimal string and `undefined` for an unknown code. `interpretStatus` preserves the exact value and type. For example, `observed.code` is `"0005"` while its definition has numeric code 5. The second result has `known: false`, the original string and no definition. The same behavior applies to tracking, PUSH and status searches. Use the returned provider description as a fallback for a new code.

`hfd.statuses` exposes the configured catalog. `hfd.tracking.search` queries shipments matching codes and dates. It does not download definitions. The current API has no live status catalog or account entitlement lookup.

## Interpret an event

The two E-Post stage fields in the reviewed table agree. The SDK preserves their common value as `epostStage` and leaves it `null` where no stage was assigned. Stage values do not establish event order. The English reference text disagrees with the Hebrew for some warehouse destinations and inventory days. The SDK follows the Hebrew for 750, 850 and 872–875. The wording in the public catalog is the SDK's own.

| Helper                    | Positive evidence                                                                                                             | Important limit                                                                              |
| ------------------------- | ----------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| `isDeliveredStatus`       | Code 90                                                                                                                       | Code 99 only establishes closure. A return shipment also has its own direction.              |
| `isActiveStatus`          | Explicit registration, preparation, collection, transit, sorting, warehouse, rescheduling, pickup readiness or ongoing return | False for unclassified events and uncertain states. False alone cannot establish completion. |
| `isReturnStatus`          | Return-related events, including an exchange's return leg or return to supplier                                               | Code 508 describes completed supplier return. Other return events can precede it.            |
| `isFailedDeliveryAttempt` | 60, 61, 63, 64, 66, 68, 69 and 70                                                                                             | Pickup failure and rescheduling have distinct meanings.                                      |

These predicates accept a code, a definition, or an interpreted status. They return false for unknown codes. Check `known` explicitly when the distinction matters. Point assignment, sorting at the point (29), readiness (429), and collection are different events. Code 310 records permission to leave a parcel. It does not show that the parcel was left.

## Read tracking history

```ts
const shipment = await hfd.tracking.get("ACCOUNT-DEMO-42");
for (const event of shipment.history) {
  const label =
    event.description ||
    event.status.definition?.english ||
    String(event.status.code);
  const when = event.timestamp?.iso;
  const needsAttention = isFailedDeliveryAttempt(event.status);
  // Apply the application's own display and notification policy.
}
```

`history` preserves provider order, repeated events, unknown codes and missing dates. No automatic latest event, deduplication, or terminal state is inferred. A missing or null array becomes an empty history for iteration. `shipment.raw.status` retains the original distinction.

The SDK reads the provider's `shipmnet_type` spelling and exposes `shipmentType`. It keeps outbound delivery, delivery back and cancellation as independent optional flags. `Y` and `N` are case-insensitive, and blank or missing flags give `undefined`. Check contradictions against verified detail before triggering irreversible effects.

The event timestamp uses the populated `status_dt` value first. Otherwise it combines the date and time fields when available. A date alone has `kind: "date"`. A wall-clock timestamp without a usable offset has `kind: "local"`. Only `kind: "instant"` includes a known offset or UTC indication, including provider offsets such as `GMT+2`. No server-local time zone is assumed. Malformed time data yields `undefined` while the source remains available. The original due date and status-search date or number are preserved without guessing a timezone or epoch unit.

Use `event.raw` for location codes and the exact time fields. `shipment.raw` retains source metadata, multiple references, proof details, notes, electronic messages, driver fields, locker codes and additive properties. Redaction is a request preference. Treat every response as sensitive.

## Convert tracking times

The optional `hfd-sdk/time` entry point uses `temporal-polyfill` as a peer dependency. Install it alongside the SDK with `bun add hfd-sdk temporal-polyfill` or `npm install hfd-sdk temporal-polyfill`. The main client and `hfd-sdk/reference` work without it. The helper leaves global objects and raw HFD values unchanged.

```ts
import { createTrackingTime } from "hfd-sdk/time";

const time = createTrackingTime({ timeZone: "Asia/Jerusalem" });
const eventDates = shipment.history.map(time.occurrence);
const due = time.calendarDate(shipment.dueDate);
const localDay = time.calendarDate(new Date("2026-06-30T23:30:00Z")); // 2026-07-01
```

- `occurrence` accepts a history event, a parsed PUSH notification or a `TrackingTimestamp`. It returns a JavaScript `Date` at millisecond precision. An explicit offset or `Z` identifies the instant. A local reading uses the configured zone. A date alone supplies no event time. Pass the full history event to reject an unusable `status_timezone` on split date and time fields.
- `calendarDate` returns `YYYY-MM-DD`. It preserves a calendar day supplied as `DD/MM/YYYY` or `YYYY-MM-DD`. ISO date-times with an offset and JavaScript `Date` values are converted to the configured zone before selecting the day. No unit is inferred for numeric search results.
- Missing, malformed, skipped or ambiguous local readings return `undefined`. During a daylight saving overlap an explicit offset still identifies one occurrence. An invalid time zone or year range raises `RangeError` when creating the helper.

To exclude placeholders, supply optional inclusive `minYear` and `maxYear` values from 0 through 9999. These bounds apply to the source year in HFD text and the resulting calendar day. For example, `createTrackingTime({ timeZone: "UTC", minYear: 2010 })` ignores the placeholder `0001-01-01`.

## Receive PUSH notifications

```ts
import { type HfdClient } from "hfd-sdk";

async function verifyNotification(hfd: HfdClient, parsedJson: unknown) {
  const push = hfd.tracking.parsePush(parsedJson);
  if (push.clientNumber !== String(hfd.clientNumber)) return;

  const detail = await hfd.tracking.get(push.shipmentNumber);
  if (
    detail.shipmentNumber !== push.shipmentNumber ||
    detail.clientNumber !== push.clientNumber ||
    detail.mainClientNumber !== push.mainClientNumber ||
    (push.reference2 && detail.reference2 !== push.reference2)
  )
    return;

  return detail;
}
```

The standalone `parseTrackingPush` and the client's `tracking.parsePush` validate a parsed object, preserving the full payload. The client version uses the configured status catalog. Neither performs network I/O or verifies the sender. Arrange sender authentication with HFD. Authenticate the incoming request, limit its size and rate, bind the account and expected shipment, and deduplicate notifications in your server. Use a notification to schedule an authenticated detail read. Keep periodic polling available for missed events. No signing scheme or acknowledgment protocol is assumed.

## Custom display text

To add your own display text, pass `withStatusLabels` an array of `{ code, labelHe, shortLabelHe, description }`. Each supplied row is available under `definition.original`. The SDK preserves your description and rejects unknown or duplicate codes.

```ts
import { createHfdClient, withStatusLabels, type StatusLabels } from "hfd-sdk";

function clientWithLabels(
  token: string,
  clientNumber: number,
  rows: StatusLabels[],
) {
  return createHfdClient({
    token,
    clientNumber,
    statusCatalog: withStatusLabels(rows),
  });
}
```

## Other offline tables

`shipmentTypes`, `cargoTypes`, `directions`, `paymentMethods`, `pointAssignmentCodes`, `services`, `creationErrors` and `cancellationErrors` are exported from both public entry points. Use `ShipmentService`, `ShipmentTypeCode`, `CargoTypeCode`, `PaymentCode`, `CreationErrorCode` and `CancellationErrorCode` for known values. The cancellation example uses 104 to signal that cancellation is no longer possible at the shipment's stage. That number has no entry in the documented tracking catalog. Keep the code tables separate.

Available services depend on your account. See [shipment combinations](shipping.md#choose-a-service).

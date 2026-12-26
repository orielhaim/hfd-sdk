# Shipping and pickup points

All examples use a configured `hfd` client. Requests are independent. The SDK does not create shipments while quoting, reading point data, parsing a notification or preparing a label.

## Choose a service

`CreateShipment` is a discriminated union. Choose `service` first to get the appropriate fields in autocomplete. All variants take `ordererName` and a `recipient` with a name, phone and address. Set `reference2` before creating a shipment so you have a durable reconciliation key.

| Service           | HFD shipment type | Outbound cargo | Additional input                            | HFD return cargo |
| ----------------- | ----------------: | -------------: | ------------------------------------------- | ---------------: |
| `delivery`        |                35 |             10 | Optional `packages`                         |                  |
| `return`          |                35 |             10 | `returnPackages`                            |                  |
| `pickupReturn`    |                50 |             11 | `returnPackages`, optional `originPointId`  |                  |
| `exchange`        |                37 |             10 | `returnPackages` and optional `packages`    |               10 |
| `cashOnDelivery`  |                37 |             10 | `payment.amount`, collection code 1         |              100 |
| `checkOnDelivery` |                37 |             10 | `payment.amount`, collection code 11        |              100 |
| `pickupPoint`     |                50 |             11 | `point`, a point ID or automatic assignment |                  |

These are named SDK presets from HFD's shipment types table. A return uses HFD's collection direction. An exchange and payment collection use its delivery direction. An order with several packages is still one shipment.

```ts
import type { CreateShipment } from "hfd-sdk";

const common = {
  ordererName: "Demo Shop",
  recipient: {
    name: "לקוח לדוגמה",
    phone: "0500000000",
    email: "shopper@example.test",
    address: { city: "ירושלים", street: "רחוב לדוגמה", houseNumber: "6" },
  },
};

const examples = [
  { ...common, service: "return", returnPackages: 1 },
  { ...common, service: "pickupReturn", originPointId: 42, returnPackages: 1 },
  { ...common, service: "exchange", packages: 2, returnPackages: 1 },
  { ...common, service: "cashOnDelivery", payment: { amount: 125.5 } },
  {
    ...common,
    service: "checkOnDelivery",
    payment: { amount: 125.5, remarks: "Demo" },
  },
  { ...common, service: "pickupPoint", point: "auto" },
] satisfies CreateShipment[];
```

A separate `payment.date` is passed through as supplied. Confirm the payment date format and authorization with HFD. Price and payment amounts are independent. `productValue` and `currency` describe the goods. `weightGrams` is the parcel weight in grams. Optional `items` support a product code, quantity, description, barcode, price, weight, and delivery or return direction.

## Address, account and timing rules

- `ordererName` is limited to 10 characters and the recipient name to 20. City and street allow 30 characters each. Use government settlement and street codes as strings if known. Put the building number in `houseNumber` or include it in `street` as the ERP guide permits. Address remarks allow 70 characters and shipment remarks 80.
- Send a mobile number as text, including leading zeroes. Provide an email when available. The ERP guide marks email as required, while the v2 schema and observed integrations allow omission. A particular account may still require it.
- `reference1` allows 12 characters, including colon separators when supplying several references. `reference2` allows 50. Treat references as opaque strings. A prefixed reference is the full value agreed with HFD, including any account prefix.
- Each package count is a positive integer up to 999. The SDK serializes an outbound count as text and a return count as an integer. A single outbound package may be omitted.
- For advance collection use `pickupDate` in `YYYY-MM-DD` and `pickupTime` in `HH:mm`. The SDK converts the date to `DD/MM/YYYY`. HFD describes these fields for pickups more than a day out. No appointment is inferred. `deliveryDate` and `deliveryTimeSlot` pass through the account's agreed values.
- `origin` allows a separate origin name, phone and address. `stageCode`, `subCharge`, `passportNumber` and `stw` are available for accounts that need them. Request the values from HFD. The SDK does not guess the stage.
- The SDK returns identifiers as strings and retains the original values in `raw`. Blank and all-zero point or random-code placeholders become `undefined` on the convenience result. A field requiring a wire integer accepts a safe number or its canonical positive decimal spelling where indicated by the type. Numeric conversions that would lose leading zeroes or precision are refused. Text lookups and assigned random codes keep their leading zeroes.

## Choose an E-Post point

```ts
const allInCity = await hfd.points.list({ city: "חיפה", language: "he" });
const dropOff = allInCity.filter((point) => point.acceptsReturns === true);

const matches = await hfd.points.search({
  city: "חיפה",
  street: "רחוב לדוגמה",
  houseNumber: 6,
  direction: "delivery",
  includeOpeningHours: true,
});
```

`list` accepts a city name or code and returns HFD's point types, delivery and return flags, coordinates and remarks. Omitting the filter requests the full list. `search` uses your client number, an address and a direction. It includes opening hours and distances when supplied. It can return only an ID for some points. Do not treat a missing flag as permission or convert an unknown point type to a locker.

Pass the chosen `point.id` to `shipments.create` with `service: "pickupPoint"`. With `point: "auto"`, the SDK sends `autoBindPudo: "Y"` so HFD can select a working store or locker. The schema also accepts literal `"L"` and `"S"` values. Confirm their semantics and entitlement with HFD. Verify the actual assignment in shipment detail.

`points.nearest` uses the parcel ID. `points.nearestAvailable` and `points.get` use its random code. For the two nearest searches, `points` is populated only if the reply matches the known point-detail array shape. The original reply remains in `raw`. The continue-action and change-for-230 workflows are provider-specific mutations with no general eligibility rule in the contract.

## Route an address

```ts
const cities = await hfd.addresses.citiesChangedSince("2026-01-01");
const streets = await hfd.addresses.streetsChangedSince("2026-01-01");
const line = await hfd.addresses.line({
  city: "חיפה",
  street: "רחוב לדוגמה",
  withSortingArea: true,
});
```

City and street results are changes since a date. Keep the codes, synonyms, line numbers and area codes if maintaining a local index. The SDK does not assume an initial full dump or a serviceability guarantee. The production line query also accepts `houseNumber`. The current sandbox contract omits it. HFD declares a string result, so the SDK preserves it without guessing its structure.

## Retrieve, edit and cancel

```ts
const detail = await hfd.shipments.get("123456");
const sameDay = await hfd.shipments.listCreated("2026-12-10");
const events = await hfd.tracking.search({
  fromDate: "2026-12-10",
  toDate: "2026-12-11",
  statuses: [5, 27, 90, 99],
});
```

`shipments.get` and `tracking.get` use the same authenticated detail operation. Both request redaction by default. Use `{ withoutPersonalDetails: false }` only when the personal fields are necessary.

Call `shipments.update(shipmentNumber, changes)` for an authorized modification. The SDK only sends fields provided by the caller and retains explicit `false`. HFD's update schema requires numeric building and shipment numbers, unlike creation's text building number. It includes operational fields such as delivery confirmation and driver details. Confirm which fields and stages your account can edit.

Call `shipments.cancel(randomCode)` only with cancellation permission and before the driver arrives for pickup. Check that you selected the intended shipment first. The SDK checks any echoed random code. Treat an OK response as acknowledgment and read the same shipment again to confirm its cancellation flag. For STW, use `cancelStw({ reference2 })` or `cancelStw({ referenceA4 })` with the identifiers HFD assigned.

## Labels, proof and attachments

```ts
const label = await hfd.documents.label(detail.shipmentNumber);
const pdf = new Blob([label.bytes], { type: label.contentType });

if (detail.randomCode) {
  const proof = await hfd.documents.proofOfDelivery(detail.randomCode);
  const image = new Blob([proof.bytes], { type: proof.contentType });
}
```

HFD's label is a 10 × 10 cm PDF and proof is a JPEG. The SDK accepts streamed files or a JSON `Base64String` envelope, checks the file signature and returns a `Uint8Array`. An envelope is available as `metadata`. Signature checks distinguish common error pages and wrong formats. They do not validate an entire PDF or image. Keep these files in access-controlled storage.

`documents.uploadPdf(blob, { filename })` is an account-level upload. `attach(randomCode, blob, { filename })` and `remove(randomCode, filename)` operate on one shipment. A filename must be a single safe path segment. For bulk imports, choose an enabled `imports` method and pass `{ file, filename, data }`. HFD defines `data` as a string and does not publish a universal spreadsheet or manifest format. Obtain the template from your account contact before sending a file.

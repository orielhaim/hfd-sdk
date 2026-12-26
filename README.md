# hfd-sdk

Unofficial TypeScript SDK for HFD shipping in Israel. Create shipments and returns, find E-Post pickup points, track parcels, and download labels and proof of delivery.

```sh
npm install hfd-sdk
```

ESM for Node.js 22+ and Bun 1.5+. Keep your HFD credentials on the server.

## Quick start

Ask HFD for a client number and bearer token for the same environment. Set `HFD_TOKEN` to the token without the `Bearer` prefix. The client defaults to the sandbox. Set `environment: "production"` for live shipments.

```ts
import { createHfdClient } from "hfd-sdk";

const token = process.env.HFD_TOKEN;
if (!token) throw new Error("Set HFD_TOKEN");

const hfd = createHfdClient({
  token,
  clientNumber: Number(process.env.HFD_CLIENT_NUMBER),
  environment: "sandbox",
});

const shipment = await hfd.tracking.get("123456");
const timeline = shipment.history.map(({ status, description, timestamp }) => ({
  code: status.code,
  label: status.definition?.english ?? description ?? String(status.code),
  time: timestamp?.iso,
}));
```

The offline catalog includes 173 statuses in Hebrew and English. New codes retain their original value. Code 99 means closed and does not by itself confirm delivery.

## Optional tracking time conversions

Install the optional peer with `bun add temporal-polyfill` to use [`hfd-sdk/time`](https://github.com/orielhaim/hfd-sdk/blob/main/docs/statuses.md#convert-tracking-times). Choose the time zone for local readings and due dates explicitly.

```ts
import { createTrackingTime } from "hfd-sdk/time";

const time = createTrackingTime({ timeZone: "Asia/Jerusalem" });
const occurredAt = time.occurrence(shipment.history[0]); // Date | undefined
const dueDate = time.calendarDate(shipment.dueDate); // YYYY-MM-DD or undefined
```

## Create a shipment

```ts
const created = await hfd.shipments.create({
  service: "delivery",
  ordererName: "Demo Shop",
  reference2: "ORDER-0042",
  recipient: {
    name: "נמען לדוגמה",
    phone: "0500000000",
    email: "recipient@example.test",
    address: { city: "חיפה", street: "רחוב לדוגמה", houseNumber: "7" },
  },
});

const label = await hfd.documents.label(created.shipmentNumber);
```

Save the shipment number for tracking and labels, and the random code for cancellation and proof of delivery. The SDK never retries writes. If a request times out, [reconcile the shipment](https://github.com/orielhaim/hfd-sdk/blob/main/docs/reliability.md#creation-recovery) before resubmitting.

## Documentation

- [Shipping, returns, payments and E-Post](https://github.com/orielhaim/hfd-sdk/blob/main/docs/shipping.md)
- [Tracking events and status codes](https://github.com/orielhaim/hfd-sdk/blob/main/docs/statuses.md)
- [Configuration, errors and retries](https://github.com/orielhaim/hfd-sdk/blob/main/docs/reliability.md)
- [All 42 HFD v2 operations](https://github.com/orielhaim/hfd-sdk/blob/main/docs/operations.md)

[Apache-2.0](https://github.com/orielhaim/hfd-sdk/blob/main/LICENSE)

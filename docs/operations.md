# HFD v2 operation index

The SDK targets version 2.0.4 of HFD's [production OpenAPI](https://api.hfd.co.il/openapi.json) and [sandbox OpenAPI](https://api-test.hfd.co.il/openapi.json) reviewed on 2026-12-26. Both described 42 operations. See also [HFD's interactive documentation](https://api.hfd.co.il/docs) and [platform overview](https://www.hfd.co.il/en/technological-solutions/).

The tables use paths relative to `/rest/v2/`. **Bearer** means the SDK sends your token under the contract's HTTP bearer scheme. Other operations rely on the documented path or partner data and receive no bearer header. Treat random codes as secrets even where no header is required. The operation names in the second column belong to `client.raw`.

## Shipment and tracking

| Client method                   | Native method        | Method and path                                | Bearer |
| ------------------------------- | -------------------- | ---------------------------------------------- | ------ |
| `shipments.create`              | `createShipment`     | `POST shipments/create`                        | Yes    |
| `shipments.get`, `tracking.get` | `getShipment`        | `GET shipments/{parcel_id_or_reference}`       | Yes    |
| `shipments.listCreated`         | `listShipments`      | `GET shipments`                                | Yes    |
| `shipments.update`              | `updateShipment`     | `PUT shipments/update`                         | Yes    |
| `shipments.cancel`              | `cancelShipment`     | `DELETE shipments/{parcel_random_code}`        | Yes    |
| `shipments.cancelStw`           | `cancelStwShipment`  | `POST shipments/cancel-stw`                    | Yes    |
| `tracking.search`               | `searchStatuses`     | `POST shipments/get-statuses`                  | Yes    |
| `tracking.report`               | `reportStatuses`     | `POST report-statuses/report`                  | Yes    |
| `documents.label`               | `getLabel`           | `GET shipments/{parcel_id_or_reference}/label` | Yes    |
| `documents.proofOfDelivery`     | `getProofOfDelivery` | `GET shipments/pod/{random_code}`              | No     |

Creation supports standard and STW response models. Inspect `kind` to narrow `raw`. The SDK maps service combinations, account fields, package counts and dates. `shipments.reconcileCreation` combines the listed read operations. `tracking.parsePush` is a local parser. Neither represents another HFD endpoint.

The status search schema leaves the result open. The SDK recognizes the observed row array with `shipmentNumber`, `statusCode`, `dateStatus` and optional references. The tracking detail schema lists many required fields that can be missing on redacted responses. The SDK requires a shipment identifier and validates fields as present. `tracking.report` accepts a batch of `{ shipmentNumber, statusCode, ... }`, mapping the code to `statusToTransfer`. HFD does not specify a successful report body.

## Address and E-Post

| Client method                   | Native method            | Method and path                                                  | Bearer |
| ------------------------------- | ------------------------ | ---------------------------------------------------------------- | ------ |
| `addresses.citiesChangedSince`  | `getCityChanges`         | `GET address/changes/cities`                                     | Yes    |
| `addresses.streetsChangedSince` | `getStreetChanges`       | `GET address/changes/streets`                                    | Yes    |
| `addresses.line`                | `getAddressLine`         | `GET address/line-by-address`                                    | Yes    |
| `points.list`                   | `listPoints`             | `GET epost-points`                                               | Yes    |
| `points.search`                 | `searchPoints`           | `POST epost-points/get-list-by-address`                          | Yes    |
| `points.get`                    | `getPoint`               | `GET epost-points/info/{random_code}/{epost_id}`                 | No     |
| `points.nearest`                | `nearestPoints`          | `GET epost-points/nearest/{parcel_id}`                           | No     |
| `points.nearestAvailable`       | `nearestAvailablePoints` | `GET epost-points/nearest-available/{random_code}`               | Yes    |
| `points.continueDelivery`       | `continueDelivery`       | `POST epost-points/create-continue-action/{random_code}`         | No     |
| `points.changeFor230`           | `changePointFor230`      | `PUT epost-points/change-epost-for-230/{random_code}/{epost_id}` | No     |

The routing query's optional `houseNumber` is present only in the production schema. Point search uses a string client ID and returns spot records. The SDK accepts the observed abbreviated spot shape in addition to the fuller model. The nearest routes have no specified result shape. The action routes have no documented confirmation format. The number in the change-for-230 route does not establish the meaning of a tracking status.

## Documents and file imports

| Client method          | Native method        | Method and path                                   | Bearer |
| ---------------------- | -------------------- | ------------------------------------------------- | ------ |
| `documents.uploadPdf`  | `uploadPdf`          | `POST uploads/pdf`                                | Yes    |
| `documents.attach`     | `uploadShipmentFile` | `POST uploads/{random_code}/files`                | No     |
| `documents.remove`     | `deleteShipmentFile` | `DELETE uploads/{random_code}/files/{file_name}`  | No     |
| `imports.file`         | `importFile`         | `POST api/secure/file/upload`                     | Yes    |
| `imports.common`       | `importCommon`       | `POST api/secure/file/upload/common`              | Yes    |
| `imports.materna`      | `importMaterna`      | `POST api/secure/file/upload/nestle-materna`      | Yes    |
| `imports.excel3565`    | `importExcel3565`    | `POST api/secure/file/upload/excel3565`           | Yes    |
| `imports.excel3563`    | `importExcel3563`    | `POST api/secure/file/upload/excel3563`           | Yes    |
| `imports.excelSpecial` | `importExcelSpecial` | `POST api/secure/file/upload/excel-special`       | Yes    |
| `imports.manifest7555` | `importManifest7555` | `POST api/secure/file/upload/excel-7555-manifest` | Yes    |

Uploads are multipart. Account PDF upload uses `pdf` and a client-number query parameter. Attachments use `file`. Secure imports use `file` plus `data`. The account-specific route names come from the public contract. The file layouts and successful reply formats are unspecified.

## Partner and customs operations

| Client method            | Native method          | Method and path                      | Bearer |
| ------------------------ | ---------------------- | ------------------------------------ | ------ |
| `us.list`                | `listUsShipments`      | `GET us/shipments`                   | Yes    |
| `us.track`               | `trackUsShipment`      | `GET us/shipments/track`             | Yes    |
| `cainiao.parcelArrived`  | `cainiaoParcelArrived` | `POST cainiao/parcel-arrived-pudo`   | Yes    |
| `cainiao.parcelChange`   | `cainiaoParcelChange`  | `POST cainiao/pudo-parcel-change`    | Yes    |
| `cainiao.create`         | `cainiaoCreate`        | `POST cainiao/shipments/create`      | No     |
| `cainiao.cancel`         | `cainiaoCancel`        | `POST cainiao/shipments/cancel`      | No     |
| `cainiao.customs`        | `cainiaoCustoms`       | `POST cainiao/customs`               | No     |
| `cainiao.sortCode`       | `cainiaoSortCode`      | `POST cainiao/address/get-sort-code` | No     |
| `dsv.deliverySheets`     | `dsvDeliverySheet`     | `POST dsv/LastMile/DeliverySheet`    | Yes    |
| `dsv.enterWarehouse`     | `dsvEnterWarehouse`    | `POST dsv/LastMile/EnterWarehouse`   | Yes    |
| `customs.submitPackage`  | `customsPackage`       | `POST customs/package`               | Yes    |
| `customs.submitManifest` | `customsManifest`      | `POST customs/manifest`              | Yes    |

The US list accepts optional ISO date-times and a status. Tracking accepts a tracking number and retains the US-specific event and address model. Cainiao arrival and change messages are JSON. The other four Cainiao routes are form-encoded. Pass already prepared partner values such as `digest` and `logisticsInterface`. The SDK does not infer signing or partner eligibility.

Use `CustomsPackage` and `CustomsManifest` for package items, customer and supplier details, flights and house air waybills. The SDK handles spelling such as `UniqeClientID`. DSV batches accept `DeliverySheet[]` or `WarehouseEntry[]`. When the response matches the published schema components, `approvals` preserves each decision and `success` exposes an affirmative customs acknowledgment. These models are not explicitly bound to 2xx responses in OpenAPI. If absent, the corresponding convenience fields are undefined and `raw` remains available.

## Native usage

The low-level surface has fixed paths, typed HFD field names, validated inputs, and the same limits, application error handling and retry policy. It supports negotiated shipment and cargo codes outside the seven presets. Supply the contract's client field explicitly where applicable. Use only an account your token is authorized for.

```ts
import type { HfdClient, OperationInput, OperationResult } from "hfd-sdk";

async function detail(hfd: HfdClient, reference: string) {
  const input: OperationInput<"getShipment"> = {
    parcel_id_or_reference: reference,
    "without-personal-details": true,
  };
  const result: OperationResult<"getShipment"> =
    await hfd.raw.getShipment(input);
  return result.ship_no;
}
```

The low-level surface returns parsed provider shapes, including additional response fields. File downloads always return checked bytes and any original envelope. A method returning `unknown` has no reliable response contract. Narrow the value before use. Empty opaque replies become `undefined`. A successful HTTP exchange by itself does not confirm business acceptance.

## Coverage limits

The endpoint audit uses the public contracts, authorized ERP, tracking and service specifications, and sanitized integration behavior. Request tests use synthetic fixtures. They cannot establish account access, live response details or a guaranteed quota.

- An older sandbox snapshot included token and user creation, v3 file and point routes, client creation and time slots. They are absent from the current public schemas and remain unverified and unimplemented. Obtain credentials directly from HFD.
- No current operation was found for a universal account-settings query, service entitlement discovery, live status definitions, price quotes, generic JSON bulk creation or cancellation, or booking an independent courier appointment. Use the supported file workflows only when enabled.
- PUSH delivery and authentication require separate coordination with HFD. The SDK provides parsing and authenticated PULL operations. It does not set up a webhook, poll in the background or persist business state.

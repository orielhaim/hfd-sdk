// Also compiled in a separate npm project without Bun types or local path mappings.
import {
  createHfdClient,
  type CreateShipment,
  type HfdClientOptions,
  type HfdDocument,
  type OperationInput,
  type OperationResult,
  type Shipment,
} from "hfd-sdk";
import { getStatus, type KnownStatusCode } from "hfd-sdk/reference";
import { createTrackingTime, type TrackingTimeOptions } from "hfd-sdk/time";

type Assert<T extends true> = T;
type Fits<A, B> = A extends B ? true : false;
type Shared = {
  ordererName: string;
  recipient: {
    name: string;
    phone: string;
    address: { city: string; street: string };
  };
};
export type ValidDelivery = Assert<
  Fits<Shared & { service: "delivery" }, CreateShipment>
>;
export type InvalidExchange = Assert<
  Fits<Shared & { service: "exchange" }, CreateShipment> extends false
    ? true
    : false
>;
export type InvalidPayment = Assert<
  Fits<Shared & { service: "checkOnDelivery" }, CreateShipment> extends false
    ? true
    : false
>;
export type InvalidPoint = Assert<
  Fits<Shared & { service: "pickupPoint" }, CreateShipment> extends false
    ? true
    : false
>;
export type InvalidCode = Assert<
  Fits<999999, KnownStatusCode> extends false ? true : false
>;
export type NativeBody = Assert<
  Fits<
    OperationInput<"createShipment">["packsHaloch"],
    string | null | undefined
  >
>;

export async function useSdk(options: HfdClientOptions, input: CreateShipment) {
  const sdk = createHfdClient(options);
  const created = await sdk.shipments.create(input);
  const detail: Shipment = await sdk.shipments.get(created.shipmentNumber);
  const label: HfdDocument = await sdk.documents.label(detail.shipmentNumber);
  const response: OperationResult<"getShipment"> = await sdk.raw.getShipment({
    parcel_id_or_reference: detail.shipmentNumber,
  });
  const localLabel: string = getStatus(90).english;
  const event = detail.history.at(-1);
  const config: TrackingTimeOptions = { timeZone: "Asia/Jerusalem" };
  const time = createTrackingTime(config);
  const occurredAt: Date | undefined = time.occurrence(event);
  const due: string | undefined = time.calendarDate(detail.dueDate);
  const text = event?.status.known
    ? event.status.definition.english
    : event?.description;
  return { label, response, text, localLabel, occurredAt, due };
}

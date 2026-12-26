import { z } from "zod";
import { nonBlank, numberOrText } from "../internal/validation.js";
import type { Transport } from "../transport.js";

const text = z.string().nullish();
const integer = z.int().nullish();
const value = z.number().nullish();
const address = z.looseObject({
  fullAddress: z.string(),
  postalCode: text,
  countryCode: z.string(),
});
const usAddress = z.looseObject({
  address,
  contact: z.looseObject({ name: z.string(), phoneNumber: text }),
});
const usEvent = z.looseObject({
  timestamp: z.string(),
  location: address,
  status: z.string(),
  statusDescription: z.string(),
});
const usTracking = z.looseObject({
  trackingNo: nonBlank,
  origin: usAddress,
  destination: usAddress,
  status: z.string(),
  uid: z.string(),
  passportNo: text,
  shipmentType: z.string(),
  applicationType: z.string(),
  createdAt: z.string(),
  updatedAt: z.string(),
  closer_code: z.string(),
  events: z.array(usEvent),
});
const parcel = z.looseObject({
  mailNo: z.string(),
  bizTime: z.int(),
  outOrderId: numberOrText,
  pudoId: numberOrText,
  receiver: z.looseObject({
    zipCode: text,
    name: z.string(),
    mobile: z.string(),
    detailAddress: z.string(),
    identityNumber: text,
    email: text,
  }),
  ecommercePlatform: z.looseObject({ name: z.string(), orderId: z.string() }),
});
const change = z.strictObject({
  mailNo: nonBlank,
  nodeName: nonBlank,
  nodeRemark: text,
  bizTime: z.int(),
  pudoInfo: z.strictObject({
    detailAddress: z.string(),
    zipCode: z.string(),
    pudoId: z.string(),
  }),
  pickupInfo: z.strictObject({ pickupCode: z.string() }),
});
const partnerForm = z.strictObject({
  msg_type: nonBlank,
  msg_id: nonBlank,
  from_code: nonBlank,
  partner_code: nonBlank,
  data_digest: nonBlank,
  logistics_interface: nonBlank,
});
const cainiaoResult = z.looseObject({
  success: z.union([z.literal(true), z.string().regex(/^(?:true|y|yes|1)$/i)]),
  errorCode: numberOrText,
  errorMsg: z.string(),
});
const created = z.union([
  cainiaoResult.extend({
    lastMileResponse: z.looseObject({ lastMileOrderCode: z.string() }),
  }),
  cainiaoResult.extend({
    waybillResponse: z.looseObject({
      mailNo: z.string(),
      waybillBase64PrintData: z.string(),
    }),
  }),
]);
const sorting = cainiaoResult.extend({
  subDeliverySortCode: z.string(),
  deliverySortCode: z.string(),
});
const warehouse = z.strictObject({
  Hawb: nonBlank,
  OpenDate: nonBlank,
  StatusCode: z.int(),
  EventTime: nonBlank,
});
const sheet = z.strictObject({
  DeliverySheetNo: z.int(),
  SackNo: text,
  DestrCode: z.int(),
  HawbList: z.array(z.strictObject({ Hawb: nonBlank, OpenDate: nonBlank })),
});
const customsItem = z.strictObject({
  SKU: text,
  Description: text,
  Value: value,
  Weight: value,
  Quantity: integer,
});
const customsPackage = z.strictObject({
  // The provider's spelling of UniqeClientID is significant.
  UniqeClientID: text,
  Hawb: text,
  TrackingNumber: text,
  CustomerId: text,
  CustomerName: text,
  CustomerAddress: text,
  CustomerCity: text,
  CustomerZipCode: text,
  CustomerCellularNumber: text,
  CustomerPhoneNumber: text,
  CustomerEmail: text,
  CourierCode: integer,
  Value: value,
  Weight: value,
  Remarks: text,
  Pieces: integer,
  Incoterms: text,
  CurrencyCode: text,
  SupplierName: text,
  SupplierAddress1: text,
  SupplierCountry: text,
  FreightValue: value,
  FreightCurrencyCode: text,
  Individual: text,
  ContainerId: text,
  InvoiceUrl: text,
  Items: z.array(customsItem).nullish(),
});
const flight = z.strictObject({
  Mawb: text,
  FlightNumber: text,
  ImportCountryCode: text,
  PortOfLoading: text,
  ArrivalDate: text,
  ArrivalTime: text,
  AirlineCompany: text,
  AirTerminal: text,
  ExpectedHAWBQuantity: integer,
});
const manifest = z.strictObject({
  ClientID: integer,
  FlightDetails: flight.nullish(),
  Hawbs: z.array(z.strictObject({ Hawbs: text, ContainerId: text })).nullish(),
});

export type UsTracking = z.output<typeof usTracking>;
export type CainiaoForm = z.output<typeof partnerForm>;
export type CainiaoParcelChange = z.output<typeof change>;
export type CainiaoParcel = z.output<typeof parcel>;
export type CainiaoShipmentResponse = z.output<typeof created>;
export type CainiaoSortCodeResponse = z.output<typeof sorting>;
export type DsvDeliverySheet = z.output<typeof sheet>;
export type DsvWarehouseEntry = z.output<typeof warehouse>;
export type CustomsPackageBody = z.output<typeof customsPackage>;
export type CustomsManifestBody = z.output<typeof manifest>;

export function partnerOperations({ operation: op }: Transport) {
  function form(path: string, data: Record<string, string>) {
    return {
      method: "POST",
      path: "cainiao/" + path,
      body: new URLSearchParams(data),
      anonymous: true,
    } as const;
  }
  return {
    listUsShipments: op(
      "listUsShipments",
      z.strictObject({
        from_date: z.iso.datetime({ offset: true, local: true }).optional(),
        to_date: z.iso.datetime({ offset: true, local: true }).optional(),
        status: z.string().optional(),
      }),
      (query) => ({ method: "GET", path: "us/shipments", query }),
      z.looseObject({}),
    ),
    trackUsShipment: op(
      "trackUsShipment",
      z.strictObject({ trackingNo: nonBlank }),
      (query) => ({ method: "GET", path: "us/shipments/track", query }),
      usTracking,
    ),
    cainiaoParcelArrived: op(
      "cainiaoParcelArrived",
      z.strictObject({ mailNo: nonBlank }),
      (json) => ({ method: "POST", path: "cainiao/parcel-arrived-pudo", json }),
      parcel,
    ),
    cainiaoParcelChange: op(
      "cainiaoParcelChange",
      change,
      (json) => ({ method: "POST", path: "cainiao/pudo-parcel-change", json }),
      z.looseObject({ success: z.literal(true), errorCode: z.int() }),
    ),
    cainiaoCreate: op(
      "cainiaoCreate",
      partnerForm,
      (data) => form("shipments/create", data),
      created,
    ),
    cainiaoCancel: op(
      "cainiaoCancel",
      partnerForm,
      (data) => form("shipments/cancel", data),
      z.unknown(),
    ),
    cainiaoCustoms: op(
      "cainiaoCustoms",
      partnerForm,
      (data) => form("customs", data),
      z.unknown(),
    ),
    cainiaoSortCode: op(
      "cainiaoSortCode",
      z.strictObject({ logistics_interface: nonBlank }),
      (data) => form("address/get-sort-code", data),
      sorting,
    ),
    dsvDeliverySheet: op(
      "dsvDeliverySheet",
      z.strictObject({ DeliverySheets: z.array(sheet).min(1) }),
      (json) => ({
        method: "POST",
        path: "dsv/LastMile/DeliverySheet",
        json,
        format: "opaque",
      }),
      z.unknown(),
    ),
    dsvEnterWarehouse: op(
      "dsvEnterWarehouse",
      z.array(warehouse).min(1),
      (json) => ({
        method: "POST",
        path: "dsv/LastMile/EnterWarehouse",
        json,
        format: "opaque",
      }),
      z.unknown(),
    ),
    customsPackage: op(
      "customsPackage",
      customsPackage,
      (json) => ({
        method: "POST",
        path: "customs/package",
        json,
        format: "opaque",
      }),
      z.unknown(),
    ),
    customsManifest: op(
      "customsManifest",
      manifest,
      (json) => ({
        method: "POST",
        path: "customs/manifest",
        json,
        format: "opaque",
      }),
      z.unknown(),
    ),
  };
}

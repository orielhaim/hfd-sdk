import { z } from "zod";
import {
  accountNumber,
  date,
  direction,
  lookup,
  nonBlank,
  numberOrText,
  positive,
  randomCode,
  shipmentNumber,
} from "../internal/validation.js";
import { documentSchema } from "../internal/response.js";
import { pointAssignmentCodes } from "../reference/services.js";
import type { Transport } from "../transport.js";
import { detail, statusResult } from "./tracking.js";

const text = z.string().nullish();
const integer = z.int().nullish();
const id = numberOrText.nullish();
const amount = z.number().nullish();
const yesNo = z.boolean().nullish();
const item = z.strictObject({
  code: nonBlank,
  description: text,
  barcode: text,
  quantity: positive,
  itemPrice: amount,
  itemWeight: amount,
  deliveryCollect: direction.nullish(),
});
const makat = z.strictObject({
  makatID: text,
  direction: text,
  productCode: text,
  numberOfPackages: integer,
  replacementDate: text,
  numberOfReturnedPackages: integer,
});
export const stw = z.strictObject({
  orderNumber: text,
  customerNumber: text,
  phone1: text,
  phone2: text,
  phone3: text,
  phone4: text,
  phone5: text,
  phone6: text,
  serialNumber: text,
  productTypeGroup: text,
  urgency: text,
  longitude: text,
  latitude: text,
  shipLocation: text,
  uniteShipment: yesNo,
  mainShipmentId: integer,
  makatim: z.array(makat),
});

const create = z.strictObject({
  clientNumber: accountNumber,
  mesiraIsuf: direction,
  shipmentTypeCode: positive,
  stageCode: integer,
  ordererName: nonBlank,
  cargoTypeHaloch: positive,
  cargoTypeHazor: integer,
  packsHaloch: z
    .string()
    .regex(/^[1-9]\d{0,2}$/)
    .nullish(),
  packsHazor: z.int().min(0).max(999).nullish(),
  nameTo: nonBlank,
  cityCode: text,
  cityName: nonBlank,
  streetCode: text,
  streetName: nonBlank,
  houseNum: text,
  entrance: text,
  floor: text,
  apartment: text,
  telFirst: nonBlank,
  telSecond: text,
  addressRemarks: text,
  shipmentRemarks: text,
  referenceNum1: z.string().max(12).nullish(),
  referenceNum2: z.string().max(50).nullish(),
  futureDate: text,
  futureTime: text,
  pudoCodeOrigin: integer,
  pudoCodeDestination: integer,
  autoBindPudo: z.enum(pointAssignmentCodes).nullish(),
  email: text,
  productsPrice: amount,
  productPriceCurrency: text,
  shipmentWeight: amount,
  // The ERP creation example includes an inactive, zero-valued collection.
  govina: z
    .union([
      z.strictObject({
        code: positive,
        sum: z.number().positive(),
        date: text,
        remarks: text,
      }),
      z.strictObject({
        code: z.literal(0),
        sum: z.literal(0),
        date: text,
        remarks: text,
      }),
    ])
    .nullish(),
  deliveryDate: text,
  deliveryTimeSlot: text,
  subCharge: text,
  passportNum: text,
  zipCode: text,
  orderItems: z.array(item).nullish(),
  STW: stw.nullish(),
  nameOrigin: text,
  cityCodeOrigin: text,
  cityNameOrigin: text,
  streetCodeOrigin: text,
  streetNameOrigin: text,
  houseNumOrigin: text,
  entranceOrigin: text,
  floorOrigin: text,
  apartmentOrigin: text,
  telFirstOrigin: text,
});

const standardCreation = z.looseObject({
  shipmentNumber,
  randNumber: id,
  referenceNumber1: text,
  referenceNumber2: text,
  deliveryLine: id,
  deliveryArea: id,
  errorCode: id,
  errorMessage: text,
  existingShipmentNumber: id,
  sortingCode: id,
  pickUpCode: id,
  pickUpName: text,
  pickUpAddress: text,
});
const stwCreation = z.looseObject({
  ShipmentNumber: shipmentNumber,
  OrderNumber: numberOrText,
  StwNumber: z.string(),
  SfId: z.string(),
  ErrorMessage: text,
  uniteShipment: z.boolean(),
});
const createResult = z.union([standardCreation, stwCreation]);
export function isStandardCreation(
  value: CreateShipmentResponse,
): value is z.output<typeof standardCreation> {
  return standardCreation.safeParse(value).success;
}
const cancelResult = z.looseObject({
  status: z.literal("OK"),
  status_kod: id,
  status_desc: text,
  mishloah: id,
  random: id,
});
const cancelStw = z
  .strictObject({ reference_2: text, reference_A4: text })
  .refine((x) => !!(x.reference_2?.trim() || x.reference_A4?.trim()));
const update = z
  .strictObject({
    shipmentNumber: positive,
    cityName: text,
    streetName: text,
    houseNumber: integer,
    enter: text,
    floor: text,
    apartment: text,
    phone: text,
    remarks: text,
    email: text,
    shipmentLocation: text,
    pudoCode: integer,
    deliveryDate: text,
    deliveryTimeSlot: text,
    shipmentType: integer,
    isDelivered: yesNo,
    codeVerify: text,
    receiverName: text,
    locationPhoto: text,
    commentsDriver: text,
    isLeaveByDoor: yesNo,
    locationToLeave: text,
    driverCode: integer,
    numOfPackageForth: integer,
    numOfPackageBack: integer,
  })
  .refine((data) =>
    Object.entries(data).some(
      ([k, v]) => k !== "shipmentNumber" && v !== undefined,
    ),
  );
const updateResult = z.looseObject({
  success: z.literal(true),
  errorMsg: text,
});
const listCreated = z.strictObject({
  client_number: accountNumber,
  date_create: date,
});
const createdRow = z.looseObject({
  shipment_number: shipmentNumber,
  created_date: z.string(),
});
const search = z.strictObject({
  clientNumber: accountNumber,
  fromDate: nonBlank,
  toDate: text,
  statuses: z.array(z.strictObject({ statusCode: z.int() })).min(1),
});
export const reportEntry = z.strictObject({
  shipmentNumber: nonBlank,
  statusToTransfer: z.int(),
  location: text,
  statusDate: text,
  statusTime: text,
  statusDescription: text,
  userChange: integer,
  userName: text,
  eventCode: integer,
});
const report = z.strictObject({
  clientId: accountNumber,
  shipmentStatuses: z.array(reportEntry).min(1),
});

export type CreateShipmentBody = z.output<typeof create>;
export type CreateShipmentResponse = z.output<typeof createResult>;
export type StandardCreationResponse = z.output<typeof standardCreation>;
export type StwCreationResponse = z.output<typeof stwCreation>;
export type StwData = z.output<typeof stw>;
export type CancelShipmentResponse = z.output<typeof cancelResult>;
export type UpdateShipmentBody = z.output<typeof update>;
export type UpdateShipmentResponse = z.output<typeof updateResult>;
export type CreatedShipmentRow = z.output<typeof createdRow>;
export type StatusReportEntry = z.output<typeof reportEntry>;

export function shipmentOperations({ operation: op }: Transport) {
  return {
    createShipment: op(
      "createShipment",
      create,
      (json) => ({ method: "POST", path: "shipments/create", json }),
      createResult,
      (input, result) =>
        !isStandardCreation(result) ||
        !input.referenceNum2 ||
        !result.referenceNumber2 ||
        result.referenceNumber2 === input.referenceNum2,
    ),
    getShipment: op(
      "getShipment",
      z.strictObject({
        parcel_id_or_reference: lookup,
        "without-personal-details": z.boolean().optional(),
      }),
      ({ parcel_id_or_reference, ...query }) => ({
        method: "GET",
        path: "shipments/" + encodeURIComponent(parcel_id_or_reference),
        query,
      }),
      detail,
    ),
    cancelShipment: op(
      "cancelShipment",
      z.strictObject({ parcel_random_code: randomCode }),
      (input) => ({
        method: "DELETE",
        path: "shipments/" + input.parcel_random_code,
      }),
      cancelResult,
      (input, result) =>
        result.random == null ||
        result.random === "" ||
        String(result.random) === input.parcel_random_code,
    ),
    cancelStwShipment: op(
      "cancelStwShipment",
      cancelStw,
      (json) => ({ method: "POST", path: "shipments/cancel-stw", json }),
      cancelResult,
    ),
    listShipments: op(
      "listShipments",
      listCreated,
      (query) => ({ method: "GET", path: "shipments", query }),
      z.array(createdRow),
    ),
    searchStatuses: op(
      "searchStatuses",
      search,
      (json) => ({
        method: "POST",
        path: "shipments/get-statuses",
        json,
        readOnly: true,
      }),
      z.array(statusResult),
    ),
    getLabel: op(
      "getLabel",
      z.strictObject({ parcel_id_or_reference: lookup }),
      (input) => ({
        method: "GET",
        path:
          "shipments/" +
          encodeURIComponent(input.parcel_id_or_reference) +
          "/label",
        format: "application/pdf",
      }),
      documentSchema("application/pdf"),
    ),
    getProofOfDelivery: op(
      "getProofOfDelivery",
      z.strictObject({ random_code: randomCode }),
      (input) => ({
        method: "GET",
        path: "shipments/pod/" + input.random_code,
        format: "image/jpeg",
        anonymous: true,
      }),
      documentSchema("image/jpeg"),
    ),
    updateShipment: op(
      "updateShipment",
      update,
      (json) => ({ method: "PUT", path: "shipments/update", json }),
      updateResult,
    ),
    reportStatuses: op(
      "reportStatuses",
      report,
      (json) => ({
        method: "POST",
        path: "report-statuses/report",
        json,
        format: "opaque",
      }),
      z.unknown(),
    ),
  };
}

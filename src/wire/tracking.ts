import { z } from "zod";
import {
  code,
  flag,
  nonBlank,
  numberOrText,
  positive,
  shipmentNumber,
} from "../internal/validation.js";

const text = z.string().nullish();
const id = numberOrText.nullish();
const event = z.looseObject({
  status_code: code,
  status_desc: text,
  status_date: text,
  status_time: text,
  status_customer_code: id,
  status_foreign_code: id,
  status_dt: text,
  status_timezone: text,
  status_location: text,
  status_country: text,
  status_province: text,
  status_city: text,
  status_post_code: text,
});
const documentation = z.looseObject({
  tiud_code: id,
  tiud_desc: text,
  tiud_freetext: text,
  tiud_date: text,
  tiud_time: text,
});
const electronicDelivery = z.looseObject({
  e_mesira_code: id,
  e_mesira_desc: text,
  e_mesira_freetext: text,
  e_mesira_date: text,
  e_mesira_time: text,
  e_mesira_customer_code: id,
});
const message = z.looseObject({
  draft_code: id,
  draft_desc: text,
  failed: text,
  media_type: text,
  message_date: text,
  message_time: text,
  message_body: text,
});

// Personal fields and whole arrays can be absent, especially on a redacted read.
export const detail = z.looseObject({
  ship_no: z.union([
    positive,
    nonBlank.refine((id) => !/^0+$/.test(id.trim())),
  ]),
  master_customer_id: id,
  customer_id: id,
  external_customer_no: id,
  ref2_with_prefix: text,
  shgiya_yn: flag,
  message: text,
  receiver1: text,
  receiver2: text,
  shipment_direction: text,
  ref1: text,
  ref2: text,
  random_id: id,
  pudo_origin_code: id,
  pudo_origin_desc: text,
  pudo_destination_code: id,
  pudo_destination_desc: text,
  source: z.looseObject({ _code: id, __text: text }).nullish(),
  ship_delivered_yn: flag,
  ship_delivered_back_yn: flag,
  consignee_phone: text,
  driver_id: id,
  driver_name: text,
  ship_canceled_yn: flag,
  unusual_city_yn: flag,
  pudo_destination_remarks: text,
  pudo_destination_address: text,
  destination_city: text,
  destination_street: text,
  destination_home: id,
  locker_code: text,
  driver_phone: text,
  due_date: text,
  // HFD spells this field 'shipmnet_type' in its production responses.
  shipmnet_type: id,
  shipment_type_name: text,
  deliveryLine: id,
  deliveryArea: id,
  set_miyun: id,
  consignee_name: text,
  kod_sibat_sgira: id,
  ref_multy: z.array(z.looseObject({ ref: z.string() })).nullish(),
  status: z.array(event).nullish(),
  e_mesira: z.array(electronicDelivery).nullish(),
  documentation: z.array(documentation).nullish(),
  electronic_message: z.array(message).nullish(),
});
export const statusResult = z.looseObject({
  shipmentNumber,
  statusCode: code,
  dateStatus: z.union([z.string(), z.number()]),
  referenceNumber1: text,
  referenceNumber2: text,
});

export const pushMessage = z.looseObject({
  shipmentId: shipmentNumber,
  mainCustomerId: shipmentNumber,
  customerId: shipmentNumber,
  reference1: text,
  reference2: text,
  Reference1: text,
  Reference2: text,
  randomNum: id,
  recipientName: text,
  consigneePhone: text,
  driverId: id,
  driverName: text,
  driverPhone: text,
  pudoDestinationCode: id,
  pudoDestinationDesc: text,
  pudoDestinationAddress: text,
  pudoDestinationRemarks: text,
  lockerCode: text,
  setMiyun: id,
  IsShipDelivered: flag,
  IsShipCanceled: flag,
  dueDate: text,
  statusCode: code,
  statusDesc: text,
  statusDate: z.string().min(1),
});

export type ShipmentDetailResponse = z.output<typeof detail>;
export type TrackingEventResponse = z.output<typeof event>;
export type StatusSearchRow = z.output<typeof statusResult>;
export type TrackingPushPayload = z.output<typeof pushMessage>;

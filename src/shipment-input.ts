import { z } from "zod";
import {
  date,
  nonBlank,
  numericId,
  parseInput,
  positive,
} from "./internal/validation.js";
import { directions, services } from "./reference/services.js";
import { stw, type CreateShipmentBody } from "./wire/shipments.js";

const packageCount = positive.max(999);
const optionalText = (max: number) => z.string().max(max).optional();
const address = z.strictObject({
  city: nonBlank.max(30),
  cityCode: optionalText(10),
  street: nonBlank.max(30),
  streetCode: optionalText(10),
  houseNumber: optionalText(5),
  entrance: optionalText(1),
  floor: optionalText(2),
  apartment: optionalText(4),
});
const recipient = z.strictObject({
  name: nonBlank.max(20),
  phone: nonBlank.max(20),
  alternatePhone: optionalText(20),
  email: z.email().max(100).optional(),
  address: address.extend({
    remarks: optionalText(70),
    postalCode: z.string().optional(),
  }),
});
const origin = z.strictObject({
  name: nonBlank.optional(),
  phone: nonBlank.optional(),
  address: address.partial().optional(),
});
const item = z.strictObject({
  code: nonBlank,
  quantity: positive,
  description: z.string().optional(),
  barcode: z.string().optional(),
  price: z.number().nonnegative().optional(),
  weight: z.number().nonnegative().optional(),
  direction: z.enum(["delivery", "return"]).optional(),
});
const payment = z.strictObject({
  amount: z.number().positive(),
  date: nonBlank.optional(),
  remarks: z.string().optional(),
});
const common = z.strictObject({
  ordererName: nonBlank.max(10),
  recipient,
  origin: origin.optional(),
  stageCode: z.int().min(0).max(99_999).optional(),
  reference1: nonBlank.max(12).optional(),
  reference2: nonBlank.max(50).optional(),
  remarks: optionalText(80),
  pickupDate: date.optional(),
  pickupTime: z.iso.time({ precision: -1 }).optional(),
  deliveryDate: nonBlank.optional(),
  deliveryTimeSlot: nonBlank.optional(),
  productValue: z.number().nonnegative().optional(),
  currency: nonBlank.optional(),
  weightGrams: z.number().positive().optional(),
  subCharge: z.string().optional(),
  passportNumber: z.string().optional(),
  items: z.array(item).optional(),
  stw: stw.optional(),
});
const outbound = { packages: packageCount.optional() };
const inbound = { returnPackages: packageCount };
const creation = z.discriminatedUnion("service", [
  common.extend({ service: z.literal("delivery"), ...outbound }),
  common.extend({ service: z.literal("return"), ...inbound }),
  common.extend({
    service: z.literal("pickupReturn"),
    ...inbound,
    originPointId: numericId.optional(),
  }),
  common.extend({ service: z.literal("exchange"), ...outbound, ...inbound }),
  common.extend({ service: z.literal("cashOnDelivery"), ...outbound, payment }),
  common.extend({
    service: z.literal("checkOnDelivery"),
    ...outbound,
    payment,
  }),
  common.extend({
    service: z.literal("pickupPoint"),
    ...outbound,
    point: z.union([numericId, z.enum(["auto", "L", "S"])]),
  }),
]);

export type ShipmentAddress = z.input<typeof recipient>["address"];
export type ShipmentRecipient = z.input<typeof recipient>;
export type ShipmentOrigin = z.input<typeof origin>;
export type ShipmentItem = z.input<typeof item>;
export type PaymentCollection = z.input<typeof payment>;
export type CreateShipment = z.input<typeof creation>;

/** Build an HFD wire request without sending it. Useful for inspection in a secure environment. */
export function buildShipment(
  input: CreateShipment,
  clientNumber: number,
): CreateShipmentBody {
  const request = parseInput(creation, input, "createShipment");
  const service = services[request.service];
  const { recipient, origin } = request;
  const address = recipient.address;
  const point = request.service === "pickupPoint" ? request.point : undefined;
  const body: CreateShipmentBody = {
    clientNumber,
    mesiraIsuf: directions[service.direction],
    shipmentTypeCode: service.shipmentType,
    cargoTypeHaloch: service.cargoType,
    cargoTypeHazor:
      "returnCargoType" in service ? service.returnCargoType : undefined,
    packsHaloch:
      "packages" in request && request.packages !== undefined
        ? String(request.packages)
        : undefined,
    packsHazor:
      "returnPackages" in request ? request.returnPackages : undefined,
    ordererName: request.ordererName,
    stageCode: request.stageCode,
    nameTo: recipient.name,
    telFirst: recipient.phone,
    telSecond: recipient.alternatePhone,
    email: recipient.email,
    cityName: address.city,
    cityCode: address.cityCode,
    streetName: address.street,
    streetCode: address.streetCode,
    houseNum: address.houseNumber,
    entrance: address.entrance,
    floor: address.floor,
    apartment: address.apartment,
    addressRemarks: address.remarks,
    zipCode: address.postalCode,
    referenceNum1: request.reference1,
    referenceNum2: request.reference2,
    shipmentRemarks: request.remarks,
    futureDate: request.pickupDate?.split("-").reverse().join("/"),
    futureTime: request.pickupTime,
    deliveryDate: request.deliveryDate,
    deliveryTimeSlot: request.deliveryTimeSlot,
    productsPrice: request.productValue,
    productPriceCurrency: request.currency,
    shipmentWeight: request.weightGrams,
    subCharge: request.subCharge,
    passportNum: request.passportNumber,
    pudoCodeOrigin:
      request.service === "pickupReturn" ? request.originPointId : undefined,
    pudoCodeDestination: typeof point === "number" ? point : undefined,
    autoBindPudo:
      typeof point === "string" ? (point === "auto" ? "Y" : point) : undefined,
    govina:
      "payment" in request && "payment" in service
        ? {
            code: service.payment,
            sum: request.payment.amount,
            date: request.payment.date,
            remarks: request.payment.remarks,
          }
        : undefined,
    orderItems: request.items?.map((item) => ({
      code: item.code,
      quantity: item.quantity,
      description: item.description,
      barcode: item.barcode,
      itemWeight: item.weight,
      itemPrice: item.price,
      deliveryCollect: item.direction && directions[item.direction],
    })),
    nameOrigin: origin?.name,
    telFirstOrigin: origin?.phone,
    cityCodeOrigin: origin?.address?.cityCode,
    cityNameOrigin: origin?.address?.city,
    streetCodeOrigin: origin?.address?.streetCode,
    streetNameOrigin: origin?.address?.street,
    houseNumOrigin: origin?.address?.houseNumber,
    entranceOrigin: origin?.address?.entrance,
    floorOrigin: origin?.address?.floor,
    apartmentOrigin: origin?.address?.apartment,
    STW: request.stw,
  };
  return body;
}

const changes = z.strictObject({
  city: nonBlank.max(30).optional(),
  street: nonBlank.max(30).optional(),
  houseNumber: z.int().nonnegative().optional(),
  entrance: optionalText(1),
  floor: optionalText(2),
  apartment: optionalText(4),
  phone: nonBlank.max(20).optional(),
  remarks: z.string().optional(),
  email: z.email().max(100).optional(),
  shipmentLocation: z.string().optional(),
  pointId: numericId.optional(),
  deliveryDate: z.string().optional(),
  deliveryTimeSlot: z.string().optional(),
  shipmentType: positive.optional(),
  delivered: z.boolean().optional(),
  verificationCode: z.string().optional(),
  receiverName: z.string().optional(),
  locationPhoto: z.string().optional(),
  driverComments: z.string().optional(),
  leaveByDoor: z.boolean().optional(),
  leaveLocation: z.string().optional(),
  driverCode: z.int().optional(),
  packages: packageCount.optional(),
  returnPackages: packageCount.optional(),
});
export type ShipmentChanges = z.input<typeof changes>;

export function buildUpdate(id: string | number, input: ShipmentChanges) {
  const shipmentNumber = parseInput(numericId, id, "updateShipment");
  const data = parseInput(changes, input, "updateShipment");
  return {
    shipmentNumber,
    cityName: data.city,
    streetName: data.street,
    houseNumber: data.houseNumber,
    enter: data.entrance,
    floor: data.floor,
    apartment: data.apartment,
    phone: data.phone,
    remarks: data.remarks,
    email: data.email,
    shipmentLocation: data.shipmentLocation,
    pudoCode: data.pointId,
    deliveryDate: data.deliveryDate,
    deliveryTimeSlot: data.deliveryTimeSlot,
    shipmentType: data.shipmentType,
    isDelivered: data.delivered,
    codeVerify: data.verificationCode,
    receiverName: data.receiverName,
    locationPhoto: data.locationPhoto,
    commentsDriver: data.driverComments,
    isLeaveByDoor: data.leaveByDoor,
    locationToLeave: data.leaveLocation,
    driverCode: data.driverCode,
    numOfPackageForth: data.packages,
    numOfPackageBack: data.returnPackages,
  };
}

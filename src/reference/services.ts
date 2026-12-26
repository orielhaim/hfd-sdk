/** Codes in the shipment types table. Availability and pricing are account specific. */
export const shipmentTypes = Object.freeze({
  door: 35,
  combined: 37,
  pickupPoint: 50,
} as const);
export const cargoTypes = Object.freeze({
  door: 10,
  pickupPoint: 11,
  paymentCollection: 100,
} as const);
export const paymentMethods = Object.freeze({ cash: 1, check: 11 } as const);
export const directions = Object.freeze({
  delivery: "מסירה",
  return: "איסוף",
} as const);
export const pointAssignmentCodes = Object.freeze([
  "N",
  "Y",
  "L",
  "S",
] as const);

export type ShipmentTypeCode =
  (typeof shipmentTypes)[keyof typeof shipmentTypes];
export type CargoTypeCode = (typeof cargoTypes)[keyof typeof cargoTypes];
export type PaymentMethod = keyof typeof paymentMethods;
export type PaymentCode = (typeof paymentMethods)[PaymentMethod];
export type ShipmentDirection = keyof typeof directions;
export type PointAssignmentCode = (typeof pointAssignmentCodes)[number];

/** The seven combinations in HFD's shipment type table. The names are SDK conveniences. */
export const services = Object.freeze({
  delivery: Object.freeze({
    direction: "delivery",
    shipmentType: shipmentTypes.door,
    cargoType: cargoTypes.door,
  } as const),
  return: Object.freeze({
    direction: "return",
    shipmentType: shipmentTypes.door,
    cargoType: cargoTypes.door,
  } as const),
  pickupReturn: Object.freeze({
    direction: "return",
    shipmentType: shipmentTypes.pickupPoint,
    cargoType: cargoTypes.pickupPoint,
  } as const),
  exchange: Object.freeze({
    direction: "delivery",
    shipmentType: shipmentTypes.combined,
    cargoType: cargoTypes.door,
    returnCargoType: cargoTypes.door,
  } as const),
  cashOnDelivery: Object.freeze({
    direction: "delivery",
    shipmentType: shipmentTypes.combined,
    cargoType: cargoTypes.door,
    returnCargoType: cargoTypes.paymentCollection,
    payment: paymentMethods.cash,
  } as const),
  checkOnDelivery: Object.freeze({
    direction: "delivery",
    shipmentType: shipmentTypes.combined,
    cargoType: cargoTypes.door,
    returnCargoType: cargoTypes.paymentCollection,
    payment: paymentMethods.check,
  } as const),
  pickupPoint: Object.freeze({
    direction: "delivery",
    shipmentType: shipmentTypes.pickupPoint,
    cargoType: cargoTypes.pickupPoint,
  } as const),
});
export type ShipmentService = keyof typeof services;

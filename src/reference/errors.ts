/** Meanings from the ERP create error table. Zero is also used on successful responses. */
export const creationErrors = Object.freeze({
  0: "Unspecified error when creation failed",
  100: "Invalid city",
  200: "Invalid street",
  300: "Invalid destination pickup point",
  400: "Invalid origin pickup point",
  500: "First reference already registered",
  600: "Second reference already registered",
  700: "Invalid shipment direction",
  800: "Missing consignee name",
  900: "No pickup point found for this address",
  1000: "Duplicate request in progress",
  1200: "Outbound package count exceeds the permitted limit",
  1300: "Return package count exceeds the permitted limit",
  1500: "Customer account inactive",
  1600: "No price configured for this address",
  1700: "No price configured for this shipment or cargo type",
  1800: "Invalid address",
} as const);

export type CreationErrorCode = keyof typeof creationErrors;

/** Cancellation codes have their own namespace, separate from tracking events. */
export const cancellationErrors = Object.freeze({
  104: "The shipment is at a stage that prevents cancellation",
} as const);

export type CancellationErrorCode = keyof typeof cancellationErrors;

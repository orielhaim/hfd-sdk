import type { Transport } from "../transport.js";
import { shipmentOperations } from "./shipments.js";
import { locationOperations } from "./locations.js";
import { fileOperations } from "./files.js";
import { partnerOperations } from "./partners.js";

export function rawOperations(transport: Transport) {
  return Object.freeze({
    ...shipmentOperations(transport),
    ...locationOperations(transport),
    ...fileOperations(transport),
    ...partnerOperations(transport),
  });
}

export type HfdOperations = ReturnType<typeof rawOperations>;
export type OperationName = keyof HfdOperations;
export type OperationInput<K extends OperationName> = Parameters<
  HfdOperations[K]
>[0];
export type OperationResult<K extends OperationName> = Awaited<
  ReturnType<HfdOperations[K]>
>;

import { z } from "zod";
import { HfdError } from "./errors.js";
import {
  assignedId,
  date,
  nonBlank,
  parseInput,
  pathSegment,
  shipmentNumber,
} from "./internal/validation.js";
import {
  buildShipment,
  buildUpdate,
  type CreateShipment,
  type ShipmentChanges,
} from "./shipment-input.js";
import type { Shipment, TrackingApi } from "./tracking.js";
import type { RequestOptions } from "./transport.js";
import type { HfdOperations } from "./wire/index.js";
import {
  isStandardCreation,
  type CancelShipmentResponse,
  type CreateShipmentResponse,
  type CreatedShipmentRow,
  type StandardCreationResponse,
  type StwCreationResponse,
} from "./wire/shipments.js";

interface CreationIdentifiers {
  shipmentNumber: string;
  /** Distinct from shipmentNumber. Required for cancellation and proof images. */
  randomCode: string | undefined;
  reference1: string | undefined;
  reference2: string | undefined;
  pickupPointId: string | undefined;
}
export type CreatedShipment = CreationIdentifiers &
  (
    | { kind: "standard"; raw: StandardCreationResponse }
    | { kind: "stw"; randomCode: undefined; raw: StwCreationResponse }
  );
export interface ShipmentListItem {
  shipmentNumber: string;
  createdDate: string;
  raw: CreatedShipmentRow;
}
export interface CancelledShipment {
  status: "OK";
  shipmentNumber: string | undefined;
  randomCode: string | undefined;
  raw: CancelShipmentResponse;
}

const ref = nonBlank.max(50);
const reconcileInput = z.union([
  z.strictObject({ reference2: ref, shipmentNumber }),
  z.strictObject({ reference2: ref, prefixedReference: pathSegment }),
  z.strictObject({
    reference2: ref,
    createdOn: date,
    statusCode: z.int().optional(),
  }),
]);
export type ReconcileCreation = z.input<typeof reconcileInput>;
export type Reconciliation =
  | { kind: "matched"; shipment: Shipment }
  | {
      kind: "unresolved";
      reason: "not-found" | "ambiguous" | "identity-mismatch";
    };

/** Evidence only. No path through this function submits a mutation. */
async function reconcile(
  tracking: TrackingApi,
  clientNumber: number,
  input: ReconcileCreation,
  options?: RequestOptions,
): Promise<Reconciliation> {
  const search = parseInput(reconcileInput, input, "reconcileCreation");
  let candidate: string | undefined;
  if ("createdOn" in search) {
    const events = await tracking.search(
      {
        fromDate: search.createdOn,
        toDate: search.createdOn,
        statuses: [search.statusCode ?? 5],
      },
      options,
    );
    const matches = new Set(
      events
        .filter((event) => event.reference2 === search.reference2)
        .map((event) => event.shipmentNumber),
    );
    if (matches.size > 1) return { kind: "unresolved", reason: "ambiguous" };
    candidate = matches.values().next().value;
  } else if ("shipmentNumber" in search)
    candidate = String(search.shipmentNumber);
  else candidate = search.prefixedReference;
  if (!candidate) return { kind: "unresolved", reason: "not-found" };
  let shipment: Shipment;
  try {
    shipment = await tracking.get(candidate, options);
  } catch (error) {
    if (error instanceof HfdError && error.kind === "not-found")
      return { kind: "unresolved", reason: "not-found" };
    throw error;
  }
  const mismatch =
    "prefixedReference" in search
      ? !!shipment.prefixedReference &&
        shipment.prefixedReference !== search.prefixedReference
      : candidate !== shipment.shipmentNumber;
  if (
    mismatch ||
    shipment.clientNumber !== String(clientNumber) ||
    shipment.reference2 !== search.reference2
  ) {
    return { kind: "unresolved", reason: "identity-mismatch" };
  }
  return { kind: "matched", shipment };
}

function created(raw: CreateShipmentResponse): CreatedShipment {
  if (isStandardCreation(raw))
    return {
      kind: "standard",
      shipmentNumber: String(raw.shipmentNumber),
      randomCode: assignedId(raw.randNumber),
      reference1: raw.referenceNumber1 ?? undefined,
      reference2: raw.referenceNumber2 ?? undefined,
      pickupPointId: assignedId(raw.pickUpCode),
      raw,
    };
  return {
    kind: "stw",
    shipmentNumber: String(raw.ShipmentNumber),
    randomCode: undefined,
    reference1: undefined,
    reference2: undefined,
    pickupPointId: undefined,
    raw,
  };
}

function cancelled(raw: CancelShipmentResponse): CancelledShipment {
  return {
    status: raw.status,
    shipmentNumber: assignedId(raw.mishloah),
    randomCode: assignedId(raw.random),
    raw,
  };
}

export interface StwCancellation {
  reference2?: string;
  referenceA4?: string;
}

export function shipmentApi(
  raw: HfdOperations,
  clientNumber: number,
  tracking: TrackingApi,
) {
  return {
    /** Map a documented service to HFD's wire fields. Never retried. */
    async create(
      input: CreateShipment,
      options?: RequestOptions,
    ): Promise<CreatedShipment> {
      return created(
        await raw.createShipment(buildShipment(input, clientNumber), options),
      );
    },
    /** Retrieve by shipment number or the exact HFD-enabled prefixed reference. */
    get: tracking.get,
    async listCreated(
      createdOn: string,
      options?: RequestOptions,
    ): Promise<ShipmentListItem[]> {
      const rows = await raw.listShipments(
        { client_number: clientNumber, date_create: createdOn },
        options,
      );
      return rows.map((row) => ({
        shipmentNumber: String(row.shipment_number),
        createdDate: row.created_date,
        raw: row,
      }));
    },
    /** Confirm the candidate's account, shipment identity and second reference. */
    reconcileCreation: (input: ReconcileCreation, options?: RequestOptions) =>
      reconcile(tracking, clientNumber, input, options),
    async update(
      shipmentNumber: string | number,
      changes: ShipmentChanges,
      options?: RequestOptions,
    ) {
      return raw.updateShipment(buildUpdate(shipmentNumber, changes), options);
    },
    /** Cancel before pickup using the parcel random code, not the tracking number. */
    async cancel(
      randomCode: string,
      options?: RequestOptions,
    ): Promise<CancelledShipment> {
      return cancelled(
        await raw.cancelShipment({ parcel_random_code: randomCode }, options),
      );
    },
    async cancelStw(
      input: StwCancellation,
      options?: RequestOptions,
    ): Promise<CancelledShipment> {
      return cancelled(
        await raw.cancelStwShipment(
          { reference_2: input.reference2, reference_A4: input.referenceA4 },
          options,
        ),
      );
    },
  };
}
export type ShipmentsApi = ReturnType<typeof shipmentApi>;

import { z } from "zod";
import {
  asText,
  assignedId,
  date,
  fromFlag,
  parseInput,
} from "./internal/validation.js";
import {
  directions,
  statuses,
  type InterpretedStatus,
  type ShipmentDirection,
  type StatusCatalog,
} from "./reference/index.js";
import {
  pushMessage,
  type ShipmentDetailResponse,
  type TrackingEventResponse,
  type TrackingPushPayload,
  type StatusSearchRow,
} from "./wire/tracking.js";
import type { HfdOperations } from "./wire/index.js";
import type { RequestOptions } from "./transport.js";
import { reportEntry } from "./wire/shipments.js";

const report = reportEntry
  .omit({ statusToTransfer: true })
  .extend({ statusCode: z.int() });
export type StatusReport = z.input<typeof report>;

export type ShipmentLookup = string | number;
export interface TrackingOptions extends RequestOptions {
  /** Defaults to true. A provider may still return personal data. */
  withoutPersonalDetails?: boolean;
}
export interface TrackingTimestamp {
  /** Only an offset-bearing timestamp identifies an instant unambiguously. */
  readonly kind: "instant" | "local" | "date";
  readonly iso: string;
}

const isoLocal = z.iso.datetime({ local: true, offset: true });
function timestamp(
  dateTime?: string | null,
  day?: string | null,
  time?: string | null,
  zone?: string | null,
): TrackingTimestamp | undefined {
  let iso = dateTime?.trim();
  if (!iso) {
    const calendarDay = day
      ?.trim()
      .replace(/^(\d{2})\/(\d{2})\/(\d{4})$/, "$3-$2-$1");
    if (!calendarDay || !date.safeParse(calendarDay).success) return;
    if (!time?.trim()) return { kind: "date", iso: calendarDay };
    iso = calendarDay + "T" + time.trim();
  }
  if (date.safeParse(iso).success) return { kind: "date", iso };
  if (!isoLocal.safeParse(iso).success) return;
  if (/(?:Z|[+-]\d{2}:\d{2})$/.test(iso)) return { kind: "instant", iso };
  const offset = zone
    ?.trim()
    .match(/^(?:GMT|UTC)?([+-])(\d{1,2})(?::?(\d{2}))?$/i);
  if (offset) {
    const [, sign, hours, minutes = "00"] = offset;
    const withOffset = iso + sign + hours?.padStart(2, "0") + ":" + minutes;
    if (isoLocal.safeParse(withOffset).success)
      return { kind: "instant", iso: withOffset };
  }
  return { kind: "local", iso };
}

export interface TrackingEvent {
  status: InterpretedStatus;
  description: string | undefined;
  timestamp: TrackingTimestamp | undefined;
  location: string | undefined;
  city: string | undefined;
  country: string | undefined;
  raw: TrackingEventResponse;
}

export interface Shipment {
  shipmentNumber: string;
  randomCode: string | undefined;
  clientNumber: string | undefined;
  mainClientNumber: string | undefined;
  direction: ShipmentDirection | undefined;
  shipmentType: string | undefined;
  shipmentTypeName: string | undefined;
  reference1: string | undefined;
  reference2: string | undefined;
  prefixedReference: string | undefined;
  delivered: boolean | undefined;
  deliveredBack: boolean | undefined;
  cancelled: boolean | undefined;
  dueDate: string | undefined;
  originPointId: string | undefined;
  destinationPointId: string | undefined;
  /** Provider order, including repeated, undated and unrecognized events. */
  history: TrackingEvent[];
  raw: ShipmentDetailResponse;
}

function shipment(
  raw: ShipmentDetailResponse,
  catalog: StatusCatalog,
): Shipment {
  const direction = raw.shipment_direction?.trim();
  return {
    shipmentNumber: String(raw.ship_no),
    randomCode: assignedId(raw.random_id),
    clientNumber: asText(raw.customer_id),
    mainClientNumber: asText(raw.master_customer_id),
    direction:
      direction === directions.delivery
        ? "delivery"
        : direction === directions.return
          ? "return"
          : undefined,
    shipmentType: asText(raw.shipmnet_type),
    shipmentTypeName: raw.shipment_type_name ?? undefined,
    reference1: raw.ref1 ?? undefined,
    reference2: raw.ref2 ?? undefined,
    prefixedReference: raw.ref2_with_prefix ?? undefined,
    delivered: fromFlag(raw.ship_delivered_yn),
    deliveredBack: fromFlag(raw.ship_delivered_back_yn),
    cancelled: fromFlag(raw.ship_canceled_yn),
    dueDate: raw.due_date ?? undefined,
    originPointId: assignedId(raw.pudo_origin_code),
    destinationPointId: assignedId(raw.pudo_destination_code),
    history: (raw.status ?? []).map((event) => ({
      status: catalog.interpret(event.status_code),
      description: event.status_desc ?? undefined,
      timestamp: timestamp(
        event.status_dt,
        event.status_date,
        event.status_time,
        event.status_timezone,
      ),
      location: event.status_location ?? undefined,
      city: event.status_city ?? undefined,
      country: event.status_country ?? undefined,
      raw: event,
    })),
    raw,
  };
}

export interface TrackingPush {
  shipmentNumber: string;
  clientNumber: string;
  mainClientNumber: string;
  randomCode: string | undefined;
  reference1: string | undefined;
  reference2: string | undefined;
  status: InterpretedStatus;
  description: string | undefined;
  timestamp: TrackingTimestamp | undefined;
  delivered: boolean | undefined;
  cancelled: boolean | undefined;
  dueDate: string | undefined;
  raw: TrackingPushPayload;
}

/** Validate a parsed PUSH object. This does not authenticate its sender. */
export function parseTrackingPush(
  input: unknown,
  catalog: StatusCatalog = statuses,
): TrackingPush {
  const raw = parseInput(pushMessage, input, "parseTrackingPush");
  return {
    shipmentNumber: String(raw.shipmentId),
    clientNumber: String(raw.customerId),
    mainClientNumber: String(raw.mainCustomerId),
    randomCode: assignedId(raw.randomNum),
    reference1: raw.reference1 ?? raw.Reference1 ?? undefined,
    reference2: raw.reference2 ?? raw.Reference2 ?? undefined,
    status: catalog.interpret(raw.statusCode),
    description: raw.statusDesc ?? undefined,
    timestamp: timestamp(raw.statusDate),
    delivered: fromFlag(raw.IsShipDelivered),
    cancelled: fromFlag(raw.IsShipCanceled),
    dueDate: raw.dueDate ?? undefined,
    raw,
  };
}

export interface StatusFilters {
  fromDate: string;
  toDate?: string | undefined;
  statuses: readonly number[];
}
export interface ShipmentStatusRow {
  shipmentNumber: string;
  status: InterpretedStatus;
  /** HFD may return text or a numeric timestamp. The SDK does not infer a unit. */
  date: string | number;
  reference1: string | null | undefined;
  reference2: string | null | undefined;
  raw: StatusSearchRow;
}

const filters = z
  .strictObject({
    fromDate: date,
    toDate: date.optional(),
    statuses: z.array(z.int()).min(1),
  })
  .refine((data) => !data.toDate || data.toDate >= data.fromDate, {
    path: ["toDate"],
  });

export function trackingApi(
  raw: HfdOperations,
  clientNumber: number,
  catalog: StatusCatalog,
) {
  async function get(
    id: ShipmentLookup,
    options: TrackingOptions = {},
  ): Promise<Shipment> {
    return shipment(
      await raw.getShipment(
        {
          parcel_id_or_reference: id,
          "without-personal-details": options.withoutPersonalDetails ?? true,
        },
        options,
      ),
      catalog,
    );
  }
  async function search(
    input: StatusFilters,
    options?: RequestOptions,
  ): Promise<ShipmentStatusRow[]> {
    const query = parseInput(filters, input, "searchStatuses");
    const rows = await raw.searchStatuses(
      {
        clientNumber,
        fromDate: query.fromDate,
        toDate: query.toDate,
        statuses: query.statuses.map((statusCode) => ({ statusCode })),
      },
      options,
    );
    return rows.map((row) => ({
      shipmentNumber: String(row.shipmentNumber),
      status: catalog.interpret(row.statusCode),
      date: row.dateStatus,
      reference1: row.referenceNumber1,
      reference2: row.referenceNumber2,
      raw: row,
    }));
  }
  return {
    /** Retrieve shipment detail and the full provider history. */
    get,
    /** Search shipment events by date and HFD status codes. */
    search,
    /** Parse untrusted JSON, then verify the identity using get(). */
    parsePush: (input: unknown) => parseTrackingPush(input, catalog),
    /** Submit a batch of status reports. Requires an enabled account. */
    async report(entries: readonly StatusReport[], options?: RequestOptions) {
      const reports = parseInput(
        z.array(report).min(1),
        entries,
        "reportStatuses",
      );
      return raw.reportStatuses(
        {
          clientId: clientNumber,
          shipmentStatuses: reports.map(({ statusCode, ...entry }) => ({
            ...entry,
            statusToTransfer: statusCode,
          })),
        },
        options,
      );
    },
  };
}

export type TrackingApi = ReturnType<typeof trackingApi>;

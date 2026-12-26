import { z } from "zod";
import { nonBlank, parseInput } from "./internal/validation.js";
import type { RequestOptions } from "./transport.js";
import type { HfdOperations } from "./wire/index.js";

const text = z.string().optional();
const amount = z.number().optional();
const integer = z.int().optional();
const packageInput = z.strictObject({
  uniqueClientId: text,
  hawb: text,
  trackingNumber: text,
  customer: z
    .strictObject({
      id: text,
      name: text,
      address: text,
      city: text,
      postalCode: text,
      mobile: text,
      phone: text,
      email: text,
    })
    .optional(),
  courierCode: integer,
  value: amount,
  weight: amount,
  remarks: text,
  pieces: integer,
  incoterms: text,
  currencyCode: text,
  supplier: z
    .strictObject({ name: text, address: text, country: text })
    .optional(),
  freightValue: amount,
  freightCurrencyCode: text,
  individual: text,
  containerId: text,
  invoiceUrl: text,
  items: z
    .array(
      z.strictObject({
        sku: text,
        description: text,
        value: amount,
        weight: amount,
        quantity: integer,
      }),
    )
    .optional(),
});
const manifestInput = z.strictObject({
  clientId: integer,
  flight: z
    .strictObject({
      mawb: text,
      flightNumber: text,
      importCountryCode: text,
      portOfLoading: text,
      arrivalDate: text,
      arrivalTime: text,
      airlineCompany: text,
      airTerminal: text,
      expectedHawbQuantity: integer,
    })
    .optional(),
  waybills: z
    .array(z.strictObject({ hawb: text, containerId: text }))
    .optional(),
});
export type CustomsPackage = z.input<typeof packageInput>;
export type CustomsManifest = z.input<typeof manifestInput>;

const acknowledgement = z.looseObject({
  Success: z.literal(true),
  UniqeClientID: text,
  FlightNumber: text,
});
export interface CustomsAcknowledgement {
  /** Undefined when HFD returned no recognized success envelope. */
  success: true | undefined;
  uniqueClientId: string | undefined;
  flightNumber: string | undefined;
  raw: unknown;
}
function customsResult(raw: unknown): CustomsAcknowledgement {
  const response = acknowledgement.safeParse(raw);
  const data = response.success ? response.data : undefined;
  return {
    success: data?.Success,
    uniqueClientId: data?.UniqeClientID,
    flightNumber: data?.FlightNumber,
    raw,
  };
}

export function customsApi(raw: HfdOperations) {
  return {
    async submitPackage(input: CustomsPackage, options?: RequestOptions) {
      const data = parseInput(packageInput, input, "customsPackage");
      const { customer, supplier } = data;
      return customsResult(
        await raw.customsPackage(
          {
            UniqeClientID: data.uniqueClientId,
            Hawb: data.hawb,
            TrackingNumber: data.trackingNumber,
            CustomerId: customer?.id,
            CustomerName: customer?.name,
            CustomerAddress: customer?.address,
            CustomerCity: customer?.city,
            CustomerZipCode: customer?.postalCode,
            CustomerCellularNumber: customer?.mobile,
            CustomerPhoneNumber: customer?.phone,
            CustomerEmail: customer?.email,
            CourierCode: data.courierCode,
            Value: data.value,
            Weight: data.weight,
            Remarks: data.remarks,
            Pieces: data.pieces,
            Incoterms: data.incoterms,
            CurrencyCode: data.currencyCode,
            SupplierName: supplier?.name,
            SupplierAddress1: supplier?.address,
            SupplierCountry: supplier?.country,
            FreightValue: data.freightValue,
            FreightCurrencyCode: data.freightCurrencyCode,
            Individual: data.individual,
            ContainerId: data.containerId,
            InvoiceUrl: data.invoiceUrl,
            Items: data.items?.map((item) => ({
              SKU: item.sku,
              Description: item.description,
              Value: item.value,
              Weight: item.weight,
              Quantity: item.quantity,
            })),
          },
          options,
        ),
      );
    },
    async submitManifest(input: CustomsManifest, options?: RequestOptions) {
      const data = parseInput(manifestInput, input, "customsManifest");
      const { flight } = data;
      return customsResult(
        await raw.customsManifest(
          {
            ClientID: data.clientId,
            FlightDetails: flight && {
              Mawb: flight.mawb,
              FlightNumber: flight.flightNumber,
              ImportCountryCode: flight.importCountryCode,
              PortOfLoading: flight.portOfLoading,
              ArrivalDate: flight.arrivalDate,
              ArrivalTime: flight.arrivalTime,
              AirlineCompany: flight.airlineCompany,
              AirTerminal: flight.airTerminal,
              ExpectedHAWBQuantity: flight.expectedHawbQuantity,
            },
            Hawbs: data.waybills?.map((entry) => ({
              Hawbs: entry.hawb,
              ContainerId: entry.containerId,
            })),
          },
          options,
        ),
      );
    },
  };
}

const waybill = z.strictObject({ hawb: nonBlank, openDate: nonBlank });
const deliverySheet = z.strictObject({
  sheetNumber: z.int(),
  sackNumber: text,
  destrCode: z.int(),
  waybills: z.array(waybill),
});
const warehouseEntry = waybill.extend({
  statusCode: z.int(),
  eventTime: nonBlank,
});
const approvals = z.looseObject({
  DeliverySheets: z.array(
    z.looseObject({ DeliverySheetNo: z.int(), approval: z.boolean() }),
  ),
});
export type DeliverySheet = z.input<typeof deliverySheet>;
export type WarehouseEntry = z.input<typeof warehouseEntry>;
export interface DeliverySheetResult {
  /** A batch may contain mixed decisions. An absent list does not mean approval. */
  approvals: { sheetNumber: number; approved: boolean }[] | undefined;
  raw: unknown;
}

export function dsvApi(raw: HfdOperations) {
  return {
    async deliverySheets(
      sheets: readonly DeliverySheet[],
      options?: RequestOptions,
    ): Promise<DeliverySheetResult> {
      const entries = parseInput(
        z.array(deliverySheet).min(1),
        sheets,
        "dsvDeliverySheet",
      );
      const response = await raw.dsvDeliverySheet(
        {
          DeliverySheets: entries.map((sheet) => ({
            DeliverySheetNo: sheet.sheetNumber,
            SackNo: sheet.sackNumber,
            DestrCode: sheet.destrCode,
            HawbList: sheet.waybills.map((waybill) => ({
              Hawb: waybill.hawb,
              OpenDate: waybill.openDate,
            })),
          })),
        },
        options,
      );
      const result = approvals.safeParse(response);
      return {
        approvals: result.success
          ? result.data.DeliverySheets.map((entry) => ({
              sheetNumber: entry.DeliverySheetNo,
              approved: entry.approval,
            }))
          : undefined,
        raw: response,
      };
    },
    async enterWarehouse(
      entries: readonly WarehouseEntry[],
      options?: RequestOptions,
    ) {
      const data = parseInput(
        z.array(warehouseEntry).min(1),
        entries,
        "dsvEnterWarehouse",
      );
      return raw.dsvEnterWarehouse(
        data.map((entry) => ({
          Hawb: entry.hawb,
          OpenDate: entry.openDate,
          StatusCode: entry.statusCode,
          EventTime: entry.eventTime,
        })),
        options,
      );
    },
  };
}

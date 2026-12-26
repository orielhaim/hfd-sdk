import type { RequestOptions } from "./transport.js";
import type { HfdOperations } from "./wire/index.js";
import type { CainiaoForm } from "./wire/partners.js";
import { customsApi, dsvApi } from "./freight.js";

export interface UsShipmentFilters {
  fromDate?: string;
  toDate?: string;
  status?: string;
}
export interface CainiaoMessage {
  messageType: string;
  messageId: string;
  fromCode: string;
  partnerCode: string;
  /** Supply the digest issued or constructed under your partner agreement. */
  digest: string;
  logisticsInterface: string;
}
function form(data: CainiaoMessage): CainiaoForm {
  return {
    msg_type: data.messageType,
    msg_id: data.messageId,
    from_code: data.fromCode,
    partner_code: data.partnerCode,
    data_digest: data.digest,
    logistics_interface: data.logisticsInterface,
  };
}

export function partnerApi(raw: HfdOperations) {
  return {
    us: {
      list: (filters: UsShipmentFilters = {}, options?: RequestOptions) =>
        raw.listUsShipments(
          {
            from_date: filters.fromDate,
            to_date: filters.toDate,
            status: filters.status,
          },
          options,
        ),
      track: (trackingNumber: string, options?: RequestOptions) =>
        raw.trackUsShipment({ trackingNo: trackingNumber }, options),
    },
    cainiao: {
      parcelArrived: (mailNumber: string, options?: RequestOptions) =>
        raw.cainiaoParcelArrived({ mailNo: mailNumber }, options),
      parcelChange: raw.cainiaoParcelChange,
      create: (message: CainiaoMessage, options?: RequestOptions) =>
        raw.cainiaoCreate(form(message), options),
      cancel: (message: CainiaoMessage, options?: RequestOptions) =>
        raw.cainiaoCancel(form(message), options),
      customs: (message: CainiaoMessage, options?: RequestOptions) =>
        raw.cainiaoCustoms(form(message), options),
      sortCode: (logisticsInterface: string, options?: RequestOptions) =>
        raw.cainiaoSortCode(
          { logistics_interface: logisticsInterface },
          options,
        ),
    },
    dsv: dsvApi(raw),
    customs: customsApi(raw),
  };
}

export type PartnerApi = ReturnType<typeof partnerApi>;

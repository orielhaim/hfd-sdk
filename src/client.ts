import {
  documentApi,
  importApi,
  type DocumentsApi,
  type ImportsApi,
} from "./documents.js";
import {
  addressApi,
  pointApi,
  type AddressesApi,
  type PointsApi,
} from "./locations.js";
import { partnerApi, type PartnerApi } from "./partners.js";
import { statuses, type StatusCatalog } from "./reference/index.js";
import { shipmentApi, type ShipmentsApi } from "./shipments.js";
import { trackingApi, type TrackingApi } from "./tracking.js";
import { createTransport, type HfdOptions } from "./transport.js";
import { rawOperations, type HfdOperations } from "./wire/index.js";

export interface HfdClientOptions extends HfdOptions {
  /** An optional private catalog created with withStatusLabels(). */
  statusCatalog?: StatusCatalog;
}

export interface HfdClient extends PartnerApi {
  readonly environment: "sandbox" | "production";
  readonly clientNumber: number;
  readonly shipments: ShipmentsApi;
  readonly tracking: TrackingApi;
  readonly documents: DocumentsApi;
  readonly points: PointsApi;
  readonly addresses: AddressesApi;
  readonly imports: ImportsApi;
  /** Offline reference data. No network request is made. */
  readonly statuses: StatusCatalog;
  /** HFD-native request fields for all current v2 operations, with the same transport safeguards. */
  readonly raw: HfdOperations;
}

/** Create an independent client. No network or filesystem access during setup. */
export function createHfdClient(options: HfdClientOptions): HfdClient {
  const { statusCatalog = statuses, ...connection } = options;
  const transport = createTransport(connection);
  const { clientNumber, environment } = transport;
  const raw = rawOperations(transport);
  const tracking = trackingApi(raw, clientNumber, statusCatalog);
  return Object.freeze({
    environment,
    clientNumber,
    raw,
    statuses: statusCatalog,
    shipments: shipmentApi(raw, clientNumber, tracking),
    tracking,
    documents: documentApi(raw, clientNumber),
    points: pointApi(raw, clientNumber),
    addresses: addressApi(raw),
    imports: importApi(raw),
    ...partnerApi(raw),
  });
}

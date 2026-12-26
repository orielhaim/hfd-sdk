import type { RequestOptions } from "./transport.js";
import type { ShipmentLookup } from "./tracking.js";
import type { HfdOperations } from "./wire/index.js";

export interface FileOptions extends RequestOptions {
  filename?: string;
}

export function documentApi(raw: HfdOperations, clientNumber: number) {
  return {
    /** Get the 10 × 10 cm PDF label by shipment number or prefixed reference. */
    label: (id: ShipmentLookup, options?: RequestOptions) =>
      raw.getLabel({ parcel_id_or_reference: id }, options),
    /** Get a JPEG proof using the parcel random code. Treat the image and code as sensitive. */
    proofOfDelivery: (randomCode: string, options?: RequestOptions) =>
      raw.getProofOfDelivery({ random_code: randomCode }, options),
    uploadPdf: (pdf: Blob, options?: FileOptions) =>
      raw.uploadPdf(
        { clientNumber, pdf, filename: options?.filename },
        options,
      ),
    attach: (randomCode: string, file: Blob, options?: FileOptions) =>
      raw.uploadShipmentFile(
        { random_code: randomCode, file, filename: options?.filename },
        options,
      ),
    remove: (randomCode: string, filename: string, options?: RequestOptions) =>
      raw.deleteShipmentFile(
        { random_code: randomCode, file_name: filename },
        options,
      ),
  };
}
export function importApi(raw: HfdOperations) {
  return {
    file: raw.importFile,
    common: raw.importCommon,
    materna: raw.importMaterna,
    excel3565: raw.importExcel3565,
    excel3563: raw.importExcel3563,
    excelSpecial: raw.importExcelSpecial,
    manifest7555: raw.importManifest7555,
  };
}
export type DocumentsApi = ReturnType<typeof documentApi>;
export type ImportsApi = ReturnType<typeof importApi>;

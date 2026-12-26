import { z } from "zod";
import {
  accountNumber,
  pathSegment,
  randomCode,
} from "../internal/validation.js";
import type { Transport } from "../transport.js";

const filename = pathSegment.optional();
const file = z.instanceof(Blob);
const secureUpload = z.strictObject({ file, filename, data: z.string() });
export type FileImport = z.output<typeof secureUpload>;

function multipart(
  key: "pdf" | "file",
  value: Blob,
  name: string | undefined,
  data?: string,
) {
  const body = new FormData();
  if (name === undefined) body.append(key, value);
  else body.append(key, value, name);
  if (data !== undefined) body.append("data", data);
  return body;
}

export function fileOperations({ operation: op }: Transport) {
  function upload(name: string, suffix: string) {
    return op(
      name,
      secureUpload,
      ({ file, filename, data }) => ({
        method: "POST",
        path: "api/secure/file/upload" + suffix,
        format: "opaque",
        body: multipart("file", file, filename, data),
      }),
      z.unknown(),
    );
  }
  return {
    uploadPdf: op(
      "uploadPdf",
      z.strictObject({ clientNumber: accountNumber, pdf: file, filename }),
      ({ clientNumber, pdf, filename }) => ({
        method: "POST",
        path: "uploads/pdf",
        query: { clientNumber },
        body: multipart("pdf", pdf, filename),
        format: "opaque",
      }),
      z.unknown(),
    ),
    uploadShipmentFile: op(
      "uploadShipmentFile",
      z.strictObject({ random_code: randomCode, file, filename }),
      ({ random_code, file, filename }) => ({
        method: "POST",
        path: "uploads/" + random_code + "/files",
        body: multipart("file", file, filename),
        anonymous: true,
        format: "opaque",
      }),
      z.unknown(),
    ),
    deleteShipmentFile: op(
      "deleteShipmentFile",
      z.strictObject({ random_code: randomCode, file_name: pathSegment }),
      ({ random_code, file_name }) => ({
        method: "DELETE",
        path:
          "uploads/" + random_code + "/files/" + encodeURIComponent(file_name),
        anonymous: true,
        format: "opaque",
      }),
      z.unknown(),
    ),
    importFile: upload("importFile", ""),
    importCommon: upload("importCommon", "/common"),
    importMaterna: upload("importMaterna", "/nestle-materna"),
    importExcel3565: upload("importExcel3565", "/excel3565"),
    importExcel3563: upload("importExcel3563", "/excel3563"),
    importExcelSpecial: upload("importExcelSpecial", "/excel-special"),
    importManifest7555: upload("importManifest7555", "/excel-7555-manifest"),
  };
}

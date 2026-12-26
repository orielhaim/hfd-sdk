import type { HfdOperations, OperationName } from "../src/index.js";

const create = {
  clientNumber: 1234,
  ordererName: "Example",
  mesiraIsuf: "מסירה",
  shipmentTypeCode: 35,
  cargoTypeHaloch: 10,
  nameTo: "Example",
  cityName: "Test",
  streetName: "Sample",
  telFirst: "000000",
} as const;
const file = new Blob(["fixture"]);
const upload = { file, data: "sample" };
const form = {
  msg_type: "test",
  msg_id: "1",
  from_code: "A",
  partner_code: "B",
  data_digest: "test",
  logistics_interface: "example",
};
const point = { random_code: "811", epost_id: 7 };
type Case = [
  method: string,
  path: string,
  auth: boolean,
  call: (api: HfdOperations) => Promise<unknown>,
];

/** One synthetic request per documented v2 operation. No application defaults here. */
export const contracts: Record<OperationName, Case> = {
  createShipment: [
    "POST",
    "shipments/create",
    true,
    (r) => r.createShipment(create),
  ],
  getShipment: [
    "GET",
    "shipments/123",
    true,
    (r) => r.getShipment({ parcel_id_or_reference: "123" }),
  ],
  cancelShipment: [
    "DELETE",
    "shipments/811",
    true,
    (r) => r.cancelShipment({ parcel_random_code: "811" }),
  ],
  cancelStwShipment: [
    "POST",
    "shipments/cancel-stw",
    true,
    (r) => r.cancelStwShipment({ reference_2: "ref" }),
  ],
  listShipments: [
    "GET",
    "shipments",
    true,
    (r) => r.listShipments({ client_number: 1234, date_create: "2027-02-01" }),
  ],
  searchStatuses: [
    "POST",
    "shipments/get-statuses",
    true,
    (r) =>
      r.searchStatuses({
        clientNumber: 1234,
        fromDate: "2027-02-01",
        statuses: [{ statusCode: 5 }],
      }),
  ],
  getLabel: [
    "GET",
    "shipments/123/label",
    true,
    (r) => r.getLabel({ parcel_id_or_reference: "123" }),
  ],
  getProofOfDelivery: [
    "GET",
    "shipments/pod/811",
    false,
    (r) => r.getProofOfDelivery({ random_code: "811" }),
  ],
  updateShipment: [
    "PUT",
    "shipments/update",
    true,
    (r) => r.updateShipment({ shipmentNumber: 123, phone: "00000" }),
  ],
  reportStatuses: [
    "POST",
    "report-statuses/report",
    true,
    (r) =>
      r.reportStatuses({
        clientId: 1234,
        shipmentStatuses: [{ shipmentNumber: "123", statusToTransfer: 5 }],
      }),
  ],
  getCityChanges: [
    "GET",
    "address/changes/cities",
    true,
    (r) => r.getCityChanges({ fromDate: "2027-01-01" }),
  ],
  getStreetChanges: [
    "GET",
    "address/changes/streets",
    true,
    (r) => r.getStreetChanges({ fromDate: "2027-01-01" }),
  ],
  getAddressLine: [
    "GET",
    "address/line-by-address",
    true,
    (r) => r.getAddressLine({ cityName: "Example", streetName: "Street" }),
  ],
  listPoints: ["GET", "epost-points", true, (r) => r.listPoints({})],
  searchPoints: [
    "POST",
    "epost-points/get-list-by-address",
    true,
    (r) => r.searchPoints({ clientId: "1234" }),
  ],
  nearestPoints: [
    "GET",
    "epost-points/nearest/123",
    false,
    (r) => r.nearestPoints({ parcel_id: 123 }),
  ],
  nearestAvailablePoints: [
    "GET",
    "epost-points/nearest-available/811",
    true,
    (r) => r.nearestAvailablePoints({ random_code: "811" }),
  ],
  getPoint: ["GET", "epost-points/info/811/7", false, (r) => r.getPoint(point)],
  continueDelivery: [
    "POST",
    "epost-points/create-continue-action/811",
    false,
    (r) =>
      r.continueDelivery({
        random_code: "811",
        receiver_city_id: 5,
        receiver_street_id: "009",
        receiver_building: 2,
        receiver_entrance: "",
        receiver_floor: "",
        receiver_appartment: "",
      }),
  ],
  changePointFor230: [
    "PUT",
    "epost-points/change-epost-for-230/811/7",
    false,
    (r) => r.changePointFor230(point),
  ],
  uploadPdf: [
    "POST",
    "uploads/pdf",
    true,
    (r) => r.uploadPdf({ clientNumber: 1234, pdf: file }),
  ],
  uploadShipmentFile: [
    "POST",
    "uploads/811/files",
    false,
    (r) => r.uploadShipmentFile({ random_code: "811", file }),
  ],
  deleteShipmentFile: [
    "DELETE",
    "uploads/811/files/input.txt",
    false,
    (r) => r.deleteShipmentFile({ random_code: "811", file_name: "input.txt" }),
  ],
  importFile: [
    "POST",
    "api/secure/file/upload",
    true,
    (r) => r.importFile(upload),
  ],
  importCommon: [
    "POST",
    "api/secure/file/upload/common",
    true,
    (r) => r.importCommon(upload),
  ],
  importMaterna: [
    "POST",
    "api/secure/file/upload/nestle-materna",
    true,
    (r) => r.importMaterna(upload),
  ],
  importExcel3565: [
    "POST",
    "api/secure/file/upload/excel3565",
    true,
    (r) => r.importExcel3565(upload),
  ],
  importExcel3563: [
    "POST",
    "api/secure/file/upload/excel3563",
    true,
    (r) => r.importExcel3563(upload),
  ],
  importExcelSpecial: [
    "POST",
    "api/secure/file/upload/excel-special",
    true,
    (r) => r.importExcelSpecial(upload),
  ],
  importManifest7555: [
    "POST",
    "api/secure/file/upload/excel-7555-manifest",
    true,
    (r) => r.importManifest7555(upload),
  ],
  listUsShipments: ["GET", "us/shipments", true, (r) => r.listUsShipments({})],
  trackUsShipment: [
    "GET",
    "us/shipments/track",
    true,
    (r) => r.trackUsShipment({ trackingNo: "T1" }),
  ],
  cainiaoParcelArrived: [
    "POST",
    "cainiao/parcel-arrived-pudo",
    true,
    (r) => r.cainiaoParcelArrived({ mailNo: "M1" }),
  ],
  cainiaoParcelChange: [
    "POST",
    "cainiao/pudo-parcel-change",
    true,
    (r) =>
      r.cainiaoParcelChange({
        mailNo: "M1",
        bizTime: 123,
        nodeName: "inbound",
        pudoInfo: { detailAddress: "test", zipCode: "001", pudoId: "A" },
        pickupInfo: { pickupCode: "test" },
      }),
  ],
  cainiaoCreate: [
    "POST",
    "cainiao/shipments/create",
    false,
    (r) => r.cainiaoCreate(form),
  ],
  cainiaoCancel: [
    "POST",
    "cainiao/shipments/cancel",
    false,
    (r) => r.cainiaoCancel(form),
  ],
  cainiaoCustoms: [
    "POST",
    "cainiao/customs",
    false,
    (r) => r.cainiaoCustoms(form),
  ],
  cainiaoSortCode: [
    "POST",
    "cainiao/address/get-sort-code",
    false,
    (r) => r.cainiaoSortCode({ logistics_interface: "test" }),
  ],
  dsvDeliverySheet: [
    "POST",
    "dsv/LastMile/DeliverySheet",
    true,
    (r) =>
      r.dsvDeliverySheet({
        DeliverySheets: [{ DeliverySheetNo: 1, DestrCode: 5, HawbList: [] }],
      }),
  ],
  dsvEnterWarehouse: [
    "POST",
    "dsv/LastMile/EnterWarehouse",
    true,
    (r) =>
      r.dsvEnterWarehouse([
        {
          Hawb: "demo",
          OpenDate: "2027-01-02",
          StatusCode: 5,
          EventTime: "12:00:00",
        },
      ]),
  ],
  customsPackage: [
    "POST",
    "customs/package",
    true,
    (r) => r.customsPackage({ UniqeClientID: "test" }),
  ],
  customsManifest: [
    "POST",
    "customs/manifest",
    true,
    (r) => r.customsManifest({ ClientID: 1234 }),
  ],
};

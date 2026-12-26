import { test, expect } from "bun:test";
import { client, failure, reply } from "./support.js";

test("Cainiao JSON flows preserve partner fields and response additions", async () => {
  const parcel = {
    mailNo: "TEST-1",
    bizTime: 12345,
    outOrderId: "0008",
    pudoId: 3,
    receiver: {
      name: "Demo",
      mobile: "000",
      detailAddress: "Sample",
      zipCode: null,
      email: null,
    },
    ecommercePlatform: { name: "Sample", orderId: "01" },
    futureField: 17,
  };
  const event = {
    mailNo: "TEST-1",
    nodeName: "inbound",
    bizTime: 12345,
    pudoInfo: { detailAddress: "Sample", zipCode: "04", pudoId: "3" },
    pickupInfo: { pickupCode: "fixture" },
  };
  const sent: unknown[] = [];
  const sdk = client(async (r) => {
    sent.push(await r.json());
    return r.url.endsWith("parcel-arrived-pudo")
      ? reply(parcel)
      : reply({ success: true, errorCode: 0 });
  });
  expect(await sdk.cainiao.parcelArrived("TEST-1")).toEqual(parcel);
  expect(await sdk.cainiao.parcelChange(event)).toMatchObject({
    success: true,
  });
  expect(sent).toEqual([{ mailNo: "TEST-1" }, event]);
});
test("unrecognized batch confirmations never imply approval", async () => {
  const sdk = client(() => reply({ newReply: true }));
  const batch = await sdk.dsv.deliverySheets([
    { sheetNumber: 1, destrCode: 2, waybills: [] },
  ]);
  expect(batch.approvals).toBeUndefined();
  expect(batch.raw).toEqual({ newReply: true });
  const result = await sdk.customs.submitManifest({ clientId: 1234 });
  expect(result.success).toBeUndefined();
  expect(result.raw).toEqual({ newReply: true });
});

test("US tracking keeps address and event fields and list time offsets", async () => {
  const address = {
    contact: { name: "Example" },
    address: { countryCode: "US", fullAddress: "Synthetic street" },
  };
  const details = {
    trackingNo: "SAMPLE",
    status: "local",
    uid: "00",
    origin: address,
    destination: address,
    passportNo: null,
    shipmentType: "test",
    applicationType: "test",
    createdAt: "2027-01-01",
    updatedAt: "2027-01-02",
    closer_code: "0",
    events: [
      {
        timestamp: "2027-01-01",
        location: address.address,
        status: "test",
        statusDescription: "sample",
        extra: true,
      },
    ],
  };
  const queries: unknown[] = [];
  const sdk = client((r) => {
    const url = new URL(r.url);
    queries.push(Object.fromEntries(url.searchParams));
    return reply(url.pathname.endsWith("track") ? details : { newShape: 1 });
  });
  expect(await sdk.us.track("SAMPLE")).toEqual(details);
  expect(
    await sdk.us.list({
      fromDate: "2027-01-01T11:00:00+03:00",
      status: "local",
    }),
  ).toEqual({ newShape: 1 });
  expect(queries).toEqual([
    { trackingNo: "SAMPLE" },
    { from_date: "2027-01-01T11:00:00+03:00", status: "local" },
  ]);
});

test("partner form fields are encoded exactly once, without adding bearer credentials", async () => {
  const captured: unknown[] = [];
  const sdk = client(async (r) => {
    const url = new URL(r.url);
    captured.push([
      r.headers.has("authorization"),
      Object.fromEntries(new URLSearchParams(await r.text())),
    ]);
    const success = { success: "true", errorCode: "0", errorMsg: "" };
    if (url.pathname.endsWith("sort-code"))
      return reply({
        ...success,
        deliverySortCode: "D",
        subDeliverySortCode: "S",
      });
    if (url.pathname.endsWith("create"))
      return reply({
        ...success,
        waybillResponse: { mailNo: "000XYZ", waybillBase64PrintData: "YWJj" },
      });
    return reply(success);
  });
  const message = {
    messageId: "001",
    messageType: "type",
    fromCode: "me",
    partnerCode: "partner",
    digest: "fake+=&",
    logisticsInterface: '{"note":"a&b=%+ אב"}',
  };
  const result = await sdk.cainiao.create(message);
  expect(result.waybillResponse).toMatchObject({ mailNo: "000XYZ" });
  await sdk.cainiao.cancel(message);
  await sdk.cainiao.customs(message);
  expect(
    (await sdk.cainiao.sortCode(message.logisticsInterface)).deliverySortCode,
  ).toBe("D");
  const expected = [
    false,
    {
      msg_type: "type",
      msg_id: "001",
      from_code: "me",
      partner_code: "partner",
      data_digest: "fake+=&",
      logistics_interface: message.logisticsInterface,
    },
  ];
  expect(captured).toEqual([
    expected,
    expected,
    expected,
    [false, { logistics_interface: message.logisticsInterface }],
  ]);
});

test("partner-specific application failures reject successful HTTP responses", async () => {
  const customs = client(() =>
    reply({ Success: false, ErrorCode: "P-7", ErrorMsg: "Unknown flight" }),
  );
  const error = await failure(
    customs.customs.submitManifest({
      clientId: 1234,
      flight: { flightNumber: "EX1" },
    }),
  );
  expect(error.kind).toBe("business");
  expect(error.providerCode).toBe("P-7");
  expect(error.providerMessage).toBe("Unknown flight");
  const cainiao = client(() =>
    reply({ success: "false", errorCode: "123", errorMsg: "Unknown parcel" }),
  );
  const partnerError = await failure(cainiao.cainiao.sortCode("example"));
  expect(partnerError.providerCode).toBe("123");
  expect(partnerError.providerMessage).toBe("Unknown parcel");
});

test("customs and DSV models preserve provider casing and payload nesting", async () => {
  const sent: unknown[] = [];
  const sdk = client(async (request) => {
    sent.push(await request.json());
    if (request.url.endsWith("/DeliverySheet"))
      return reply({
        DeliverySheets: [
          { DeliverySheetNo: 7, approval: false },
          { DeliverySheetNo: 8, approval: true },
        ],
      });
    return reply({ Success: true, ErrorCode: "0", future: "field" });
  });
  const parcel = {
    UniqeClientID: "fixture",
    TrackingNumber: "0002",
    CustomerName: "Demo",
    SupplierAddress1: "Example",
    Value: 1.25,
    Items: [{ SKU: "01", Quantity: 1 }],
  };
  const manifest = {
    ClientID: 1234,
    FlightDetails: { Mawb: "001", ExpectedHAWBQuantity: 2 },
    Hawbs: [{ Hawbs: "demo", ContainerId: "example" }],
  };
  const sheets = [
    {
      DeliverySheetNo: 7,
      DestrCode: 42,
      HawbList: [{ Hawb: "H1", OpenDate: "2027-01-02" }],
    },
  ];
  const entries = [
    { Hawb: "H1", OpenDate: "2027-01-02", EventTime: "11:00", StatusCode: 5 },
  ];
  expect(
    await sdk.customs.submitPackage({
      uniqueClientId: "fixture",
      trackingNumber: "0002",
      value: 1.25,
      customer: { name: "Demo" },
      supplier: { address: "Example" },
      items: [{ sku: "01", quantity: 1 }],
    }),
  ).toMatchObject({
    success: true,
    raw: { future: "field" },
  });
  await sdk.customs.submitManifest({
    clientId: 1234,
    flight: { mawb: "001", expectedHawbQuantity: 2 },
    waybills: [{ hawb: "demo", containerId: "example" }],
  });
  const batch = await sdk.dsv.deliverySheets([
    {
      sheetNumber: 7,
      destrCode: 42,
      waybills: [{ hawb: "H1", openDate: "2027-01-02" }],
    },
  ]);
  expect(batch.approvals).toEqual([
    { sheetNumber: 7, approved: false },
    { sheetNumber: 8, approved: true },
  ]);
  await sdk.dsv.enterWarehouse([
    { hawb: "H1", openDate: "2027-01-02", eventTime: "11:00", statusCode: 5 },
  ]);
  expect(sent).toEqual([parcel, manifest, { DeliverySheets: sheets }, entries]);
});

import { expect, test } from "bun:test";
import { parseTrackingPush, HfdError } from "../src/index.js";
import { client, failure, reply } from "./support.js";

test("text shipment identifiers and additive metadata are retained", async () => {
  const sdk = client(() =>
    reply({
      ship_no: "AB-0004",
      details: "Additional provider information",
      success: { more: true },
    }),
  );
  const result = await sdk.tracking.get("AB-0004");
  expect(result.shipmentNumber).toBe("AB-0004");
  expect(result.raw.details).toBe("Additional provider information");
});

test("detail adapts the ERP spelling, mixed flags and non-linear event history", async () => {
  let requestUrl = "";
  const data = {
    ship_no: "0004421",
    master_customer_id: "0123",
    customer_id: "1234",
    ref1: "00000001",
    ref2: "demo-01",
    ref2_with_prefix: "XXdemo-01",
    random_id: "0005678",
    shipment_direction: "מסירה",
    shgiya_yn: "N",
    ship_delivered_yn: "Y",
    ship_delivered_back_yn: "n",
    ship_canceled_yn: "",
    shipmnet_type: "50",
    shipment_type_name: "E-post",
    source: { _code: "02", __text: "בדיקה" },
    due_date: "03/01/2027",
    pudo_destination_code: "0888",
    pudo_destination_desc: "נקודה לדוגמה",
    status: [
      {
        status_code: "27",
        status_desc: "בדרך לנמען",
        status_date: "31/12/2026",
        status_time: "23:41:59",
        status_timezone: "GMT+2",
        status_dt: "",
        status_city: "יפו",
        status_country: "IL",
        unknownField: 7,
      },
      { status_code: 99, status_dt: "2027-01-01T05:30:00+03:00" },
      {
        status_code: "FUTURE A/β",
        status_desc: "מצב חדש",
        status_date: "2026-12-30",
      },
      { status_code: "27", status_dt: "2026-12-29T10:00:00" },
      { status_code: 508, status_dt: "invalid" },
    ],
    documentation: [
      { tiud_code: "22", tiud_date: "25/12/2026", tiud_freetext: "text" },
    ],
    electronic_message: [
      { draft_code: "000", media_type: "sms", message_body: "fixture" },
    ],
    e_mesira: [{ e_mesira_code: "1", e_mesira_freetext: "test" }],
    ref_multy: [{ ref: "001" }],
    extra: { newProperty: "value" },
  };
  const sdk = client((request) => {
    requestUrl = request.url;
    return reply(data);
  });
  const shipment = await sdk.tracking.get("XXdemo-01");
  expect(requestUrl).toBe(
    "https://api-test.hfd.co.il/rest/v2/shipments/XXdemo-01?without-personal-details=true",
  );
  expect(shipment).toMatchObject({
    shipmentNumber: "0004421",
    randomCode: "0005678",
    mainClientNumber: "0123",
    clientNumber: "1234",
    direction: "delivery",
    shipmentType: "50",
    reference1: "00000001",
    reference2: "demo-01",
    prefixedReference: "XXdemo-01",
    delivered: true,
    deliveredBack: false,
    cancelled: undefined,
    dueDate: "03/01/2027",
    destinationPointId: "0888",
  });
  expect(shipment.raw).toEqual(data);
  expect(shipment.history.map((event) => event.status.code)).toEqual([
    "27",
    99,
    "FUTURE A/β",
    "27",
    508,
  ]);
  expect(shipment.history.map((event) => event.timestamp)).toEqual([
    { kind: "instant", iso: "2026-12-31T23:41:59+02:00" },
    { kind: "instant", iso: "2027-01-01T05:30:00+03:00" },
    { kind: "date", iso: "2026-12-30" },
    { kind: "local", iso: "2026-12-29T10:00:00" },
    undefined,
  ]);
  expect(shipment.history[0]?.raw.unknownField).toBe(7);
  expect(shipment.history[1]?.status.definition?.category).toBe("closed");
  expect(shipment.history[2]?.status.known).toBe(false);
  expect(shipment.history[2]?.description).toBe("מצב חדש");
  expect(shipment.history[4]?.status.definition?.category).toBe("returned");
  await sdk.shipments.get("0004421", { withoutPersonalDetails: false });
  expect(requestUrl).toEndWith("0004421?without-personal-details=false");
});

test("sparse histories, flags and conflict evidence remain distinct", async () => {
  for (const shape of [{}, { status: null }, { status: [] }]) {
    const result = await client(() =>
      reply({ ship_no: "42", ...shape }),
    ).tracking.get("42");
    expect(result.history).toEqual([]);
    expect(result.delivered).toBeUndefined();
  }
  const result = await client(() =>
    reply({
      ship_no: 42,
      shipment_direction: "איסוף",
      ship_delivered_yn: "y",
      ship_canceled_yn: "Y",
      status: [
        { status_code: "0005" },
        {
          status_code: "777",
          status_date: "30/02/2027",
          status_time: "01:23:00",
        },
      ],
    }),
  ).tracking.get("42");
  expect(result).toMatchObject({
    delivered: true,
    cancelled: true,
    direction: "return",
  });
  expect(result.history[0]?.status.definition?.code).toBe(5);
  expect(result.history[1]?.timestamp).toBeUndefined();
});

test("unknown codes survive while broken structures and error flags reject", async () => {
  for (const data of [
    {},
    { ship_no: "" },
    { ship_no: "12", status: {} },
    { ship_no: "12", status: [{}] },
    { ship_no: "12", status: [{ status_code: [] }] },
    { ship_no: "12", ship_delivered_yn: "maybe" },
  ]) {
    const err = await failure(client(() => reply(data)).tracking.get(12));
    expect(err).toMatchObject({
      kind: "malformed-response",
      outcome: "read",
      retryable: false,
    });
  }
  const error = await failure(
    client(() =>
      reply({ shgiya_yn: "Y", message: "Shipment not available" }),
    ).tracking.get(12),
  );
  expect(error.kind).toBe("business");
  expect(error.providerMessage).toBe("Shipment not available");
});

test("large integer tokens are preserved before JSON loses precision", async () => {
  const sdk = client(
    () =>
      new Response(
        '{"ship_no":91234567890123456789,"status":[{"status_code":9223372036854775807}]}',
      ),
  );
  const detail = await sdk.tracking.get("91234567890123456789");
  expect(detail.shipmentNumber).toBe("91234567890123456789");
  expect(detail.history[0]?.status.code).toBe("9223372036854775807");
});

test("PUSH accepts the two reference capitalizations and preserves raw data without network", () => {
  const message = {
    shipmentId: 87,
    customerId: 1234,
    mainCustomerId: 31,
    Reference1: "00009",
    reference2: "ref-002",
    randomNum: "00112",
    statusCode: 99,
    statusDesc: "סיום לדוגמה",
    IsShipDelivered: "y",
    IsShipCanceled: "n",
    statusDate: "2026-11-10T12:30:00",
    dueDate: "2026-11-10T00:00:00",
    setMiyun: 42,
    pudoDestinationCode: 42,
    extra: "test",
  };
  const push = parseTrackingPush(message);
  expect(push).toMatchObject({
    shipmentNumber: "87",
    clientNumber: "1234",
    mainClientNumber: "31",
    reference1: "00009",
    reference2: "ref-002",
    delivered: true,
    cancelled: false,
    status: { known: true, code: 99 },
    timestamp: { kind: "local", iso: message.statusDate },
    raw: message,
  });
  expect(
    parseTrackingPush({ ...message, statusCode: "next" }).status,
  ).toMatchObject({ known: false, code: "next" });
  for (const value of [
    null,
    {},
    { ...message, shipmentId: 0 },
    { ...message, IsShipCanceled: "false" },
  ]) {
    expect(() => parseTrackingPush(value)).toThrow(HfdError);
  }
});

test("date list, filtered statuses and batch report use their distinct client fields", async () => {
  const sent: unknown[] = [];
  const sdk = client(async (request) => {
    const url = new URL(request.url);
    if (request.method === "GET") {
      sent.push(Object.fromEntries(url.searchParams));
      return reply([
        { shipment_number: 13, created_date: "2027-04-05", addon: 5 },
      ]);
    }
    sent.push(await request.json());
    if (url.pathname.endsWith("report"))
      return new Response(null, { status: 204 });
    return reply([
      {
        shipmentNumber: 13,
        statusCode: "5",
        dateStatus: 1789999000000,
        referenceNumber2: null,
      },
      {
        shipmentNumber: "0013",
        statusCode: 9999,
        dateStatus: "05/04/2027 12:00",
        referenceNumber1: "007",
      },
    ]);
  });
  const created = await sdk.shipments.listCreated("2027-04-05");
  expect(created[0]).toMatchObject({
    shipmentNumber: "13",
    createdDate: "2027-04-05",
    raw: { addon: 5 },
  });
  const rows = await sdk.tracking.search({
    fromDate: "2027-04-05",
    toDate: "2027-04-06",
    statuses: [5, 9999],
  });
  expect(rows[0]).toMatchObject({
    shipmentNumber: "13",
    date: 1789999000000,
    reference2: null,
    status: { code: "5", known: true },
  });
  expect(rows[1]).toMatchObject({
    shipmentNumber: "0013",
    date: "05/04/2027 12:00",
    status: { known: false, code: 9999 },
  });
  const entries = [
    {
      shipmentNumber: "0013",
      statusToTransfer: 27,
      location: "IL",
      statusDescription: "test",
    },
  ];
  expect(
    await sdk.tracking.report([
      {
        shipmentNumber: "0013",
        statusCode: 27,
        location: "IL",
        statusDescription: "test",
      },
    ]),
  ).toBeUndefined();
  expect(sent).toEqual([
    { client_number: "1234", date_create: "2027-04-05" },
    {
      clientNumber: 1234,
      fromDate: "2027-04-05",
      toDate: "2027-04-06",
      statuses: [{ statusCode: 5 }, { statusCode: 9999 }],
    },
    { clientId: 1234, shipmentStatuses: entries },
  ]);
  expect(
    (
      await failure(
        sdk.tracking.search({
          fromDate: "2027-04-05",
          toDate: "2027-04-02",
          statuses: [5],
        }),
      )
    ).kind,
  ).toBe("validation");
  expect(
    (
      await failure(
        sdk.tracking.search({ fromDate: "2027-04-05", statuses: [] }),
      )
    ).kind,
  ).toBe("validation");
});

test("reconciliation accepts one independently verified identity and never writes", async () => {
  const calls: string[] = [];
  const sdk = client((r) => {
    const url = new URL(r.url);
    calls.push(r.method + " " + url.pathname);
    if (r.method === "POST")
      return reply(
        [44, 44, 45].map((n) => ({
          shipmentNumber: n,
          statusCode: 5,
          dateStatus: "2027-01-13",
          referenceNumber2: n === 44 ? "A" : "B",
        })),
      );
    return reply({
      ship_no: "44",
      customer_id: "1234",
      ref2: "A",
      ship_canceled_yn: "Y",
    });
  });
  const match = await sdk.shipments.reconcileCreation({
    createdOn: "2027-01-13",
    reference2: "A",
  });
  expect(match).toMatchObject({
    kind: "matched",
    shipment: { shipmentNumber: "44", cancelled: true },
  });
  expect(calls).toEqual([
    "POST /rest/v2/shipments/get-statuses",
    "GET /rest/v2/shipments/44",
  ]);
  expect(
    (
      await sdk.shipments.reconcileCreation({
        prefixedReference: "PREFIX-A",
        reference2: "A",
      })
    ).kind,
  ).toBe("matched");
  expect(
    (
      await sdk.shipments.reconcileCreation({
        shipmentNumber: 44,
        reference2: "A",
      })
    ).kind,
  ).toBe("matched");
  expect(calls).toHaveLength(4);
});

test("ambiguous, missing, foreign and inconsistent records stay unresolved", async () => {
  const query = { reference2: "R", createdOn: "2027-02-10" };
  const direct = { reference2: "R", shipmentNumber: "73" };
  const records = [73, 74].map((n) => ({
    shipmentNumber: n,
    referenceNumber2: "R",
    statusCode: "5",
    dateStatus: 0,
  }));
  expect(
    await client(() => reply(records)).shipments.reconcileCreation(query),
  ).toEqual({ kind: "unresolved", reason: "ambiguous" });
  expect(
    await client(() => reply([])).shipments.reconcileCreation(query),
  ).toEqual({ kind: "unresolved", reason: "not-found" });
  expect(
    await client(() => reply({}, 404)).shipments.reconcileCreation(direct),
  ).toEqual({ kind: "unresolved", reason: "not-found" });
  for (const change of [
    { ship_no: "74" },
    { customer_id: "3456" },
    { customer_id: undefined },
    { ref2: "wrong" },
    { ref2: null },
  ]) {
    const sdk = client(() =>
      reply({ ship_no: "73", customer_id: "1234", ref2: "R", ...change }),
    );
    expect(await sdk.shipments.reconcileCreation(direct)).toEqual({
      kind: "unresolved",
      reason: "identity-mismatch",
    });
  }
  expect(
    (
      await failure(
        client(() => reply({}, 403)).shipments.reconcileCreation(direct),
      )
    ).kind,
  ).toBe("authorization");
});

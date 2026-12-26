import { describe, expect, test } from "bun:test";
import {
  type CreateShipment,
  type OperationInput,
  creationErrors,
} from "../src/index.js";
import { baseShipment, client, delivery, failure, reply } from "./support.js";

const baseBody = {
  clientNumber: 1234,
  ordererName: "Test Shop",
  nameTo: "נמען לדוגמה",
  telFirst: "0500000000",
  email: "recipient@example.test",
  cityName: "ירושלים",
  streetName: "רחוב הבדיקה",
  houseNum: "7א",
  referenceNum1: "00001234",
  referenceNum2: "EXAMPLE-0012",
};

test("conflicting success indicators and wrong echoes leave writes uncertain", async () => {
  for (const result of [
    { errorCode: "0", shipmentNumber: 0, errorMessage: "Not assigned" },
    {
      errorCode: "0",
      shipmentNumber: 13,
      errorMessage: "Conflicting response",
    },
    { errorCode: "800", shipmentNumber: 13 },
    { shipmentNumber: 12, referenceNumber2: "different" },
    {
      ShipmentNumber: 13,
      OrderNumber: 5,
      SfId: "sample",
      StwNumber: "00",
      uniteShipment: true,
      ErrorMessage: "Rejected",
    },
  ]) {
    const err = await failure(
      client(() => reply(result)).shipments.create(delivery),
    );
    expect(err.outcome).toBe("unknown");
    expect(err.retryable).toBe(false);
  }
  const mismatch = await failure(
    client(() => reply({ status: "OK", random: "1234" })).shipments.cancel(
      "00555",
    ),
  );
  expect(mismatch).toMatchObject({
    kind: "malformed-response",
    outcome: "unknown",
  });
  const update = await failure(
    client(() =>
      reply({ success: true, errorMsg: "Conflicting update" }),
    ).shipments.update(555, { city: "Test" }),
  );
  expect(update).toMatchObject({ kind: "provider", outcome: "unknown" });
});
type ServiceCase = [CreateShipment, Record<string, unknown>];
const combinations: ServiceCase[] = [
  [
    delivery,
    { mesiraIsuf: "מסירה", shipmentTypeCode: 35, cargoTypeHaloch: 10 },
  ],
  [
    { ...baseShipment, service: "return", returnPackages: 2 },
    {
      mesiraIsuf: "איסוף",
      shipmentTypeCode: 35,
      cargoTypeHaloch: 10,
      packsHazor: 2,
    },
  ],
  [
    {
      ...baseShipment,
      service: "pickupReturn",
      originPointId: 567,
      returnPackages: 3,
    },
    {
      mesiraIsuf: "איסוף",
      shipmentTypeCode: 50,
      cargoTypeHaloch: 11,
      packsHazor: 3,
      pudoCodeOrigin: 567,
    },
  ],
  [
    { ...baseShipment, service: "exchange", packages: 2, returnPackages: 1 },
    {
      mesiraIsuf: "מסירה",
      shipmentTypeCode: 37,
      cargoTypeHaloch: 10,
      cargoTypeHazor: 10,
      packsHaloch: "2",
      packsHazor: 1,
    },
  ],
  [
    { ...baseShipment, service: "cashOnDelivery", payment: { amount: 15.25 } },
    {
      mesiraIsuf: "מסירה",
      shipmentTypeCode: 37,
      cargoTypeHaloch: 10,
      cargoTypeHazor: 100,
      govina: { code: 1, sum: 15.25 },
    },
  ],
  [
    {
      ...baseShipment,
      service: "checkOnDelivery",
      payment: { amount: 90, date: "15/12/2027", remarks: "fixture" },
    },
    {
      mesiraIsuf: "מסירה",
      shipmentTypeCode: 37,
      cargoTypeHaloch: 10,
      cargoTypeHazor: 100,
      govina: { code: 11, sum: 90, date: "15/12/2027", remarks: "fixture" },
    },
  ],
  [
    { ...baseShipment, service: "pickupPoint", point: "784" },
    {
      mesiraIsuf: "מסירה",
      shipmentTypeCode: 50,
      cargoTypeHaloch: 11,
      pudoCodeDestination: 784,
    },
  ],
  [
    { ...baseShipment, service: "pickupPoint", point: "auto" },
    {
      mesiraIsuf: "מסירה",
      shipmentTypeCode: 50,
      cargoTypeHaloch: 11,
      autoBindPudo: "Y",
    },
  ],
];
describe("shipment creation", () => {
  for (const [input, expected] of combinations) {
    test(
      input.service + ("point" in input ? " " + input.point : ""),
      async () => {
        let sent: unknown;
        const sdk = client(async (request) => {
          const body: unknown = await request.json();
          sent = {
            url: request.url,
            method: request.method,
            body,
            auth: request.headers.get("authorization"),
          };
          return reply({
            shipmentNumber: 441,
            randNumber: "000546",
            errorCode: "0",
            referenceNumber1: "00001234",
            pickUpCode: 12,
            extra: { region: "test" },
          });
        });
        const result = await sdk.shipments.create(input);
        expect(sent).toEqual({
          url: "https://api-test.hfd.co.il/rest/v2/shipments/create",
          method: "POST",
          body: { ...baseBody, ...expected },
          auth: "Bearer synthetic-test-token",
        });
        expect(result).toMatchObject({
          kind: "standard",
          shipmentNumber: "441",
          randomCode: "000546",
          reference1: "00001234",
          pickupPointId: "12",
        });
        expect(result.raw.extra).toEqual({ region: "test" });
      },
    );
  }
  test("extended options include origin, line items, price, pickup scheduling and STW fields", async () => {
    let body: unknown;
    const sdk = client(async (r) => {
      body = await r.json();
      return reply({
        ShipmentNumber: 45,
        OrderNumber: 88,
        StwNumber: "03",
        SfId: "88",
        ErrorMessage: "",
        uniteShipment: false,
      });
    });
    const result = await sdk.shipments.create({
      ...delivery,
      recipient: {
        ...delivery.recipient,
        alternatePhone: "0000000",
        address: {
          ...delivery.recipient.address,
          cityCode: "005",
          streetCode: "021",
          postalCode: "0022110",
          floor: "-1",
          apartment: "03",
          entrance: "ב",
          remarks: "הערה",
        },
      },
      origin: {
        name: "מחסן",
        phone: "0000",
        address: { city: "חיפה", street: "הגפן", houseNumber: "9" },
      },
      stageCode: 5,
      pickupDate: "2028-02-29",
      pickupTime: "07:09",
      deliveryDate: "03/03/2028",
      deliveryTimeSlot: "slot-A",
      productValue: 0,
      currency: "ILS",
      weightGrams: 752.5,
      remarks: "הודעה",
      subCharge: "X",
      passportNumber: "0001",
      items: [
        {
          code: "ITEM",
          quantity: 2,
          direction: "return",
          weight: 20,
          price: 0,
          barcode: "00123",
        },
      ],
      stw: { orderNumber: "000123", makatim: [{ numberOfPackages: 1 }] },
    });
    expect(body).toEqual({
      ...baseBody,
      mesiraIsuf: "מסירה",
      shipmentTypeCode: 35,
      cargoTypeHaloch: 10,
      cityCode: "005",
      streetCode: "021",
      zipCode: "0022110",
      floor: "-1",
      apartment: "03",
      entrance: "ב",
      addressRemarks: "הערה",
      telSecond: "0000000",
      nameOrigin: "מחסן",
      telFirstOrigin: "0000",
      cityNameOrigin: "חיפה",
      streetNameOrigin: "הגפן",
      houseNumOrigin: "9",
      stageCode: 5,
      futureDate: "29/02/2028",
      futureTime: "07:09",
      deliveryDate: "03/03/2028",
      deliveryTimeSlot: "slot-A",
      productsPrice: 0,
      productPriceCurrency: "ILS",
      shipmentWeight: 752.5,
      shipmentRemarks: "הודעה",
      subCharge: "X",
      passportNum: "0001",
      orderItems: [
        {
          code: "ITEM",
          quantity: 2,
          deliveryCollect: "איסוף",
          itemPrice: 0,
          itemWeight: 20,
          barcode: "00123",
        },
      ],
      STW: { orderNumber: "000123", makatim: [{ numberOfPackages: 1 }] },
    });
    expect(result).toMatchObject({
      kind: "stw",
      shipmentNumber: "45",
      raw: { StwNumber: "03" },
    });
  });
  test("account-specific codes are available through native requests", async () => {
    const body = {
      ...baseBody,
      mesiraIsuf: "מסירה",
      shipmentTypeCode: 321,
      cargoTypeHaloch: 123,
      packsHaloch: "3",
      autoBindPudo: "S",
      govina: { code: 0, sum: 0, remarks: "" },
    } satisfies OperationInput<"createShipment">;
    let sent: unknown;
    const sdk = client(async (request) => {
      sent = await request.json();
      return reply({ shipmentNumber: "00123" });
    });
    expect((await sdk.raw.createShipment(body)).shipmentNumber).toBe("00123");
    expect(sent).toEqual(body);
  });
  test("unassigned zeroes never become point or random IDs", async () => {
    const sdk = client((r) =>
      r.method === "POST"
        ? reply({
            shipmentNumber: 33,
            errorCode: 0,
            pickUpCode: 0,
            randNumber: "",
          })
        : reply({
            ship_no: "33",
            pudo_origin_code: "0",
            pudo_destination_code: "000",
            random_id: 0,
          }),
    );
    const result = await sdk.shipments.create(delivery);
    expect(result.pickupPointId).toBeUndefined();
    expect(result.randomCode).toBeUndefined();
    expect(result.raw.pickUpCode).toBe(0);
    const detail = await sdk.shipments.get(result.shipmentNumber);
    expect(detail.originPointId).toBeUndefined();
    expect(detail.destinationPointId).toBeUndefined();
    expect(detail.randomCode).toBeUndefined();
    expect(detail.raw.pudo_destination_code).toBe("000");
  });
  test("bad combinations and invalid dates, counts and references fail before I/O", async () => {
    let calls = 0;
    const sdk = client(() => {
      calls++;
      return reply({});
    });
    const invalidInputs: unknown[] = [
      { service: "pickupPoint" },
      { service: "pickupPoint", point: 0 },
      { service: "pickupPoint", point: "-4" },
      { service: "exchange" },
      { service: "return", returnPackages: 1, packages: 1 },
      { service: "cashOnDelivery", payment: { amount: 0 } },
      { service: "checkOnDelivery" },
      { packages: 0 },
      { packages: 1.1 },
      { packages: 1000 },
      { weightGrams: Infinity },
      { pickupDate: "2027-02-29" },
      { pickupTime: "24:55" },
      { reference1: "x".repeat(13) },
      { reference2: "x".repeat(51) },
      { ordererName: "" },
      { recipient: { ...baseShipment.recipient, name: " " } },
      { recipient: { ...baseShipment.recipient, email: "test" } },
      { clientNumber: 22 },
    ];
    for (const invalid of invalidInputs) {
      const input = Object.assign({}, delivery, invalid);
      expect(await failure(sdk.shipments.create(input))).toMatchObject({
        kind: "validation",
        outcome: "not-sent",
      });
    }
    expect(calls).toBe(0);
  });
  test("all documented rejection codes and duplicate candidates", async () => {
    for (const code of Object.keys(creationErrors).filter((k) => k !== "0")) {
      let calls = 0;
      const sdk = client(
        () => {
          calls++;
          return reply(
            {
              shipmentNumber: 0,
              errorCode: code,
              errorMessage: "בדיקה",
              existingShipmentNumber: 789,
            },
            Number(code) % 300 === 0 ? 400 : 200,
          );
        },
        { readRetries: 3 },
      );
      const error = await failure(sdk.shipments.create(delivery));
      const duplicate = ["500", "600", "1000"].includes(code);
      expect(error.kind).toBe(duplicate ? "conflict" : "business");
      expect(error.outcome).toBe(duplicate ? "unknown" : "rejected");
      expect(error.providerCode).toBe(code);
      expect(error.providerMessage).toBe("בדיקה");
      expect(error.existingShipmentNumber).toBe("789");
      expect(error.retryable).toBe(false);
      expect(calls).toBe(1);
    }
  });
  test("a new error code does not turn a nonzero ID into a success", async () => {
    const error = await failure(
      client(() =>
        reply({ shipmentNumber: 12, errorCode: 77777 }),
      ).shipments.create(delivery),
    );
    expect(error).toMatchObject({ kind: "provider", outcome: "unknown" });
    expect(error.providerCode).toBe("77777");
  });
});

test("update sends changed fields only, including explicit false", async () => {
  let body: unknown;
  const sdk = client(async (request) => {
    body = await request.json();
    return reply({ success: true, errorMsg: "", more: 17 });
  });
  expect(
    (
      await sdk.shipments.update("644", {
        city: "אשדוד",
        houseNumber: 7,
        entrance: "ב",
        leaveByDoor: false,
        driverComments: "דוגמה",
        packages: 2,
      })
    ).more,
  ).toBe(17);
  expect(body).toEqual({
    shipmentNumber: 644,
    cityName: "אשדוד",
    houseNumber: 7,
    enter: "ב",
    isLeaveByDoor: false,
    commentsDriver: "דוגמה",
    numOfPackageForth: 2,
  });
  for (const id of ["0012", "not-a-number", "9007199254740993"]) {
    expect(
      (await failure(sdk.shipments.update(id, { city: "Test" }))).kind,
    ).toBe("validation");
  }
  expect((await failure(sdk.shipments.update(12, {}))).kind).toBe("validation");
  const rejected = client(() =>
    reply({ success: false, errorMsg: "HFD refused" }),
  );
  expect(
    (await failure(rejected.shipments.update(12, { city: "Test" })))
      .providerMessage,
  ).toBe("HFD refused");
});

test("cancel uses a random code, checks application status and keeps optional values", async () => {
  const sent: string[] = [];
  const sdk = client((request) => {
    sent.push(request.method + " " + new URL(request.url).pathname);
    return reply({
      status: "OK",
      status_kod: "",
      status_desc: "",
      mishloah: "0067",
      random: "000921",
      addon: true,
    });
  });
  const result = await sdk.shipments.cancel("000921");
  expect(result).toMatchObject({
    status: "OK",
    shipmentNumber: "0067",
    randomCode: "000921",
    raw: { addon: true },
  });
  expect(sent).toEqual(["DELETE /rest/v2/shipments/000921"]);
  const error = await failure(
    client(() =>
      reply({
        status: "ERROR",
        status_kod: "104",
        status_desc: "Cannot cancel",
      }),
    ).shipments.cancel("123"),
  );
  expect(error.kind).toBe("business");
  expect(error.providerCode).toBe("104");
  expect(error.providerMessage).toBe("Cannot cancel");
  expect(
    (
      await failure(
        client(() => reply({ status: "maybe" })).shipments.cancel("123"),
      )
    ).outcome,
  ).toBe("unknown");
  expect((await failure(sdk.shipments.cancel("12?3"))).outcome).toBe(
    "not-sent",
  );
});

test("STW cancellation uses only the supplied reference", async () => {
  let sent: unknown;
  const sdk = client(async (r) => {
    sent = await r.json();
    return reply({ status: "OK" });
  });
  await sdk.shipments.cancelStw({ referenceA4: "000199" });
  expect(sent).toEqual({ reference_A4: "000199" });
  expect((await failure(sdk.shipments.cancelStw({}))).kind).toBe("validation");
});

import { expect, test } from "bun:test";
import { client, reply, failure } from "./support.js";

test("point list preserves city filters, string codes, coordinates, remarks and flags", async () => {
  const queries: unknown[] = [];
  const sdk = client((r) => {
    queries.push(Object.fromEntries(new URL(r.url).searchParams));
    return reply([
      {
        n_code: 351,
        name: "חנות לדוגמה",
        city_code: 123,
        city: "עיר",
        street_code: "015 ",
        street: "רחוב",
        house: 8,
        latitude: 31.2,
        longitude: 34.8,
        type: "חנות",
        remarks: "בימי חול",
        mesirot_yn: "Y",
        ahzarot_yn: "n",
        more: true,
      },
    ]);
  });
  const list = await sdk.points.list({ city: "עיר & עוד", language: "he" });
  expect(list[0]).toMatchObject({
    id: "351",
    cityCode: "123",
    streetCode: "015 ",
    houseNumber: "8",
    latitude: 31.2,
    longitude: 34.8,
    acceptsDeliveries: true,
    acceptsReturns: false,
    raw: { more: true },
  });
  await sdk.points.list({ city: 123 });
  await sdk.points.list();
  expect(queries).toEqual([
    { city: "עיר & עוד", language: "he" },
    { city: "123" },
    {},
  ]);
});

test("address-based search sends a string account and maps both full and sparse spots", async () => {
  let body: unknown;
  const hours = [
    { day: "Monday", trading: true, open: "09:00", close: "17:30" },
  ];
  const sdk = client(async (r) => {
    body = await r.json();
    return reply([
      {
        spotId: "47",
        spotType: 3,
        openingHours: hours,
        latitude: "31.50",
        longitude: "35.08",
        spotDistance: 123.4,
        sortingAreaCode: 5,
        spotAddress: "רחוב 8",
        spotRemarks: "test",
      },
      { spotId: 3 },
    ]);
  });
  const spots = await sdk.points.search({
    city: "חיפה",
    street: "בדיקה",
    houseNumber: 8,
    direction: "return",
    includeOpeningHours: true,
  });
  expect(body).toEqual({
    clientId: "1234",
    city: "חיפה",
    street: "בדיקה",
    home: 8,
    shipmentDirection: "איסוף",
    language: "HE",
    openingHoursFormat: true,
  });
  expect(spots[0]).toMatchObject({
    id: "47",
    type: 3,
    openingHours: hours,
    latitude: "31.50",
    distance: 123.4,
    raw: { sortingAreaCode: 5 },
  });
  expect(spots[1]?.id).toBe("3");
  const bad = await failure(
    client(() => reply([{ spotName: "Missing ID" }])).points.search({
      city: "test",
    }),
  );
  expect(bad.kind).toBe("malformed-response");
});

test("E-Post detail, nearest endpoints and return-address continuation preserve distinct shapes", async () => {
  const point = {
    id: 44,
    description: "Test",
    city_id: 5,
    recepient_notes: "synthetic",
    building: 4,
    location: { lat: 31.2, lng: 35.2 },
    city: { id: 5, name: "Test City" },
    street: { id: "009", name: "Test Street", name_synonim: "Alt" },
    distance: 12.1,
  };
  const sent: unknown[] = [];
  const sdk = client(async (r) => {
    const url = new URL(r.url);
    sent.push([
      r.method,
      url.pathname,
      url.search,
      r.headers.has("authorization"),
      r.method === "POST" ? await r.json() : null,
    ]);
    if (url.pathname.includes("/info/")) return reply(point);
    if (url.pathname.includes("/nearest/")) return reply([point]);
    if (url.pathname.includes("/nearest-available/"))
      return reply({ someFutureShape: [point] });
    return new Response(null, { status: 204 });
  });
  const result = await sdk.points.get("008", "44");
  expect(result).toMatchObject({
    id: "44",
    notes: "synthetic",
    city: "Test City",
    street: "Test Street",
    latitude: 31.2,
    raw: point,
  });
  expect((await sdk.points.nearest("182", { cityId: 5 })).points).toEqual([
    result,
  ]);
  const nearby = await sdk.points.nearestAvailable("008");
  expect(nearby.points).toBeUndefined();
  expect(nearby.raw).toEqual({ someFutureShape: [point] });
  await sdk.points.continueDelivery("008", {
    cityId: 5,
    streetId: "009",
    building: 3,
    entrance: "",
    floor: "2",
    apartment: "04",
  });
  await sdk.points.changeFor230("008", 44);
  expect(sent).toEqual([
    ["GET", "/rest/v2/epost-points/info/008/44", "", false, null],
    ["GET", "/rest/v2/epost-points/nearest/182", "?city_id=5", false, null],
    ["GET", "/rest/v2/epost-points/nearest-available/008", "", true, null],
    [
      "POST",
      "/rest/v2/epost-points/create-continue-action/008",
      "",
      false,
      {
        receiver_city_id: 5,
        receiver_street_id: "009",
        receiver_building: 3,
        receiver_entrance: "",
        receiver_floor: "2",
        receiver_appartment: "04",
      },
    ],
    [
      "PUT",
      "/rest/v2/epost-points/change-epost-for-230/008/44",
      "",
      false,
      null,
    ],
  ]);
});

test("city and street delta queries, synonyms and unparsed routing line", async () => {
  const sent: unknown[] = [];
  const sdk = client(
    (r) => {
      const url = new URL(r.url);
      sent.push(Object.fromEntries(url.searchParams));
      const common = {
        city_code: 111,
        city_name: "Test city",
        line_number: 12,
        area_code: 1,
      };
      if (url.pathname.endsWith("cities"))
        return reply([{ ...common, main_synonym: 8 }]);
      if (url.pathname.endsWith("streets"))
        return reply([
          {
            ...common,
            street_code: "003",
            street_name: "Test",
            street_name_synonym: "Alias",
          },
        ]);
      return reply("001-02");
    },
    { environment: "production" },
  );
  expect(
    (await sdk.addresses.citiesChangedSince("2027-10-01"))[0],
  ).toMatchObject({ cityCode: "111", mainSynonym: "8", lineNumber: "12" });
  expect(
    (await sdk.addresses.streetsChangedSince("2027-10-01"))[0],
  ).toMatchObject({ streetCode: "003", synonym: "Alias" });
  expect(
    await sdk.addresses.line({
      city: "עיר",
      street: "בדיקה",
      houseNumber: "2א",
      withSortingArea: false,
    }),
  ).toBe("001-02");
  expect(sent).toEqual([
    { fromDate: "2027-10-01" },
    { fromDate: "2027-10-01" },
    {
      cityName: "עיר",
      streetName: "בדיקה",
      houseNumber: "2א",
      withSortingArea: "false",
    },
  ]);
  const sandbox = client(() => new Response("001-02"));
  expect(await sandbox.addresses.line({ city: "A", street: "B" })).toBe(
    "001-02",
  );
  expect(
    (
      await failure(
        sandbox.addresses.line({ city: "A", street: "B", houseNumber: "5" }),
      )
    ).outcome,
  ).toBe("not-sent");
});

import { z } from "zod";
import type { Transport } from "../transport.js";
import {
  direction,
  flag,
  nonBlank,
  numberOrText,
  positive,
  randomCode,
} from "../internal/validation.js";

const text = z.string().nullish();
const id = numberOrText.nullish();
const coordinate = z.union([z.string(), z.number()]).nullish();
const cityChange = z.looseObject({
  city_code: numberOrText,
  city_name: z.string(),
  main_synonym: numberOrText,
  line_number: numberOrText,
  area_code: numberOrText,
});
const streetChange = z.looseObject({
  city_code: numberOrText,
  city_name: z.string(),
  street_code: numberOrText,
  street_name: z.string(),
  street_name_synonym: z.string(),
  line_number: numberOrText,
  area_code: numberOrText,
});
const addressLine = z.strictObject({
  cityName: nonBlank,
  streetName: nonBlank,
  houseNumber: z.string().optional(),
  withSortingArea: z.boolean().optional(),
});
const since = z.strictObject({ fromDate: nonBlank });
const shortPoint = z.looseObject({
  n_code: z.union([positive, nonBlank]),
  name: z.string(),
  city_code: id,
  city: text,
  street_code: id,
  street: text,
  house: id,
  latitude: coordinate,
  longitude: coordinate,
  zipcode: text,
  type: text,
  remarks: text,
  mesirot_yn: flag,
  ahzarot_yn: flag,
});
const pointSearch = z.strictObject({
  clientId: nonBlank,
  city: text,
  shipmentDirection: direction.nullish(),
  language: text,
  street: text,
  home: z.int().nullish(),
  openingHoursFormat: z.boolean().nullish(),
});
const openingDay = z.looseObject({
  day: z.string(),
  trading: z.boolean(),
  open: z.string(),
  close: z.string(),
});
const spot = z.looseObject({
  spotId: z.union([positive, nonBlank]),
  spotName: text,
  spotType: id,
  country: text,
  state: text,
  city: text,
  street: text,
  houseNo: id,
  spotAddress: text,
  postCode: text,
  optionalReturn: text,
  spotDistance: z.number().nullish(),
  spotDistanceText: text,
  spotRemarks: text,
  latitude: coordinate,
  longitude: coordinate,
  sortingAreaCode: id,
  sortingCode: id,
  openingHours: z.array(openingDay).nullish(),
});
export const pointDetails = z.looseObject({
  id: z.union([positive, nonBlank]),
  description: z.string(),
  city_id: id,
  building: id,
  recepient_notes: text,
  location: z.looseObject({ lat: z.number(), lng: z.number() }).nullish(),
  city: z
    .looseObject({ id: numberOrText, name: z.string(), short_name: text })
    .nullish(),
  street: z
    .looseObject({
      id: numberOrText,
      city_id: id,
      name: z.string(),
      name_synonim: text,
    })
    .nullish(),
  distance: z.number().nullish(),
});
const point = z.strictObject({ random_code: randomCode, epost_id: positive });
const continuation = z.strictObject({
  random_code: randomCode,
  receiver_city_id: positive,
  receiver_street_id: nonBlank,
  receiver_building: z.int(),
  receiver_entrance: z.string(),
  receiver_floor: z.string(),
  receiver_appartment: z.string(),
});
const cityFilter = z.int().optional();

export type CityChangeResponse = z.output<typeof cityChange>;
export type StreetChangeResponse = z.output<typeof streetChange>;
export type PointListRow = z.output<typeof shortPoint>;
export type PointSearchRow = z.output<typeof spot>;
export type PointDetailResponse = z.output<typeof pointDetails>;
export type OpeningDay = z.output<typeof openingDay>;
export type PointSearchBody = z.output<typeof pointSearch>;

export function locationOperations({ operation: op, environment }: Transport) {
  const routing = addressLine.refine(
    (query) => environment === "production" || query.houseNumber === undefined,
    { path: ["houseNumber"] },
  );
  return {
    getCityChanges: op(
      "getCityChanges",
      since,
      (query) => ({ method: "GET", path: "address/changes/cities", query }),
      z.array(cityChange),
    ),
    getStreetChanges: op(
      "getStreetChanges",
      since,
      (query) => ({ method: "GET", path: "address/changes/streets", query }),
      z.array(streetChange),
    ),
    getAddressLine: op(
      "getAddressLine",
      routing,
      (query) => ({
        method: "GET",
        path: "address/line-by-address",
        query,
        format: "text",
      }),
      z.string(),
    ),
    listPoints: op(
      "listPoints",
      z.strictObject({
        city: z.string().optional(),
        language: z.string().optional(),
      }),
      (query) => ({ method: "GET", path: "epost-points", query }),
      z.array(shortPoint),
    ),
    searchPoints: op(
      "searchPoints",
      pointSearch,
      (json) => ({
        method: "POST",
        path: "epost-points/get-list-by-address",
        json,
        readOnly: true,
      }),
      z.array(spot),
    ),
    getPoint: op(
      "getPoint",
      point,
      ({ random_code, epost_id }) => ({
        method: "GET",
        path: "epost-points/info/" + random_code + "/" + epost_id,
        anonymous: true,
      }),
      pointDetails,
    ),
    nearestPoints: op(
      "nearestPoints",
      z.strictObject({ parcel_id: positive, city_id: cityFilter }),
      ({ parcel_id, ...query }) => ({
        method: "GET",
        path: "epost-points/nearest/" + parcel_id,
        query,
        anonymous: true,
      }),
      z.unknown(),
    ),
    nearestAvailablePoints: op(
      "nearestAvailablePoints",
      z.strictObject({ random_code: randomCode, city_id: cityFilter }),
      ({ random_code, ...query }) => ({
        method: "GET",
        path: "epost-points/nearest-available/" + random_code,
        query,
      }),
      z.unknown(),
    ),
    continueDelivery: op(
      "continueDelivery",
      continuation,
      ({ random_code, ...json }) => ({
        method: "POST",
        path: "epost-points/create-continue-action/" + random_code,
        json,
        anonymous: true,
        format: "opaque",
      }),
      z.unknown(),
    ),
    changePointFor230: op(
      "changePointFor230",
      point,
      ({ random_code, epost_id }) => ({
        method: "PUT",
        path:
          "epost-points/change-epost-for-230/" + random_code + "/" + epost_id,
        anonymous: true,
        format: "opaque",
      }),
      z.unknown(),
    ),
  };
}

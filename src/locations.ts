import { z } from "zod";
import {
  asText,
  date,
  fromFlag,
  nonBlank,
  numericId,
  parseInput,
  positive,
} from "./internal/validation.js";
import { directions } from "./reference/services.js";
import type { RequestOptions } from "./transport.js";
import type { HfdOperations } from "./wire/index.js";
import {
  pointDetails,
  type CityChangeResponse,
  type StreetChangeResponse,
  type PointListRow,
  type PointSearchRow,
  type PointDetailResponse,
  type OpeningDay,
} from "./wire/locations.js";

export interface CityChange {
  cityCode: string;
  city: string;
  mainSynonym: string;
  lineNumber: string;
  areaCode: string;
  raw: CityChangeResponse;
}
export interface StreetChange {
  cityCode: string;
  city: string;
  streetCode: string;
  street: string;
  synonym: string;
  lineNumber: string;
  areaCode: string;
  raw: StreetChangeResponse;
}
export interface RoutingAddress {
  city: string;
  street: string;
  /** Available in the production schema only. */
  houseNumber?: string;
  withSortingArea?: boolean;
}

export function addressApi(raw: HfdOperations) {
  return {
    async citiesChangedSince(
      fromDate: string,
      options?: RequestOptions,
    ): Promise<CityChange[]> {
      const rows = await raw.getCityChanges(
        { fromDate: parseInput(date, fromDate, "getCityChanges") },
        options,
      );
      return rows.map((row) => ({
        cityCode: String(row.city_code),
        city: row.city_name,
        mainSynonym: String(row.main_synonym),
        lineNumber: String(row.line_number),
        areaCode: String(row.area_code),
        raw: row,
      }));
    },
    async streetsChangedSince(
      fromDate: string,
      options?: RequestOptions,
    ): Promise<StreetChange[]> {
      const rows = await raw.getStreetChanges(
        { fromDate: parseInput(date, fromDate, "getStreetChanges") },
        options,
      );
      return rows.map((row) => ({
        cityCode: String(row.city_code),
        city: row.city_name,
        streetCode: String(row.street_code),
        street: row.street_name,
        synonym: row.street_name_synonym,
        lineNumber: String(row.line_number),
        areaCode: String(row.area_code),
        raw: row,
      }));
    },
    /** The routing line and optional sorting area are returned as HFD text. */
    async line(input: RoutingAddress, options?: RequestOptions) {
      return raw.getAddressLine(
        {
          cityName: input.city,
          streetName: input.street,
          houseNumber: input.houseNumber,
          withSortingArea: input.withSortingArea,
        },
        options,
      );
    },
  };
}

export interface PointListFilters {
  /** City name or code. Omit to request all points. */
  city?: string | number;
  language?: string;
}
const pointQuery = z.strictObject({
  city: nonBlank.optional(),
  street: nonBlank.optional(),
  houseNumber: z.int().nonnegative().optional(),
  direction: z.enum(["delivery", "return"]).optional(),
  language: nonBlank.optional(),
  includeOpeningHours: z.boolean().optional(),
});
export type PointSearch = z.input<typeof pointQuery>;
export interface PickupPoint {
  id: string;
  name: string;
  type: string | undefined;
  city: string | undefined;
  cityCode: string | undefined;
  street: string | undefined;
  streetCode: string | undefined;
  houseNumber: string | undefined;
  postalCode: string | undefined;
  latitude: number | string | undefined;
  longitude: number | string | undefined;
  remarks: string | undefined;
  acceptsDeliveries: boolean | undefined;
  acceptsReturns: boolean | undefined;
  raw: PointListRow;
}
export interface PointSearchResult {
  id: string;
  name: string | undefined;
  type: string | number | undefined;
  address: string | undefined;
  city: string | undefined;
  street: string | undefined;
  houseNumber: string | undefined;
  postalCode: string | undefined;
  remarks: string | undefined;
  latitude: number | string | undefined;
  longitude: number | string | undefined;
  distance: number | undefined;
  distanceText: string | undefined;
  openingHours: OpeningDay[] | undefined;
  raw: PointSearchRow;
}
export interface PointDetails {
  id: string;
  name: string;
  city: string | undefined;
  street: string | undefined;
  houseNumber: string | undefined;
  notes: string | undefined;
  latitude: number | undefined;
  longitude: number | undefined;
  distance: number | undefined;
  raw: PointDetailResponse;
}
export interface NearestPoints {
  /** Populated only when the reply is an array matching the point detail schema. */
  points: PointDetails[] | undefined;
  raw: unknown;
}
function info(row: PointDetailResponse): PointDetails {
  return {
    id: String(row.id),
    name: row.description,
    city: row.city?.name,
    street: row.street?.name,
    houseNumber: asText(row.building),
    notes: row.recepient_notes ?? undefined,
    latitude: row.location?.lat,
    longitude: row.location?.lng,
    distance: row.distance ?? undefined,
    raw: row,
  };
}

function nearest(raw: unknown): NearestPoints {
  const result = z.array(pointDetails).safeParse(raw);
  return { points: result.success ? result.data.map(info) : undefined, raw };
}

export interface ContinueDelivery {
  cityId: number;
  streetId: string;
  building: number;
  entrance: string;
  floor: string;
  apartment: string;
}

const listFilters = z.strictObject({
  city: z.union([positive, nonBlank]).optional(),
  language: nonBlank.optional(),
});

export function pointApi(raw: HfdOperations, clientNumber: number) {
  return {
    async list(
      input: PointListFilters = {},
      options?: RequestOptions,
    ): Promise<PickupPoint[]> {
      const query = parseInput(listFilters, input, "listPoints");
      const rows = await raw.listPoints(
        { city: asText(query.city), language: query.language },
        options,
      );
      return rows.map((row) => ({
        id: String(row.n_code),
        name: row.name,
        type: row.type ?? undefined,
        city: row.city ?? undefined,
        cityCode: asText(row.city_code),
        street: row.street ?? undefined,
        streetCode: asText(row.street_code),
        houseNumber: asText(row.house),
        postalCode: row.zipcode ?? undefined,
        latitude: row.latitude ?? undefined,
        longitude: row.longitude ?? undefined,
        remarks: row.remarks ?? undefined,
        acceptsDeliveries: fromFlag(row.mesirot_yn),
        acceptsReturns: fromFlag(row.ahzarot_yn),
        raw: row,
      }));
    },
    async search(
      input: PointSearch,
      options?: RequestOptions,
    ): Promise<PointSearchResult[]> {
      const query = parseInput(pointQuery, input, "searchPoints");
      const rows = await raw.searchPoints(
        {
          clientId: String(clientNumber),
          city: query.city,
          street: query.street,
          home: query.houseNumber,
          shipmentDirection: directions[query.direction ?? "delivery"],
          language: query.language ?? "HE",
          openingHoursFormat: query.includeOpeningHours ?? false,
        },
        options,
      );
      return rows.map((row) => ({
        id: String(row.spotId),
        name: row.spotName ?? undefined,
        type: row.spotType ?? undefined,
        address: row.spotAddress ?? undefined,
        city: row.city ?? undefined,
        street: row.street ?? undefined,
        houseNumber: asText(row.houseNo),
        postalCode: row.postCode ?? undefined,
        remarks: row.spotRemarks ?? undefined,
        latitude: row.latitude ?? undefined,
        longitude: row.longitude ?? undefined,
        distance: row.spotDistance ?? undefined,
        distanceText: row.spotDistanceText ?? undefined,
        openingHours: row.openingHours ?? undefined,
        raw: row,
      }));
    },
    async get(
      randomCode: string,
      pointId: string | number,
      options?: RequestOptions,
    ): Promise<PointDetails> {
      return info(
        await raw.getPoint(
          {
            random_code: randomCode,
            epost_id: parseInput(numericId, pointId, "getPoint"),
          },
          options,
        ),
      );
    },
    async nearest(
      parcelId: string | number,
      options: RequestOptions & { cityId?: number } = {},
    ): Promise<NearestPoints> {
      return nearest(
        await raw.nearestPoints(
          {
            parcel_id: parseInput(numericId, parcelId, "nearestPoints"),
            city_id: options.cityId,
          },
          options,
        ),
      );
    },
    async nearestAvailable(
      randomCode: string,
      options: RequestOptions & { cityId?: number } = {},
    ): Promise<NearestPoints> {
      return nearest(
        await raw.nearestAvailablePoints(
          { random_code: randomCode, city_id: options.cityId },
          options,
        ),
      );
    },
    /** Account-specific continue-action workflow, not a general address update. */
    continueDelivery: (
      randomCode: string,
      input: ContinueDelivery,
      options?: RequestOptions,
    ) =>
      raw.continueDelivery(
        {
          random_code: randomCode,
          receiver_city_id: input.cityId,
          receiver_street_id: input.streetId,
          receiver_building: input.building,
          receiver_entrance: input.entrance,
          receiver_floor: input.floor,
          receiver_appartment: input.apartment,
        },
        options,
      ),
    /** The contract calls this operation change-epost-for-230. Confirm eligibility with HFD. */
    async changeFor230(
      randomCode: string,
      pointId: string | number,
      options?: RequestOptions,
    ) {
      return raw.changePointFor230(
        {
          random_code: randomCode,
          epost_id: parseInput(numericId, pointId, "changePointFor230"),
        },
        options,
      );
    },
  };
}

export type PointsApi = ReturnType<typeof pointApi>;
export type AddressesApi = ReturnType<typeof addressApi>;

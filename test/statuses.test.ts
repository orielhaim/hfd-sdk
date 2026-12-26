import { describe, expect, test } from "bun:test";
import {
  statuses,
  getStatus,
  interpretStatus,
  isDeliveredStatus,
  isReturnStatus,
  isActiveStatus,
  isFailedDeliveryAttempt,
  withStatusLabels,
  services,
  cargoTypes,
  paymentMethods,
  shipmentTypes,
  creationErrors,
  cancellationErrors,
  type KnownStatusCode,
} from "../src/reference/index.js";
import { client, reply } from "./support.js";

const expectedByStage: KnownStatusCode[][] = [
  [
    2, 14, 26, 40, 41, 45, 55, 56, 58, 59, 67, 68, 76, 81, 88, 91, 114, 141,
    200, 210, 221, 231, 300, 301, 302, 341, 441, 508, 523, 641, 741, 800, 841,
    910, 911, 941,
  ],
  [1, 3, 4, 5, 6, 7, 9, 10, 11, 15, 19, 38, 119, 444, 590],
  [8, 13, 16, 17, 18, 100, 101, 102, 103, 416],
  [
    12, 21, 22, 23, 24, 25, 49, 52, 71, 72, 73, 74, 75, 121, 122, 124, 150, 171,
    172, 173, 174, 175, 250, 271, 272, 273, 274, 275, 291, 292, 293, 294, 295,
    321, 350, 371, 372, 373, 374, 375, 400, 420, 421, 423, 425, 450, 509, 521,
    621, 671, 672, 673, 674, 675, 721, 750, 771, 772, 773, 774, 775, 801, 821,
    850, 871, 872, 873, 874, 875, 921, 950, 971, 972, 973, 974, 975, 1021, 1121,
    1221, 1321, 1421, 1521, 1621,
  ],
  [
    27, 28, 29, 30, 31, 32, 39, 48, 57, 60, 61, 62, 63, 64, 65, 66, 69, 70, 118,
    131, 310, 320, 455,
  ],
  [33, 35, 43, 90, 429],
  [99],
];

describe("offline references", () => {
  test("all stage memberships and every individual lookup", () => {
    expect(statuses.all).toHaveLength(173);
    expect(Object.isFrozen(statuses.all)).toBe(true);
    expect(new Set(statuses.all.map((row) => row.code)).size).toBe(173);
    for (const [stage, codes] of expectedByStage.entries()) {
      expect(
        statuses.all
          .filter((entry) => entry.epostStage === (stage || null))
          .map((entry) => entry.code),
      ).toEqual(codes);
      for (const code of codes) {
        const row = getStatus(code);
        expect(row?.hebrew).toMatch(/[א-ת]/);
        expect(row?.english).toMatch(/[A-Za-z]/);
        expect(row?.original).toBeUndefined();
        expect(Object.isFrozen(row)).toBe(true);
        expect(getStatus(String(code))).toBe(row);
        expect(interpretStatus(code)).toEqual({
          known: true,
          code,
          definition: row,
        });
      }
    }
  });
  test("ambiguous, failed and return events do not become delivered", () => {
    expect(
      statuses.all.filter(isDeliveredStatus).map((entry) => entry.code),
    ).toEqual([90]);
    expect(isDeliveredStatus("99")).toBe(false);
    expect(isDeliveredStatus(310)).toBe(false);
    expect(isReturnStatus(508)).toBe(true);
    expect(isReturnStatus(35)).toBe(true);
    expect(isReturnStatus(90)).toBe(false);
    expect(isActiveStatus(27)).toBe(true);
    expect(isActiveStatus(99)).toBe(false);
    expect(isFailedDeliveryAttempt(64)).toBe(true);
    expect(isFailedDeliveryAttempt(58)).toBe(false);
    expect(isFailedDeliveryAttempt(65)).toBe(false);
    expect(getStatus(750)?.english).toContain("Karmiel");
    expect(getStatus(850)?.english).toContain("Caesarea");
    expect(getStatus(874)?.english).toContain("Wednesday");
  });
  test("numeric spelling survives, unknown codes are never coerced into a stage", () => {
    expect(interpretStatus(" 005 ")).toEqual({
      known: true,
      code: " 005 ",
      definition: getStatus(5),
    });
    for (const code of [
      "",
      "5.0",
      "5e0",
      "0x5",
      "__proto__",
      "NEW/CODE",
      0,
      230,
      123456,
    ]) {
      const status = interpretStatus(code);
      expect(status).toEqual({ code, known: false, definition: undefined });
      expect(isDeliveredStatus(status)).toBe(false);
      expect(isActiveStatus(status)).toBe(false);
    }
  });
  test("caller-owned display text stays isolated, even after mutation", async () => {
    const row = {
      code: 5,
      labelHe: "תווית בדיקה",
      shortLabelHe: "קצר לדוגמה",
      description: "דוגמה / fixture",
    };
    const privateCatalog = withStatusLabels([row]);
    row.description = "changed";
    expect(privateCatalog.get(5)?.original?.description).toBe(
      "דוגמה / fixture",
    );
    expect(() => withStatusLabels([row, row])).toThrow(TypeError);
    expect(() => withStatusLabels([{ ...row, code: 98765 }])).toThrow(
      TypeError,
    );
    const sdk = client(
      () => reply({ ship_no: "007", status: [{ status_code: "5" }] }),
      { statusCatalog: privateCatalog },
    );
    const detail = await sdk.tracking.get("007");
    expect(detail.history[0]?.status.definition?.original?.labelHe).toBe(
      row.labelHe,
    );
    expect(statuses.get(5)?.original).toBeUndefined();
  });
  test("service codes and creation diagnostics are available offline", () => {
    expect(Object.keys(services)).toHaveLength(7);
    expect(services.pickupReturn.cargoType).toBe(cargoTypes.pickupPoint);
    expect(services.exchange.shipmentType).toBe(shipmentTypes.combined);
    expect(services.checkOnDelivery.payment).toBe(paymentMethods.check);
    expect(Object.keys(creationErrors)).toHaveLength(17);
    expect(cancellationErrors[104]).toContain("prevents cancellation");
    expect(interpretStatus(104).known).toBe(false);
  });
});

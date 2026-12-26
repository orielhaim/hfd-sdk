import {
  createHfdClient,
  HfdError,
  type CreateShipment,
  type HfdClientOptions,
  type HfdFetch,
} from "../src/index.js";

export const baseShipment = {
  ordererName: "Test Shop",
  reference1: "00001234",
  reference2: "EXAMPLE-0012",
  recipient: {
    name: "נמען לדוגמה",
    phone: "0500000000",
    email: "recipient@example.test",
    address: { city: "ירושלים", street: "רחוב הבדיקה", houseNumber: "7א" },
  },
};
export const delivery = {
  ...baseShipment,
  service: "delivery",
} satisfies CreateShipment;

export function client(
  handler: (...args: Parameters<HfdFetch>) => Response | Promise<Response>,
  options: Partial<Omit<HfdClientOptions, "fetch">> = {},
) {
  return createHfdClient({
    token: "synthetic-test-token",
    clientNumber: 1234,
    readRetries: 0,
    ...options,
    fetch: async (request, init) => handler(request, init),
  });
}

export function reply(value: unknown, status = 200, headers?: HeadersInit) {
  return Response.json(value, { status, ...(headers ? { headers } : {}) });
}

export async function failure(promise: Promise<unknown>): Promise<HfdError> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof HfdError) return error;
    throw error;
  }
  throw new Error("Expected the SDK to reject");
}

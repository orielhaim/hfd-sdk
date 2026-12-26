import { expect, test } from "bun:test";
import {
  createHfdClient,
  HfdError,
  type HfdClientOptions,
  type HfdClient,
} from "../src/index.js";
import { client, delivery, failure, reply } from "./support.js";

test("custom transport abort and timeout failures are classified without exposing a reason", async () => {
  for (const [name, kind] of [
    ["AbortError", "aborted"],
    ["TimeoutError", "timeout"],
  ] as const) {
    let calls = 0;
    const sdk = client(
      () => {
        calls++;
        throw new DOMException("private reason", name);
      },
      { readRetries: 2 },
    );
    const err = await failure(sdk.shipments.cancel("14"));
    expect(err).toMatchObject({ kind, outcome: "unknown", retryable: false });
    expect(err.message).not.toContain("private reason");
    expect(calls).toBe(1);
  }
});

test("a timed-out read can recover with a fresh signal", async () => {
  const signals: AbortSignal[] = [];
  const sdk = client(
    (request) => {
      signals.push(request.signal);
      return signals.length === 1
        ? new Promise<Response>(() => {})
        : reply({ ship_no: "713" });
    },
    { readRetries: 1, timeoutMs: 50 },
  );
  expect((await sdk.tracking.get(713)).shipmentNumber).toBe("713");
  expect(signals).toHaveLength(2);
  expect(signals[0]?.aborted).toBe(true);
  expect(signals[1]?.aborted).toBe(false);
});

test("instances isolate credentials, account and environment with no initialization requests", async () => {
  const seen: string[] = [];
  const options: HfdClientOptions = {
    token: "first-token",
    clientNumber: 21,
    fetch: async (r) => {
      const body: unknown = await r.json();
      if (!body || typeof body !== "object" || !("clientNumber" in body))
        throw new Error("Missing client");
      seen.push(
        new URL(r.url).origin +
          " " +
          r.headers.get("authorization") +
          " " +
          String(body.clientNumber),
      );
      return reply({ shipmentNumber: 41 });
    },
  };
  const first = createHfdClient(options);
  options.clientNumber = 37;
  options.token = "second-token";
  options.environment = "production";
  const second = createHfdClient(options);
  expect(seen).toBeEmpty();
  await Promise.all([
    first.shipments.create(delivery),
    second.shipments.create(delivery),
  ]);
  expect(seen.sort()).toEqual([
    "https://api-test.hfd.co.il Bearer first-token 21",
    "https://api.hfd.co.il Bearer second-token 37",
  ]);
  expect(JSON.stringify(first)).not.toContain("first-token");
});

test("invalid configuration, disallowed origins and unsafe path components fail locally", async () => {
  const options = { token: "token", clientNumber: 2 };
  for (const change of [
    { token: "Bearer example" },
    { token: "abc\ndef" },
    { token: "" },
    { clientNumber: 0 },
    { clientNumber: 1.5 },
    { clientNumber: 100000000 },
    { timeoutMs: 0 },
    { timeoutMs: NaN },
    { readRetries: 6 },
    { readRetries: 0.5 },
    { maxResponseBytes: -1 },
  ]) {
    expect(() => createHfdClient({ ...options, ...change })).toThrow(HfdError);
  }
  for (const baseUrl of [
    "http://outside.example",
    "file:///etc",
    "https://user:pass@example.test",
    "https://proxy.example/path",
    "https://api.hfd.co.il",
    "https://example.test?apiKey=123",
    "https://example.test/#private",
    "bogus",
  ]) {
    expect(() => createHfdClient({ ...options, baseUrl })).toThrow(HfdError);
  }
  let calls = 0;
  const sdk = client(() => {
    calls++;
    return reply({});
  });
  for (const id of [
    "",
    " ",
    ".",
    "..",
    "a/b",
    "a\\b",
    "%2e%2e",
    "%252f",
    "\nreq",
    "\ud800",
    0,
    Number.MAX_SAFE_INTEGER + 1,
  ]) {
    expect((await failure(sdk.tracking.get(id))).kind).toBe("validation");
  }
  expect((await failure(sdk.tracking.get(1, { timeoutMs: 0 }))).kind).toBe(
    "validation",
  );
  expect(calls).toBe(0);
});

test("trusted custom origin, path encoding, query isolation and redirect protection", async () => {
  let sent: Request | undefined;
  let credentials: RequestCredentials | undefined;
  const sdk = client(
    (request, init) => {
      sent = request;
      credentials = init?.credentials ?? request.credentials;
      return reply({ ship_no: 9 });
    },
    { baseUrl: "http://127.0.0.1:5555" },
  );
  await sdk.shipments.get("א 1?hidden=1#X");
  expect(sent?.url).toBe(
    "http://127.0.0.1:5555/rest/v2/shipments/%D7%90%201%3Fhidden%3D1%23X?without-personal-details=true",
  );
  expect(sent?.redirect).toBe("error");
  expect(credentials).toBe("omit");
  expect(sent?.cache).toBe("no-store");
});

test("HTTP classification also works when the error page is not JSON", async () => {
  for (const [status, kind] of [
    [400, "validation"],
    [401, "authentication"],
    [403, "authorization"],
    [404, "not-found"],
    [408, "timeout"],
    [409, "conflict"],
    [422, "validation"],
    [429, "rate-limit"],
    [500, "provider"],
    [502, "provider"],
    [503, "provider"],
  ] as const) {
    const error = await failure(
      client(() => new Response("<html>oops</html>", { status })).tracking.get(
        91,
      ),
    );
    expect(error).toMatchObject({ kind, httpStatus: status, outcome: "read" });
    expect(error.retryable).toBe([408, 429, 500, 502, 503].includes(status));
    expect(error.message).not.toContain("html");
  }
  const fastapi = await failure(
    client(() =>
      reply(
        {
          detail: [
            {
              loc: ["body", "phone"],
              msg: "bad value",
              input: "private-value",
            },
          ],
        },
        422,
      ),
    ).shipments.create(delivery),
  );
  expect(fastapi.providerMessage).toBe("bad value");
  expect(fastapi.outcome).toBe("rejected");
});

test("errors and inspection never include credentials or request data by default", async () => {
  const token = "synthetic-test-token";
  const privateData = "sensitive-person@example.test";
  const sdk = client(() =>
    reply({
      shipmentNumber: 0,
      errorCode: "600",
      existingShipmentNumber: "00178",
      errorMessage: privateData + " " + token + " Bearer additional-secret",
    }),
  );
  const error = await failure(sdk.shipments.create(delivery));
  expect(error.providerMessage).toContain(privateData);
  expect(error.providerMessage).not.toContain(token);
  expect(error.providerMessage).not.toContain("additional-secret");
  expect(error.existingShipmentNumber).toBe("00178");
  for (const inspected of [
    JSON.stringify(error),
    String(error),
    error.stack ?? "",
    Bun.inspect(error),
  ]) {
    for (const secret of [
      token,
      privateData,
      "additional-secret",
      "00178",
      delivery.reference2,
    ])
      expect(inspected).not.toContain(secret);
  }
  const network = await failure(
    client(() => {
      throw new TypeError(privateData + " " + token);
    }).tracking.get("0029"),
  );
  expect(network.kind).toBe("network");
  expect(network.cause).toBeUndefined();
  expect(Bun.inspect(network)).not.toContain(privateData);
});

test("only transient reads including the two read-only POSTs retry", async () => {
  for (const run of [
    (sdk: HfdClient) => sdk.tracking.get(85),
    (sdk: HfdClient) =>
      sdk.tracking.search({ fromDate: "2027-09-05", statuses: [5] }),
    (sdk: HfdClient) => sdk.points.search({ city: "חיפה" }),
  ]) {
    const bodies: string[] = [];
    const sdk = client(
      async (r) => {
        bodies.push(await r.text());
        if (bodies.length === 1)
          return reply({ details: "retry later" }, 429, { "Retry-After": "0" });
        if (bodies.length === 2) return reply({}, 503, { "Retry-After": "0" });
        return reply(r.method === "GET" ? { ship_no: "85" } : []);
      },
      { readRetries: 2 },
    );
    await run(sdk);
    expect(bodies).toHaveLength(3);
    expect(new Set(bodies).size).toBe(1);
  }
  let calls = 0;
  const retry = client(
    () => {
      if (++calls === 1) throw new TypeError("offline");
      return reply({ ship_no: "11" });
    },
    { readRetries: 1 },
  );
  expect((await retry.tracking.get(11)).shipmentNumber).toBe("11");
  expect(calls).toBe(2);
});

test("no retry on permanent HTTP failures, malformed successes, or long Retry-After", async () => {
  for (const response of [
    () => reply({}, 401),
    () => reply({}, 422),
    () => reply({ shgiya_yn: "y" }),
    () => reply({}),
    () => reply({}, 429, { "Retry-After": "31" }),
    () =>
      reply({}, 503, {
        "retry-after": new Date(Date.now() + 90_000).toUTCString(),
      }),
  ]) {
    let calls = 0;
    const err = await failure(
      client(
        () => {
          calls++;
          return response();
        },
        { readRetries: 2 },
      ).tracking.get(91),
    );
    expect(calls).toBe(1);
    if (err.httpStatus === 429 || err.httpStatus === 503)
      expect(err.retryAfterMs).toBeGreaterThan(30_000);
  }
});

test("mutations never replay through Ky, including PUT and DELETE", async () => {
  const mutations = [
    (sdk: HfdClient) => sdk.shipments.create(delivery),
    (sdk: HfdClient) => sdk.shipments.cancel("000123"),
    (sdk: HfdClient) => sdk.shipments.update(3, { city: "Test" }),
    (sdk: HfdClient) =>
      sdk.tracking.report([{ shipmentNumber: "56", statusCode: 5 }]),
    (sdk: HfdClient) => sdk.documents.remove("123", "file.txt"),
    (sdk: HfdClient) =>
      sdk.imports.file({ file: new Blob(["a"]), data: "test" }),
  ];
  for (const run of mutations) {
    for (const make of [
      () => reply({}, 503, { "Retry-After": "0" }),
      () => {
        throw new TypeError("lost reply");
      },
      () => reply({}, 408),
      () => new Response("<html>proxy error</html>", { status: 200 }),
    ]) {
      let calls = 0;
      const sdk = client(
        () => {
          calls++;
          return make();
        },
        { readRetries: 5 },
      );
      const error = await failure(run(sdk));
      expect(error.outcome).toBe("unknown");
      expect(error.retryable).toBe(false);
      expect(calls).toBe(1);
    }
  }
});

test("pre-abort, in-flight cancellation and custom signal reasons remain distinct", async () => {
  const ctrl = new AbortController();
  let calls = 0;
  const started = Promise.withResolvers<void>();
  const sdk = client(async (r) => {
    calls++;
    started.resolve();
    return new Promise<Response>((_, reject) =>
      r.signal.addEventListener("abort", () =>
        reject(new DOMException("Cancelled", "AbortError")),
      ),
    );
  });
  const before = await failure(
    sdk.shipments.create(delivery, { signal: AbortSignal.abort("private") }),
  );
  expect(before).toMatchObject({ kind: "aborted", outcome: "not-sent" });
  expect(calls).toBe(0);
  const pending = failure(
    sdk.shipments.create(delivery, { signal: ctrl.signal }),
  );
  await started.promise;
  ctrl.abort("private");
  const during = await pending;
  expect(during).toMatchObject({ kind: "aborted", outcome: "unknown" });
  expect(during.message).not.toContain("private");
  expect(calls).toBe(1);
});

test("timer covers stalled fetch and stalled body, even with uncooperative fetch", async () => {
  let calls = 0;
  const hanging = client(
    async () => {
      calls++;
      return new Promise<Response>(() => {});
    },
    { readRetries: 2, timeoutMs: 1000 },
  );
  expect(
    await failure(hanging.shipments.create(delivery, { timeoutMs: 20 })),
  ).toMatchObject({ kind: "timeout", outcome: "unknown", retryable: false });
  expect(calls).toBe(1);
  let cancelled = false;
  const slow = client(
    () =>
      new Response(
        new ReadableStream({
          start(controller) {
            controller.enqueue(new TextEncoder().encode('{"ship_no":'));
          },
          cancel() {
            cancelled = true;
          },
        }),
      ),
    { timeoutMs: 25 },
  );
  expect(await failure(slow.tracking.get(12))).toMatchObject({
    kind: "timeout",
    retryable: true,
  });
  expect(cancelled).toBe(true);
});

test("abort interrupts retry backoff without starting a new attempt", async () => {
  let calls = 0;
  const ctrl = new AbortController();
  const sdk = client(
    () => {
      calls++;
      setTimeout(() => ctrl.abort(), 20);
      return reply({}, 503, { "Retry-After": "20" });
    },
    { readRetries: 2 },
  );
  expect(
    (await failure(sdk.tracking.get(12, { signal: ctrl.signal }))).kind,
  ).toBe("aborted");
  expect(calls).toBe(1);
}, 1000);

test("body size limits count bytes even without Content-Length", async () => {
  const sdk = client(() => reply({ ship_no: "12", extra: "a".repeat(80) }), {
    maxResponseBytes: 32,
  });
  expect(await failure(sdk.tracking.get(12))).toMatchObject({
    kind: "response-too-large",
    outcome: "read",
    retryable: false,
  });
});

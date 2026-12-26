// Copied to an empty npm project and run under Node with the packed SDK.
import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import { createHfdClient, HfdError } from "hfd-sdk";
import { statuses, getStatus } from "hfd-sdk/reference";

const calls = [];
const server = createServer(async (request, response) => {
  let body = "";
  request.setEncoding("utf8");
  for await (const part of request) body += part;
  calls.push({
    method: request.method,
    url: request.url,
    body,
    authorization: request.headers.authorization,
  });
  response.setHeader("content-type", "application/json");
  if (request.url.endsWith("/create")) {
    response.end(
      '{"shipmentNumber":8321,"randNumber":"00512","errorCode":"0"}',
    );
  } else if (request.url.endsWith("/label")) {
    response.setHeader("content-type", "application/pdf");
    response.end(new Uint8Array([37, 80, 68, 70, 45, 49, 46, 55, 10, 255]));
  } else if (request.method === "DELETE") {
    response.writeHead(503, { "Retry-After": "0" });
    response.end('{"details":"unavailable"}');
  } else if (request.url.includes("/redirect?")) {
    response.writeHead(302, { Location: "/should-never-be-followed" });
    response.end();
  } else
    response.end(
      '{"ship_no":"8321","status":[{"status_code":90},{"status_code":"future"}]}',
    );
});
server.listen(0, "127.0.0.1");
await once(server, "listening");
try {
  const client = createHfdClient({
    baseUrl: "http://127.0.0.1:" + server.address().port,
    token: "local-fixture",
    clientNumber: 1234,
    readRetries: 0,
  });
  assert.equal(statuses.all.length, 173);
  assert.equal(getStatus(99).category, "closed");
  assert.equal(Object.keys(client.raw).length, 42);
  assert.equal(calls.length, 0);
  const result = await client.shipments.create({
    service: "delivery",
    ordererName: "Demo",
    packages: 2,
    recipient: {
      name: "Example",
      phone: "0500000000",
      address: { city: "חיפה", street: "דרך הבדיקה", houseNumber: "2" },
    },
  });
  assert.equal(result.shipmentNumber, "8321");
  assert.equal(calls[0].authorization, "Bearer local-fixture");
  assert.equal(JSON.parse(calls[0].body).packsHaloch, "2");
  assert.equal(JSON.parse(calls[0].body).cityName, "חיפה");
  const shipment = await client.tracking.get(result.shipmentNumber);
  assert.equal(
    shipment.history[0].status.definition.english,
    getStatus(90).english,
  );
  assert.equal(shipment.history[1].status.known, false);
  assert.equal(
    (await client.documents.label(result.shipmentNumber)).bytes.at(-1),
    255,
  );
  await assert.rejects(
    client.shipments.cancel(result.randomCode),
    (error) => error instanceof HfdError && error.outcome === "unknown",
  );
  await assert.rejects(client.tracking.get("redirect"), HfdError);
  assert.equal(calls.length, 5);
  assert.equal(calls[3].url, "/rest/v2/shipments/00512");
  const runtime = globalThis.Deno
    ? "Deno " + globalThis.Deno.version.deno
    : process.versions.bun
      ? "Bun " + process.versions.bun
      : "Node " + process.version;
  console.log("Packed ESM consumer passed on", runtime);
} finally {
  server.close();
  server.closeAllConnections();
}

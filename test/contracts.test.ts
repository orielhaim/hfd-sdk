import { expect, test } from "bun:test";
import { contracts } from "./contracts.js";
import { client, failure, reply } from "./support.js";

for (const environment of ["sandbox", "production"] as const) {
  test(
    "v2 paths, verbs, request encodings and bearer declarations in " +
      environment,
    async () => {
      const captured: Request[] = [];
      const sdk = client(
        (r) => {
          captured.push(r);
          return reply({}, 403);
        },
        { environment },
      );
      expect(Object.keys(contracts).sort()).toEqual(
        Object.keys(sdk.raw).sort(),
      );
      expect(Object.keys(contracts)).toHaveLength(42);
      for (const [name, [method, path, auth, call]] of Object.entries(
        contracts,
      )) {
        const error = await failure(call(sdk.raw));
        expect(error.operation).toBe(name);
        expect(error.kind).toBe("authorization");
        const request = captured.shift();
        if (!request) throw new Error("No request for " + name);
        expect(request.method).toBe(method);
        expect(new URL(request.url).pathname).toBe("/rest/v2/" + path);
        expect(new URL(request.url).hostname).toBe(
          environment === "production" ? "api.hfd.co.il" : "api-test.hfd.co.il",
        );
        expect(request.headers.get("authorization")).toBe(
          auth ? "Bearer synthetic-test-token" : null,
        );
        if (name.startsWith("upload") || name.startsWith("import")) {
          expect(request.headers.get("content-type")).toStartWith(
            "multipart/form-data;",
          );
        } else if (name.startsWith("cainiao") && !auth) {
          expect(request.headers.get("content-type")).toStartWith(
            "application/x-www-form-urlencoded",
          );
        } else if (
          method === "POST" ||
          (method === "PUT" && name === "updateShipment")
        ) {
          expect(request.headers.get("content-type")).toStartWith(
            "application/json",
          );
        } else expect(request.body).toBeNull();
      }
      expect(captured).toBeEmpty();
    },
  );
}

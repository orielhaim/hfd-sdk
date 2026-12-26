import { expect, test } from "bun:test";
import { client, failure, reply } from "./support.js";

const pdf = new Uint8Array([
  37, 80, 68, 70, 45, 49, 46, 55, 10, 0, 255, 128, 37, 37, 69, 79, 70,
]);
const jpeg = new Uint8Array([
  0xff, 0xd8, 0xff, 0xe0, 0x12, 0, 0x80, 0xff, 0xd9,
]);
test("labels and proof images preserve octets and use distinct identifiers and Accept headers", async () => {
  const calls: unknown[] = [];
  const sdk = client((request) => {
    const path = new URL(request.url).pathname;
    calls.push([
      path,
      request.headers.get("accept"),
      request.headers.has("authorization"),
    ]);
    return new Response(path.endsWith("/label") ? pdf : jpeg, {
      headers: { "content-type": "application/octet-stream" },
    });
  });
  const label = await sdk.documents.label("AB 0007");
  expect(label.bytes).toEqual(pdf);
  expect(label.contentType).toBe("application/pdf");
  const proof = await sdk.documents.proofOfDelivery("000972");
  expect(proof.bytes).toEqual(jpeg);
  expect(proof.contentType).toBe("image/jpeg");
  expect(calls).toEqual([
    ["/rest/v2/shipments/AB%200007/label", "application/pdf", true],
    ["/rest/v2/shipments/pod/000972", "image/jpeg", false],
  ]);
});

test("JSON Base64 envelopes keep their provider fields even with an image MIME type", async () => {
  for (const bytes of [pdf, jpeg]) {
    const envelope = {
      Base64String: btoa(String.fromCharCode(...bytes)),
      TrackingName: "דוגמה",
      TrackingNum1: "0007",
      TrackingNum2: "0008",
      newField: "new",
    };
    const sdk = client(
      () =>
        new Response(JSON.stringify(envelope), {
          headers: {
            "content-type": bytes === pdf ? "application/json" : "image/jpeg",
          },
        }),
    );
    const result =
      bytes === pdf
        ? await sdk.documents.label(7)
        : await sdk.documents.proofOfDelivery("213");
    expect(result.bytes).toEqual(bytes);
    expect(result.metadata).toEqual(envelope);
  }
});

test("binary calls reject an error page, corrupted JSON or wrong file signatures", async () => {
  for (const response of [
    () =>
      new Response("<html>login</html>", {
        headers: { "content-type": "application/pdf" },
      }),
    () => new Response(jpeg),
    () => new Response(null, { status: 204 }),
    () => reply({ Base64String: "$$$" }),
    () => reply({ Base64String: "QQ==" }),
    () => reply({ Base64String: 5 }),
    () => new Response("{"),
  ]) {
    const result = await failure(client(() => response()).documents.label(1));
    expect(result.kind).toBe("malformed-response");
  }
  const error = await failure(
    client(() =>
      reply({ details: "No proof available" }),
    ).documents.proofOfDelivery("123"),
  );
  expect(error.kind).toBe("business");
  expect(error.providerMessage).toBe("No proof available");
});

test("uploads preserve binary multipart fields, filenames and account placement", async () => {
  const calls: unknown[] = [];
  const sdk = client(async (request) => {
    const url = new URL(request.url);
    const form = await request.formData();
    const part = form.get("pdf") ?? form.get("file");
    if (!(part instanceof File)) throw new TypeError("Missing file");
    calls.push([
      url.pathname,
      url.search,
      Array.from(form.keys()),
      part.name,
      new Uint8Array(await part.arrayBuffer()),
      form.get("data"),
      request.headers.has("authorization"),
    ]);
    return reply({ accepted: true });
  });
  const blob = new Blob([pdf], { type: "application/pdf" });
  await sdk.documents.uploadPdf(blob, { filename: "sample.pdf" });
  await sdk.documents.attach("00067", new File([jpeg], "photo.jpg"));
  await sdk.imports.common({
    file: blob,
    filename: "input.pdf",
    data: "מבחן + &",
  });
  expect(calls).toEqual([
    [
      "/rest/v2/uploads/pdf",
      "?clientNumber=1234",
      ["pdf"],
      "sample.pdf",
      pdf,
      null,
      true,
    ],
    [
      "/rest/v2/uploads/00067/files",
      "",
      ["file"],
      "photo.jpg",
      jpeg,
      null,
      false,
    ],
    [
      "/rest/v2/api/secure/file/upload/common",
      "",
      ["file", "data"],
      "input.pdf",
      pdf,
      "מבחן + &",
      true,
    ],
  ]);
});
test("file deletion escapes filenames as one segment, never a path or query", async () => {
  const paths: string[] = [];
  const sdk = client((r) => {
    paths.push(new URL(r.url).pathname);
    return new Response(null, { status: 204 });
  });
  await sdk.documents.remove("00067", "test #1?.pdf");
  expect(paths).toEqual(["/rest/v2/uploads/00067/files/test%20%231%3F.pdf"]);
  for (const filename of ["..", "../private", "..%2Fprivate", "a\\b", ""]) {
    expect((await failure(sdk.documents.remove("00067", filename))).kind).toBe(
      "validation",
    );
  }
  expect(paths).toHaveLength(1);
});

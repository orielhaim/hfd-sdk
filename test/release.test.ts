import { expect, test } from "bun:test";
import { releaseChannel, requireNewVersion } from "../scripts/release.js";

test("only exact stable version tags release to latest", () => {
  expect(releaseChannel("v0.1.1", "0.1.1")).toBe("latest");
  for (const version of [
    "0.2.0-rc.1",
    "1.0.0-beta-2",
    "1.0.0-0",
    "2.10.300-alpha.0.test",
  ]) {
    expect(releaseChannel("v" + version, version)).toBe("next");
  }
  for (const tag of [
    undefined,
    "0.1.1",
    "v0.1.2",
    "V0.1.1",
    "v0.1.1-rc.1",
    "v0.1.1/other",
  ]) {
    expect(() => releaseChannel(tag, "0.1.1")).toThrow();
  }
  for (const version of [
    "1.2",
    "v1.2.3",
    "01.2.3",
    "1.02.3",
    "1.2.03",
    "1.2.3-",
    "1.2.3-rc..1",
    "1.2.3-alpha.01",
    "1.2.3+build",
    "1.2.3-rc+build",
    "1.2.3-$(echo test)",
  ]) {
    expect(() => releaseChannel("v" + version, version)).toThrow();
  }
});

test("registry preflight rejects replays and fails closed on unavailable metadata", async () => {
  const metadata = { versions: { "0.1.0": {}, "0.1.1-rc.1": {} } };
  await requireNewVersion(Response.json(metadata), "0.1.1");
  for (const version of Object.keys(metadata.versions)) {
    await expect(
      requireNewVersion(Response.json(metadata), version),
    ).rejects.toThrow("already been published");
  }
  for (const response of [
    new Response(null, { status: 404 }),
    new Response(null, { status: 503 }),
    new Response("bad JSON"),
    Response.json({}),
    Response.json({ versions: {} }),
    Response.json({ versions: [] }),
  ]) {
    await expect(requireNewVersion(response, "0.1.1")).rejects.toThrow();
  }
});

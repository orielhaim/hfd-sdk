import { $ } from "bun";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { z } from "zod";
import manifest from "../package.json" with { type: "json" };

// Keep private source text out of generated JS, declarations and Markdown,
// even if an explicitly included file has the correct extension.
async function privateFields() {
  const file = Bun.file(".local/status-labels.json");
  if (!(await file.exists())) return [];
  const rows = z
    .array(
      z.object({
        labelHe: z.string(),
        shortLabelHe: z.string(),
        description: z.string(),
      }),
    )
    .parse(await file.json());
  return [
    ...new Set(
      rows.flatMap((row) => [row.labelHe, row.shortLabelHe, row.description]),
    ),
  ].map((field) => JSON.stringify(field));
}

// Explicitly review additions to the distributable, even under dist/ or docs/.
const modules = [
  "client",
  "documents",
  "errors",
  "freight",
  "index",
  "locations",
  "partners",
  "shipment-input",
  "shipments",
  "time",
  "tracking",
  "transport",
  "internal/response",
  "internal/timestamp",
  "internal/validation",
  "reference/errors",
  "reference/index",
  "reference/services",
  "reference/status-data",
  "reference/statuses",
  "wire/files",
  "wire/index",
  "wire/locations",
  "wire/partners",
  "wire/shipments",
  "wire/tracking",
];

async function inspect(archive: string) {
  const expected = new Set([
    "LICENSE",
    "README.md",
    "package.json",
    "docs/operations.md",
    "docs/reliability.md",
    "docs/statuses.md",
    "docs/shipping.md",
    ...modules.flatMap((name) => [
      "dist/" + name + ".js",
      "dist/" + name + ".d.ts",
    ]),
  ]);
  // Inspect the tar itself before npm can discard entries during installation.
  const listing = (await $`tar -tvzf ${archive}`.text())
    .trimEnd()
    .split(/\r?\n/);
  const files = await new Bun.Archive(Bun.file(archive)).files();
  if (
    listing.length !== files.size ||
    listing.some((row) => !row.startsWith("-"))
  ) {
    throw new Error("Archive contains duplicate or non-regular entries");
  }
  if (
    manifest.name !== "hfd-sdk" ||
    manifest.repository.url !== "git+https://github.com/orielhaim/hfd-sdk.git"
  ) {
    throw new Error("Unexpected npm package or repository");
  }
  const restricted = await privateFields();
  for (const [entry, file] of files) {
    const path = entry.slice("package/".length);
    if (!entry.startsWith("package/") || !expected.delete(path)) {
      throw new Error("Unexpected package file: " + entry);
    }
    if (!isDeepStrictEqual(await file.bytes(), await Bun.file(path).bytes())) {
      throw new Error("Archive does not match the build: " + path);
    }
    if (restricted.length) {
      const text = await file.text();
      if (restricted.some((field) => text.includes(field)))
        throw new Error("Private display text found in " + path);
    }
  }
  if (expected.size)
    throw new Error("Missing package files: " + [...expected].join(", "));
  console.log(
    "Verified " +
      files.size +
      " files for " +
      manifest.name +
      "@" +
      manifest.version,
  );
}

const tempRoot = resolve(tmpdir());
const scratch = await mkdtemp(join(tempRoot, "hfd-sdk-consumer-"));
try {
  const supplied = Bun.argv.slice(2).find((arg) => !arg.startsWith("--"));
  const archive = supplied ? resolve(supplied) : join(scratch, "hfd-sdk.tgz");
  if (!supplied)
    await $`bun pm pack --ignore-scripts --quiet --filename ${archive}`;
  await inspect(archive);
  await Bun.write(
    join(scratch, "package.json"),
    JSON.stringify({ name: "sdk-consumer", private: true, type: "module" }),
  );
  const install = (specifier: string) =>
    Bun.argv.includes("--bun-install")
      ? $`bun add --ignore-scripts ${specifier}`.cwd(scratch)
      : $`npm install --ignore-scripts --no-audit --no-fund ${specifier}`.cwd(
          scratch,
        );
  await install(archive);
  await Bun.write(
    join(scratch, "consumer.mjs"),
    Bun.file("scripts/consumer.mjs"),
  );
  await Bun.write(
    join(scratch, "consumer.ts"),
    Bun.file("test/consumer.types.ts"),
  );
  await Bun.write(
    join(scratch, "tsconfig.json"),
    JSON.stringify({
      compilerOptions: {
        strict: true,
        noEmit: true,
        types: [],
        skipLibCheck: false,
        target: "ES2023",
        module: "NodeNext",
        lib: ["ES2023", "DOM", "DOM.Iterable"],
      },
    }),
  );
  if (
    await Bun.file(
      join(scratch, "node_modules/temporal-polyfill/package.json"),
    ).exists()
  )
    throw new Error("The core SDK installed its optional time peer");
  await $`node consumer.mjs`.cwd(scratch);
  await $`bun run tsrs -p ${scratch}`;
  console.log("Consumer declarations passed without Bun types.");
  await install(
    "temporal-polyfill@" + manifest.devDependencies["temporal-polyfill"],
  );
  await Bun.write(
    join(scratch, "time.mjs"),
    Bun.file("scripts/time-consumer.mjs"),
  );
  await $`node time.mjs`.cwd(scratch);
  await $`bun time.mjs`.cwd(scratch);
  const deno = Bun.which("deno");
  if (deno) {
    await $`${deno} check --no-remote consumer.ts`.cwd(scratch);
    await $`${deno} run --no-prompt --allow-read=. time.mjs`.cwd(scratch);
    await $`${deno} run --no-prompt --allow-read=. --allow-net=127.0.0.1 consumer.mjs`.cwd(
      scratch,
    );
  }
} finally {
  if (
    dirname(scratch) === tempRoot &&
    basename(scratch).startsWith("hfd-sdk-consumer-")
  ) {
    await rm(scratch, { force: true, recursive: true });
  }
}

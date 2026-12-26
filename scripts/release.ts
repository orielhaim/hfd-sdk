import manifest from "../package.json" with { type: "json" };

// npm drops build metadata, so only permit unambiguous stable or prerelease tags.
export function releaseChannel(tag: string | undefined, version: string) {
  const match =
    /^(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)(?:-([\da-zA-Z.-]+))?$/.exec(
      version,
    );
  const prerelease = match?.[1];
  if (
    !match ||
    tag !== "v" + version ||
    prerelease?.split(".").some((part) => !part || /^0\d+$/.test(part))
  ) {
    throw new Error("Expected a valid v<package.json version> tag");
  }
  return prerelease ? "next" : "latest";
}

export async function requireNewVersion(response: Response, version: string) {
  if (response.status === 404)
    throw new Error("Bootstrap hfd-sdk on npm before using OIDC");
  if (!response.ok)
    throw new Error("Cannot check npm versions (HTTP " + response.status + ")");
  const metadata: unknown = await response.json();
  if (
    !metadata ||
    typeof metadata !== "object" ||
    !("versions" in metadata) ||
    !metadata.versions ||
    typeof metadata.versions !== "object" ||
    Array.isArray(metadata.versions) ||
    Object.keys(metadata.versions).length === 0
  ) {
    throw new Error("Missing npm version information");
  }
  if (Object.hasOwn(metadata.versions, version))
    throw new Error("This hfd-sdk version has already been published");
}

if (import.meta.main) {
  const channel = releaseChannel(process.env.GITHUB_REF_NAME, manifest.version);
  const response = await fetch("https://registry.npmjs.org/hfd-sdk", {
    redirect: "error",
    signal: AbortSignal.timeout(15_000),
  });
  await requireNewVersion(response, manifest.version);
  console.log("channel=" + channel);
}

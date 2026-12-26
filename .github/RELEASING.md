# Releasing hfd-sdk

CI checks pull requests and pushes to `main` on Ubuntu with the Bun version in `package.json`. Both workflows run `bun run verify` and test the actual npm archive in Node. When adding a public module or guide, review the file allowlist in `scripts/smoke.ts`.

Run `bun run smoke` to check the default npm consumer or `bun run smoke --bun-install` to check installation with Bun. The smoke test verifies that the core package works without the optional time peer, then installs the peer and exercises `hfd-sdk/time` in Node and Bun.

## First publish

1. Use the public repository `orielhaim/hfd-sdk` with `.github/workflows/publish.yml` on `main`. Create the GitHub environment `npm`, restrict deployments to version tags (`v*`), and restrict tag creation to release maintainers. Keep the repository URL in `package.json` aligned with GitHub.
2. The package must exist on npm before you can configure trust. For the initial stable version, use a clean checkout, Bun 1.5.0, Node 26 LTS and its bundled npm. Run the following once as a maintainer with 2FA.

```sh
bun install --frozen-lockfile
bun run verify
bun pm pack --ignore-scripts --filename ./hfd-sdk.tgz
bun scripts/smoke.ts ./hfd-sdk.tgz
npm login --registry=https://registry.npmjs.org/
npm publish ./hfd-sdk.tgz --ignore-scripts --access public --tag latest --registry=https://registry.npmjs.org/
```

3. When the next version is ready, add a GitHub Actions Trusted Publisher in the npm settings for `hfd-sdk`. Set the owner to `orielhaim`, repository to `hfd-sdk`, workflow filename to `publish.yml`, and environment to `npm`. Enable direct `npm publish`. Dist-tag management permission is unnecessary. Alternatively, use npm 11.15.0+ with package write access and 2FA.

```sh
npm trust github hfd-sdk --repo orielhaim/hfd-sdk --file publish.yml --env npm --allow-publish
```

4. Complete the first successful OIDC publish **within 48 hours** of adding trust. If it expires, delete and recreate the publisher. No npm secret is needed in GitHub. See [npm Trusted Publishing](https://docs.npmjs.com/trusted-publishers/) and [npm trust](https://docs.npmjs.com/cli/commands/npm-trust/).

## Subsequent releases

Update `version` in `package.json`, merge the change into `main`, then push a new tag on that commit matching `v<version>`. For example, `v0.1.1` publishes to `latest` and `v0.2.0-rc.1` publishes to `next`. Use a new version each time. Moved tags, build metadata and already-published versions are rejected or skipped.

The read-only build inspects and tests one tarball. The separate `npm` environment job verifies its checksum and publishes it directly using OIDC. npm requires Node 22.14.0+ and npm 11.5.1+ for this flow. Public GitHub repositories publishing public packages receive automatic provenance.

After npm accepts the package, the workflow creates a [GitHub release draft](https://github.com/orielhaim/hfd-sdk/releases) for the same tag. It includes a version-specific installation command, links to npm and the API reference, and GitHub-generated notes. A `next` release is marked as a prerelease. Review and publish the draft manually when ready. If only draft creation fails, rerun the failed job. Existing drafts and published releases are left untouched.

# GitHub Release Process

## Release boundary

GitHub Releases are manual. A push, pull request, merge, or successful CI run
does not create a tag or Release. `.github/workflows/release.yml` requires the
operator to type `RELEASE` and releases only the current default-branch commit.

The workflow requires a successful `github-pages` deployment for the exact
`main` commit being released. The Pages workflow runs the full validation and
verifies the deployed files byte-for-byte. Release then validates version
metadata, package contents, and the Pages artifact again, creates an annotated
numeric tag such as `0.1.0`, and creates a published stable GitHub Release with
the same version-only title and an empty description. It does not publish to
npm; npm publication is a separate workflow.

## Version preparation

All version metadata and the versioned release-notes file must be merged before
dispatch. Prepare a normal release branch, create
`docs/releases/v<version>.md`, and run:

```sh
npm run release:prepare -- 0.1.1
npm test
npm run test:package
npm run check
npm run audit:offline
npm audit --omit=dev
npm run pack:dry-run
npm run pages:prepare
git diff --check
```

The preparation script synchronizes `package.json`, `package-lock.json`, Core,
Viewer, README, architecture notes, and API specification version markers. The
Release workflow runs the same transformation and rejects the release if it
would change the merged checkout.

For the first release, an omitted version resolves to `0.1.0`. For later
releases, an omitted version increments the latest stable GitHub Release using
the selected `patch`, `minor`, or `major` increment. An explicit version must be
strictly newer and must use `X.Y.Z` without a `v` prefix.

The pre-automation `v0.1.0` tag is retained as immutable history. Automated
GitHub Releases use numeric tags; the initial automated Release is `0.1.0`.

## Creating a GitHub Release

1. Merge the version-preparation pull request.
2. Wait for **Deploy GitHub Pages** to succeed for the resulting `main` commit.
3. Open **Actions → Release → Run workflow**.
4. Select `main`.
5. Enter the exact `version`, or leave it empty and choose an increment.
6. Enter `RELEASE` in `confirmation`.
7. Run the workflow and confirm the numeric tag and GitHub Release exist.

For the initial `0.1.0` release, synchronized metadata and release notes are
already present.

### Dispatching from an agent Codespace

The agent must use the dedicated user-level Codespaces secret
`ASN1RESOLVER_GH_TOKEN` described in
[GitHub prerequisites](github-prerequisites.md). Set the exact version and
confirmation explicitly:

```sh
GH_TOKEN="$ASN1RESOLVER_GH_TOKEN" \
  gh workflow run release.yml \
  --repo pkistudio/asn1resolver \
  --ref main \
  -f version=0.1.0 \
  -f increment=patch \
  -f confirmation=RELEASE
```

Use the version already merged into `main`. The agent must wait for the
workflow to succeed and verify that the annotated numeric tag resolves to the
same commit as the successful Pages deployment before starting npm
publication. Do not fall back to `GITHUB_TOKEN` or another project's
Codespaces secret when dispatch is denied.

## Publishing the Release to npm

After the GitHub Release succeeds, follow [npm publishing](npm-publishing.md).
The npm workflow checks out the immutable Release tag and rejects a draft,
prerelease, mismatched version, or version already present on npm.

See GitHub's [Managing releases in a repository](https://docs.github.com/en/repositories/releasing-projects-on-github/managing-releases-in-a-repository)
for platform-level Release and tag behavior.

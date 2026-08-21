# Release process

ASN.1 Resolver releases are prepared and verified separately from publication.
Preparing a release candidate does not authorize creating a Git tag, GitHub
Release, or npm publication.

## Preconditions

- Track release preparation in a GitHub Issue and a dedicated branch.
- Merge the release-preparation pull request only after its CI succeeds.
- Start publication from a clean `main` checkout at the reviewed commit.
- Confirm that `package.json`, `package-lock.json`, Core, Viewer, README, and
  versioned documentation contain the same version.
- Confirm that the release notes no longer describe the version as
  unpublished.

## Reproduce the release checks

```sh
npm ci
npm test
npm run test:package
npm run check
npm run audit:offline
npm run pack:dry-run
npm audit --omit=dev
git diff --check
```

`npm run test:package` creates a tarball, installs it in a clean temporary
consumer project, and verifies the public CommonJS exports and DerEditor-backed
parsing. It removes its temporary directory when complete.

Also start `node app/server.js` and verify the standalone viewer in a browser
before the final publication decision.

## Publication checklist

The following actions require explicit authorization and are not part of
release-candidate preparation:

1. Verify the exact `main` commit and successful push CI run.
2. Confirm npm identity and public-package permission for the `@pkistudio`
   scope.
3. Create and push the signed or annotated `v<version>` tag at that commit.
4. Publish the inspected package from that tag with
   `npm publish --access public`.
5. Create the GitHub Release from the reviewed version notes.
6. Verify the GitHub Release, npm package version, install command, and package
   provenance after publication.

If any publication step fails, stop and report the completed and incomplete
external changes before retrying.

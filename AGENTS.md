# Project Guidelines

## Project overview

ASN.1 Resolver is a local-only, deterministic ASN.1 definition candidate
resolver with a reusable CommonJS Core API and a standalone browser viewer.

Key files:

- `app/static/asn1resolver-core.js`: DerEditor adapter, schema parser, matcher,
  PKI corpus, reports, and package entry point.
- `app/static/asn1resolver.js`: local browser viewer and viewer export.
- `app/static/styles.css`: viewer presentation.
- `app/server.js`: local static server; application data must remain client-side.
- `docs/architecture.md`: ownership, dependency, and offline boundaries.
- `docs/api-specification.md`: public API contracts.
- `scripts/audit-offline.js`: dependency and runtime-network audit.
- `test/`: public API, schema, matching, report, viewer, and offline tests.

## Development commands

Run before handing off code changes:

```sh
npm test
npm run check
npm run audit:offline
npm run pack:dry-run
git diff --check
```

Run `node app/server.js` for browser verification.

## Architecture

- Keep the project build-free unless a task explicitly requires a build system.
- Preserve CommonJS and direct browser-script compatibility.
- Keep `@pkistudio/dereditor` as the only PkiStudio runtime dependency.
- Do not import or copy behavior from DerBuilder without explicit user approval.
- Do not depend on PkiStudioJS or ASN.1 Instance Builder.
- Keep the neutral TLV and ASN.1 schema models owned by this repository.
- Keep resolver behavior deterministic and explainable; AI must not be required
  for parsing, scoring, or correctness.
- Do not add runtime network access, remote OID lookup, telemetry, remote corpus
  loading, document upload, or Resolver-owned cross-window messaging.
- DerEditor's same-origin New Window actions may use short-lived local browser
  storage to open selected DER in the standalone DerEditor Viewer.
- Keep all viewer assets local. The local Node.js server serves static files only.

## Conventions

- Use plain JavaScript, two-space indentation, semicolons, and narrow helpers.
- Keep documentation, package metadata, and public API examples in English.
- Update tests and public documentation when behavior or exports change.
- Keep version metadata synchronized in `package.json`, Core, Viewer, README,
  and versioned documentation.

## Development workflow

- Track every repository modification with a GitHub Issue.
- Work on a dedicated `agent/issue-<number>-<slug>` branch, never directly on
  `main`.
- Validate, commit only intended paths, push, and open a Draft PR containing
  `Closes #<number>`.
- Do not merge, release, or publish without an explicit user request.

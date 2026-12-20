# ASN.1 Resolver Architecture

Version: 0.1.4

## Purpose

ASN.1 Resolver answers a bounded question:

> Given a DER/TLV fragment and a local corpus of ASN.1 definitions, which types
> are structurally plausible?

The result is a ranked candidate list rather than a claim that DER contains a
globally unique source type. DER does not preserve module names, type names,
field names, comments, or every schema constraint.

The resolver is deterministic. Parsing, matching, scoring, and report creation
do not require an AI model or a service connection.

## Ownership boundary

```text
@pkistudio/dereditor
  binary and text input decoding
  DER/BER TLV parsing
  primitive value and OID decoding
  node re-encoding
            |
            v
DerEditor adapter owned by this repository
  numeric tag class -> neutral tag class
  byte arrays, positions, values, OIDs, children
            |
            v
ASN.1 Resolver Core
  local ASN.1 schema parser and AST
  corpus composition
  feature extraction
  deterministic candidate matching and scoring
  evidence, diagnostics, ambiguities, matched paths
  PKI profiles, hypotheses, and annotated trees
            |
            v
Local browser viewer or CommonJS consumer
```

`@pkistudio/dereditor` is the only PkiStudio dependency. Every type exposed at
the resolver boundary is owned by this repository. A consumer does not need a
schema model from another package. Browser assets from DerEditor are consumed
only through its published package exports, including the PkiStudio application
icon at `@pkistudio/dereditor/pkistudio.ico`.

The browser document pane mounts the editable Viewer from
`@pkistudio/dereditor/viewer`. Resolver observes its rendered root nodes and
reads their encoded bytes through the public `getNodeBytes()` API after loads or
edits, then converts them back to repository-owned neutral TLV nodes for
matching. DerEditor's local file, clipboard, save, edit, tree, Tools, Close, and
About features remain owned by that dependency.

The Resolver shell owns candidate presentation. It follows the approved ASN.1
Definition Sifter tree surface: root and subtree selections expose alternatives
through their icons, while selected evidence, diagnostics, ambiguities, matched
paths, and encoded bytes are grouped into labeled cards. Candidate data and
selection behavior remain backed by this repository's report model.

The Corpora management surface follows the Definition Sifter dialog structure:
local JSON load/save actions, file and clipboard additions, editing, removal,
and revert operate only on session state. These controls do not introduce a
remote corpus provider or any runtime connection API.

## Reference boundary

The candidate behavior and report shape use
[`pkistudio/asn1defsifter`](https://github.com/pkistudio/asn1defsifter) as the
approved behavioral reference. The binary adapter deliberately replaces the
PkiStudioJS adapter with DerEditor, and the schema parser deliberately replaces
the external builder-owned schema parser with a repository-owned model.

No DerBuilder source, API, corpus, test, or documentation was consulted for
version 0.1.0. DerBuilder information is needed only if a future requirement
requests its exact schema grammar, AST compatibility, corpus format, validation
behavior, or schema-driven DER construction. Such a request requires an
explicit design checkpoint before that repository is inspected.

## Local-only boundary

Resolver-owned runtime application sources must not contain:

- document or corpus upload;
- remote OID resolution;
- telemetry or analytics;
- browser request, socket, event-stream, or beacon APIs;
- absolute network resource URLs;
- cross-window document messaging.

The browser application reads local files and clipboard text through DerEditor
and keeps candidate reports in memory. Its Node.js service
binds to `127.0.0.1`, accepts only `GET` and `HEAD`, and serves a fixed local
static root plus the installed DerEditor Core, Viewer, and PkiStudio icon. It
does not accept document data. Resolver supplies its bundled local OID resolver
to DerEditor. DerEditor's optional New Window actions store only the selected
DER bytes in same-origin browser storage, open the local standalone DerEditor
Viewer, and remove the temporary value when that Viewer reads it. The standalone
page supplies the same bundled OID resolver and contains no Resolver shell or
candidate analysis. This path does not upload the document, make a network
request, or expose a Resolver-owned cross-window API.

The page Content Security Policy sets `connect-src 'none'` in both the local
server response and the HTML document used by GitHub Pages. The
`style-src` directive permits inline CSS because the published DerEditor Viewer
mounts its stylesheet inside Shadow DOM; inline scripts remain prohibited. The
`scripts/audit-offline.js` check independently scans runtime sources and the
dependency lockfile for violations. Pages packaging copies only local viewer
assets, the standalone DerEditor host, the installed DerEditor browser entry
point, and icons resolved from DerEditor's public package exports; it does not
introduce a build system or new runtime ownership.

## Schema model

A schema corpus contains modules. Each module owns named type definitions. The
current type model contains:

- primitives and `ANY`;
- defined-type references;
- `SEQUENCE` and `SET` fields;
- `CHOICE` alternatives;
- `SEQUENCE OF` and `SET OF`; and
- classed `EXPLICIT` and `IMPLICIT` tags.

Fields retain `OPTIONAL` and `DEFAULT` information. Constraints and named
number/bit lists are accepted but ignored by structural matching. Unique type
names can resolve across multiple local modules; a duplicate unqualified name
is selected deterministically and reported as an ambiguity.

Unsupported language families include information object classes and sets,
parameterized types, macros, embedded PDV/external structures, and semantic
constraint evaluation. They should be added only with focused grammar and
matching tests.

## Matching and scoring

Matching begins with tag class, tag number, and primitive/constructed state.
It then evaluates ordered fields, unordered SET fields, CHOICE alternatives,
collections, aliases, and tagging.

Scores are normalized to the range 0 through 1:

- `high`: at least 0.8;
- `medium`: at least 0.5; and
- `low`: below 0.5.

Candidate order is score descending, then type name, then module name. This
makes tied structural ambiguity repeatable. Evidence describes successful
matches; diagnostics describe absent, unexpected, unsupported, or mismatched
structure; ambiguities record choices that cannot be distinguished reliably.

The built-in PKI layer adds a narrow RFC 8017 shape guard for `RSAPublicKey`,
context filters for public-key versus signature subtrees, and a CMS signal for
a content-type OID followed by `[0] EXPLICIT` content. The CMS signal keeps a
structurally compatible `AlgorithmIdentifier` as a weaker alternative while
ranking `ContentInfo` first and explaining why. These checks remain local and
deterministic.

## Release and dependency discipline

Changes follow an Issue-first branch and Draft PR process. Adding another
runtime dependency, enabling a runtime connection mechanism, using DerBuilder,
or adding schema-driven DER construction is an architectural change and must be
explicitly approved.

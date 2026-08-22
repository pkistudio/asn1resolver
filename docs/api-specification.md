# ASN.1 Resolver API Specification

Version: 0.1.3

## Entry points

| Entry point | Contents |
| --- | --- |
| `@pkistudio/asn1resolver` | Core API |
| `@pkistudio/asn1resolver/core` | Core API alias |
| `@pkistudio/asn1resolver/viewer` | Browser viewer API |
| `@pkistudio/asn1resolver/styles.css` | Browser viewer styles |

The Core and Viewer use CommonJS. Direct browser scripts expose
`window.Asn1Resolver` and `window.Asn1ResolverViewer`. Load the installed
DerEditor Core and Viewer before ASN.1 Resolver:

```html
<script src="dereditor-core.js"></script>
<script src="dereditor.js" data-dereditor-auto-init="false"></script>
<script src="asn1resolver-core.js"></script>
<script src="asn1resolver.js"></script>
```

Importing the Viewer does not require a DOM. Calling `init()` does.

## Core constants

### `VERSION`

The Core version string. The current value is `0.1.3`.

### `TAG_CLASS_NAMES`

The neutral tag classes in numeric DerEditor order:

```js
['universal', 'application', 'context', 'private']
```

### `UNIVERSAL_TAG_NAMES`

An object mapping supported universal tag numbers to ASN.1 names.

### `oidResolver`

A synchronous, bundled resolver with `names`, `resolve(oid)`, and
`create(extraNames)` properties. It does not make a service request.

## DerEditor input adapter

### `parseInput(input, options?)`

Delegates to DerEditor Core and returns its parsed document. Inputs and formats
follow the installed DerEditor contract.

### `parseInputToTlvNodes(input, options?)`

Parses through DerEditor and asynchronously returns neutral `TlvNode[]` values.
It resolves OID names synchronously from bundled data. Pass an optional local
resolver as `options.oidResolver`.

### `derEditorNodeToTlvNode(node, options?)`

Converts one already-parsed DerEditor node and its descendants.

### Neutral `TlvNode`

```ts
interface TlvNode {
  id?: string;
  tagClass: 'universal' | 'application' | 'context' | 'private';
  tagNumber: number;
  constructed: boolean;
  tagName: string;
  valueBytes: Uint8Array;
  encodedBytes: Uint8Array;
  value: unknown;
  oid?: string;
  oidName?: string;
  children: TlvNode[];
  start?: number;
  end?: number;
  encapsulated: boolean;
  indefinite: boolean;
}
```

The neutral node does not expose a DerEditor class or prototype.

## Local ASN.1 schema API

### `parseAsn1Definition(source)`

Parses exactly one ASN.1 module and returns an `Asn1SchemaModule`. It throws a
`SyntaxError` when a module is absent, multiple modules are supplied, or a type
starts with unsupported syntax.

### `parseAsn1DefinitionCorpus(sources)`

Accepts one source string or an array of source strings. A source may contain
multiple modules. It returns:

```ts
interface SchemaCorpus {
  modules: Asn1SchemaModule[];
}
```

The parser supports aliases, the common primitive types, `ANY`, `SEQUENCE`,
`SET`, `CHOICE`, collection types, optional/default fields, tag defaults, and
classed explicit/implicit tags. It skips module clauses and value assignments.
Constraints and named number/bit lists are parsed past but not scored.

### `createSchemaCorpus(input)`

Normalizes a module, module array, or existing corpus.

### `listSchemaTargets(corpus)`

Returns flattened `{ module, definition }` candidate targets in corpus order.

## Feature and matching API

### `extractDerFeatures(node)`

Returns root tag information, constructed state, child count and tag sequence,
nested OID values and names, inferred primitive kind, and value length.

### `findAsn1Candidates(node, options)`

Required option:

- `schemaCorpus`: corpus, module, or module array.

Optional values:

- `maxResults`: default `20`;
- `minScore`: inclusive minimum score;
- `includeTypes`: local or `Module.Type` allowlist;
- `excludeTypes`: local or `Module.Type` denylist; and
- `context`: reserved local context supplied by a higher-level caller.

A candidate has this shape:

```ts
interface Candidate {
  typeName: string;
  moduleName: string;
  score: number;
  confidence: 'low' | 'medium' | 'high';
  evidence: string[];
  diagnostics: Array<{
    severity: 'info' | 'warning' | 'error';
    path: string;
    message: string;
  }>;
  ambiguities: string[];
  matchedPaths: Array<{ nodePath: string; schemaPath: string }>;
}
```

### Lower-level matching helpers

- `matchType(node, type, module, schemaPath, nodePath?, corpus?)`
- `clampScore(score)`
- `confidenceFromScore(score)`
- `getNodeTagName(node)`
- `describeNodeTag(node)`
- `universalTagForPrimitive(kind)`

## Reports and hypotheses

### `createCandidateReport(input, options?)`

Parses input and asynchronously returns a report. The default corpus is the
built-in PKI corpus.

### `createCandidateReportFromNodes(nodes, options?)`

Creates the same report synchronously from one neutral node or a node array.

Report options include the candidate options plus:

- `parseOptions`: DerEditor input options;
- `includeNodes`: default `false`;
- `includeSubtrees`: default `false`;
- `includeEmptySubtrees`: default `false`;
- `maxSubtreeDepth`: default `3`; and
- `maxSubtreeReports`: default `20`.

Each root contains extracted features, a compact summary, candidates, document
hypotheses, aggregated diagnostics and ambiguities, and optional subtree
reports. A hypothesis adds an annotated tree and alternatives.

### PKI report helpers

- `createPkiCandidateReport(input, options?)`
- `createPkiCandidateReportFromNodes(nodes, options?)`
- `createPkiComponentCorpus()`
- `pkiComponentDefinition`
- `pkiProfileTypeNames`
- `getPkiProfileTypeNames(profileOrProfiles)`

Supported profile names are `components`, `x509`, `pkcs10`, `pkcs8`, and `cms`.
Within the built-in PKI corpus, a CMS content-type OID followed by
context-specific `[0]` constructed content is reported as strong `ContentInfo`
evidence. A structurally compatible `AlgorithmIdentifier` remains visible with
a lower score, an informational diagnostic, and an ambiguity note.

## Viewer API

```js
const viewer = require('@pkistudio/asn1resolver/viewer');
```

Properties:

- `version`: Viewer version;
- `core`: the Core API instance;
- `init(options?)`: initialize in a browser; and
- `autoInit()`: initialize `[data-asn1resolver]` or `#app` once.

`init()` accepts `mount` as a selector or element, an optional `theme`, and an
optional `derEditor` Viewer API override. It returns an instance with:

- read-only `report`, `sourceName`, and `corpora` properties;
- `analyze(input, sourceName, parseOptions?)`; and
- `close()`, `root`, and the mounted `derEditor` Viewer instance.

The left document pane is the editable DerEditor Viewer and supports its local
file input, clipboard input, drag and drop, editing, save, tree tools, Close,
About, and same-origin New Window features. New Window actions open the selected
DER in a standalone DerEditor page rather than another Resolver shell. Candidate
analysis refreshes automatically after the embedded DerEditor loads or changes a
document. The Resolver shell supports session-local definition corpora,
candidate selection, and a local API log. Candidate results are presented as an
expandable root/subtree tree with local alternative menus. The selected pane
groups evidence, diagnostics, ambiguities, matched paths, and encoded bytes into
labeled cards. Corpora can be added from a local file or the clipboard, edited,
removed, reverted to the built-in corpus, and transferred as a local JSON file.
It contains no remote-corpus API.

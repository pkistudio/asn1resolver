'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const resolver = require('..');

test('the built-in PKI corpus is local and reusable', () => {
  const first = resolver.createPkiComponentCorpus();
  const second = resolver.createPkiComponentCorpus();
  const names = first.modules.flatMap((module) => module.types.map((definition) => definition.name));

  assert.equal(first, second);
  for (const name of [
    'AlgorithmIdentifier', 'SubjectPublicKeyInfo', 'RSAPublicKey',
    'DSA-Sig-Value', 'ECDSA-Sig-Value', 'Certificate',
    'CertificationRequest', 'PrivateKeyInfo', 'ContentInfo'
  ]) assert.ok(names.includes(name), `${name} should be built in`);
});

test('SubjectPublicKeyInfo is ranked above structurally weaker candidates', () => {
  const node = sequence([
    sequence([oid('1.2.840.113549.1.1.1'), nullNode()]),
    bitString()
  ]);
  const candidates = resolver.findAsn1Candidates(node, {
    schemaCorpus: resolver.createPkiComponentCorpus(),
    maxResults: 5
  });

  assert.deepEqual(candidateIdentity(candidates[0]), {
    typeName: 'SubjectPublicKeyInfo', moduleName: 'PkiComponents',
    score: 1, confidence: 'high'
  });
});

test('the two-INTEGER ambiguity is explicit and deterministic', () => {
  const candidates = resolver.findAsn1Candidates(sequence([integer(), integer()]), {
    schemaCorpus: resolver.createPkiComponentCorpus(),
    maxResults: 8
  });
  const names = candidates.filter((candidate) => candidate.score === 1).map((candidate) => candidate.typeName);

  assert.deepEqual(names, ['DSA-Sig-Value', 'ECDSA-Sig-Value', 'RSAPublicKey']);
});

test('RSAPublicKey rejects invalid RFC 8017 INTEGER shapes', () => {
  const corpus = resolver.createPkiComponentCorpus();
  const cases = [
    sequence([integer(), integer(), integer()]),
    sequence([integer([0x80]), integer()]),
    sequence([integer([0]), integer()])
  ];

  for (const node of cases) {
    const candidates = resolver.findAsn1Candidates(node, {
      schemaCorpus: corpus,
      includeTypes: ['RSAPublicKey']
    });
    assert.deepEqual(candidates, []);
  }
});

test('DEFAULT and OPTIONAL fields can be omitted without reducing Extension score', () => {
  const node = sequence([oid('2.5.29.14'), octetString()]);
  const [candidate] = resolver.findAsn1Candidates(node, {
    schemaCorpus: resolver.createPkiComponentCorpus(),
    includeTypes: ['Extension']
  });

  assert.equal(candidate.score, 1);
  assert.ok(candidate.diagnostics.some((diagnostic) => (
    diagnostic.severity === 'info' && diagnostic.message.includes('critical is absent')
  )));
});

test('CMS content type and explicit content favor ContentInfo over AlgorithmIdentifier', () => {
  const node = sequence([
    oid('1.2.840.113549.1.7.2'),
    context(0, [sequence([])])
  ]);
  const candidates = resolver.findAsn1Candidates(node, {
    schemaCorpus: resolver.createPkiComponentCorpus(),
    includeTypes: ['AlgorithmIdentifier', 'ContentInfo']
  });
  const algorithmIdentifier = candidates.find((candidate) => candidate.typeName === 'AlgorithmIdentifier');

  assert.equal(candidates[0].typeName, 'ContentInfo');
  assert.equal(candidates[0].score, 1);
  assert.ok(candidates[0].evidence.some((message) => message.includes('strongly supports ContentInfo')));
  assert.equal(algorithmIdentifier.score, 0.75);
  assert.ok(algorithmIdentifier.diagnostics.some((diagnostic) => diagnostic.message.includes('favors ContentInfo')));
  assert.ok(algorithmIdentifier.ambiguities.some((message) => message.includes('structurally compatible')));
});

test('implicit SET OF attributes validate their children', () => {
  const attributes = context(0, [sequence([
    oid('1.2.840.113549.1.9.14'),
    set([utf8String('extensionRequest')])
  ])]);
  const node = sequence([
    integer(),
    sequence([set([sequence([oid('2.5.4.3'), utf8String('Example CA')])])]),
    sequence([sequence([oid('1.2.840.113549.1.1.1'), nullNode()]), bitString()]),
    attributes
  ]);
  const candidates = resolver.findAsn1Candidates(node, {
    schemaCorpus: resolver.createPkiComponentCorpus(),
    includeTypes: ['CertificationRequestInfo']
  });

  assert.equal(candidates[0].score, 1);
  assert.ok(candidates[0].evidence.includes('Context tag [0] matches implicit tagging.'));
  assert.ok(candidates[0].evidence.includes('Node matches SET OF container.'));
});

test('TBSCertificate matches when optional unique identifiers are skipped before extensions', () => {
  const algorithm = sequence([oid('1.2.840.113549.1.1.11'), nullNode()]);
  const name = sequence([set([sequence([oid('2.5.4.3'), utf8String('Example CA')])])]);
  const validity = sequence([utcTime(), utcTime()]);
  const subjectPublicKeyInfo = sequence([
    sequence([oid('1.2.840.113549.1.1.1'), nullNode()]),
    bitString()
  ]);
  const extensions = context(3, [sequence([
    sequence([oid('2.5.29.14'), octetString()])
  ])]);
  const node = sequence([
    context(0, [integer()]),
    integer(),
    algorithm,
    name,
    validity,
    name,
    subjectPublicKeyInfo,
    extensions
  ]);
  const [candidate] = resolver.findAsn1Candidates(node, {
    schemaCorpus: resolver.createPkiComponentCorpus(),
    includeTypes: ['TBSCertificate']
  });

  assert.equal(candidate.score, 1);
  assert.equal(candidate.confidence, 'high');
  assert.ok(candidate.diagnostics.some((diagnostic) => diagnostic.message.includes('issuerUniqueID is absent')));
  assert.ok(candidate.diagnostics.some((diagnostic) => diagnostic.message.includes('subjectUniqueID is absent')));
  assert.ok(!candidate.diagnostics.some((diagnostic) => diagnostic.severity === 'error'));
});

test('profile presets merge without duplicate type names', () => {
  const names = resolver.getPkiProfileTypeNames(['x509', 'pkcs8']);

  assert.ok(names.includes('Certificate'));
  assert.ok(names.includes('PrivateKeyInfo'));
  assert.equal(names.filter((name) => name === 'AlgorithmIdentifier').length, 1);
  assert.throws(() => resolver.getPkiProfileTypeNames('unknown'), /Unknown PKI profile/);
});

function candidateIdentity(candidate) {
  return {
    typeName: candidate.typeName,
    moduleName: candidate.moduleName,
    score: candidate.score,
    confidence: candidate.confidence
  };
}

function sequence(children) {
  return { tagClass: 'universal', tagNumber: 16, constructed: true, children };
}

function set(children) {
  return { tagClass: 'universal', tagNumber: 17, constructed: true, children };
}

function context(tagNumber, children = []) {
  return { tagClass: 'context', tagNumber, constructed: true, children };
}

function integer(bytes = [1]) {
  return { tagClass: 'universal', tagNumber: 2, constructed: false, valueBytes: new Uint8Array(bytes), children: [] };
}

function oid(value) {
  return { tagClass: 'universal', tagNumber: 6, constructed: false, oid: value, children: [] };
}

function nullNode() {
  return { tagClass: 'universal', tagNumber: 5, constructed: false, valueBytes: new Uint8Array(), children: [] };
}

function bitString() {
  return { tagClass: 'universal', tagNumber: 3, constructed: false, valueBytes: new Uint8Array([0]), children: [] };
}

function octetString() {
  return { tagClass: 'universal', tagNumber: 4, constructed: false, valueBytes: new Uint8Array([0]), children: [] };
}

function utf8String(value) {
  return { tagClass: 'universal', tagNumber: 12, constructed: false, value, children: [] };
}

function utcTime() {
  return { tagClass: 'universal', tagNumber: 23, constructed: false, value: '260101000000Z', children: [] };
}

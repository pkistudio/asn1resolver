'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const resolver = require('..');

test('candidate reports parse, rank, summarize, and annotate locally', async () => {
  const report = await resolver.createCandidateReport('300d06092a864886f70d01010b0500', {
    parseOptions: { format: 'hex' },
    includeNodes: true,
    includeSubtrees: true,
    includeEmptySubtrees: true,
    maxResults: 5
  });
  const root = report.roots[0];

  assert.equal(root.summary.bestCandidate.typeName, 'AlgorithmIdentifier');
  assert.equal(root.features.tagName, 'SEQUENCE');
  assert.deepEqual(root.features.oidValues, ['1.2.840.113549.1.1.11']);
  assert.ok(root.node.encodedBytes instanceof Uint8Array);
  assert.ok(root.hypotheses[0].annotatedTree[0].children[0].fieldName === 'algorithm');
  assert.ok(root.subtrees.some((subtree) => subtree.path === '$.0'));
});

test('report bounds cap subtree depth and count', async () => {
  const report = await resolver.createCandidateReport('300d06092a864886f70d01010b0500', {
    parseOptions: { format: 'hex' },
    includeSubtrees: true,
    includeEmptySubtrees: true,
    maxSubtreeDepth: 1,
    maxSubtreeReports: 1
  });

  assert.equal(report.roots[0].subtrees.length, 1);
  assert.equal(report.roots[0].subtrees[0].path, '$.0');
});

test('PKI reports restrict candidates to selected profiles', async () => {
  const report = await resolver.createPkiCandidateReport('300d06092a864886f70d01010b0500', {
    parseOptions: { format: 'hex' },
    profiles: ['components'],
    maxResults: 20
  });
  const allowed = new Set(resolver.getPkiProfileTypeNames('components'));

  assert.ok(report.roots[0].candidates.every((candidate) => allowed.has(candidate.typeName)));
  assert.equal(report.roots[0].candidates[0].typeName, 'AlgorithmIdentifier');
});

test('neutral nodes can be reported without parsing the input again', () => {
  const node = {
    id: 'root',
    tagClass: 'universal',
    tagNumber: 3,
    constructed: false,
    valueBytes: new Uint8Array([0]),
    children: []
  };
  const report = resolver.createPkiCandidateReportFromNodes(node, {
    profiles: ['components'],
    includeNodes: true
  });

  assert.equal(report.roots[0].node, node);
  assert.equal(report.roots[0].summary.bestCandidate.typeName, 'SignatureValue');
});

test('minScore, includeTypes, and excludeTypes are honored', async () => {
  const nodes = await resolver.parseInputToTlvNodes('3003020101', { format: 'hex' });
  const candidates = resolver.findAsn1Candidates(nodes[0], {
    schemaCorpus: resolver.createPkiComponentCorpus(),
    includeTypes: ['DSA-Sig-Value', 'ECDSA-Sig-Value', 'RSAPublicKey'],
    excludeTypes: ['ECDSA-Sig-Value'],
    minScore: 0.9,
    maxResults: 2
  });

  assert.ok(candidates.length <= 2);
  assert.ok(candidates.every((candidate) => candidate.score >= 0.9));
  assert.ok(candidates.every((candidate) => candidate.typeName !== 'ECDSA-Sig-Value'));
});

'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const resolver = require('..');

test('the local schema parser owns the practical structural subset', () => {
  const corpus = resolver.parseAsn1DefinitionCorpus(`
Example DEFINITIONS IMPLICIT TAGS ::= BEGIN
  Counter ::= SEQUENCE {
    value INTEGER (0..MAX),
    enabled BOOLEAN DEFAULT TRUE,
    label [2] EXPLICIT UTF8String OPTIONAL
  }
  Value ::= CHOICE { number INTEGER, text UTF8String }
  Values ::= SET SIZE (1..MAX) OF Value
END
`);

  assert.equal(corpus.modules.length, 1);
  assert.equal(corpus.modules[0].name, 'Example');
  assert.equal(corpus.modules[0].tagDefault, 'implicit');
  assert.deepEqual(corpus.modules[0].types.map((definition) => definition.name), [
    'Counter', 'Value', 'Values'
  ]);

  const counter = corpus.modules[0].types[0].type;
  assert.equal(counter.kind, 'sequence');
  assert.equal(counter.fields[1].defaultValue, 'TRUE');
  assert.deepEqual(counter.fields[2].type.tag, {
    class: 'context', number: 2, mode: 'explicit'
  });
  assert.equal(corpus.modules[0].types[2].type.kind, 'setOf');
});

test('value assignments and module clauses do not become schema targets', () => {
  const corpus = resolver.parseAsn1DefinitionCorpus(`
Example DEFINITIONS ::= BEGIN
  EXPORTS Counter;
  id-example OBJECT IDENTIFIER ::= { 1 2 3 }
  MAXIMUM INTEGER ::= 64
  Counter ::= SEQUENCE { value INTEGER }
END
`);

  assert.deepEqual(resolver.listSchemaTargets(corpus).map(({ definition }) => definition.name), ['Counter']);
});

test('AUTOMATIC TAGS creates deterministic implicit field tags', () => {
  const module = resolver.parseAsn1Definition(`
AutomaticExample DEFINITIONS AUTOMATIC TAGS ::= BEGIN
  Pair ::= SEQUENCE { first INTEGER, second BOOLEAN OPTIONAL }
END
`);
  const fields = module.types[0].type.fields;

  assert.deepEqual(fields.map((field) => field.type.tag), [
    { class: 'context', number: 0, mode: 'implicit' },
    { class: 'context', number: 1, mode: 'implicit' }
  ]);
});

test('multiple local modules can resolve an unambiguous referenced type', () => {
  const corpus = resolver.parseAsn1DefinitionCorpus([
    'Shared DEFINITIONS ::= BEGIN Count ::= INTEGER END',
    'Envelope DEFINITIONS ::= BEGIN Wrapped ::= SEQUENCE { count Count } END'
  ]);
  const node = sequence([integer()]);
  const [candidate] = resolver.findAsn1Candidates(node, {
    schemaCorpus: corpus,
    includeTypes: ['Envelope.Wrapped']
  });

  assert.equal(candidate.typeName, 'Wrapped');
  assert.equal(candidate.score, 1);
});

test('qualified local module references resolve without an external schema model', () => {
  const corpus = resolver.parseAsn1DefinitionCorpus([
    'Shared DEFINITIONS ::= BEGIN Count ::= INTEGER END',
    'Envelope DEFINITIONS ::= BEGIN Wrapped ::= SEQUENCE { count Shared.Count } END'
  ]);
  const [candidate] = resolver.findAsn1Candidates(sequence([integer()]), {
    schemaCorpus: corpus,
    includeTypes: ['Envelope.Wrapped']
  });

  assert.equal(candidate.score, 1);
});

test('malformed or absent modules produce local syntax errors', () => {
  assert.throws(() => resolver.parseAsn1Definition('Counter ::= INTEGER'), /No ASN\.1 module/);
  assert.throws(
    () => resolver.parseAsn1Definition('Broken DEFINITIONS ::= BEGIN Value ::= SEQUENCE { value } END'),
    /Unsupported ASN\.1 type/
  );
});

function sequence(children) {
  return { tagClass: 'universal', tagNumber: 16, constructed: true, children };
}

function integer() {
  return {
    tagClass: 'universal', tagNumber: 2, constructed: false,
    valueBytes: new Uint8Array([1]), children: []
  };
}

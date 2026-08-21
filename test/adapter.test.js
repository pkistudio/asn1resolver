'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const resolver = require('..');

test('DerEditor input is converted to the repository-owned TLV model', async () => {
  const [node] = await resolver.parseInputToTlvNodes('300d06092a864886f70d01010b0500', {
    format: 'hex'
  });

  assert.equal(node.tagClass, 'universal');
  assert.equal(node.tagNumber, 16);
  assert.equal(node.constructed, true);
  assert.equal(node.tagName, 'SEQUENCE');
  assert.equal(node.start, 0);
  assert.equal(node.end, 15);
  assert.deepEqual(Array.from(node.encodedBytes), [
    0x30, 0x0d, 0x06, 0x09, 0x2a, 0x86, 0x48, 0x86,
    0xf7, 0x0d, 0x01, 0x01, 0x0b, 0x05, 0x00
  ]);
  assert.equal(node.children[0].oid, '1.2.840.113549.1.1.11');
  assert.equal(node.children[0].oidName, 'sha256WithRSAEncryption');
  assert.equal(node.children[1].tagName, 'NULL');
});

test('all supported local text representations are delegated to DerEditor', async () => {
  const hex = '3003020101';
  const base64 = Buffer.from(hex, 'hex').toString('base64');
  const pem = `-----BEGIN TEST-----\n${base64}\n-----END TEST-----`;

  const [hexNode] = await resolver.parseInputToTlvNodes(hex, { format: 'hex' });
  const [base64Node] = await resolver.parseInputToTlvNodes(base64, { format: 'base64' });
  const [pemNode] = await resolver.parseInputToTlvNodes(pem, { format: 'pem' });

  assert.deepEqual(Array.from(hexNode.encodedBytes), Array.from(base64Node.encodedBytes));
  assert.deepEqual(Array.from(hexNode.encodedBytes), Array.from(pemNode.encodedBytes));
});

test('BER indefinite-length metadata stays visible in the neutral model', async () => {
  const [node] = await resolver.parseInputToTlvNodes('30800201010000', { format: 'hex' });

  assert.equal(node.indefinite, true);
  assert.equal(node.children.length, 1);
  assert.equal(node.children[0].value, '1');
});

test('invalid tag classes are rejected at the adapter boundary', () => {
  assert.throws(
    () => resolver.derEditorNodeToTlvNode({ tagClass: 9, tagNumber: 1 }),
    /Unsupported tag class/
  );
});

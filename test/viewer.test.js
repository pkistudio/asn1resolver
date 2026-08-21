'use strict';

const assert = require('node:assert/strict');
const http = require('node:http');
const test = require('node:test');
const viewer = require('../app/static/asn1resolver.js');
const { createServer, LOCAL_HOST } = require('../app/server.js');

test('the CommonJS viewer entry point is import-safe without a DOM', () => {
  assert.equal(viewer.version, '0.1.0');
  assert.equal(viewer.core.VERSION, '0.1.0');
  assert.equal(viewer.autoInit(), null);
  assert.throws(() => viewer.init(), /requires a browser DOM/);
});

test('the viewer server binds to loopback and serves only local static assets', async (t) => {
  const server = createServer();
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, LOCAL_HOST, resolve);
  });
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const address = server.address();

  assert.equal(address.address, LOCAL_HOST);

  const index = await request(address.port, '/');
  assert.equal(index.statusCode, 200);
  assert.match(index.headers['content-security-policy'], /connect-src 'none'/);
  assert.match(index.body, /http-equiv="Content-Security-Policy"/);
  assert.match(index.body, /connect-src 'none'/);
  assert.match(index.body, /vendor\/dereditor-core\.js/);
  assert.doesNotMatch(index.body, /src="https?:/);

  const vendor = await request(address.port, '/vendor/dereditor-core.js');
  assert.equal(vendor.statusCode, 200);
  assert.match(vendor.body, /DerEditorCore/);

  const unknown = await request(address.port, '/package.json');
  assert.equal(unknown.statusCode, 404);

  const write = await request(address.port, '/', 'POST');
  assert.equal(write.statusCode, 405);
});

function request(port, pathname, method = 'GET') {
  return new Promise((resolve, reject) => {
    const call = http.request({ host: LOCAL_HOST, port, path: pathname, method }, (response) => {
      const chunks = [];
      response.on('data', (chunk) => chunks.push(chunk));
      response.on('end', () => resolve({
        statusCode: response.statusCode,
        headers: response.headers,
        body: Buffer.concat(chunks).toString('utf8')
      }));
    });
    call.once('error', reject);
    call.end();
  });
}

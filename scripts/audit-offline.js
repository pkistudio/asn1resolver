'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const packageJson = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const dependencyNames = Object.keys(packageJson.dependencies || {});

assert.ok(
  !Object.hasOwn(packageJson, 'devDependencies') || Object.keys(packageJson.devDependencies).length > 0,
  'package.json must omit an empty development dependency section'
);
assert.deepEqual(
  dependencyNames,
  ['@pkistudio/dereditor'],
  '@pkistudio/dereditor must be the only runtime dependency'
);

const runtimeFiles = [
  'app/static/asn1resolver-core.js',
  'app/static/asn1resolver.js',
  'app/static/index.html',
  'app/static/dereditor.html',
  'app/static/dereditor-host.js'
];

const forbidden = [
  ['network request API', /\bfe(?:tch)\s*\(/],
  ['legacy request API', /XMLHttpRequest/],
  ['socket API', /WebSocket/],
  ['event stream API', /EventSource/],
  ['beacon API', /sendBeacon/],
  ['cross-window messaging', /postMessage/],
  ['new-window transfer', /window\s*\.\s*open\s*\(/],
  ['absolute network URL', /https?:\/\//]
];

for (const relativePath of runtimeFiles) {
  const source = fs.readFileSync(path.join(ROOT, relativePath), 'utf8');
  for (const [label, pattern] of forbidden) {
    assert.doesNotMatch(source, pattern, `${relativePath} contains a forbidden ${label}`);
  }
}

const lockPath = path.join(ROOT, 'package-lock.json');
if (fs.existsSync(lockPath)) {
  const lock = JSON.parse(fs.readFileSync(lockPath, 'utf8'));
  const lockRoot = lock.packages?.[''];
  assert.ok(lockRoot, 'package-lock.json must contain root package metadata');
  assert.equal(lock.name, packageJson.name, 'lockfile package name must match package.json');
  assert.equal(lock.version, packageJson.version, 'lockfile package version must match package.json');
  assert.equal(lockRoot.name, packageJson.name, 'lockfile root package name must match package.json');
  assert.equal(lockRoot.version, packageJson.version, 'lockfile root package version must match package.json');
  assert.equal(lockRoot.license, packageJson.license, 'lockfile root license must match package.json');
  assert.deepEqual(
    lockRoot.dependencies || {},
    packageJson.dependencies || {},
    'lockfile runtime dependencies must match package.json'
  );
  assert.equal(
    Object.hasOwn(lockRoot, 'devDependencies'),
    Object.hasOwn(packageJson, 'devDependencies'),
    'lockfile and package.json must agree on whether development dependencies are declared'
  );
  assert.deepEqual(
    lockRoot.devDependencies || {},
    packageJson.devDependencies || {},
    'lockfile development dependencies must match package.json'
  );
  const installedPackages = Object.keys(lock.packages || {}).filter((name) => name.startsWith('node_modules/'));
  assert.deepEqual(installedPackages, ['node_modules/@pkistudio/dereditor']);
} else {
  assert.ok(require.resolve('@pkistudio/dereditor'), 'installed package must resolve DerEditor');
}

const serverSource = fs.readFileSync(path.join(ROOT, 'app/server.js'), 'utf8');
assert.match(serverSource, /const LOCAL_HOST = '127\.0\.0\.1'/, 'local viewer server must bind to loopback');
assert.match(serverSource, /connect-src 'none'/, 'viewer CSP must prohibit browser connections');
assert.match(serverSource, /style-src 'self' 'unsafe-inline'/, 'viewer CSP must allow DerEditor Shadow DOM styles');

const indexSource = fs.readFileSync(path.join(ROOT, 'app/static/index.html'), 'utf8');
assert.match(indexSource, /http-equiv="Content-Security-Policy"/, 'Pages HTML must embed its CSP');
assert.match(indexSource, /connect-src 'none'/, 'Pages CSP must prohibit browser connections');
assert.match(indexSource, /style-src 'self' 'unsafe-inline'/, 'Pages CSP must allow DerEditor Shadow DOM styles');
assert.match(indexSource, /href="vendor\/pkistudio\.ico"/, 'viewer must use the local PkiStudio icon');
assert.match(indexSource, /src="vendor\/dereditor\.js"/, 'viewer must load the local DerEditor Viewer');

const derEditorPageSource = fs.readFileSync(path.join(ROOT, 'app/static/dereditor.html'), 'utf8');
assert.match(derEditorPageSource, /<title>DerEditor<\/title>/, 'new-window page must be DerEditor');
assert.match(derEditorPageSource, /connect-src 'none'/, 'DerEditor page CSP must prohibit browser connections');
assert.match(derEditorPageSource, /href="vendor\/dereditor\.ico"/, 'DerEditor page must use its local icon');
assert.match(derEditorPageSource, /src="dereditor-host\.js"/, 'DerEditor page must load its local host');

const pkistudioIcon = require.resolve('@pkistudio/dereditor/pkistudio.ico');
const derEditorIcon = require.resolve('@pkistudio/dereditor/dereditor.ico');
const derEditorViewer = require.resolve('@pkistudio/dereditor/viewer');
assert.ok(fs.statSync(pkistudioIcon).isFile(), 'PkiStudio icon must resolve through the DerEditor package export');
assert.ok(fs.statSync(derEditorIcon).isFile(), 'DerEditor icon must resolve through the DerEditor package export');
assert.ok(fs.statSync(derEditorViewer).isFile(), 'DerEditor Viewer must resolve through its package export');
assert.match(
  serverSource,
  /require\.resolve\('@pkistudio\/dereditor\/pkistudio\.ico'\)/,
  'local server must source the PkiStudio icon through the DerEditor package export'
);
assert.match(
  serverSource,
  /require\.resolve\('@pkistudio\/dereditor\/dereditor\.ico'\)/,
  'local server must source the DerEditor icon through its package export'
);
assert.match(
  serverSource,
  /require\.resolve\('@pkistudio\/dereditor\/viewer'\)/,
  'local server must source the DerEditor Viewer through its package export'
);

const viewerSource = fs.readFileSync(path.join(ROOT, 'app/static/asn1resolver.js'), 'utf8');
assert.match(viewerSource, /oidResolver: core\.oidResolver/, 'DerEditor must use the local OID resolver');
assert.match(viewerSource, /newWindowUrl: 'dereditor\.html'/, 'new-window actions must open standalone DerEditor');
assert.doesNotMatch(
  viewerSource,
  /data-node-action="send-new-window"/,
  'Resolver must not override DerEditor same-origin new-window actions'
);

const derEditorHostSource = fs.readFileSync(path.join(ROOT, 'app/static/dereditor-host.js'), 'utf8');
assert.match(derEditorHostSource, /oidResolver: root\.Asn1Resolver\.oidResolver/, 'standalone DerEditor must use the local OID resolver');
assert.match(derEditorHostSource, /newWindowUrl: 'dereditor\.html'/, 'nested new-window actions must remain in DerEditor');

process.stdout.write('Offline audit passed: one dependency, local DerEditor Viewer, local and Pages CSP, loopback server, and no resolver connection APIs.\n');

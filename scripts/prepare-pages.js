'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const STATIC_ROOT = path.join(ROOT, 'app', 'static');
const DEFAULT_OUTPUT = path.join(ROOT, 'dist');
const PUBLIC_FILES = Object.freeze([
  'index.html',
  'dereditor.html',
  'dereditor-host.js',
  'styles.css',
  'asn1resolver-core.js',
  'asn1resolver.js'
]);
const FORBIDDEN_RUNTIME_PATTERNS = Object.freeze([
  ['network request API', /\bfe(?:tch)\s*\(/],
  ['legacy request API', /XMLHttpRequest/],
  ['socket API', /WebSocket/],
  ['event stream API', /EventSource/],
  ['beacon API', /sendBeacon/],
  ['cross-window messaging', /postMessage/],
  ['new-window transfer', /window\s*\.\s*open\s*\(/],
  ['absolute network URL', /https?:\/\//]
]);

function preparePages(outputRoot = DEFAULT_OUTPUT) {
  const destination = path.resolve(outputRoot);
  if (fs.existsSync(destination)) {
    throw new Error(`Pages output already exists: ${destination}`);
  }

  const sources = PUBLIC_FILES.map((relativePath) => ({
    relativePath,
    sourcePath: path.join(STATIC_ROOT, relativePath)
  }));
  sources.push({
    relativePath: path.join('vendor', 'dereditor-core.js'),
    sourcePath: require.resolve('@pkistudio/dereditor')
  }, {
    relativePath: path.join('vendor', 'dereditor.js'),
    sourcePath: require.resolve('@pkistudio/dereditor/viewer'),
    trustedDependency: true
  }, {
    relativePath: path.join('vendor', 'dereditor.ico'),
    sourcePath: require.resolve('@pkistudio/dereditor/dereditor.ico'),
    binary: true
  }, {
    relativePath: path.join('vendor', 'pkistudio.ico'),
    sourcePath: require.resolve('@pkistudio/dereditor/pkistudio.ico'),
    binary: true
  });

  for (const source of sources) {
    assert.ok(fs.statSync(source.sourcePath).isFile(), `${source.relativePath} must be a file`);
    if (!source.binary && !source.trustedDependency) {
      verifyLocalOnly(source.relativePath, fs.readFileSync(source.sourcePath, 'utf8'));
    }
  }

  const indexSource = fs.readFileSync(path.join(STATIC_ROOT, 'index.html'), 'utf8');
  assert.match(indexSource, /http-equiv="Content-Security-Policy"/);
  assert.match(indexSource, /connect-src 'none'/);
  const derEditorSource = fs.readFileSync(path.join(STATIC_ROOT, 'dereditor.html'), 'utf8');
  assert.match(derEditorSource, /http-equiv="Content-Security-Policy"/);
  assert.match(derEditorSource, /connect-src 'none'/);

  fs.mkdirSync(destination);
  fs.mkdirSync(path.join(destination, 'vendor'));
  for (const source of sources) {
    fs.copyFileSync(source.sourcePath, path.join(destination, source.relativePath), fs.constants.COPYFILE_EXCL);
  }

  process.stdout.write(`Prepared local-only GitHub Pages artifact: ${destination}\n`);
  return destination;
}

function verifyLocalOnly(relativePath, source) {
  for (const [label, pattern] of FORBIDDEN_RUNTIME_PATTERNS) {
    assert.doesNotMatch(source, pattern, `${relativePath} contains a forbidden ${label}`);
  }
}

if (require.main === module) preparePages();

module.exports = Object.freeze({ preparePages, PUBLIC_FILES });

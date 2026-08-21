'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { preparePages, PUBLIC_FILES } = require('../scripts/prepare-pages.js');

test('Pages artifact contains only local viewer assets and DerEditor', (t) => {
  const temporaryRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'asn1resolver-pages-test-'));
  const outputRoot = path.join(temporaryRoot, 'site');
  t.after(() => fs.rmSync(temporaryRoot, { recursive: true, force: true }));

  preparePages(outputRoot);

  const expectedPaths = new Set([
    ...PUBLIC_FILES,
    path.join('vendor', 'dereditor-core.js'),
    path.join('vendor', 'dereditor.js'),
    path.join('vendor', 'dereditor.ico'),
    path.join('vendor', 'pkistudio.ico')
  ]);
  assert.deepEqual(new Set(listFiles(outputRoot)), expectedPaths);

  const index = fs.readFileSync(path.join(outputRoot, 'index.html'), 'utf8');
  assert.match(index, /http-equiv="Content-Security-Policy"/);
  assert.match(index, /connect-src 'none'/);
  assert.match(index, /style-src 'self' 'unsafe-inline'/);
  assert.match(index, /<link rel="icon" sizes="any" href="vendor\/pkistudio\.ico">/);
  assert.doesNotMatch(index, /(?:src|href)="https?:/);

  const derEditorPage = fs.readFileSync(path.join(outputRoot, 'dereditor.html'), 'utf8');
  assert.match(derEditorPage, /<title>DerEditor<\/title>/);
  assert.match(derEditorPage, /connect-src 'none'/);
  assert.match(derEditorPage, /src="dereditor-host\.js"/);
  assert.doesNotMatch(derEditorPage, /(?:src|href)="https?:/);

  const deployedDerEditor = fs.readFileSync(path.join(outputRoot, 'vendor', 'dereditor-core.js'));
  const installedDerEditor = fs.readFileSync(require.resolve('@pkistudio/dereditor'));
  assert.deepEqual(deployedDerEditor, installedDerEditor);

  const deployedDerEditorViewer = fs.readFileSync(path.join(outputRoot, 'vendor', 'dereditor.js'));
  const installedDerEditorViewer = fs.readFileSync(require.resolve('@pkistudio/dereditor/viewer'));
  assert.deepEqual(deployedDerEditorViewer, installedDerEditorViewer);

  const deployedIcon = fs.readFileSync(path.join(outputRoot, 'vendor', 'pkistudio.ico'));
  const installedIcon = fs.readFileSync(require.resolve('@pkistudio/dereditor/pkistudio.ico'));
  assert.deepEqual(deployedIcon, installedIcon);

  const deployedDerEditorIcon = fs.readFileSync(path.join(outputRoot, 'vendor', 'dereditor.ico'));
  const installedDerEditorIcon = fs.readFileSync(require.resolve('@pkistudio/dereditor/dereditor.ico'));
  assert.deepEqual(deployedDerEditorIcon, installedDerEditorIcon);
  assert.throws(() => preparePages(outputRoot), /output already exists/);
});

function listFiles(directory, relativeDirectory = '') {
  const files = [];
  for (const entry of fs.readdirSync(path.join(directory, relativeDirectory), { withFileTypes: true })) {
    const relativePath = path.join(relativeDirectory, entry.name);
    if (entry.isDirectory()) files.push(...listFiles(directory, relativePath));
    else files.push(relativePath);
  }
  return files.sort();
}

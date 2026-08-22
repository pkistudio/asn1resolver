'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const test = require('node:test');
const { version: packageVersion } = require('../package.json');
const viewer = require('../app/static/asn1resolver.js');
const { createServer, LOCAL_HOST } = require('../app/server.js');

test('the CommonJS viewer entry point is import-safe without a DOM', () => {
  assert.equal(viewer.version, packageVersion);
  assert.equal(viewer.core.VERSION, packageVersion);
  assert.equal(viewer.autoInit(), null);
  assert.throws(() => viewer.init(), /requires a browser DOM/);
});

test('the viewer uses the PkiStudio desktop presentation', () => {
  const viewerSource = fs.readFileSync(path.join(__dirname, '..', 'app', 'static', 'asn1resolver.js'), 'utf8');
  const derEditorSource = fs.readFileSync(require.resolve('@pkistudio/dereditor/viewer'), 'utf8');
  const styles = fs.readFileSync(path.join(__dirname, '..', 'app', 'static', 'styles.css'), 'utf8');
  const toolbar = viewerSource.match(/<nav class="ar-toolbar" aria-label="Application toolbar">[\s\S]*?<\/nav>/)?.[0] || '';

  assert.match(viewerSource, /<nav class="ar-toolbar" aria-label="Application toolbar">/);
  assert.match(toolbar, /<strong>ASN\.1 Resolver<\/strong>[\s\S]+>Corpora<\/button>[\s\S]+>About<\/button>/);
  assert.doesNotMatch(viewerSource, /ar-input-bar|arAnalyzeButton|Analyze locally|arDocumentTree/);
  assert.match(viewerSource, /id="arDerEditorMount"/);
  assert.match(viewerSource, /derEditorApi\.init\(\{/);
  assert.match(viewerSource, /editable: true/);
  assert.match(viewerSource, /oidResolver: core\.oidResolver/);
  assert.match(viewerSource, /newWindowUrl: 'dereditor\.html'/);
  assert.match(viewerSource, /new root\.MutationObserver/);
  assert.match(viewerSource, /instance\.getNodeBytes/);
  assert.match(viewerSource, /derEditorObserver\.observe[\s\S]+queueDerEditorSynchronization\(\)/);
  assert.doesNotMatch(viewerSource, /data-node-action="send-new-window"|constrainDerEditorToLocalPane/);
  for (const action of ['send-to', 'send-new-window', 'send-new-window-extracted', 'copy-tree', 'copy-hex']) {
    assert.match(derEditorSource, new RegExp(`data-node-action="${action}"`));
  }
  for (const label of ['Load', 'Save', 'Close', 'Tools', 'Expand All', 'Collapse All', 'About']) {
    assert.match(derEditorSource, new RegExp(`>${label.replace(' ', '\\s')}<\\/button>`));
  }
  assert.match(viewerSource, /class="ar-workspace-divider"/);
  assert.match(viewerSource, /role="separator"[^>]+aria-orientation="vertical"/);
  assert.match(viewerSource, /role="separator"[^>]+aria-orientation="horizontal"/);
  assert.match(viewerSource, /class="ar-detail-pane" aria-label="Selected candidate details"/);
  assert.match(viewerSource, /class="ar-log-pane" aria-label="Local API log"/);
  assert.match(viewerSource, /id="arSelectedCandidateSummary"/);
  assert.match(viewerSource, /id="arCandidates" class="ar-scroll ar-candidate-tree"/);
  assert.match(viewerSource, /id="arCandidateNotice" class="ar-notice"/);
  assert.match(viewerSource, /function renderRootCandidateNode/);
  assert.match(viewerSource, /function renderSubtreeCandidateNode/);
  assert.match(viewerSource, /function renderCandidateAlternatives/);
  assert.match(viewerSource, /createCandidateDetailCard\('Evidence'/);
  assert.match(viewerSource, /createCandidateDetailCard\('Selected bytes'/);
  assert.doesNotMatch(viewerSource, /class="ar-candidate"|JSON\.stringify\(\{ sourceName, \.\.\.candidate/);
  assert.match(viewerSource, /class="ar-corpora-header"/);
  assert.match(viewerSource, /id="arLoadCorporaButton"[\s\S]+id="arSaveCorporaButton"[\s\S]+id="arCloseCorpusButton"/);
  assert.match(viewerSource, /id="arAddCorpusMenu" class="ar-corpus-add-menu"/);
  assert.match(viewerSource, />from File<\/button>[\s\S]+>from Clipboard<\/button>/);
  assert.match(viewerSource, /id="arRevertCorporaButton"/);
  assert.match(viewerSource, /id="arCorpusEditDialog" class="ar-corpus-edit-dialog"/);
  assert.match(viewerSource, /function createSavedCorporaFile/);
  assert.match(viewerSource, /function parseSavedCorporaFile/);
  assert.doesNotMatch(viewerSource, /Read local definition file|>Reset<\/button>|>Add corpus<\/button>/);
  assert.match(viewerSource, /aria-pressed="false"/);
  assert.match(viewerSource, /function initializeWorkspaceResizer/);
  assert.match(viewerSource, /function initializeSelectedPaneResizer/);
  assert.match(viewerSource, /function initializeLogPaneResizer/);
  assert.match(viewerSource, /addEventListener\('pointerdown'/);
  assert.match(viewerSource, /addEventListener\('keydown'/);
  assert.match(viewerSource, /decreaseKey: 'ArrowLeft'/);
  assert.match(viewerSource, /increaseKey: 'ArrowUp'/);

  assert.match(styles, /font-family: Tahoma, "MS UI Gothic", "Yu Gothic UI"/);
  assert.match(styles, /--ar-document-width/);
  assert.match(styles, /--ar-selected-height/);
  assert.match(styles, /--ar-log-height/);
  assert.match(styles, /cursor: col-resize/);
  assert.match(styles, /cursor: row-resize/);
  assert.match(styles, /--ar-chrome-glass:/);
  assert.match(styles, /--ar-selection-border:/);
  assert.match(styles, /\.ar-dereditor-host/);
  assert.match(styles, /\.ar-candidate-tree/);
  assert.match(styles, /\.ar-tree-alternatives/);
  assert.match(styles, /\.ar-tree-icon-branch::before/);
  assert.match(styles, /\.ar-tree-selected/);
  assert.match(styles, /\.ar-key-value-bytes/);
  assert.match(styles, /\.ar-corpora-panel/);
  assert.match(styles, /\.ar-corpus-add-menu/);
  assert.match(styles, /\.ar-corpus-row-summary/);
  assert.match(styles, /\.ar-corpus-edit-panel/);
  assert.doesNotMatch(styles, /https?:\/\//);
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
  assert.match(index.headers['content-security-policy'], /style-src 'self' 'unsafe-inline'/);
  assert.match(index.body, /http-equiv="Content-Security-Policy"/);
  assert.match(index.body, /connect-src 'none'/);
  assert.match(index.body, /style-src 'self' 'unsafe-inline'/);
  assert.match(index.body, /<link rel="icon" sizes="any" href="vendor\/pkistudio\.ico">/);
  assert.match(index.body, /vendor\/dereditor-core\.js/);
  assert.match(index.body, /vendor\/dereditor\.js/);
  assert.doesNotMatch(index.body, /src="https?:/);

  const vendor = await request(address.port, '/vendor/dereditor-core.js');
  assert.equal(vendor.statusCode, 200);
  assert.match(vendor.body, /DerEditorCore/);

  const vendorViewer = await request(address.port, '/vendor/dereditor.js');
  assert.equal(vendorViewer.statusCode, 200);
  assert.deepEqual(vendorViewer.bytes, fs.readFileSync(require.resolve('@pkistudio/dereditor/viewer')));

  const derEditorPage = await request(address.port, '/dereditor.html');
  assert.equal(derEditorPage.statusCode, 200);
  assert.match(derEditorPage.headers['content-security-policy'], /connect-src 'none'/);
  assert.match(derEditorPage.body, /<title>DerEditor<\/title>/);
  assert.match(derEditorPage.body, /src="dereditor-host\.js"/);
  assert.doesNotMatch(derEditorPage.body, /asn1resolver\.js/);

  const derEditorHost = await request(address.port, '/dereditor-host.js');
  assert.equal(derEditorHost.statusCode, 200);
  assert.match(derEditorHost.body, /root\.DerEditor\.init/);
  assert.match(derEditorHost.body, /oidResolver: root\.Asn1Resolver\.oidResolver/);
  assert.match(derEditorHost.body, /newWindowUrl: 'dereditor\.html'/);

  const icon = await request(address.port, '/vendor/pkistudio.ico');
  assert.equal(icon.statusCode, 200);
  assert.equal(icon.headers['content-type'], 'image/x-icon');
  assert.deepEqual(icon.bytes, fs.readFileSync(require.resolve('@pkistudio/dereditor/pkistudio.ico')));

  const derEditorIcon = await request(address.port, '/vendor/dereditor.ico');
  assert.equal(derEditorIcon.statusCode, 200);
  assert.equal(derEditorIcon.headers['content-type'], 'image/x-icon');
  assert.deepEqual(derEditorIcon.bytes, fs.readFileSync(require.resolve('@pkistudio/dereditor/dereditor.ico')));

  const styles = await request(address.port, '/styles.css');
  assert.equal(styles.statusCode, 200);
  assert.match(styles.body, /--ar-chrome-glass:/);
  assert.match(styles.body, /font-family: Tahoma/);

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
      response.on('end', () => {
        const bytes = Buffer.concat(chunks);
        resolve({
          statusCode: response.statusCode,
          headers: response.headers,
          body: bytes.toString('utf8'),
          bytes
        });
      });
    });
    call.once('error', reject);
    call.end();
  });
}

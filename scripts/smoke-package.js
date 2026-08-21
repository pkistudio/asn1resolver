'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { createRequire } = require('node:module');

const ROOT = path.resolve(__dirname, '..');
const packageJson = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const EXPECTED_VERSION = packageJson.version;
const npmCli = process.env.npm_execpath;

if (!npmCli) throw new Error('npm_execpath is required; run this check through npm run test:package');

function runNpm(args, cwd) {
  return execFileSync(process.execPath, [npmCli, ...args], {
    cwd,
    encoding: 'utf8',
    env: {
      ...process.env,
      npm_config_audit: 'false',
      npm_config_fund: 'false',
      npm_config_update_notifier: 'false'
    }
  });
}

function verifyVersionMetadata() {
  for (const [relativePath, expectedText] of [
    ['README.md', `Current version: ${EXPECTED_VERSION}`],
    ['app/static/asn1resolver-core.js', `const VERSION = '${EXPECTED_VERSION}';`],
    ['app/static/asn1resolver.js', `const VERSION = '${EXPECTED_VERSION}';`],
    ['docs/api-specification.md', `Version: ${EXPECTED_VERSION}`],
    ['docs/architecture.md', `Version: ${EXPECTED_VERSION}`]
  ]) {
    const source = fs.readFileSync(path.join(ROOT, relativePath), 'utf8');
    assert.ok(source.includes(expectedText), `${relativePath} must declare version ${EXPECTED_VERSION}`);
  }

  const releaseNotesPath = path.join(ROOT, 'docs', 'releases', `v${EXPECTED_VERSION}.md`);
  assert.ok(
    fs.existsSync(releaseNotesPath) && fs.statSync(releaseNotesPath).isFile(),
    `release notes for v${EXPECTED_VERSION} must exist`
  );

  const lockPath = path.join(ROOT, 'package-lock.json');
  if (fs.existsSync(lockPath)) {
    const lock = JSON.parse(fs.readFileSync(lockPath, 'utf8'));
    assert.equal(lock.version, EXPECTED_VERSION, 'package-lock.json version must match package.json');
    assert.equal(lock.packages[''].version, EXPECTED_VERSION, 'lockfile root version must match package.json');
  }
}

async function main() {
  verifyVersionMetadata();
  const temporaryRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'asn1resolver-package-smoke-'));
  try {
    const packageOutput = runNpm([
      'pack',
      '--json',
      '--ignore-scripts',
      '--pack-destination',
      temporaryRoot
    ], ROOT);
    const packageResults = JSON.parse(packageOutput);

    assert.equal(packageResults.length, 1, 'npm pack must create exactly one package');
    assert.equal(packageResults[0].name, '@pkistudio/asn1resolver');
    assert.equal(packageResults[0].version, EXPECTED_VERSION);

    const packagedPaths = new Set(packageResults[0].files.map((file) => file.path));
    for (const requiredPath of [
      'LICENSE',
      'README.md',
      'app/server.js',
      'app/static/asn1resolver-core.js',
      'app/static/asn1resolver.js',
      'app/static/dereditor-host.js',
      'app/static/dereditor.html',
      'app/static/index.html',
      'app/static/styles.css',
      'docs/api-specification.md',
      'docs/architecture.md',
      'docs/deployment.md',
      'docs/github-prerequisites.md',
      'docs/npm-publishing.md',
      'docs/release-process.md',
      `docs/releases/v${EXPECTED_VERSION}.md`,
      'package.json',
      'scripts/audit-offline.js',
      'scripts/prepare-pages.js',
      'scripts/prepare-release.mjs',
      'scripts/smoke-package.js'
    ]) {
      assert.ok(packagedPaths.has(requiredPath), `${requiredPath} must be present in the package`);
    }
    assert.ok(
      [...packagedPaths].every((packagedPath) => !packagedPath.startsWith('test/')),
      'test files must not be published'
    );
    assert.ok(
      [...packagedPaths].every((packagedPath) => !packagedPath.startsWith('.github/')),
      'GitHub workflow files must not be published'
    );

    const tarballPath = path.join(temporaryRoot, packageResults[0].filename);
    assert.ok(fs.statSync(tarballPath).isFile(), 'the generated tarball must exist');

    const consumerRoot = path.join(temporaryRoot, 'consumer');
    fs.mkdirSync(consumerRoot);
    fs.writeFileSync(path.join(consumerRoot, 'package.json'), `${JSON.stringify({
      name: 'asn1resolver-package-consumer',
      version: '1.0.0',
      private: true
    }, null, 2)}\n`);

    runNpm([
      'install',
      '--ignore-scripts',
      '--no-package-lock',
      '--prefer-offline',
      tarballPath
    ], consumerRoot);

    const consumerRequire = createRequire(path.join(consumerRoot, 'smoke.cjs'));
    const resolver = consumerRequire('@pkistudio/asn1resolver');
    const coreAlias = consumerRequire('@pkistudio/asn1resolver/core');
    const viewer = consumerRequire('@pkistudio/asn1resolver/viewer');
    const stylesheetPath = consumerRequire.resolve('@pkistudio/asn1resolver/styles.css');

    assert.equal(resolver.VERSION, EXPECTED_VERSION);
    assert.equal(coreAlias, resolver, 'the core subpath must export the package root API');
    assert.equal(viewer.version, EXPECTED_VERSION);
    assert.equal(viewer.core, resolver);
    assert.equal(viewer.autoInit(), null, 'the viewer import must remain safe without a DOM');
    assert.match(fs.readFileSync(stylesheetPath, 'utf8'), /color-scheme/);

    const corpus = resolver.parseAsn1DefinitionCorpus(`
PackageSmoke DEFINITIONS ::= BEGIN
  Counter ::= SEQUENCE { value INTEGER }
END
`);
    const [node] = await resolver.parseInputToTlvNodes('3003020101', { format: 'hex' });
    const [candidate] = resolver.findAsn1Candidates(node, {
      schemaCorpus: corpus,
      includeTypes: ['PackageSmoke.Counter']
    });

    assert.equal(node.children[0].value, '1');
    assert.equal(candidate.moduleName, 'PackageSmoke');
    assert.equal(candidate.typeName, 'Counter');
    assert.equal(candidate.score, 1);

    const installedEntry = fs.realpathSync(consumerRequire.resolve('@pkistudio/asn1resolver'));
    const installedDerEditorEntry = fs.realpathSync(consumerRequire.resolve('@pkistudio/dereditor'));
    const installedPkiStudioIcon = fs.realpathSync(consumerRequire.resolve('@pkistudio/dereditor/pkistudio.ico'));
    assert.ok(
      installedEntry.startsWith(`${fs.realpathSync(consumerRoot)}${path.sep}`),
      'the smoke test must load the installed tarball instead of the working tree'
    );
    assert.ok(
      installedDerEditorEntry.startsWith(`${fs.realpathSync(consumerRoot)}${path.sep}`),
      'the installed package must resolve its own DerEditor dependency'
    );
    assert.ok(
      installedPkiStudioIcon.startsWith(`${fs.realpathSync(consumerRoot)}${path.sep}`),
      'the installed DerEditor dependency must expose its PkiStudio icon'
    );
    assert.ok(fs.statSync(installedPkiStudioIcon).size > 0, 'the installed PkiStudio icon must not be empty');

    process.stdout.write('Package smoke test passed: packed files, installed exports and icon, and DerEditor-backed parsing.\n');
  } finally {
    fs.rmSync(temporaryRoot, { recursive: true, force: true, maxRetries: 3 });
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

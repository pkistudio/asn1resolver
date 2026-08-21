'use strict';

const assert = require('node:assert/strict');
const { execFile } = require('node:child_process');
const fs = require('node:fs/promises');
const path = require('node:path');
const { promisify } = require('node:util');
const test = require('node:test');

const execFileAsync = promisify(execFile);
const root = path.resolve(__dirname, '..');
const releaseScript = path.join(root, 'scripts', 'prepare-release.mjs');

test('resolves stable release versions without a v prefix', async () => {
  assert.equal(await resolveVersion(), '0.1.0');
  assert.equal(await resolveVersion('--latest', '1.2.3', '--increment', 'patch'), '1.2.4');
  assert.equal(await resolveVersion('--latest', '1.2.3', '--increment', 'minor'), '1.3.0');
  assert.equal(await resolveVersion('--latest', '1.2.3', '--increment', 'major'), '2.0.0');
  assert.equal(await resolveVersion('--latest', '1.2.3', '--version', '1.4.0'), '1.4.0');
  await assert.rejects(resolveVersion('--latest', '1.2.3', '--version', '1.2.3'), /must be newer/);
  await assert.rejects(resolveVersion('--version', 'v1.2.3'), /without a v prefix/);
});

test('release workflow requires an exact-commit Pages deployment and pre-merged metadata', async () => {
  const workflow = await fs.readFile(path.join(root, '.github', 'workflows', 'release.yml'), 'utf8');
  assert.match(workflow, /workflow_dispatch:/);
  assert.match(workflow, /contents: write/);
  assert.match(workflow, /deployments: read/);
  assert.match(workflow, /deployments\?sha=\$release_sha&environment=github-pages/);
  assert.match(workflow, /deployment_state.*success/s);
  assert.match(workflow, /prepare-release\.mjs resolve/);
  assert.match(workflow, /prepare-release\.mjs apply/);
  assert.match(workflow, /npm run pages:prepare/);
  assert.match(workflow, /Require pre-merged version metadata/);
  assert.match(workflow, /gh release create/);
  assert.match(workflow, /--verify-tag/);
});

test('Pages workflow validates, deploys, and compares every published file', async () => {
  const workflow = await fs.readFile(path.join(root, '.github', 'workflows', 'pages.yml'), 'utf8');
  assert.match(workflow, /push:\n\s+branches:\n\s+- main/);
  assert.match(workflow, /workflow_dispatch:/);
  assert.match(workflow, /pages: write/);
  assert.match(workflow, /id-token: write/);
  assert.match(workflow, /npm run pages:prepare/);
  assert.match(workflow, /actions\/upload-pages-artifact@v5/);
  assert.match(workflow, /environment:\n\s+name: github-pages/);
  assert.match(workflow, /actions\/deploy-pages@v5/);
  assert.match(workflow, /find "\$source_dir" -type f -print0/);
  assert.match(workflow, /cmp --silent "\$source_file" "\$target_file"/);
});

test('npm workflow publishes only stable GitHub Releases with bootstrap or OIDC', async () => {
  const workflow = await fs.readFile(path.join(root, '.github', 'workflows', 'npm-publish.yml'), 'utf8');
  assert.match(workflow, /workflow_dispatch:/);
  assert.match(workflow, /id-token: write/);
  assert.match(workflow, /name: npm/);
  assert.match(workflow, /npm@11\.19\.0/);
  assert.match(workflow, /Only a published stable GitHub Release/);
  assert.match(workflow, /@pkistudio\/asn1resolver/);
  assert.match(workflow, /inputs\.authentication == 'trusted'/);
  assert.match(workflow, /inputs\.authentication == 'token-bootstrap'/);
  assert.match(workflow, /secrets\.NPM_TOKEN/);
  assert.match(workflow, /npm publish --access public/g);
});

test('version preparation synchronizes all package version markers', async () => {
  const script = await fs.readFile(releaseScript, 'utf8');
  assert.match(script, /packageJson\.version = normalized/);
  assert.match(script, /packageLock\.version = normalized/);
  assert.match(script, /packageLock\.packages\[''\]\.version = normalized/);
  assert.match(script, /asn1resolver-core\.js/);
  assert.match(script, /asn1resolver\.js/);
  assert.match(script, /README\.md/);
  assert.match(script, /docs\/architecture\.md/);
  assert.match(script, /docs\/api-specification\.md/);

  const packageJson = JSON.parse(await fs.readFile(path.join(root, 'package.json'), 'utf8'));
  const packageLock = JSON.parse(await fs.readFile(path.join(root, 'package-lock.json'), 'utf8'));
  const core = await fs.readFile(path.join(root, 'app', 'static', 'asn1resolver-core.js'), 'utf8');
  const viewer = await fs.readFile(path.join(root, 'app', 'static', 'asn1resolver.js'), 'utf8');
  const readme = await fs.readFile(path.join(root, 'README.md'), 'utf8');
  const architecture = await fs.readFile(path.join(root, 'docs', 'architecture.md'), 'utf8');
  const apiSpecification = await fs.readFile(path.join(root, 'docs', 'api-specification.md'), 'utf8');

  assert.equal(packageLock.version, packageJson.version);
  assert.equal(packageLock.packages[''].version, packageJson.version);
  assert.deepEqual(packageJson.publishConfig, {
    access: 'public',
    registry: 'https://registry.npmjs.org/'
  });
  assert.match(core, new RegExp(`const VERSION = '${escapeRegExp(packageJson.version)}';`));
  assert.match(viewer, new RegExp(`const VERSION = '${escapeRegExp(packageJson.version)}';`));
  assert.match(readme, new RegExp(`^Current version: ${escapeRegExp(packageJson.version)}$`, 'm'));
  assert.match(architecture, new RegExp(`^Version: ${escapeRegExp(packageJson.version)}$`, 'm'));
  assert.match(apiSpecification, new RegExp(`^Version: ${escapeRegExp(packageJson.version)}$`, 'm'));
  await fs.access(path.join(root, 'docs', 'releases', `v${packageJson.version}.md`));
});

async function resolveVersion(...args) {
  const { stdout } = await execFileAsync(process.execPath, [releaseScript, 'resolve', ...args], { cwd: root });
  return stdout;
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

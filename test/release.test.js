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

test('requires confirmation and the committed version before retrying through Pages', async () => {
  const workflow = await fs.readFile(path.join(root, '.github', 'workflows', 'release.yml'), 'utf8');
  assert.match(workflow, /^  workflow_dispatch:$/m);
  assert.doesNotMatch(workflow, /^  (push|pull_request|release|schedule):/m);
  assert.match(workflow, /github\.event\.repository\.default_branch/);
  assert.match(workflow, /"\$CONFIRMATION" != "RELEASE"/);
  assert.match(workflow, /prepare-release\.mjs resolve --latest "\$latest" --increment "\$INCREMENT"/);
  assert.match(workflow, /"\$version" != "\$current"/);
  assert.match(workflow, /needs: resolve/);
  assert.match(workflow, /uses: \.\/\.github\/workflows\/pages\.yml/);
  assert.match(workflow, /release_version: \$\{\{ needs\.resolve\.outputs\.version \}\}/);
  assert.doesNotMatch(workflow, /gh release create|git (tag|commit|push)|npm publish|secrets\./);
});

test('stages the checked site and delegates publication to one pinned workflow', async () => {
  const workflow = await fs.readFile(path.join(root, '.github', 'workflows', 'pages.yml'), 'utf8');
  const [build, publish] = workflow.split('\n  publish:\n');
  assert.ok(build && publish, 'The build and publish jobs must be separate');
  assert.doesNotMatch(build, /^  (push|pull_request):/m);
  assert.match(build, /value: \$\{\{ jobs\.publish\.outputs\.release-url \}\}/);
  assert.match(build, /npm-id: \$\{\{ steps\.npm\.outputs\.artifact-id \}\}/);
  assert.match(build, /integrity: \$\{\{ steps\.npm\.outputs\.integrity \}\}/);
  assert.match(build, /commit: \$\{\{ steps\.npm\.outputs\.commit \}\}/);
  assert.match(build, /if: github\.event_name == 'push' \|\| github\.event_name == 'pull_request'/);
  assert.match(build, /^  workflow_dispatch:$/m);
  assert.match(build, /^  workflow_call:$/m);
  assert.match(build, /github\.event\.repository\.default_branch/);
  assert.match(build, /contents: read/);
  assert.doesNotMatch(build, /: write/);
  assert.match(build, /fetch-depth: 0/);
  assert.match(build, /persist-credentials: false/);
  assert.match(build, /github\.event\.before \|\| github\.event\.pull_request\.base\.sha/);
  const stage = build.match(/uses: pkistudio\/managedrules\/actions\/stage-pages@([a-f0-9]{40})$/m);
  assert.ok(stage && stage[1]);
  assert.ok(build.includes('site: dist\n'));
  for (const command of [
    'node scripts/prepare-release.mjs apply "$version"', 'npm ci', 'npm test', 'npm run check',
    'npm audit --omit=dev --audit-level=high', 'npm run test:package', 'npm run audit:offline',
    'npm run pack:dry-run', 'npm run pages:prepare', "connect-src 'none'",
    'git diff --check', 'git diff --exit-code'
  ]) {
    assert.ok(build.slice(0, build.indexOf(stage[0])).includes(command), command);
  }
  assert.match(publish, /needs: build/);
  assert.match(publish, /contents: write/);
  assert.match(publish, /pages: write/);
  assert.match(publish, /id-token: write/);
  assert.ok(publish.includes('uses: pkistudio/managedrules/.github/workflows/pages-release.yml@' + stage[1] + '\n'));
  assert.match(publish, /product: ASN1-Resolver$/m);
  assert.match(publish, /tag-prefix: ''$/m);
  assert.match(publish, /standalone: false/);
  assert.match(publish, /version: \$\{\{ needs\.build\.outputs\.version \}\}/);
  assert.match(publish, /previous-version: \$\{\{ needs\.build\.outputs\.previous \}\}/);
  assert.match(publish, /requested-version: \$\{\{ inputs\.release_version \|\| '' \}\}/);
  assert.match(publish, /index-sha256: \$\{\{ needs\.build\.outputs\.sha \}\}/);
  assert.match(publish, /artifact-id: \$\{\{ needs\.build\.outputs\.id \}\}/);
  assert.doesNotMatch(workflow, /gh release create|git (tag|push)|npm publish|secrets\.|pull_request_target/);
});

test('publishes the staged npm artifact only after verified delivery or confirmed recovery', async () => {
  const workflow = await fs.readFile(path.join(root, '.github', 'workflows', 'npm-publish.yml'), 'utf8');
  const pages = await fs.readFile(path.join(root, '.github', 'workflows', 'pages.yml'), 'utf8');
  const [setup, publish] = workflow.split('\n  publish:\n');
  assert.ok(setup && publish);
  assert.match(setup, /^  push:\n    branches: \[main\]$/m);
  assert.match(setup, /^  pull_request:\n    branches: \[main\]$/m);
  assert.doesNotMatch(workflow, /^  (release|pull_request_target|workflow_run|schedule):/m);
  assert.match(setup, /uses: \.\/\.github\/workflows\/pages\.yml\n    with:\n      release_version: ''/);
  assert.match(setup, /cancel-in-progress: false/);
  assert.match(setup, /^  workflow_dispatch:$/m);
  const recovery = setup.split('\n  recover:\n')[1];
  assert.ok(recovery);
  assert.doesNotMatch(recovery, /: write|environment:/);
  assert.match(recovery, /"\$CONFIRMATION" != "NPM_RELEASE"/);
  assert.match(recovery, /"\$AUTHENTICATION" != "trusted"/);
  assert.match(recovery, /gh release view/);
  assert.match(recovery, /\.isDraft == false and \.isPrerelease == false/);
  assert.match(recovery, /ref: refs\/tags\/\$\{\{ steps\.release\.outputs\.version \}\}/);
  assert.match(recovery, /persist-credentials: false/);
  assert.match(recovery, /npm ci[\s\S]+npm test[\s\S]+npm run check/);
  assert.match(publish, /needs: \[delivery, recover\]/);
  assert.match(publish, /!cancelled\(\)/);
  assert.match(publish, /github\.repository == 'pkistudio\/asn1resolver'/);
  assert.match(publish, /github\.ref == 'refs\/heads\/main'/);
  assert.match(publish, /github\.event_name == 'push' && needs\.delivery\.result == 'success'/);
  assert.match(publish, /needs\.delivery\.outputs\.release-url != ''/);
  assert.match(publish, /needs\.delivery\.outputs\.commit == github\.sha/);
  assert.match(publish, /needs\.delivery\.outputs\.previous != needs\.delivery\.outputs\.version/);
  assert.match(publish, /github\.event_name == 'workflow_dispatch' && needs\.recover\.result == 'success'/);
  assert.match(publish, /inputs\.confirmation == 'NPM_RELEASE'/);
  assert.match(publish, /contents: read\n      id-token: write/);
  assert.match(publish, /environment:\n      name: npm/);
  assert.match(publish, /https:\/\/www\.npmjs\.com\/package\/@pkistudio\/asn1resolver/);
  assert.doesNotMatch(publish, /checkout|contents: write|run:|npm ci/);
  assert.doesNotMatch(workflow, /secrets\.|token-bootstrap|NPM_TOKEN|NODE_AUTH_TOKEN|npm publish|git (commit|tag|push)/);
  const stage = pages.match(/uses: pkistudio\/managedrules\/actions\/stage-pages@([a-f0-9]{40})$/m);
  assert.ok(stage && stage[1]);
  assert.ok(pages.includes('actions/stage-npm@' + stage[1] + '\n'));
  assert.ok(recovery.includes('actions/stage-npm@' + stage[1] + '\n'));
  assert.ok(publish.includes('actions/publish-npm@' + stage[1] + '\n'));
  for (const output of ['version', 'release-url', 'npm-id', 'integrity', 'commit']) {
    assert.ok(publish.includes('needs.delivery.outputs.' + output + ' || needs.recover.outputs.' + output));
  }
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

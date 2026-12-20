# GitHub Pages Deployment

## Deployment model

`npm-publish.yml` calls `pages.yml` to validate pull requests without publishing. Pushes
to `main` and manual Pages runs on `main` deploy the validated site. The validation job installs from the lockfile, audits
production dependencies, runs the complete test and package-smoke suites,
checks JavaScript syntax, enforces the offline boundary, and inspects the npm
package.

The project remains build-free. `npm run pages:prepare` deterministically
copies the Resolver shell, standalone DerEditor host page, and Core into `dist`,
then copies the Core, Viewer browser entry point, and icons from the installed
`@pkistudio/dereditor` package into `dist/vendor`. No bundler, transpiler,
remote resource, or additional runtime dependency is introduced.

Only the validated `dist` directory is uploaded as the Pages artifact. The
deploy job publishes it to the `github-pages` environment, downloads every
public file, and compares it byte-for-byte with the retained output. The
expected site is:

```text
https://pkistudio.github.io/asn1resolver/
```

After verifying that exact commit, a version increase on `main` publishes
the GitHub Release, verifies its downloads and publishes the tested npm
package. The same version deploys Pages only.
See [release instructions](release-process.md).

## Local-only policy on Pages

GitHub Pages cannot provide this project's local server headers, so
`app/static/index.html` and `app/static/dereditor.html` embed the same Content
Security Policy. In particular, `connect-src 'none'` prevents the deployed
viewers from making browser network connections. `style-src` permits the inline
Shadow DOM stylesheet required by DerEditor, while `script-src` remains
restricted to local files. All scripts and external styles use relative paths
and are included in the artifact. Files selected in either viewer remain
browser-local and are never sent to the Pages host.

The Pages workflow scans the complete runtime artifact for remote URL and
transport APIs before deployment. The scan and CSP protect the architectural
boundary; the post-deployment byte comparison proves that Pages serves the
validated files.

## Repository setup

An administrator must open **Settings → Pages → Build and deployment** and set
**Source** to **GitHub Actions**. Do not create a `gh-pages` branch.

Under **Settings → Environments**, confirm an environment named exactly
`github-pages` exists. Configure it to allow only `main`, with no required
reviewers, wait timer, custom protection rules, secrets, or variables. The
deployment job uses `contents: read`, `pages: write`, and `id-token: write`.

## Local verification

From a clean checkout where `dist` does not already exist:

```sh
npm ci
npm test
npm run test:package
npm run check
npm run audit:offline
npm run pack:dry-run
npm run pages:prepare
```

Open `dist/index.html` through a local static HTTP server if visual inspection
is needed. Relative asset paths allow the same directory to work beneath the
repository subpath.

GitHub documents the required artifact/deploy job model in
[Using custom workflows with GitHub Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages)
and the source setting in
[Configuring a publishing source](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site).

# npm Publishing

## Package and workflow

The public package name is `@pkistudio/asn1resolver`. Publication is performed
only by the manually dispatched **Publish to npm** workflow. It never calculates
or commits a version: an existing published stable GitHub Release is the source
of truth, and the workflow checks out that exact numeric tag.

Before publishing, the workflow verifies the package name and version, rejects
an already published version, installs from the lockfile, runs tests, the
installed-tarball smoke test, syntax checks, the offline audit, dependency
audit, and package inspection, and rejects unexpected tracked changes. After
publishing, it waits for the exact version to be readable from npm.

## Initial npm setup

At the time this automation was added,
`npm view @pkistudio/asn1resolver version` returned `E404`, so the package had
not yet been created. npm Trusted Publishing is configured from an existing
package's settings; therefore the first publish uses one temporary granular
access token.

### 1. Prepare the npm account and scope

1. Sign in to npm as the maintainer that owns or can publish to `@pkistudio`.
2. Verify the account email address and enable two-factor authentication.
3. Confirm the account can maintain `@pkistudio/dereditor`; npm and GitHub
   permissions are administered independently.
4. Continue only while `npm view @pkistudio/asn1resolver version` returns
   `E404`.

### 2. Create the GitHub `npm` environment

1. Open `pkistudio/asn1resolver` → **Settings → Environments**.
2. Create an environment named exactly `npm`.
3. Under deployment branches and tags, allow only branch `main`.
4. Leave required reviewers, wait timer, and custom protection rules unset.
5. Keep the bootstrap secret in this environment, not as a repository secret.

### 3. Create the one-time bootstrap token

1. Create a short-lived granular npm token named for the first publication.
2. Enable **Bypass two-factor authentication**.
3. Grant **Read and write** package permission only to the `@pkistudio` scope.
4. Leave npm organization-management permission at **No access**.
5. Avoid an IP allowlist unless it covers GitHub-hosted runner addresses.
6. Add the value to the GitHub `npm` environment as secret `NPM_TOKEN`.

Never put the token in `.npmrc`, a repository secret, a workflow file, a shell
command, an issue, or a pull request.

### 4. Create the first GitHub Release

The first publication used GitHub Release `0.1.0`. The historical `v0.1.0` tag alone does not satisfy the npm workflow. See the [release process](release-process.md) for new versions.

### 5. Run the first npm publication

Open **Actions → Publish to npm → Run workflow** and enter:

| Input | Initial value |
| --- | --- |
| Branch | `main` |
| `version` | `0.1.0` |
| `authentication` | `token-bootstrap` |
| `confirmation` | `NPM_RELEASE` |

After success, verify the exact npm version, tarball, public package page, and a
clean installation in a temporary consumer project.

## Configure Trusted Publishing after bootstrap

Once the package page exists, configure npm Trusted Publishing with these
case-sensitive values:

| Field | Value |
| --- | --- |
| Organization or user | `pkistudio` |
| Repository | `asn1resolver` |
| Workflow filename | `npm-publish.yml` |
| Environment name | `npm` |
| Allowed action | `npm publish` |

For the next release, select `authentication: trusted`. After it succeeds,
delete `NPM_TOKEN` from the GitHub `npm` environment, revoke the bootstrap
token, and configure package publishing access to require 2FA and disallow
traditional tokens. OIDC Trusted Publishing continues to work and adds npm
provenance for this public package and repository.

## Normal publication

1. Prepare and merge the next version metadata and release notes.
2. Wait for the Pages deployment on the exact `main` commit.
3. Verify the automatic GitHub Release and its downloads for that commit.
4. Run **Publish to npm** with `authentication: trusted` and
   `confirmation: NPM_RELEASE`.
5. Verify the exact version from npm.

The separate npm workflow still requires explicit confirmation.

### Dispatching from an agent Codespace

After the stable GitHub Release succeeds, use the same dedicated dispatch
credential:

```sh
GH_TOKEN="$DEREDITOR_GH_TOKEN" \
  gh workflow run npm-publish.yml \
  --repo pkistudio/asn1resolver \
  --ref main \
  -f version=0.1.0 \
  -f authentication=token-bootstrap \
  -f confirmation=NPM_RELEASE
```

`DEREDITOR_GH_TOKEN` authorizes only the workflow dispatch. It does not
authenticate to npm and must not be copied into the `npm` environment. The
workflow uses `NPM_TOKEN` only for the initial bootstrap and OIDC afterward.

Official npm references:

- [Creating and publishing scoped public packages](https://docs.npmjs.com/creating-and-publishing-scoped-public-packages/)
- [Creating and viewing granular access tokens](https://docs.npmjs.com/creating-and-viewing-access-tokens/)
- [Configuring two-factor authentication](https://docs.npmjs.com/configuring-two-factor-authentication/)
- [Trusted publishing for npm packages](https://docs.npmjs.com/trusted-publishers/)
- [Requiring 2FA and disallowing tokens](https://docs.npmjs.com/requiring-2fa-for-package-publishing-and-settings-modification/)

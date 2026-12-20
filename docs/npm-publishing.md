# npm Publishing

The existing public package `@pkistudio/asn1resolver` uses
[Trusted Publishing](https://docs.npmjs.com/trusted-publishers/) through GitHub
Actions. Review the package settings as an npm maintainer before the next
version increase.

| Trusted publisher setting | Value |
| --- | --- |
| Provider | GitHub Actions |
| Organization or user | `pkistudio` |
| Repository | `asn1resolver` |
| Workflow filename | `npm-publish.yml` |
| Environment name | `npm` |
| Allowed action | `npm publish` |

In GitHub, open **Settings → Environments → npm → Deployment branches and
tags**. Select **Selected branches and tags** and add only the **Branch**
`main`. Leave tag rules empty. Keep the environment free of manual gates for
unattended delivery. Both automatic and recovery jobs run from `main`.

Use a GitHub-hosted runner and OIDC. No npm secret is required. Revoke obsolete
bootstrap credentials after confirming the trusted publisher. When adding a
new publisher, check npm's activation deadline and make the first authorized
publication within that window. npm automatically generates provenance for
eligible public repositories. For a private repository, provenance is not generated.

## Automatic publication

Merge the reviewed, synchronized `X.Y.Z` increase into `main`. The product's
`npm-publish.yml` calls `pages.yml`. The read-only build tests and packs the
product once for delivery, retaining the tarball as `npm-package-*`. Pull
requests only validate artifacts. An unchanged version updates Pages only.

After verifying Pages, the release tag and the public downloads, the same run
starts a separate job in the `npm` environment. This job verifies the exact
release commit, package name, version, repository and SHA-512. It publishes
the staged tarball with lifecycle scripts disabled and compares the public
package download, registry integrity and `latest` tag with the tested build.
See the [shared actions](https://github.com/pkistudio/managedrules/blob/main/docs/npm-release.md).

## npm-only recovery

A failed npm job leaves the existing Pages deployment and GitHub Release
intact. Correct the cause and retry failed jobs while the artifact is available
(seven days). For an existing, stable GitHub Release, an authorized maintainer
can instead choose **Actions → Pages, GitHub Release and npm → Run workflow**
on `main`. Enter the bare version (or leave blank for the latest release),
select `trusted` and type `NPM_RELEASE` exactly.

```sh
gh workflow run npm-publish.yml --repo pkistudio/asn1resolver --ref main \
  -f version=X.Y.Z -f authentication=trusted -f confirmation=NPM_RELEASE
```

Replace `X.Y.Z` with the published tag. Recovery verifies and rebuilds that
tag in a read-only job before the privileged job runs. It does not change
Pages, tags or GitHub Releases. A matching version already at `latest` is
verified without a second upload. A conflicting tarball, a newer published
version or an unexpected dist-tag requires investigation. Never overwrite an
existing version. Check the workflow summary and verify the public metadata.

```sh
npm view @pkistudio/asn1resolver@latest version dist.integrity --registry=https://registry.npmjs.org/
```

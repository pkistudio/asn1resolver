# GitHub Distribution Prerequisites

## Actions and repository permissions

Repository administrators must allow GitHub Actions and the GitHub-owned
actions used by the workflows. Under **Settings → Actions → General**, enable
Actions and set workflow permissions to **Read and write permissions**. Each
workflow still narrows `GITHUB_TOKEN` through its own `permissions` block.

The Pages workflow needs `contents: read`, `pages: write`, and `id-token: write`.
The Release workflow needs `deployments: read` to verify the exact-commit Pages
deployment and `contents: write` to create a tag and GitHub Release. The npm
workflow needs `contents: read` and `id-token: write` for npm Trusted
Publishing.

## GitHub Pages environment

Under **Settings → Pages → Build and deployment**, set **Source** to **GitHub
Actions**. Do not create or maintain a `gh-pages` branch.

Confirm that the case-sensitive `github-pages` environment exists and allows
only branch `main`. It must have no required reviewers, wait timer, custom
protection rules, secrets, or variables. Every successful push deployment is
verified byte-for-byte before the environment reports success. See
[GitHub Pages deployment](deployment.md) for the complete model.

## npm environment

Create a case-sensitive GitHub environment named `npm`. Allow only branch
`main`, with no required reviewers, wait timer, or custom protection rules. It
temporarily contains `NPM_TOKEN` only for the first npm publication.

The workflow is dispatched from `main` and then checks out a Release tag, so
the environment branch rule must allow `main`.

## Recommended `main` ruleset

Create an active ruleset targeting `main` that requires a pull request,
requires the **Test and offline audit** CI job, and blocks force pushes. If
numeric tags are protected, allow the GitHub Actions app used by the Release
workflow to create them.

## Agent workflow-dispatch token for Codespaces

Agents dispatch the Release and npm publishing workflows with the user-level
Codespaces secret named exactly `ASN1RESOLVER_GH_TOKEN`. The automatically
supplied Codespaces `GITHUB_TOKEN` may have only read access and is not a
substitute for this credential.

Create a dedicated, short-lived fine-grained personal access token with:

- resource owner `pkistudio`;
- repository access limited to `pkistudio/asn1resolver`;
- repository permission **Actions: Read and write**; and
- repository permission **Contents: Read-only**.

Store it as a Codespaces secret granted only to this repository, and restart
the Codespace after adding or changing it. Do not reuse
`DEREDITOR_GH_TOKEN`: release-dispatch credentials are scoped per repository.
Never store the token value in the repository, documentation, shell history,
issue, pull request, or workflow log.

`gh` does not recognize the project-specific name automatically. Pass it as
`GH_TOKEN` only for each dispatch or monitoring command:

```sh
test -n "${ASN1RESOLVER_GH_TOKEN:-}" && echo "dispatch token available"
GH_TOKEN="$ASN1RESOLVER_GH_TOKEN" \
  gh workflow list --repo pkistudio/asn1resolver
```

The dispatch token is not passed into jobs. Release creation uses the job's
scoped `GITHUB_TOKEN`; npm publication uses the environment bootstrap secret or
OIDC Trusted Publishing.

## Readiness checklist

- Actions and required GitHub-owned actions are enabled.
- Pages uses GitHub Actions as its publishing source.
- `github-pages` exists, allows `main`, and has no manual gate.
- The current `main` commit has a successful `github-pages` deployment.
- `npm` exists, allows `main`, and has no manual gate.
- The first-publish `NPM_TOKEN` exists only until Trusted Publishing works.
- npm Trusted Publisher fields exactly match this repository and workflow.
- `ASN1RESOLVER_GH_TOKEN` can list workflows and is limited to this repository.
- No long-lived npm publishing token remains after migration.

Reference documentation:

- [Managing Actions settings](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/enabling-features-for-your-repository/managing-github-actions-settings-for-a-repository)
- [Managing deployment environments](https://docs.github.com/en/actions/how-tos/deploy/configure-and-manage-deployments/manage-environments)
- [GitHub Actions workflow permissions](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax#permissions)

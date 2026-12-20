# GitHub Distribution Prerequisites

## Actions and repository permissions

Allow the GitHub-owned actions and the commit-pinned `pkistudio/managedrules`
workflow `.github/workflows/pages-release.yml` and actions `stage-pages`,
`stage-npm` and `publish-npm`. Review and update all pins together.
Pull requests can only validate and package. The Pages job uses `pages: write`
and OIDC. Only the GitHub Release job uses `contents: write`. The npm job has
`contents: read` and `id-token: write`, runs in the `npm` environment, and
uses Trusted Publishing. The automatic path needs no personal access token.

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
`main`, with no required reviewers, wait timer, or custom protection rules. Leave the environment free of secrets and tag rules.

Configure the [npm Trusted Publisher](npm-publishing.md) to match
`npm-publish.yml` and environment `npm`. Both automatic publication and
confirmed recovery run from `main`.

## Recommended `main` ruleset

Create an active ruleset targeting `main` that requires a pull request,
requires the **Test and offline audit** CI job, and blocks force pushes. If
numeric tags are protected, allow the GitHub Actions app used by the Release
workflow to create them.

## Agent workflow-dispatch token for Codespaces

Agents dispatch manual GitHub Release and npm recovery with the user-level
Codespaces secret named exactly `DEREDITOR_GH_TOKEN`. The automatically
supplied Codespaces `GITHUB_TOKEN` may have only read access and is not a
substitute for this credential.

Create a dedicated, short-lived fine-grained personal access token with:

- resource owner `pkistudio`;
- repository access limited to `pkistudio/asn1resolver`;
- repository permission **Actions: Read and write**; and
- repository permission **Contents: Read-only**.

Store it as a Codespaces secret granted to this repository, and restart the
Codespace after adding or changing it. Never store the token value in the
repository, documentation, shell history, issue, pull request, or workflow log.

`gh` does not recognize the project-specific name automatically. Pass it as
`GH_TOKEN` only for each dispatch or monitoring command:

```sh
test -n "${DEREDITOR_GH_TOKEN:-}" && echo "dispatch token available"
GH_TOKEN="$DEREDITOR_GH_TOKEN" \
  gh workflow list --repo pkistudio/asn1resolver
```

The dispatch token is not passed into jobs. Release creation uses the job's
scoped `GITHUB_TOKEN`. npm publication uses OIDC Trusted Publishing.

## Readiness checklist

- Actions and required GitHub-owned actions are enabled.
- Pages uses GitHub Actions as its publishing source.
- `github-pages` exists, allows only the branch `main`, and has no manual gate.
- The current `main` commit has a successful `github-pages` deployment.
- `npm` exists, allows only the branch `main`, and has no manual gate.
- npm Trusted Publisher fields exactly match this repository and workflow.
- `DEREDITOR_GH_TOKEN` can list workflows and is authorized for this repository.
- No long-lived npm publishing token remains.

Reference documentation:

- [Managing Actions settings](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/enabling-features-for-your-repository/managing-github-actions-settings-for-a-repository)
- [Managing deployment environments](https://docs.github.com/en/actions/how-tos/deploy/configure-and-manage-deployments/manage-environments)
- [GitHub Actions workflow permissions](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax#permissions)

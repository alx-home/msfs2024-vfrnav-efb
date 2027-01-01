# Security policy

## Reporting a vulnerability

Please report security issues privately through GitHub's
[private vulnerability reporting](https://docs.github.com/code-security/security-advisories/guidance-on-reporting-and-writing-information-about-vulnerabilities/privately-reporting-a-security-vulnerability)
("Security" tab → "Report a vulnerability"). Do not open a public issue for a vulnerability.

Please include the affected version/commit, a description of the impact, and reproduction steps.
We aim to acknowledge reports within 5 working days.

## Supported versions

Fixes land on `master` and in the latest released tag. Older tags are not maintained.

## CI trust model

The workflows in `.github/workflows/` assume that **anything reachable from a pull request is
untrusted**. The rules below are what makes that assumption hold; please keep them when editing a
workflow.

1. **No `pull_request_target`, no `workflow_run`.** Both run in the context of the base repository,
   where secrets exist, while the code being run can come from the pull request. Checks that need
   secrets run from `pull_request` with the fork guard below, or from
   `push`/`tag`/`workflow_dispatch`, never from `pull_request_target`/`workflow_run`.
2. **Pull-request workflows get no secrets for fork code.** `pr-tests.yml` runs only for pull
   requests whose head is in this repository (`github.event.pull_request.head.repo.fork == false`),
   plus pushes to `master` (already-merged code from this repository), which populate the shared
   ccache and npm caches that pull requests can also restore. A pull request may save its own
   ccache or npm cache entry, but GitHub scopes that entry to the pull request and removes it when
   the pull request closes, so it is never visible to other pull requests. Both caches hold only
   compiled objects and npm tarballs keyed by their hashes; the npm one hashes the committed
   `package.json` files, and the node compile cache is not persisted across runs at all.
   Its single `compile` job needs repository secrets (`SDK_REPO_TOKEN`, `NPM_TOKEN` or
   `GITHUB_TOKEN`) to download the private MSFS 2024 SDK and install private `@alx-home` npm
   packages, so fork PRs are skipped entirely and never reach those steps. The SonarQube
   pull-request scan in `build.yml` uses the same same-repository guard; fork PRs do not receive
   `SONAR_*` secrets.
   `build.yml` also runs on pushes to `master` (PR merge) to update the main-branch SonarQube
   metrics; pushes to `master` run the already-merged repository code, and the job still requires
   the canonical repository.
   The shared `build_tools/.github/actions/sonar-pr-comment` action only reads check annotations
   and quality-gate metrics, keeps a sticky PR comment, and stores its generated SVG dashboard in
   the custom ref `refs/sonar-dashboard/artifacts`, independent of `refs/heads` and `refs/tags`.
   Dashboard URLs are pinned to their commit SHA. The action never writes to `master` and needs
   `contents: write` only for that artifact ref.
3. **Least privilege.** Every workflow declares `permissions:` (read-only at the top level) and
   each job only elevates what it needs. `persist-credentials: false` keeps the token out of
   `.git/config`.
4. **Pinned actions.** Third-party actions are referenced by full commit SHA, never by a moving tag
   or branch.
5. **No shell interpolation of repository data.** Tag names, branch names and other
   repository-controlled strings are passed through `env:` instead of being spliced into `run:`
   scripts.
6. **Toolchain downloads are avoided when possible.** Windows runners already ship Ninja and LLVM;
   Chocolatey is only used as a fallback when a tool is genuinely missing.
7. **Generated artifacts are treated as data.** Coverage values extracted from a PR build artifact
   are validated as numeric before they are published as step outputs.

### Required repository settings

These settings are not in the repository and must be verified in GitHub:

- **Settings → Actions → General**
  - "Fork pull request workflows from outside collaborators": *Require approval for all outside
    collaborators*.
  - Keep **"Send write tokens to workflows from pull requests"** and **"Send secrets to workflows
    from pull requests"** disabled.
  - Allow only the actions actually used (or require full-length commit SHAs for anything else).
- **Settings → Branches → `master`**
  - Require a pull request before merging, with review from Code Owners (see `.github/CODEOWNERS`).
  - Require status checks to pass and disallow force pushes/deletions. The required contexts are
    `Build and analyze`, `SonarQube Code Analysis`, `Workflow safety`, `Compile and test` and
    `Check submodule pins`. Because a required check must report on every pull request,
    `sync-submodule-pins.yml` and `pr-tests.yml` have no `paths:` filter and decide relevance
    inside the workflow instead: `sync-submodule-pins.yml` skips its verification steps and
    `pr-tests.yml` skips the `compile` job via a `changes` gate
    (`scripts/check-workflows.mjs` enforces both); the other required workflows must stay
    unfiltered as well.
- **Settings → Pages → Build and deployment**
  - Set **Source** to **GitHub Actions**. The `Publish help site` workflow deploys an uploaded
    artifact with `actions/deploy-pages`; it never commits the built site to a branch.
- **Settings → Environments → `github-pages`**
  - Deployments are restricted to `master` through the publishing workflow. Do not add deployment
    branch rules for generated branches: none exist.
  - The `Publish help site` build job reads its persistent `virustotal.json` from the custom ref
    `refs/github-pages/data` with the read-only token, falling back to a read-only copy from the
    retired branch during migration. It creates a short-lived App token only after a successful
    refresh to update that custom ref. The deploy job alone receives `pages: write` and
    `id-token: write`. Failed VirusTotal refreshes or writes never block deployment.
- **Generated refs**
  - Never create `github-pages`, `sonar-dashboard`, or other generated content under `refs/heads`
    or `refs/tags`: clones fetch those namespaces by default. Generated dashboards live at
    `refs/sonar-dashboard/artifacts`; Pages data lives at `refs/github-pages/data`.
  - `scripts/check-workflows.mjs` rejects workflow uses of these branch names in refs, `branches:`
    filters, `createCommitOnBranch`, and REST paths for `refs/heads` or `refs/tags`.
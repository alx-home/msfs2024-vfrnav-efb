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
2. **Pull-request workflows get no secrets for fork code.** `pr-tests.yml` builds and tests
   untrusted code with the default fork-scoped, read-only `GITHUB_TOKEN`. Every step that needs
   credentials is gated on `github.event.pull_request.head.repo.fork == false`, i.e. it can only
   run for branches that already require write access to this repository. The same guard protects
   the SonarQube pull-request scan in `build.yml`; fork PRs do not receive `SONAR_*` secrets.
   The shared `build_tools/.github/actions/sonar-pr-comment` action only reads check annotations
   and quality-gate metrics, keeps a sticky PR comment, and publishes its generated SVG dashboard
   to the unprotected `sonar-dashboard` branch. It never writes to `master`.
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
  - Require status checks to pass and disallow force pushes/deletions.
- **Settings → Environments → `github-pages`**
  - Deployment branch rules are optional. If you add them, include the branches you want PR
    coverage previews from; restricting the environment to `master` disables the preview deploy.
# Contributing to VFRNav

Thank you for your interest in improving VFRNav, the VFR navigation EFB plugin for
Microsoft Flight Simulator 2024. Contributions of all kinds are welcome: bug reports,
feature requests, translations, documentation and code.

By participating in this project you agree to follow the
[Code of Conduct](./CODE_OF_CONDUCT.md).

## Reporting issues

- Bugs and feature requests: open an issue with the forms in
  [`.github/ISSUE_TEMPLATE`](./.github/ISSUE_TEMPLATE). The templates are bilingual
  English/French; answer in whichever language you prefer.
- Security vulnerabilities: **do not open a public issue**. Report them privately as
  described in [`SECURITY.md`](./.github/SECURITY.md).

## Prerequisites

The native projects (server, installer, EFB bundles, tablet panel) are built on Windows
with the Microsoft toolchain. The GitHub Pages app and the Node tooling also build on
other platforms, but the full build and its tests are validated on Windows.

- Windows with the MSVC build tools and CMake 3.24 or newer (required by the test project
  when `BUILD_TESTING=ON`; the root project itself declares 3.20).
- [Ninja](https://ninja-build.org/) (CI uses `-G Ninja`).
- [NASM](https://www.nasm.us/) on `PATH` (needed to package embedded resources).
- Node.js 22 (the version used by CI).
- The MSFS 2024 SDK, which is not redistributed with this repository. Place it at
  `C:/MSFS 2024 SDK` or pass `-DMSFS_SDK_LOCATION=<path>` to CMake. CI downloads it from
  the private `alx-home/msfs2024-sdk` repository.
- Microsoft Flight Simulator 2024 for in-simulator testing and for recompiling the tablet
  panel definition.

Some npm dependencies (`@alx-home/efb-api`, `@alx-home/pdfjs-dist` and the related
packages) are served from GitHub Packages and need authentication with a token that has
`read:packages`:

```powershell
npm config set "//npm.pkg.github.com/:_authToken=<YOUR_GITHUB_TOKEN>"
```

The repository's `.npmrc` files already route the `@alx-home` scope to
`https://npm.pkg.github.com`.

## Getting the source

The project uses Git submodules, including `JSProNet`, `JSProCpp`, `ts-utils` and
`build_tools`. Their URLs in `.gitmodules` use SSH; without an SSH key configured, tell
Git to use HTTPS first (this is what CI does):

```powershell
git config --global url."https://github.com/".insteadOf "git@github.com:"
git submodule update --init --recursive
```

## Building

There are no committed lockfiles. Install dependencies from scratch with the same layout
CI uses:

```powershell
npm install --no-audit --no-fund --legacy-peer-deps --prefix .
npm install --no-audit --no-fund --legacy-peer-deps --prefix submodules/ts-utils
npm install --no-audit --no-fund --legacy-peer-deps --prefix vfrnav_efb
npm install --no-audit --no-fund --legacy-peer-deps --prefix vfrnav_efb/app
npm install --no-audit --no-fund --legacy-peer-deps --prefix server/ts
npm install --no-audit --no-fund --legacy-peer-deps --prefix github_app/app
npm install --no-audit --no-fund --prefix vfrnav_efb/EFB
```

`vfrnav_efb/EFB` installs without `--legacy-peer-deps` because it resolves its peer
dependencies cleanly and the flag would skip them. The other packages need the flag: the
Vite React plugin 6 pulls `@babel/core` 8 while the Rollup Babel plugin 7 needs
`@babel/core` 7.

`installer/ts` is installed after the shared `alx-home_ts_utils` target has been built,
because it consumes the package produced in `build/_deps/ts_utils-build/dist`.

From a Developer PowerShell for Visual Studio (or after loading the MSVC environment):

```powershell
cmake -S . -B build -G Ninja `
   -DCMAKE_BUILD_TYPE=Release `
   -DBUILD_TESTING=ON `
   -DWATCH_MODE=OFF `
   -DVFRNAV_VERSION=1.5.1 `
   -DMSFS_SDK_LOCATION="C:/MSFS 2024 SDK"

# The shared @alx-home TypeScript library, needed before installer/ts
cmake --build build --target alx-home_ts_utils

npm install --no-audit --no-fund --legacy-peer-deps --prefix installer/ts

cmake --build build --parallel --target `
   server installer vfrnav_efb vfrnav_efb_msfs vfrnav_comm_wasm github_app `
   efb_tablet_panel efb_tablet_panel_spb vfrnav_tests
```

Notes:

- Build-time clang-tidy and clangd checks are enabled by default when LLVM 22 or newer is
  found; an older toolchain makes CMake disable them with a warning. CI passes
  `-DVFRNAV_CLANG_TIDY=OFF -DVFRNAV_CLANGD=OFF -DJSPRONET_CLANG_TIDY=OFF -DJSPRONET_CLANGD=OFF`
  to keep optional lint/IDE checks out of its critical path. Leave them on locally when
  your LLVM is recent enough, or disable them the same way while iterating.
- The MSFS 2024 SDK is required to configure the native targets even when you only want
  to rebuild one of them.
- The GitHub Pages app (`github_app/app`) can be built on its own with
  `npm --prefix github_app/app run build` after the root and `submodules/ts-utils`
  dependencies are installed; the `Publish help site` workflow does this on Ubuntu.
- More detail on the apps and on the in-simulator workflow is in
  [`github_app/app/README.md`](./github_app/app/README.md),
  [`vfrnav_efb/comm_wasm/README.md`](./vfrnav_efb/comm_wasm/README.md) and the
  [contributor wiki](https://github.com/alx-home/msfs2024-vfrnav-efb/wiki) (architecture,
  build, tests and release process). The [README](./README.md) is the short user-facing
  overview.

To load the add-on in the simulator, open `msfs2024-vfrnavProject.xml` in Developer Mode
and use **Build All In Project**, as described in the README.

## Tests

First-party native and JavaScript integration tests use Catch2 and are registered with
CTest. After building the targets above, run the same selection as CI:

```powershell
ctest --test-dir build --output-on-failure --no-tests=error `
   -R "^(tablet_fleet_test|tablet_rig_test|tablet_compiled_rig_test|tablet_templates_test|tablet_vfs_test|efb_connections_test|http_session_test|vfrnav_js_integration)::"
```

The `vfrnav_tests` target builds all first-party tests and their prerequisites. The
JavaScript integration suites execute the production TypeScript/JavaScript code under
Node through Catch2; see [`tests/CMakeLists.txt`](./tests/CMakeLists.txt) and the
[Testing page of the wiki](https://github.com/alx-home/msfs2024-vfrnav-efb/wiki/Testing)
for the full list of suites and the VS Code TestMate layout.

The repository tooling has plain Node tests too:

```powershell
node --test scripts/check-workflows.test.mjs
node --test .github/scripts/release-notes.test.mjs .github/scripts/pages-data.test.mjs
npm run check-workflows
```

Please add tests for the behaviour you introduce or fix, in the existing suite that
covers it. A bug fix should include a regression test whenever the suite can express the
failure.

## Coding guidelines

### General

- Keep each pull request focused on one topic. Explain what changed and why in the pull
  request description, and link related issues with `Fixes #…` or `Tracks #…`.
- Every new source file starts with the repository's GPL-3.0-only SPDX license header,
  copied from a neighbouring file of the same kind.
- Do not commit generated or local files (`build/`, `dist/`, `node_modules/`,
  `package-lock.json`, installer output, simulator cache). They are covered by
  `.gitignore`; keep the tree clean.
- Do not add npm lockfiles; the project deliberately installs without them.

### C++

- Follow the repository `.clang-format` (Google style with project adjustments) and
  `.clang-tidy`. clang-tidy treats warnings as errors for the first-party targets, so a
  successful local build with LLVM 22 is the best check.
- Match the standard and style of the target you are editing; the code base uses modern
  C++ (C++23 for tests and shared targets, C++26 for newer targets) and the shared
  utilities rather than reinventing them.

### TypeScript, React and WASM

- ESLint is configured at the root in `eslint.config.ts`. The Vite apps call the shared
  `lint` helper from `@alx-home/build` during their build: the EFB, installer and server
  builds fail on lint errors, while the app build in `vfrnav_efb/app` logs a failure and
  continues, so check its output. Keep lint clean and run the build of the app you
  changed.
- Use the existing shared components, hooks and utilities (`submodules/ts-utils`,
  `vfrnav_efb/shared`) instead of introducing parallel primitives.
- **In-simulator runtime:** the EFB bundle targets the simulator's older JavaScript engine
  (ES2017, no browser polyfills). Missing language features are implemented in
  [`vfrnav_efb/shared/Polyfills.ts`](./vfrnav_efb/shared/Polyfills.ts); add one there
  rather than working around the missing feature in callers. Code that only runs in a
  browser will not catch this.
- **Translations:** UI strings are typed from the English catalog of each app
  (`vfrnav_efb/shared/i18n/langs/en.json`, `server/ts/i18n/langs/en.json`,
  `installer/ts/app/i18n/langs/en.json`). Add new keys to the relevant catalogs; missing
  keys fall back to English at runtime, but please fill in the languages you can.

### Documentation and things that need a simulator

- Update the README (or the app-specific README) when you change build steps, scripts or
  user-facing behaviour. Keep English and French user documentation in sync where the
  page is bilingual.
- After editing `efb_tablet_panel/cockpit_tablet.xml`, rebuild the panel on a machine
  with Microsoft Flight Simulator 2024 installed and update both
  `PackageSources/efb-tablet-panel-compiled/cockpit_tablet.spb` and
  `cockpit_tablet.xml.sha256`. The build fails rather than shipping a stale panel.

### Submodules and pinned dependencies

If your change updates a submodule pointer, keep `cmake/dependencies.cmake` in sync:
`GIT_TAG` pins must match the checked-out submodule commits. Run:

```powershell
npm run check-submodule-pins
npm run sync-submodule-pins   # rewrites the pins
```

The `Sync submodule pins` workflow reports `Check submodule pins` on every pull request so
it can be a required check; the job skips pin verification when no `submodules/**`,
`cmake/dependencies.cmake`, `scripts/sync-submodule-pins.mjs` or workflow file changed.
Submodule repositories are owned by the project owner; open the corresponding pull request
there first, then update this repository to the merged commit.

### GitHub Actions workflows

Workflow changes are security-sensitive. Read the trust model and rules in
[`SECURITY.md`](./.github/SECURITY.md) first, and keep `npm run check-workflows` passing.
In particular: never add `pull_request_target` or `workflow_run`, pin every `uses:` to a
full commit SHA, declare least-privilege `permissions:`, keep `persist-credentials: false`
on checkouts, and guard every workflow that needs secrets from fork pull requests.

## Continuous integration

Pull requests target `master` and require review from the code owner
([`.github/CODEOWNERS`](./.github/CODEOWNERS)) plus passing checks.

- **`PR tests`** (`pr-tests.yml`) compiles every first-party target on Windows and runs
  the first-party test selection above. The job is skipped (the required check still
  reports as skipped) when a pull request only touches documentation, installer release
  readmes, editor configs or unrelated workflow files; touching `pr-tests.yml` itself
  always runs it. It only runs for pull requests whose head is a branch in this
  repository: compiling requires the private MSFS 2024 SDK and the private `@alx-home`
  npm packages, which are not available to fork pull requests. Fork pull requests are
  skipped by this workflow; a maintainer will pull a fork branch into this repository to
  validate it before merging.
- **`CI guard`** (`ci-guard.yml`) runs the workflow tests and `scripts/check-workflows.mjs`
  on every pull request, including from forks.
- **`Build`** (`build.yml`) runs the SonarQube analysis on same-repository pull requests
  and fails when the quality gate reports a new issue. Please address findings in the
  SonarQube comment on your pull request; another build of your branch refreshes it.
- **`Sync submodule pins`** reports `Check submodule pins` on every pull request; it
  checks pins when the pull request touches the submodules, their pins or the workflow,
  and skips otherwise.

You can run the parts you have locally before pushing: the CMake build, the CTest
selection, `npm run check-workflows` and the Node tests above. If a check needs the
private SDK or the simulator and you cannot run it, say so in your pull request
description so the reviewer knows what still needs validation.

## Questions

If something here is unclear or you would like to discuss a change before writing
code, open an issue or start a Discussion in the repository.

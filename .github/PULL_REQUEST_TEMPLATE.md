## Summary

<!-- What does this pull request change, and why? -->

## Related issues

<!-- e.g. Fixes #123 / Tracks #456 -->

## How was it tested?

<!--
Commands run, simulator/browser/version checked, and screenshots or clips for UI changes.
Say what could not be tested locally (for example things needing the MSFS SDK or the simulator).
-->

## Checklist

- [ ] I have read [`CONTRIBUTING.md`](../CONTRIBUTING.md) and agree to follow the [Code of Conduct](../CODE_OF_CONDUCT.md).
- [ ] The change is focused on one topic and targets `master`.
- [ ] New or changed behaviour is covered by tests, or the summary explains why no test was added.
- [ ] New source files carry the repository's GPL-3.0-only SPDX license header.
- [ ] New UI strings were added to the translation catalogs (at least the English one).
- [ ] Code that relies on a missing JavaScript feature adds it to `vfrnav_efb/shared/Polyfills.ts` instead of working around it.
- [ ] Documentation (`README.md`, app READMEs, help site) was updated when build steps, scripts or user-facing behaviour changed.
- [ ] Modified `efb_tablet_panel/cockpit_tablet.xml`: rebuilt `cockpit_tablet.spb` and updated `cockpit_tablet.xml.sha256` on a machine with MSFS 2024 installed, or explained why not.
- [ ] Updated submodules: `cmake/dependencies.cmake` pins match (`npm run check-submodule-pins`).
- [ ] Workflow changes keep `npm run check-workflows` passing and follow the trust model in `.github/SECURITY.md`.
- [ ] This pull request does not disclose a security vulnerability (those go through `.github/SECURITY.md`).

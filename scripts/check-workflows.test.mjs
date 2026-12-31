/*
 * SPDX-License-Identifier: (GNU General Public License v3.0 only)
 * Copyright © 2026 Alexandre GARCIN
 *
 * This program is free software: you can redistribute it and/or modify it under the terms of the
 * GNU General Public License as published by the Free Software Foundation, version 3.
 *
 * This program is distributed in the hope that it will be useful, but WITHOUT ANY WARRANTY; without
 * even the implied warranty of MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the GNU
 * General Public License for more details.
 *
 * You should have received a copy of the GNU General Public License along with this program. If
 * not, see <https://www.gnu.org/licenses/>.
 */

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('./check-workflows.mjs', import.meta.url));

function runCheck(workflow, fileName = 'sample.yml') {
   const root = mkdtempSync(join(tmpdir(), 'vfrnav-workflows-'));
   try {
      const file = join(root, '.github', 'workflows', fileName);
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, workflow);
      return spawnSync(process.execPath, [script, '--root', root], { encoding: 'utf8' });
   } finally {
      rmSync(root, { recursive: true, force: true });
   }
}

const workflow = (extra) => `name: Sample
on: push
permissions:
  contents: read
jobs:
  sample:
    runs-on: ubuntu-latest
    steps:
${extra}
`;

test('rejects generated branches used as push triggers, checkouts or API targets', () => {
   const triggers = runCheck(`name: Sample
on:
  push:
    branches: [master, github-pages]
  workflow_dispatch:
permissions:
  contents: read
jobs:
  sample:
    runs-on: ubuntu-latest
    steps:
      - run: echo ok
`);
   assert.equal(triggers.status, 1);
   assert.match(triggers.stderr, /generated branch must not be targeted as a branch: github-pages/);

   for (const step of [
      '      - uses: actions/checkout@34e114876b0b11c390a56381ad16ebd13914f8d5 # v4\n        with:\n          ref: sonar-dashboard\n          persist-credentials: false',
      '      - run: git push origin HEAD:refs/heads/sonar-dashboard',
      '      - run: echo {"branch":"github-pages"}',
      '      - run: "echo { branch: github-pages }"',
      '      - run: echo "ref: refs/tags/sonar-dashboard"',
      '      - run: git push origin github-pages'
   ]) {
      const result = runCheck(workflow(step));
      assert.equal(result.status, 1, step);
      assert.match(result.stderr, /generated branch must not be targeted as a branch:/, step);
   }
});

test('allows comments and custom generated refs outside refs/heads and refs/tags', () => {
   const result = runCheck(workflow(`      # Generated dashboards live at refs/sonar-dashboard/artifacts instead of branches: [sonar-dashboard]
      - uses: actions/checkout@34e114876b0b11c390a56381ad16ebd13914f8d5 # v4
        with:
          ref: refs/sonar-dashboard/artifacts
          persist-credentials: false
      - run: echo "pages content is stored at refs/github-pages/data" # github-pages branch
      - uses: actions/deploy-pages@d6db90164ac5ed86f2b6aed7e0febac5b3c0c03e # v4
      - name: Document the github-pages branch
        run: echo ok
`));
   assert.equal(result.status, 0, result.stderr);
   assert.match(result.stdout, /Workflow safety check passed\./);
});

test('rejects generated branches anywhere in branch trigger lists and common commands', () => {
   const cases = [
      ['      - run: echo "branches: [release, github-pages]"\n', /github-pages/],
      ['      - run: git log origin/github-pages\n', /github-pages/],
      ['      - run: gh pr create --base sonar-dashboard\n', /sonar-dashboard/],
      ['      - run: echo "refs/heads/github-pages and refs/heads/sonar-dashboard"\n', /github-pages/]
   ];

   for (const [step, expected] of cases) {
      const result = runCheck(workflow(step));
      assert.equal(result.status, 1, step);
      assert.match(result.stderr, expected, step);
   }

   const branches = runCheck(`name: Sample
on:
  push:
    branches:
      - release
      - github-pages
permissions:
  contents: read
jobs:
  sample:
    runs-on: ubuntu-latest
    steps:
      - run: echo ok
`);
   assert.equal(branches.status, 1);
   assert.match(branches.stderr, /generated branch must not be targeted as a branch: github-pages/);

   const tags = runCheck(`name: Sample
on:
  push:
    tags:
      - v1
      - sonar-dashboard
permissions:
  contents: read
jobs:
  sample:
    runs-on: ubuntu-latest
    steps:
      - run: echo ok
`);
   assert.equal(tags.status, 1);
   assert.match(tags.stderr, /generated branch must not be targeted as a branch: sonar-dashboard/);
});

test('requires the submodule pin check to report on every pull request', () => {
   const pinWorkflow = (trigger, jobName = 'Check submodule pins') => `name: Sync submodule pins
on:
${trigger}
permissions:
  contents: read
jobs:
  check:
    name: ${jobName}
    runs-on: ubuntu-latest
    steps:
      - run: echo ok
`;
   const unfiltered = '  pull_request:\n    branches:\n      - master';

   for (const trigger of [
      `${unfiltered}\n    paths:\n      - 'submodules/**'`,
      `${unfiltered}\n    paths-ignore:\n      - 'docs/**'`,
      `${unfiltered}\n    'paths': ['submodules/**']`
   ]) {
      const filtered = runCheck(pinWorkflow(trigger), 'sync-submodule-pins.yml');
      assert.equal(filtered.status, 1, trigger);
      assert.match(filtered.stderr, /pull_request trigger must not filter paths/, trigger);
   }

   const renamed = runCheck(pinWorkflow(unfiltered, 'Check pins'), 'sync-submodule-pins.yml');
   assert.equal(renamed.status, 1);
   assert.match(renamed.stderr, /must keep the "Check submodule pins" job name/);

   const missing = runCheck(pinWorkflow('  workflow_dispatch:', 'Check submodule pins'), 'sync-submodule-pins.yml');
   assert.equal(missing.status, 1);
   assert.match(missing.stderr, /pull_request trigger is required/);

   const valid = runCheck(pinWorkflow(unfiltered), 'sync-submodule-pins.yml');
   assert.equal(valid.status, 0, valid.stderr);
});

test('requires the PR tests job to report on every pull request', () => {
   const prTestsWorkflow = (trigger, jobs = `  changes:
    runs-on: ubuntu-latest
    steps:
      - run: echo ok
  compile:
    name: Compile and test
    runs-on: windows-latest
    steps:
      - run: echo ok`) => `name: PR tests
on:
${trigger}
permissions:
  contents: read
jobs:
${jobs}
`;
   const unfiltered = '  pull_request:\n    branches:\n      - master';

   for (const trigger of [
      `${unfiltered}\n    paths:\n      - 'server/**'`,
      `${unfiltered}\n    paths-ignore:\n      - 'docs/**'`
   ]) {
      const filtered = runCheck(prTestsWorkflow(trigger), 'pr-tests.yml');
      assert.equal(filtered.status, 1, trigger);
      assert.match(filtered.stderr, /pull_request trigger must not filter paths/, trigger);
   }

   const missingGate = runCheck(prTestsWorkflow(unfiltered, `  compile:
    name: Compile and test
    runs-on: windows-latest
    steps:
      - run: echo ok`), 'pr-tests.yml');
   assert.equal(missingGate.status, 1);
   assert.match(missingGate.stderr, /must keep the "changes" job/);

   const renamed = runCheck(prTestsWorkflow(unfiltered, `  changes:
    runs-on: ubuntu-latest
    steps:
      - run: echo ok
  compile:
    name: Compile
    runs-on: windows-latest
    steps:
      - run: echo ok`), 'pr-tests.yml');
   assert.equal(renamed.status, 1);
   assert.match(renamed.stderr, /must keep the "Compile and test" job name/);

   const valid = runCheck(prTestsWorkflow(unfiltered), 'pr-tests.yml');
   assert.equal(valid.status, 0, valid.stderr);
});

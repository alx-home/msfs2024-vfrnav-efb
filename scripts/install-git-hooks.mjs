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

/**
 * Installs the versioned git hooks in `.githooks/`.
 *
 * `core.hooksPath` replaces `.git/hooks` entirely, so the Git LFS hooks that `git lfs install`
 * writes there are reproduced in `.githooks/` and keep working.
 *
 * Usage: node scripts/install-git-hooks.mjs
 */
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HOOKS_DIRECTORY = '.githooks';
const NEWLINE = '\n';
const SUCCESS = 0;
/** Mode of an executable hook: wxr-xr-x. */
const HOOK_MODE = 0o755;

const repositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/**
 * @param {string} text Line to print on stdout.
 */
function writeLine(text) {
   process.stdout.write(`${text}${NEWLINE}`);
}

/**
 * Runs git in the repository.
 *
 * @param {string[]} args git arguments.
 * @returns {boolean} Whether git succeeded.
 */
function gitSucceeds(args) {
   // S4036: installing hooks must run the developer's own git; every argument is a literal.
   const result = spawnSync('git', ['-C', repositoryRoot, ...args], { stdio: 'inherit' }); // NOSONAR
   return result.status === SUCCESS;
}

/**
 * @param {string} path Hook path.
 */
function makeExecutable(path) {
   if (process.platform === 'win32') {
      return;
   }

   chmodSync(path, HOOK_MODE);
}

const hooksPath = join(repositoryRoot, HOOKS_DIRECTORY);

if (!existsSync(join(repositoryRoot, '.git'))) {
   writeLine('Not a git checkout, skipping hook installation.');
} else if (gitSucceeds(['config', 'core.hooksPath', HOOKS_DIRECTORY])) {
   for (const entry of readdirSync(hooksPath)) {
      const candidate = join(hooksPath, entry);

      if (statSync(candidate).isFile()) {
         makeExecutable(candidate);
         writeLine(`installed ${HOOKS_DIRECTORY}/${entry}`);
      }
   }

   writeLine('Git hooks installed. Bypass a commit with `git commit --no-verify`.');
} else {
   process.exitCode = 1;
   writeLine(`Could not set core.hooksPath to ${HOOKS_DIRECTORY}.`);
}
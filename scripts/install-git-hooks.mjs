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
 * Imports the shared git hooks from `submodules/cpp_utils` into this repository and every
 * submodule checkout. The hooks themselves live in cpp_utils; this script only forwards to its
 * installer so `npm run hooks:install` keeps working from the main project.
 *
 * Usage: node scripts/install-git-hooks.mjs
 */
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const repositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const installer = join(
  repositoryRoot,
  'submodules',
  'cpp_utils',
  'scripts',
  'install-git-hooks.mjs'
);

if (!existsSync(installer)) {
   process.stdout.write(
     'cpp_utils submodule is not checked out; skipping shared git hook installation.\n'
   );
} else {
   // S4036: hook installation must run the developer's own node and checkout; the arguments are
   // the repository root and a literal option.
   const result = spawnSync(
     process.execPath,
     [installer, '--repo', repositoryRoot, '--recursive'],
     { stdio: 'inherit' }
   ); // NOSONAR
   process.exitCode = result.status ?? 1;
}

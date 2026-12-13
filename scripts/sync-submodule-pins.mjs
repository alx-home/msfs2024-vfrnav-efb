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
 * Keeps the FetchContent GIT_TAG pins in `cmake/dependencies.cmake` aligned with the submodule
 * checkouts under `submodules/`.
 *
 * For every submodule listed in `.gitmodules` the pin is resolved as:
 *   1. the tag pointing exactly at the checked-out commit (`git describe --tags --exact-match`), or
 *   2. the full commit hash when no tag matches (reproducible, unlike a moving branch).
 *
 * Matching between a submodule and a `FetchContent_Declare` block is done on the repository URL, so
 * adding a submodule or a dependency only requires the URL to be the same.
 *
 * Usage:
 *   node scripts/sync-submodule-pins.mjs           # rewrite pin files in place
 *   node scripts/sync-submodule-pins.mjs --check   # report drift, exit 1 when a rewrite is needed
 *   node scripts/sync-submodule-pins.mjs --file cmake/dependencies.cmake
 */
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const NEWLINE = /\r?\n/;
const GITMODULES = '.gitmodules';
const DEFAULT_PIN_FILES = ['cmake/dependencies.cmake'];
const CHECK_OPTION = '--check';
const FILE_OPTION = '--file';
const COLUMN_WIDTH = 28;
const EXIT_FAILURE = 1;
const BLOCK_JOIN = '\n';

/*
 * Parsing patterns.
 *
 * Every one of them is written so the engine cannot backtrack: runs are matched with a negated
 * character class (`[^"]`, `[^\n]`, `[ \t]`) and never with `.` or `\s` repeated next to another
 * quantifier. A line of a `.gitmodules` file or of a CMake file is short, but the same file is
 * parsed from a pull request, so a pattern whose cost could grow faster than the input is a way
 * to make the job hang. `trimTrailingSlashes` below avoids the one case a regex cannot express
 * without `\/+$`.
 */
const DECLARATION = /FetchContent_Declare\b[^(\n]*\([ \t]*(\S*)/;
const SECTION = /^\[submodule[ \t]+"([^"]+)"\]$/;
const ASSIGNMENT = /^(?<key>\w+)[ \t]*=[ \t]*(?<value>[^\n]+)$/;
const REPOSITORY_LINE = /GIT_REPOSITORY[ \t]+(\S+)/;
const TAG_LINE = /GIT_TAG[ \t]+(\S+)/;
const TAG_REPLACEMENT = /(GIT_TAG[ \t]+)\S+/;
const SSH_URL = /^git@([^:]+):/i;
const HTTP_URL = /^https?:\/\//i;
const GIT_SUFFIX = /\.git$/i;
const URL_PATH = /^[^/]+\/(?<owner>[^/]+)\/(?<name>[^\n]+)$/;

/**
 * Strip the trailing slashes of a URL.
 *
 * @param {string} text URL to trim.
 * @returns {string} The URL without its trailing slashes.
 */
function trimTrailingSlashes(text) {
   let end = text.length;

   while (end > 0 && text[end - 1] === '/') {
      end -= 1;
   }

   return text.slice(0, end);
}

const repositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/**
 * @param {string} text Line to print on stdout.
 */
function writeLine(text) {
   process.stdout.write(`${text}${BLOCK_JOIN}`);
}

/**
 * @param {string[]} args Argument list.
 * @param {string} name Option name.
 * @returns {string[]} Values following every occurrence of the option.
 */
function cliOptionValues(args, name) {
   const values = [];

   for (const [index, arg] of args.entries()) {
      if (arg === name) {
         values.push(optionValue(args, index, name));
      }
   }

   return values;
}

/**
 * @param {string[]} args Argument list.
 * @param {number} index Index of the option.
 * @param {string} name Option name.
 * @returns {string} Value following the option.
 */
function optionValue(args, index, name) {
   const value = args[index + 1];

   if (value === undefined) {
      throw new Error(`${name} requires a path`);
   }

   return value;
}

/**
 * Runs git in a directory and captures stdout.
 *
 * @param {string} directory Directory to run in.
 * @param {string[]} args git arguments.
 * @returns {string|null} Trimmed stdout, or null when git fails.
 */
function git(directory, args) {
   // S4036: repository tooling must run the developer's own git; every argument comes from
   // .gitmodules paths and literals, so no untrusted input reaches the command line.
   const result = spawnSync('git', ['-C', directory, ...args], { encoding: 'utf8' }); // NOSONAR

   if (result.status !== 0) {
      return null;
   }

   return result.stdout.trim();
}

/**
 * Applies one trimmed `.gitmodules` line, starting a new entry when a section header is found.
 *
 * @param {object[]} entries Entries collected so far.
 * @param {object|null} current Entry being built.
 * @param {string} line Trimmed source line.
 * @returns {object|null} Entry that should stay current.
 */
function applyLine(entries, current, line) {
   const section = SECTION.exec(line);

   if (section) {
      const created = { name: section[1], path: '', url: '' };
      entries.push(created);
      return created;
   }

   applyAssignment(current, line);
   return current;
}

/**
 * @param {object|null} entry Submodule entry to update.
 * @param {string} line Line to parse.
 */
function applyAssignment(entry, line) {
   const assignment = ASSIGNMENT.exec(line);

   if (entry && assignment) {
      entry[assignment.groups.key.toLowerCase()] = assignment.groups.value.trim();
   }
}

/**
 * Reads the `.gitmodules` entries.
 *
 * @returns {{name: string, path: string, url: string}[]} Submodule entries with a path and a URL.
 */
function readSubmodules() {
   const text = readFileSync(join(repositoryRoot, GITMODULES), 'utf8');
   const entries = [];
   let current = null;

   for (const raw of text.split(NEWLINE)) {
      current = applyLine(entries, current, raw.trim());
   }

   return entries.filter(entry => entry.path !== '' && entry.url !== '');
}

/**
 * Normalises ssh/https GitHub URLs so submodules and FetchContent entries compare equal.
 *
 * @param {string} url Repository URL.
 * @returns {string|null} `owner/name` key, or null when the URL is not a repository URL.
 */
function normalizeRepo(url) {
   const cleaned = trimTrailingSlashes(
      url
         .trim()
         .replace(SSH_URL, '$1/')
         .replace(HTTP_URL, '')
         .replace(GIT_SUFFIX, '')
   );
   const match = URL_PATH.exec(cleaned);

   if (!match) {
      return null;
   }

   return `${match.groups.owner}/${match.groups.name}`.toLowerCase();
}

/**
 * @param {string|null} url Repository URL, or null.
 * @returns {string|null} Normalised key, or null when there is no URL.
 */
function repositoryKey(url) {
   if (!url) {
      return null;
   }

   return normalizeRepo(url);
}

/**
 * Resolves the pin for one submodule checkout.
 *
 * @param {{path: string}} submodule Submodule entry.
 * @returns {{ref: string, tag: string|null}|{error: string}} Resolved pin or an error marker.
 */
function resolvePin(submodule) {
   const directory = join(repositoryRoot, submodule.path);
   const head = git(directory, ['rev-parse', 'HEAD']);

   if (!head) {
      return { error: 'submodule is not checked out' };
   }

   const tag = git(directory, ['describe', '--tags', '--exact-match', 'HEAD']);

   if (tag) {
      return { ref: tag, tag };
   }

   return { ref: head, tag: null };
}

/**
 * @param {{ref: string, tag: string|null}} pin Resolved pin.
 * @returns {string} Human-readable origin of the pin.
 */
function pinSource(pin) {
   if (pin.tag) {
      return `tag ${pin.tag}`;
   }

   return 'commit (no exact tag)';
}

/**
 * @param {string} text File contents.
 * @returns {string} Line ending used by the file.
 */
function detectEol(text) {
   if (text.includes('\r\n')) {
      return '\r\n';
   }

   return '\n';
}

/**
 * @param {string} line Line to inspect.
 * @param {number} index Zero-based line index.
 * @returns {{name: string, line: number, repository: string|null, tagLine: number|null, tag: string|null}|null}
 *          New pin accumulator, or null when the line does not open a declaration.
 */
function openPin(line, index) {
   const declaration = DECLARATION.exec(line);

   if (!declaration) {
      return null;
   }

   return { name: declaration[1], line: index, repository: null, tagLine: null, tag: null };
}

/**
 * @param {object} pin Pin accumulator to update.
 * @param {string} line Line to parse.
 * @param {number} index Zero-based line index.
 */
function updatePin(pin, line, index) {
   const repository = REPOSITORY_LINE.exec(line);
   if (repository) {
      pin.repository = repository[1];
   }

   const tag = TAG_LINE.exec(line);
   if (tag) {
      pin.tagLine = index;
      pin.tag = tag[1];
   }
}

/**
 * @param {string} relativePath Pin file path relative to the repository root.
 * @returns {{eol: string, lines: string[], pins: object[]}} Parsed pin file.
 */
function readPinFile(relativePath) {
   const text = readFileSync(join(repositoryRoot, relativePath), 'utf8');
   const lines = text.split(NEWLINE);
   const pins = [];
   let current = null;

   for (const [index, line] of lines.entries()) {
      if (!current) {
         current = openPin(line, index);
      }

      if (current) {
         updatePin(current, line, index);

         if (line.trimEnd().endsWith(')')) {
            pins.push(current);
            current = null;
         }
      }
   }

   return { eol: detectEol(text), lines, pins };
}

/**
 * @param {object[]} pins Parsed pins.
 * @returns {Map<string, object>} Pins keyed by normalised repository.
 */
function pinsByRepository(pins) {
   const byRepository = new Map();

   for (const pin of pins) {
      const repo = repositoryKey(pin.repository);
      if (repo) {
         byRepository.set(repo, pin);
      }
   }

   return byRepository;
}

/**
 * @param {string} path Submodule path.
 * @returns {string} Padded label used by the console output.
 */
function row(path) {
   return `  ${path.padEnd(COLUMN_WIDTH)} `;
}

/**
 * @param {{path: string, url: string}} submodule Submodule entry.
 * @returns {{needsUpdate: boolean, unresolved: boolean}} Outcome.
 */
function reportMissing(submodule) {
   writeLine(`${row(submodule.path)}no FetchContent_Declare entry for ${submodule.url}`);
   return { needsUpdate: false, unresolved: true };
}

/**
 * @param {{path: string, pin: {error?: string}}} submodule Submodule entry.
 * @returns {{needsUpdate: boolean, unresolved: boolean}} Outcome.
 */
function reportSkipped(submodule) {
   writeLine(`${row(submodule.path)}skipped: ${submodule.pin.error}`);
   return { needsUpdate: false, unresolved: false };
}

/**
 * @param {{lines: string[]}} file Pin file being synchronised.
 * @param {object} pin FetchContent pin of this submodule.
 * @param {{path: string, pin: {ref: string, tag: string|null}}} submodule Submodule entry.
 * @returns {{needsUpdate: boolean, unresolved: boolean}} Outcome.
 */
function applyResolvedPin(file, pin, submodule) {
   const resolved = submodule.pin;
   const source = pinSource(resolved);

   if (pin.tagLine === null) {
      writeLine(`${row(submodule.path)}skipped: no GIT_TAG line in its FetchContent_Declare block`);
      return { needsUpdate: false, unresolved: true };
   }

   if (pin.tag === resolved.ref) {
      writeLine(`${row(submodule.path)}up to date (${source})`);
      return { needsUpdate: false, unresolved: false };
   }

   // `$1` keeps the `GIT_TAG ` key that the pattern matched; only the value is replaced.
   file.lines[pin.tagLine] = file.lines[pin.tagLine].replace(TAG_REPLACEMENT, `$1${resolved.ref}`);
   writeLine(`${row(submodule.path)}${pin.tag} -> ${resolved.ref} (${source})`);
   return { needsUpdate: true, unresolved: false };
}

/**
 * @param {Map<string, object>} pins Pins keyed by repository.
 * @param {{repo: string|null}} submodule Submodule entry.
 * @returns {object|null} Matching pin, if any.
 */
function findPin(pins, submodule) {
   if (!submodule.repo) {
      return null;
   }

   if (!pins.has(submodule.repo)) {
      return null;
   }

   return pins.get(submodule.repo);
}

/**
 * @param {{lines: string[]}} file Pin file being synchronised.
 * @param {Map<string, object>} pins Pins keyed by repository.
 * @param {object} submodule Submodule entry.
 * @returns {{needsUpdate: boolean, unresolved: boolean}} Outcome.
 */
function synchronizeSubmodule(file, pins, submodule) {
   const pin = findPin(pins, submodule);

   if (!pin) {
      return reportMissing(submodule);
   }

   if (submodule.pin.error) {
      return reportSkipped(submodule);
   }

   return applyResolvedPin(file, pin, submodule);
}

/**
 * @param {string} relativePath Pin file path relative to the repository root.
 * @param {object[]} entries Submodule entries.
 * @param {boolean} onlyReport Whether to report instead of writing.
 * @returns {{needsUpdate: boolean, unresolved: number}} Outcome.
 */
function synchronizeFile(relativePath, entries, dryRun) {
   const file = readPinFile(relativePath);
   const pins = pinsByRepository(file.pins);
   writeLine(`${BLOCK_JOIN}${relativePath}`);

   let changed = false;
   let missing = 0;

   for (const submodule of entries) {
      const outcome = synchronizeSubmodule(file, pins, submodule);

      if (outcome.needsUpdate) {
         changed = true;
      }

      if (outcome.unresolved) {
         missing += 1;
      }
   }

   if (changed && !dryRun) {
      writeFileSync(join(repositoryRoot, relativePath), file.lines.join(file.eol));
   }

   return { needsUpdate: changed, unresolved: missing };
}

/**
 * @param {{path: string}} submodule Submodule entry.
 * @returns {object} Submodule entry enriched with its repository key and resolved pin.
 */
function describeSubmodule(submodule) {
   return {
      path: submodule.path,
      url: submodule.url,
      repo: normalizeRepo(submodule.url),
      pin: resolvePin(submodule),
   };
}

/**
 * @param {string[]} args Argument list.
 * @returns {string[]} Pin files to synchronise, honouring `--file`.
 */
function requestedPinFiles(args) {
   const requested = cliOptionValues(args, FILE_OPTION);

   if (requested.length > 0) {
      return requested;
   }

   return DEFAULT_PIN_FILES;
}

/**
 * @param {boolean} needsUpdate Whether a pin file would change.
 * @param {boolean} dryRun Whether the script runs in report-only mode.
 * @param {number} unresolved Number of submodules without a FetchContent entry.
 */
function printStatus(needsUpdate, dryRun, unresolved) {
   if (needsUpdate) {
      if (dryRun) {
         writeLine(`${BLOCK_JOIN}Out of sync: run \`node scripts/sync-submodule-pins.mjs\` and commit the result.`);
      } else {
         writeLine(`${BLOCK_JOIN}Pins updated. Review the version bumps before committing.`);
      }

      process.exitCode = EXIT_FAILURE;
   } else {
      writeLine(`${BLOCK_JOIN}All pins are in sync.`);
   }

   if (unresolved > 0) {
      writeLine(`${unresolved} submodule reference(s) have no matching FetchContent entry.`);
   }
}

const argv = process.argv.slice(2);
const reportOnly = argv.includes(CHECK_OPTION);
const submoduleEntries = readSubmodules().map(submodule => describeSubmodule(submodule));

let changedPins = false;
let missingPins = 0;

for (const relativePath of requestedPinFiles(argv)) {
   const outcome = synchronizeFile(relativePath, submoduleEntries, reportOnly);

   if (outcome.needsUpdate) {
      changedPins = true;
   }

   missingPins += outcome.unresolved;
}

printStatus(changedPins, reportOnly, missingPins);
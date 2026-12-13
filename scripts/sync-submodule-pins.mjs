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
 * Parsing is done character by character rather than with regular expressions: a `.gitmodules` or
 * CMake line is trivial to split on a delimiter, and a hand-written scan cannot backtrack, so a
 * crafted line cannot turn this job into a denial of service.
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

const DECLARATION_KEY = 'FetchContent_Declare';
const SECTION_KEY = '[submodule';
const REPOSITORY_KEY = 'GIT_REPOSITORY';
const TAG_KEY = 'GIT_TAG';
const SSH_PREFIX = 'git@';
const HTTP_PREFIX = 'http://';
const HTTPS_PREFIX = 'https://';
const GIT_SUFFIX = '.git';
const COLON = ':';
const MINIMUM_URL_SEGMENTS = 3;
const SPACE = ' ';
const TAB = "\t";
const SLASH = '/';
const EQUALS = '=';
const QUOTE = '"';
const OPEN_PARENTHESIS = '(';
const CLOSE_PARENTHESIS = ')';
const SECTION_END = ']';

const repositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/**
 * @param {string} text Line to print on stdout.
 */
function writeLine(text) {
   process.stdout.write(`${text}${BLOCK_JOIN}`);
}

/**
 * @param {string} text Text to test.
 * @param {string} prefix Prefix to test for.
 * @returns {boolean} Whether `text` starts with `prefix`, ignoring case.
 */
function startsWithIgnoreCase(text, prefix) {
   if (text.length < prefix.length) {
      return false;
   }

   return text.slice(0, prefix.length).toLowerCase() === prefix.toLowerCase();
}

/**
 * @param {string} text Text to test.
 * @param {string} suffix Suffix to test for.
 * @returns {boolean} Whether `text` ends with `suffix`, ignoring case.
 */
function endsWithIgnoreCase(text, suffix) {
   if (text.length < suffix.length) {
      return false;
   }

   return text.slice(text.length - suffix.length).toLowerCase() === suffix.toLowerCase();
}

/**
 * @param {string} text Text to consume.
 * @returns {number} Number of leading spaces and tabs.
 */
function indentation(text) {
   let count = 0;

   for (const character of text) {
      if (character !== SPACE && character !== TAB) {
         return count;
      }

      count += 1;
   }

   return count;
}

/**
 * Reads the first whitespace-delimited token of `text`.
 *
 * @param {string} text Text to read.
 * @returns {string} The token, or an empty string when there is none.
 */
function firstToken(text) {
   for (const [index, character] of [...text].entries()) {
      if (character === SPACE || character === TAB) {
         return text.slice(0, index);
      }
   }

   return text;
}

/**
 * Reads the value of a `KEY value` line.
 *
 * @param {string} line Trimmed line.
 * @param {string} key Key to look for.
 * @returns {string|null} The remaining text without its leading blanks, or null when the line does
 *          not start with `key` followed by a blank.
 */
function keyedValue(line, key) {
   if (!line.startsWith(key)) {
      return null;
   }

   const rest = line.slice(key.length);

   if (rest === '') {
      return '';
   }

   if (!rest.startsWith(SPACE) && !rest.startsWith(TAB)) {
      return null;
   }

   return rest.trimStart();
}

/**
 * Parses a `FetchContent_Declare(name` line.
 *
 * @param {string} line Trimmed line.
 * @returns {string|null} The declared name, or null when the line is not a declaration.
 */
function declaredName(line) {
   if (!line.startsWith(DECLARATION_KEY)) {
      return null;
   }

   const declaration = line.slice(DECLARATION_KEY.length);

   const open = declaration.indexOf(OPEN_PARENTHESIS);
   if (open === -1) {
      return null;
   }

   return firstToken(declaration.slice(open + 1).trimStart());
}

/**
 * Parses a `[submodule "name"]` line.
 *
 * @param {string} line Trimmed line.
 * @returns {string|null} The submodule name, or null when the line is not a section header.
 */
function sectionName(line) {
   if (!line.startsWith(SECTION_KEY) || !line.endsWith(SECTION_END)) {
      return null;
   }

   const open = line.indexOf(QUOTE);
   const close = line.lastIndexOf(QUOTE);

   if (open === -1 || close <= open) {
      return null;
   }

   return line.slice(open + 1, close);
}

/**
 * Splits a `key = value` line.
 *
 * @param {string} line Trimmed line.
 * @returns {{key: string, value: string}|null} The pair, or null when the line is not an assignment.
 */
function assignment(line) {
   const separator = line.indexOf(EQUALS);

   if (separator === -1) {
      return null;
   }

   const key = line.slice(0, separator).trim();
   const value = line.slice(separator + 1).trim();

   if (key === '' || value === '') {
      return null;
   }

   return { key, value };
}

/**
 * Replaces the value of a `GIT_TAG` line, keeping its key and indentation.
 *
 * @param {string} line Line to rewrite.
 * @param {string} value New value.
 * @returns {string} Rewritten line.
 */
function replaceTag(line, value) {
   const start = line.indexOf(TAG_KEY);

   if (start === -1) {
      return line;
   }

   const valueStart = start + TAG_KEY.length + indentation(line.slice(start + TAG_KEY.length));
   let valueEnd = valueStart;

   while (valueEnd < line.length && line[valueEnd] !== ' ' && line[valueEnd] !== '\t') {
      valueEnd += 1;
   }

   return `${line.slice(0, valueStart)}${value}${line.slice(valueEnd)}`;
}

/**
 * Strips the trailing slashes of a URL.
 *
 * @param {string} text URL to trim.
 * @returns {string} The URL without its trailing slashes.
 */
function trimTrailingSlashes(text) {
   let end = text.length;

   while (end > 0 && text[end - 1] === SLASH) {
      end -= 1;
   }

   return text.slice(0, end);
}

/**
 * Removes the `git@host:`, `https://` or `http://` prefix of a URL.
 *
 * @param {string} text URL to strip.
 * @returns {string} The URL without its transport prefix.
 */
function stripProtocol(text) {
   if (startsWithIgnoreCase(text, SSH_PREFIX)) {
      const colon = text.indexOf(COLON, SSH_PREFIX.length);

      if (colon === -1) {
         return text;
      }

      return `${text.slice(SSH_PREFIX.length, colon)}${SLASH}${text.slice(colon + 1)}`;
   }

   if (startsWithIgnoreCase(text, HTTPS_PREFIX)) {
      return text.slice(HTTPS_PREFIX.length);
   }

   if (startsWithIgnoreCase(text, HTTP_PREFIX)) {
      return text.slice(HTTP_PREFIX.length);
   }

   return text;
}

/**
 * Normalises ssh/https GitHub URLs so submodules and FetchContent entries compare equal.
 *
 * @param {string} url Repository URL.
 * @returns {string|null} `owner/name` key, or null when the URL is not a repository URL.
 */
function normalizeRepo(url) {
   let cleaned = stripProtocol(trimTrailingSlashes(url.trim()));

   if (endsWithIgnoreCase(cleaned, GIT_SUFFIX)) {
      cleaned = cleaned.slice(0, cleaned.length - GIT_SUFFIX.length);
   }

   const segments = trimTrailingSlashes(cleaned).split(SLASH).filter(segment => segment !== '');

   // `<host> / <owner> / <name...>`: the name may itself contain slashes.
   if (segments.length < MINIMUM_URL_SEGMENTS) {
      return null;
   }

   return `${segments[1]}/${segments.slice(2).join(SLASH)}`.toLowerCase();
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
   const name = sectionName(line);

   if (name !== null) {
      const created = { name, path: '', url: '' };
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
   const pair = assignment(line);

   if (entry && pair) {
      entry[pair.key.toLowerCase()] = pair.value;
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
   const name = declaredName(line.trim());

   if (name === null) {
      return null;
   }

   return { name, line: index, repository: null, tagLine: null, tag: null };
}

/**
 * @param {object} pin Pin accumulator to update.
 * @param {string} rawLine Line to parse.
 * @param {number} index Zero-based line index.
 */
function updatePin(pin, rawLine, index) {
   const line = rawLine.trim();
   const repository = keyedValue(line, REPOSITORY_KEY);

   if (repository !== null) {
      pin.repository = firstToken(repository);
      return;
   }

   const tag = keyedValue(line, TAG_KEY);

   if (tag !== null) {
      pin.tagLine = index;
      pin.tag = firstToken(tag);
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

         if (line.trimEnd().endsWith(CLOSE_PARENTHESIS)) {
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

   file.lines[pin.tagLine] = replaceTag(file.lines[pin.tagLine], resolved.ref);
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
 * @param {boolean} dryRun Whether to report instead of writing.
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
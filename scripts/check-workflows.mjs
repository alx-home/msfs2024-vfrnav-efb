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
 * Mechanical safety checks for GitHub Actions workflows.
 *
 * Rules (see .github/SECURITY.md):
 *  1. No `pull_request_target` or `workflow_run`: they run with repository secrets while the
 *     executed code can come from a pull request.
 *  2. Every `uses:` pin must be a full 40-character commit SHA.
 *  3. Every workflow must declare a top-level `permissions:` block.
 *  4. In a workflow triggered by `pull_request`, every `secrets.*` reference must sit in a job (or
 *     step) guarded by `head.repo.fork == false` or a `github.repository` equality check.
 *  5. A checkout must set `persist-credentials: false` unless the job intentionally pushes.
 *
 * Usage: node scripts/check-workflows.mjs [--root <path>]
 */
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const NEWLINE = /\r?\n/;
const WORKFLOWS_DIRECTORY = join('.github', 'workflows');
const SUBMODULES_DIRECTORY = 'submodules';
const BLOCK_JOIN = '\n';
const FAILURE_PREFIX = '  - ';
const ROOT_OPTION = '--root';
const EXIT_FAILURE = 1;

/** Indentation that ends a job block while scanning a workflow. */
const JOB_BLOCK_END_INDENT = 1;
/** Indentation that ends a step block while scanning a job. */
const STEP_BLOCK_END_INDENT = 5;
/** Lines inspected before a checkout line, so an intentional-push marker above it is seen. */
const CHECKOUT_LOOKBEHIND = 3;
/** Lines inspected after a checkout line, so its `with:` block is seen. */
const CHECKOUT_LOOKAHEAD = 12;

const WORKFLOW_FILE = /\.ya?ml$/i;
const ACTION_PIN = /^[0-9a-f]{40}$/i;
/*
 * Parsing patterns.
 *
 * A YAML line is short and trusted, but these run on every line of every workflow, and a pattern
 * with two quantifiers racing over the same characters costs more and more as the line grows.
 * Runs are therefore matched with a negated class (`[ \t]` instead of `\s`, which a line can only
 * hold spaces and tabs of) so a character can be consumed by one alternative only.
 */
const ACTION_USE = /^[ \t]*(?:-[ \t]*)?uses:[ \t]*(\S+)/;
const CHECKOUT_USE = /^[ \t]*(?:-[ \t]*)?uses:[ \t]*actions\/checkout@/;
const PERSIST_CREDENTIALS_DISABLED = /persist-credentials:[ \t]*false/;
const ALLOW_PERSIST_MARKER = /ci:allow-persist-credentials/;
const SECRET_REFERENCE = /secrets\.\w+/;
const FORBIDDEN_TRIGGER = /pull_request_target|\bworkflow_run\b/;
const COMMENT_LINE = /^[ \t]*#/;
const ON_BLOCK = /^on:[ \t]*$/;
const ON_INLINE = /^on:[ \t]*\[([^\]]*)\]/;
const PULL_REQUEST_TRIGGER = /^[ \t]*pull_request[ \t]*:/;
const PULL_REQUEST_NAME = 'pull_request';
const IF_LINE = /^[ \t]*if:[ \t]*(.*)$/;
const FOLDED_SCALAR = /^[>|][-+]?$/;
const STATEMENT_END = /:[ \t]*$/;
const FORK_GUARD = /fork[ \t]*==[ \t]*false/;
const REPOSITORY_GUARD = /github\.repository[ \t]*==/;
const TOP_LEVEL_PERMISSIONS = /^permissions:[ \t]*$/m;
const JOB_HEADER = /^ {2}[A-Za-z0-9_-]+:[ \t]*$/;
const STEP_HEADER = /^ {6}- /;

/**
 * @param {string} text Line to print on stdout.
 */
function writeLine(text) {
   process.stdout.write(`${text}${BLOCK_JOIN}`);
}

/**
 * @param {string} text Line to print on stderr.
 */
function writeErrorLine(text) {
   process.stderr.write(`${text}${BLOCK_JOIN}`);
}

/**
 * @param {string} rawLine Source line.
 * @returns {number} Number of leading whitespace characters.
 */
function indentation(rawLine) {
   return rawLine.length - rawLine.trimStart().length;
}

/**
 * @param {string} rawLine Source line.
 * @returns {boolean} True for an empty or whitespace-only line.
 */
function isBlank(rawLine) {
   return rawLine.trim() === '';
}

/**
 * @param {string} candidate Path to inspect.
 * @returns {boolean} True when the path exists and is a directory.
 */
function isDirectory(candidate) {
   return existsSync(candidate) && statSync(candidate).isDirectory();
}

/**
 * Directories that may contain workflow files: this repository plus checked-out submodules.
 *
 * @param {string} rootPath Repository root.
 * @returns {string[]} Existing workflow directories.
 */
function workflowDirectories(rootPath) {
   const directories = [join(rootPath, WORKFLOWS_DIRECTORY)];
   const submodules = join(rootPath, SUBMODULES_DIRECTORY);

   if (existsSync(submodules)) {
      for (const entry of readdirSync(submodules)) {
         const candidate = join(submodules, entry, WORKFLOWS_DIRECTORY);
         if (isDirectory(candidate)) {
            directories.push(candidate);
         }
      }
   }

   return directories;
}

/**
 * @param {string} directory Directory to scan.
 * @param {string[]} files Destination list.
 */
function collectWorkflowFiles(directory, files) {
   for (const entry of readdirSync(directory)) {
      if (WORKFLOW_FILE.test(entry)) {
         files.push(join(directory, entry));
      }
   }
}

/**
 * @param {string} rootPath Repository root.
 * @returns {string[]} Workflow files, sorted for stable output.
 */
function workflowFiles(rootPath) {
   const files = [];

   for (const directory of workflowDirectories(rootPath)) {
      if (existsSync(directory)) {
         collectWorkflowFiles(directory, files);
      }
   }

   return files.sort((left, right) => left.localeCompare(right));
}

/**
 * @param {string[]} lines Lines that follow the `on:` key.
 * @returns {boolean} True when an inline `on: [pull_request]` form is used.
 */
function hasInlinePullRequest(lines) {
   for (const raw of lines) {
      const inline = ON_INLINE.exec(raw);
      if (inline) {
         return inline[1].includes(PULL_REQUEST_NAME);
      }
   }

   return false;
}

/**
 * @param {string[]} lines Lines that follow the `on:` key.
 * @returns {boolean} True when the trigger block declares `pull_request`.
 */
function hasPullRequestTrigger(lines) {
   for (const raw of lines) {
      if (!isBlank(raw) && indentation(raw) === 0) {
         return false;
      }

      if (PULL_REQUEST_TRIGGER.test(raw)) {
         return true;
      }
   }

   return false;
}

/**
 * True when the workflow declares a `pull_request` trigger.
 *
 * @param {string} text Workflow source.
 * @returns {boolean} Whether a pull request can start this workflow.
 */
function triggersOnPullRequest(text) {
   const lines = text.split(NEWLINE);
   const start = lines.findIndex(raw => ON_BLOCK.test(raw));

   if (start === -1) {
      return hasInlinePullRequest(lines);
   }

   return hasPullRequestTrigger(lines.slice(start + 1));
}

/**
 * Appends a line to the block being collected, or closes it when its indentation ends.
 *
 * @param {object[]} blocks Blocks collected so far.
 * @param {object|null} current Block being collected.
 * @param {string} raw Line to append.
 * @param {number} stopAtIndent Indentation that closes a block.
 * @returns {object|null} The block still being collected, or null when it was closed.
 */
function extendBlock(blocks, current, raw, stopAtIndent) {
   if (!current) {
      return null;
   }

   if (isBlank(raw) || indentation(raw) > stopAtIndent) {
      current.body += `${BLOCK_JOIN}${raw}`;
      return current;
   }

   blocks.push(current);
   return null;
}

/**
 * Splits text into blocks introduced by `header`, ending each at the first line indented at most
 * `stopAtIndent`.
 *
 * @param {string} text Source text.
 * @param {RegExp} header Matches the start of a block.
 * @param {number} stopAtIndent Indentation that closes a block.
 * @returns {{header: string, body: string}[]} Blocks in source order.
 */
function splitBlocks(text, header, stopAtIndent) {
   const blocks = [];
   let current = null;

   for (const raw of text.split(NEWLINE)) {
      if (header.test(raw)) {
         if (current) {
            blocks.push(current);
         }

         current = { header: raw.trim(), body: raw };
      } else {
         current = extendBlock(blocks, current, raw, stopAtIndent);
      }
   }

   if (current) {
      blocks.push(current);
   }

   return blocks;
}

/**
 * Reads the continuation lines of a folded `if:` scalar.
 *
 * @param {string[]} lines Block lines.
 * @param {number} index Index of the `if:` line.
 * @returns {string} Unfolded expression.
 */
function foldedIfValue(lines, index) {
   const limit = indentation(lines[index]);
   const parts = [];

   for (const raw of lines.slice(index + 1)) {
      if (isBlank(raw) || indentation(raw) <= limit) {
         return parts.join(' ');
      }

      parts.push(raw.trim());
   }

   return parts.join(' ');
}

/**
 * Extracts the value of a block's `if:` expression.
 *
 * @param {string} block Block source.
 * @returns {string} Expression, or an empty string when the block has no `if:`.
 */
function blockIfExpression(block) {
   const lines = block.split(NEWLINE);
   const index = lines.findIndex(raw => IF_LINE.test(raw));

   if (index === -1) {
      return '';
   }

   const value = IF_LINE.exec(lines[index])[1].trim();
   if (value !== '' && !FOLDED_SCALAR.test(value)) {
      return value;
   }

   return foldedIfValue(lines, index);
}

/**
 * True when a block's `if:` keeps untrusted refs away from its secrets.
 *
 * @param {string} block Block source.
 * @returns {boolean} Whether the block is guarded.
 */
function guardsUntrustedRefs(block) {
   const expression = blockIfExpression(block);
   return FORK_GUARD.test(expression) || REPOSITORY_GUARD.test(expression);
}

/**
 * @typedef {(message: string, lineNumber?: number) => void} Report
 */

/**
 * @param {string[]} lines Workflow lines.
 * @param {Report} report Failure sink.
 */
function checkForbiddenTriggers(lines, report) {
   for (const [index, raw] of lines.entries()) {
      if (!COMMENT_LINE.test(raw) && FORBIDDEN_TRIGGER.test(raw)) {
         report('pull_request_target / workflow_run is forbidden (secrets next to PR code)', index + 1);
      }
   }
}

/**
 * @param {string} reference Value of a `uses:` key.
 * @param {number} lineNumber One-based line number.
 * @param {Report} report Failure sink.
 */
function checkActionReference(reference, lineNumber, report) {
   const separator = reference.lastIndexOf('@');
   const pinned = separator !== -1 && ACTION_PIN.test(reference.slice(separator + 1));

   if (!pinned) {
      report(`action is not pinned to a commit SHA: ${reference}`, lineNumber);
   }
}

/**
 * @param {string[]} lines Workflow lines.
 * @param {Report} report Failure sink.
 */
function checkActionPins(lines, report) {
   for (const [index, raw] of lines.entries()) {
      const use = ACTION_USE.exec(raw);
      if (use) {
         checkActionReference(use[1], index + 1, report);
      }
   }
}

/**
 * @param {string[]} lines Workflow lines.
 * @param {Report} report Failure sink.
 */
function checkCheckoutCredentials(lines, report) {
   for (const [index, raw] of lines.entries()) {
      if (CHECKOUT_USE.test(raw)) {
         const from = Math.max(0, index - CHECKOUT_LOOKBEHIND);
         const step = lines.slice(from, index + CHECKOUT_LOOKAHEAD).join(BLOCK_JOIN);
         // Jobs that intentionally push must opt out explicitly, so the exception stays visible.
         const intentional = ALLOW_PERSIST_MARKER.test(step);

         if (!intentional && !PERSIST_CREDENTIALS_DISABLED.test(step)) {
            report('checkout must set persist-credentials: false', index + 1);
         }
      }
   }
}

/**
 * @param {{header: string}} job Job block.
 * @returns {string} Job identifier without the trailing colon.
 */
function jobName(job) {
   return job.header.replace(STATEMENT_END, '');
}

/**
 * @param {{body: string}[]} steps Step blocks of one job.
 * @returns {boolean} True when a secret-using step is not guarded.
 */
function hasUnguardedSecretStep(steps) {
   if (steps.length === 0) {
      return true;
   }

   return steps.some(step => SECRET_REFERENCE.test(step.body) && !guardsUntrustedRefs(step.body));
}

/**
 * @param {{header: string, body: string}} job Job block.
 * @param {Report} report Failure sink.
 */
function checkJobSecrets(job, report) {
   if (!SECRET_REFERENCE.test(job.body) || guardsUntrustedRefs(job.body)) {
      return;
   }

   // Fall back to per-step guards: only the steps that touch secrets must be gated.
   const steps = splitBlocks(job.body, STEP_HEADER, STEP_BLOCK_END_INDENT);
   if (hasUnguardedSecretStep(steps)) {
      const name = jobName(job);
      report(`job "${name}" uses secrets in a pull_request workflow without a fork/repository guard`);
   }
}

/**
 * @param {string} text Workflow source.
 * @param {Report} report Failure sink.
 */
function checkSecretGuards(text, report) {
   if (triggersOnPullRequest(text)) {
      for (const job of splitBlocks(text, JOB_HEADER, JOB_BLOCK_END_INDENT)) {
         checkJobSecrets(job, report);
      }
   }
}

/**
 * @param {string} relative File path relative to the root.
 * @param {string} message Failure description.
 * @param {number} [lineNumber] One-based line number, omitted for file-level failures.
 * @returns {string} Formatted failure.
 */
function formatFailure(relative, message, lineNumber) {
   const location = [relative];

   if (lineNumber !== undefined) {
      location.push(String(lineNumber));
   }

   return `${location.join(':')}: ${message}`;
}

/**
 * @param {string} file Workflow file.
 * @param {string} relative File path relative to the root.
 * @param {string[]} failures Collected failures.
 */
function checkWorkflowFile(file, relative, failures) {
   const text = readFileSync(file, 'utf8');
   const lines = text.split(NEWLINE);
   const report = (message, lineNumber) => {
      failures.push(formatFailure(relative, message, lineNumber));
   };

   checkForbiddenTriggers(lines, report);
   checkActionPins(lines, report);
   checkCheckoutCredentials(lines, report);

   if (!TOP_LEVEL_PERMISSIONS.test(text)) {
      failures.push(formatFailure(relative, 'missing top-level `permissions:` block'));
   }

   checkSecretGuards(text, report);
}

/**
 * @param {string[]} failures Collected failures.
 */
function printFailures(failures) {
   if (failures.length === 0) {
      writeLine('Workflow safety check passed.');
   } else {
      writeErrorLine('Workflow safety check failed:');
      writeErrorLine('');

      for (const failure of failures) {
         writeErrorLine(`${FAILURE_PREFIX}${failure}`);
      }

      process.exitCode = EXIT_FAILURE;
   }
}

/**
 * @returns {string} Repository root, honouring `--root`.
 */
function resolveRepositoryRoot() {
   const argv = process.argv.slice(2);
   const rootIndex = argv.indexOf(ROOT_OPTION);
   const ownScript = fileURLToPath(import.meta.url);

   if (rootIndex === -1) {
      return resolve(join(dirname(ownScript), '..'));
   }

   const requested = argv[rootIndex + 1];

   if (requested === undefined) {
      throw new Error(`${ROOT_OPTION} requires a path`);
   }

   return resolve(requested);
}

const repositoryRoot = resolveRepositoryRoot();
const allFailures = [];

for (const file of workflowFiles(repositoryRoot)) {
   checkWorkflowFile(file, file.slice(repositoryRoot.length + 1), allFailures);
}

printFailures(allFailures);
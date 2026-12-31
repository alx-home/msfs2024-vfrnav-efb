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
 *  6. A `pull_request` workflow must send SonarQube PR parameters (plus `sonar.scm.revision` for
 *     the Community Branch Plugin) and wait for the quality gate; scans without them would publish
 *     branch results and update the project metrics.
 *  7. Generated `github-pages` and `sonar-dashboard` content must not be addressed under
 *     `refs/heads` or `refs/tags`. Triggers, checkouts and API calls naming one of these as a
 *     branch would make ordinary clones fetch generated data by default.
 *
 * Workflows are parsed by hand rather than with regular expressions: every check looks for a known
 * prefix at a known position, which cannot backtrack, so a crafted workflow line cannot turn this
 * job into a denial of service.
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
/** Length of an abbreviated or full git commit SHA. */
const COMMIT_SHA_LENGTH = 40;
/** Width of a job key indentation (`  job:`). */
const JOB_KEY_INDENT = 2;
/** Width of a step marker indentation (`      - name:`). */
const STEP_MARKER_INDENT = 6;

const WORKFLOW_SUFFIXES = ['.yml', '.yaml'];
const HEX_DIGITS = '0123456789abcdef';
const COMMENT_MARKER = '#';
const USES_KEY = 'uses:';
const PERMISSIONS_KEY = 'permissions:';
const IF_KEY = 'if:';
const PULL_REQUEST_NAME = 'pull_request';
const PULL_REQUEST_KEY = 'pull_request:';
const PULL_REQUEST_TARGET = 'pull_request_target';
const WORKFLOW_RUN = 'workflow_run';
const SECRET_PREFIX = 'secrets.';
const SONAR_SCAN_ACTION = 'SonarSource/sonarqube-scan-action@';
const SONAR_PULL_REQUEST_PREFIX = '-Dsonar.pullrequest.';
const SONAR_SCM_REVISION = '-Dsonar.scm.revision=';
const SONAR_QUALITY_GATE_WAIT = '-Dsonar.qualitygate.wait=true';
const CHECKOUT_ACTION = 'actions/checkout@';
const PERSIST_CREDENTIALS_KEY = 'persist-credentials:';
const ALLOW_PERSIST_MARKER = 'ci:allow-persist-credentials';
const FOLDED_SCALARS = '>|';
const FOLDED_MODIFIERS = '-+';
const BLANKS = ' \t';
const STEP_MARKER = '- ';
const STATEMENT_END = ':';
const REQUIRED_PIN_CHECK_WORKFLOW = 'sync-submodule-pins.yml';
const REQUIRED_PIN_CHECK_CONTEXT = 'Check submodule pins';
// `Compile and test` is a required check on master; it must always be reported. The workflow
// skips its build inside the job when nothing build-relevant changed instead of using a trigger
// paths filter.
const REQUIRED_PR_TESTS_WORKFLOW = 'pr-tests.yml';
const REQUIRED_PR_TESTS_CONTEXT = 'Compile and test';
const REQUIRED_PR_TESTS_JOBS = ['changes', 'compile'];
const PATH_FILTER_KEYS = ['paths', 'paths-ignore'];
const GENERATED_BRANCH_NAMES = ['github-pages', 'sonar-dashboard'];
const GENERATED_BRANCH_PATTERN = new RegExp(`(?<![a-z0-9_.-])(?:${GENERATED_BRANCH_NAMES.join('|')})(?![a-z0-9_.-])`, 'gi');
const BRANCH_REF_PREFIXES = ['refs/heads/', 'refs/tags/'];
const BRANCH_CONTEXT_BEFORE = 128;
const BRANCH_LIST_KEY = /^['"]?(?:branches|branches-ignore|tags|tags-ignore)['"]?\s*:\s*$/i;
const GIT_PREFIX = String.raw`(?:^|[\s;&|(])git(?:\s+-C\s+\S+)?\s+`;
const GIT_BRANCH_WRITE_COMMANDS = 'push|checkout|switch|branch|merge|rebase|fetch|clone|pull|tag';
const GIT_BRANCH_READ_COMMANDS = 'log|show|diff|rev-parse|branch|ls-remote|show-ref|merge-base|rebase|push|fetch|pull|checkout|switch|clone';
const GIT_COMMAND_ARGUMENTS = String.raw`\b[^;&|]*`;
const GIT_BRANCH_COMMAND_BEFORE = new RegExp(`${GIT_PREFIX}(?:${GIT_BRANCH_WRITE_COMMANDS})${GIT_COMMAND_ARGUMENTS}$`, 'i');
const PATH_BRANCH_BEFORE = /(?:^|[/'"\s])(?:heads|branches)\/['"]?$/i;
const GIT_REMOTE_PREFIX = String.raw`(?:^|[\s;&|])git(?:\s+-C\s+\S+)?\s+`;
const REMOTE_BRANCH_BEFORE = new RegExp(String.raw`${GIT_REMOTE_PREFIX}(?:${GIT_BRANCH_READ_COMMANDS})${GIT_COMMAND_ARGUMENTS}\borigin\/['"]?$`, 'i');
const CLI_BRANCH_OPTION_BEFORE = /(?:^|\s)--(?:base|head|ref|branch)\s*['"]?$/i;
// Keys may be quoted JSON (shell single-quoted YAML often carries double quotes).
const BRANCH_KEY_NAMES = 'branch|branches|branches-ignore|branchName|tag|tags|tags-ignore|tagName|head_ref|base_ref|head|base|ref';
const BRANCH_VALUE_BEFORE = new RegExp(
   String.raw`(?:^|[\s{,'"?&])['"]?(?:${BRANCH_KEY_NAMES})['"]?\s*[:=]\s*(?:\[(?:[^\[\]]*,)?\s*)?['"]?$`,
   'i'
);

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
 * @returns {number} Number of leading spaces and tabs.
 */
function indentation(rawLine) {
   let index = 0;

   while (index < rawLine.length && BLANKS.includes(rawLine[index])) {
      index += 1;
   }

   return index;
}

/**
 * @param {string} rawLine Source line.
 * @returns {boolean} True for an empty or whitespace-only line.
 */
function isBlank(rawLine) {
   return rawLine.trim() === '';
}

/**
 * @param {string} text Text to test.
 * @param {string} prefix Prefix to test for.
 * @returns {boolean} Whether `text` starts with `prefix`.
 */
function startsWith(text, prefix) {
   return text.startsWith(prefix);
}

/**
 * Removes the leading blanks of a line.
 *
 * @param {string} rawLine Source line.
 * @returns {string} The line without its indentation.
 */
function trimmedStart(rawLine) {
   return rawLine.slice(indentation(rawLine));
}

/**
 * Reads the value of a `key: value` line.
 *
 * @param {string} rawLine Source line.
 * @param {string} key Key including the colon.
 * @returns {string|null} The value without its leading blanks, or null when the line is not that key.
 */
function keyedValue(rawLine, key) {
   const line = trimmedStart(rawLine);

   if (!startsWith(line, key)) {
      return null;
   }

   return line.slice(key.length).trimStart();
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
 * @param {string} entry Directory entry name.
 * @returns {boolean} Whether the name is a workflow file.
 */
function isWorkflowFile(entry) {
   for (const suffix of WORKFLOW_SUFFIXES) {
      if (endsWithIgnoreCase(entry, suffix)) {
         return true;
      }
   }

   return false;
}

/**
 * @param {string} text Candidate commit SHA.
 * @returns {boolean} Whether the text is exactly 40 hexadecimal digits.
 */
function isCommitSha(text) {
   if (text.length !== COMMIT_SHA_LENGTH) {
      return false;
   }

   for (const character of text) {
      if (!HEX_DIGITS.includes(character.toLowerCase())) {
         return false;
      }
   }

   return true;
}

/**
 * @param {string} text Text to search.
 * @param {string} needle Text to find.
 * @returns {boolean} Whether the text contains the needle.
 */
function contains(text, needle) {
   return text.includes(needle);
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
      if (isWorkflowFile(entry)) {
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
 * Reads the first whitespace-delimited token of `text`.
 *
 * @param {string} text Text to read.
 * @returns {string} The token, or an empty string when there is none.
 */
function firstToken(text) {
   for (const [index, character] of [...text].entries()) {
      if (BLANKS.includes(character)) {
         return text.slice(0, index);
      }
   }

   return text;
}

/**
 * Reads the value of a `uses:` line, accepting the `- uses:` marker.
 *
 * @param {string} rawLine Source line.
 * @returns {string|null} The action reference, or null when the line has no `uses:` key.
 */
function usesValue(rawLine) {
   let line = trimmedStart(rawLine);

   if (startsWith(line, STEP_MARKER)) {
      line = line.slice(STEP_MARKER.length).trimStart();
   }

   const value = keyedValue(line, USES_KEY);

   if (value === null) {
      return null;
   }

   // `uses: owner/action@ref # comment` => `owner/action@ref`.
   return firstToken(value);
}

/**
 * @param {string[]} lines Lines that follow the `on:` key.
 * @returns {boolean} True when an inline `on: [pull_request]` form is used.
 */
function hasInlinePullRequest(lines) {
   for (const raw of lines) {
      const value = keyedValue(raw, 'on:');

      if (value !== null && startsWith(value, '[')) {
         return contains(value, PULL_REQUEST_NAME);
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

      if (startsWith(trimmedStart(raw), PULL_REQUEST_KEY)) {
         return true;
      }
   }

   return false;
}

/**
 * Lines of the `pull_request` trigger block, indented deeper than its `pull_request:` key.
 *
 * @param {string[]} lines Workflow lines.
 * @returns {string[]} Trigger block lines, or an empty array when there is no `pull_request:` key.
 */
function pullRequestTriggerBlock(lines) {
   const start = lines.findIndex(raw => startsWith(trimmedStart(raw), PULL_REQUEST_KEY));

   if (start === -1) {
      return [];
   }

   const blockIndent = indentation(lines[start]);
   const block = [];

   for (const raw of lines.slice(start + 1)) {
      if (!isBlank(raw) && indentation(raw) <= blockIndent) {
         break;
      }

      block.push(raw);
   }

   return block;
}

/**
 * True when the workflow declares a `pull_request` trigger.
 *
 * @param {string} text Workflow source.
 * @returns {boolean} Whether a pull request can start this workflow.
 */
function triggersOnPullRequest(text) {
   const lines = text.split(NEWLINE);
   const start = lines.findIndex(raw => startsWith(trimmedStart(raw), 'on:') && trimmedStart(raw).trim() === 'on:');

   if (start === -1) {
      return hasInlinePullRequest(lines);
   }

   return hasPullRequestTrigger(lines.slice(start + 1));
}

/**
 * @param {string} rawLine Source line.
 * @returns {boolean} True when the line is a job key (`  name:`).
 */
function isJobHeader(rawLine) {
   if (isBlank(rawLine) || indentation(rawLine) !== JOB_KEY_INDENT) {
      return false;
   }

   const line = trimmedStart(rawLine);

   if (!line.endsWith(STATEMENT_END)) {
      return false;
   }

   return line.length > STATEMENT_END.length;
}

/**
 * @param {string} rawLine Source line.
 * @returns {boolean} True when the line opens a step (`      - ...`).
 */
function isStepHeader(rawLine) {
   if (isBlank(rawLine) || indentation(rawLine) !== STEP_MARKER_INDENT) {
      return false;
   }

   return startsWith(trimmedStart(rawLine), STEP_MARKER);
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
 * Splits text into blocks introduced by `isHeader`, ending each at the first line indented at most
 * `stopAtIndent`.
 *
 * @param {string} text Source text.
 * @param {(rawLine: string) => boolean} isHeader Matches the start of a block.
 * @param {number} stopAtIndent Indentation that closes a block.
 * @returns {{header: string, body: string}[]} Blocks in source order.
 */
function splitBlocks(text, isHeader, stopAtIndent) {
   const blocks = [];
   let current = null;

   for (const raw of text.split(NEWLINE)) {
      if (isHeader(raw)) {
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
 * @param {string} value Raw `if:` value.
 * @returns {boolean} True when the value opens a folded or literal block scalar.
 */
function isFoldedScalar(value) {
   if (value === '' || !FOLDED_SCALARS.includes(value[0])) {
      return false;
   }

   if (value.length === 1) {
      return true;
   }

   const modifier = value[1];

   return value.length === 2 && FOLDED_MODIFIERS.includes(modifier);
}

/**
 * Extracts the value of a block's `if:` expression.
 *
 * @param {string} block Block source.
 * @returns {string} Expression, or an empty string when the block has no `if:`.
 */
function blockIfExpression(block) {
   const lines = block.split(NEWLINE);
   const index = lines.findIndex(raw => keyedValue(raw, IF_KEY) !== null);

   if (index === -1) {
      return '';
   }

   const value = keyedValue(lines[index], IF_KEY).trim();
   if (value !== '' && !isFoldedScalar(value)) {
      return value;
   }

   return foldedIfValue(lines, index);
}

/**
 * @param {string} text Text to normalise.
 * @returns {string} The text without blanks, so guard expressions compare by content.
 */
function withoutBlanks(text) {
   let result = '';

   for (const character of text) {
      if (!BLANKS.includes(character)) {
         result += character;
      }
   }

   return result;
}

/**
 * True when a block's `if:` keeps untrusted refs away from its secrets.
 *
 * @param {string} block Block source.
 * @returns {boolean} Whether the block is guarded.
 */
function guardsUntrustedRefs(block) {
   const expression = withoutBlanks(blockIfExpression(block));

   return contains(expression, 'fork==false') || contains(expression, 'github.repository==');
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
      if (!startsWith(trimmedStart(raw), COMMENT_MARKER)
         && (contains(raw, PULL_REQUEST_TARGET) || contains(raw, WORKFLOW_RUN))) {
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
   // A local composite action (./path) is versioned with the workflow itself.
   if (startsWith(reference, './')) {
      return;
   }

   const separator = reference.lastIndexOf('@');
   const pinned = separator !== -1 && isCommitSha(reference.slice(separator + 1));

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
      const reference = usesValue(raw);

      if (reference !== null) {
         checkActionReference(reference, index + 1, report);
      }
   }
}

/**
 * @param {string[]} lines Workflow lines.
 * @param {Report} report Failure sink.
 */
function checkCheckoutCredentials(lines, report) {
   for (const [index, raw] of lines.entries()) {
      const reference = usesValue(raw);

      if (reference !== null && startsWith(reference, CHECKOUT_ACTION)) {
         checkCheckoutStep(lines, index, report);
      }
   }
}

/**
 * Verifies that the checkout step starting at `index` does not persist credentials.
 *
 * @param {string[]} lines Workflow lines.
 * @param {number} index Index of the `uses: actions/checkout@...` line.
 * @param {Report} report Failure sink.
 */
function checkCheckoutStep(lines, index, report) {
   const from = Math.max(0, index - CHECKOUT_LOOKBEHIND);
   const step = lines.slice(from, index + CHECKOUT_LOOKAHEAD);
   // Jobs that intentionally push must opt out explicitly, so the exception stays visible.
   const intentional = step.some(line => contains(line, ALLOW_PERSIST_MARKER));
   const disablesCredentials = step.some(line => {
      const value = keyedValue(line, PERSIST_CREDENTIALS_KEY);
      return value !== null && firstToken(value) === 'false';
   });

   if (!intentional && !disablesCredentials) {
      report('checkout must set persist-credentials: false', index + 1);
   }
}

/**
 * @param {{header: string}} job Job block.
 * @returns {string} Job identifier without the trailing colon.
 */
function jobName(job) {
   const name = job.header;

   if (name.endsWith(STATEMENT_END)) {
      return name.slice(0, name.length - STATEMENT_END.length);
   }

   return name;
}

/**
 * @param {string} text Text to scan for a `secrets.*` reference.
 * @returns {boolean} Whether the text references the secrets context.
 */
function referencesSecrets(text) {
   const start = text.indexOf(SECRET_PREFIX);

   if (start === -1) {
      return false;
   }

   return text.length > start + SECRET_PREFIX.length;
}

/**
 * @param {{body: string}[]} steps Step blocks of one job.
 * @returns {boolean} True when a secret-using step is not guarded.
 */
function hasUnguardedSecretStep(steps) {
   if (steps.length === 0) {
      return true;
   }

   return steps.some(step => referencesSecrets(step.body) && !guardsUntrustedRefs(step.body));
}

/**
 * @param {{header: string, body: string}} job Job block.
 * @param {Report} report Failure sink.
 */
function checkJobSecrets(job, report) {
   if (!referencesSecrets(job.body) || guardsUntrustedRefs(job.body)) {
      return;
   }

   // Fall back to per-step guards: only the steps that touch secrets must be gated.
   const steps = splitBlocks(job.body, isStepHeader, STEP_BLOCK_END_INDENT);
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
      for (const job of splitBlocks(text, isJobHeader, JOB_BLOCK_END_INDENT)) {
         checkJobSecrets(job, report);
      }
   }
}

/**
 * @param {string} text Step source.
 * @returns {boolean} True when the step owns its SonarQube pull request parameters.
 */
function hasPullRequestArguments(text) {
   return contains(text, `${SONAR_PULL_REQUEST_PREFIX}key=`)
      && contains(text, `${SONAR_PULL_REQUEST_PREFIX}branch=`)
      && contains(text, `${SONAR_PULL_REQUEST_PREFIX}base=`);
}

/**
 * @param {string[]} lines Workflow lines.
 * @param {number} index Index of a `uses:` line inside a step.
 * @returns {{start: number, end: number}} Step line range, end exclusive.
 */
function stepRange(lines, index) {
   let start = index;

   while (start > 0 && !startsWith(trimmedStart(lines[start]), STEP_MARKER)) {
      start -= 1;
   }

   if (!startsWith(trimmedStart(lines[start]), STEP_MARKER)) {
      start = index;
   }

   const indent = indentation(lines[start]);
   let end = index + 1;

   while (end < lines.length) {
      const raw = lines[end];

      if (!isBlank(raw) && indentation(raw) <= indent) {
         break;
      }

      end += 1;
   }

   return { start, end };
}

/**
 * Finds the workflow step that invokes the SonarQube scan action.
 *
 * @param {string[]} lines Workflow lines.
 * @returns {{number: number, step: string}[]} Job line number and step source.
 */
function sonarScanSteps(lines) {
   const steps = [];

   for (const [index, raw] of lines.entries()) {
      const reference = usesValue(raw);

      if ((reference !== null) && startsWith(reference, SONAR_SCAN_ACTION)) {
         const { start, end } = stepRange(lines, index);
         let job = start;

         while (job > 0 && !isJobHeader(lines[job])) {
            job -= 1;
         }

         steps.push({ job: lines[job].trim(), step: lines.slice(start, end).join(BLOCK_JOIN) });

      }
   }

   return steps;
}

/**
 * Pull-request scans must analyze the PR as a preview (no main-branch metrics update) and wait
 * for the quality gate, otherwise new issues would not fail the check.
 *
 * @param {string} text Workflow source.
 * @param {Report} report Failure sink.
 */
function checkPullRequestScan(text, report) {
   if (!triggersOnPullRequest(text)) {
      return;
   }

   for (const { job, step } of sonarScanSteps(text.split(NEWLINE))) {
      if (!hasPullRequestArguments(step)) {
         report(`job "${job}" must pass the SonarQube pull request parameters`);
      }

      if (!contains(step, SONAR_SCM_REVISION)) {
         report(`job "${job}" must pass sonar.scm.revision for the Community Branch Plugin`);
      }

      if (!contains(step, SONAR_QUALITY_GATE_WAIT)) {
         report(`job "${job}" must wait for the SonarQube quality gate`);
      }
   }
}

/**
 * Checks whether `line` uses `key` as a mapping key starting at `start`, accepting an optional
 * closing quote and optional blanks before the colon.
 *
 * @param {string} line Workflow line without leading indentation.
 * @param {number} start Position right after an optional opening quote.
 * @param {string} key Candidate key name.
 * @returns {boolean} True when the line starts with `key` followed by a colon.
 */
function matchesPathFilterKey(line, start, key) {
   if (!startsWith(line.slice(start), key)) {
      return false;
   }

   let rest = start + key.length;

   if (rest < line.length && isQuote(line[rest])) {
      rest += 1;
   }

   while (rest < line.length && BLANKS.includes(line[rest])) {
      rest += 1;
   }

   return line[rest] === STATEMENT_END;
}

/**
 * Detects a `paths:` or `paths-ignore:` trigger filter line, scanning linearly (no regular
 * expression, so a crafted line cannot cause super-linear backtracking).
 *
 * @param {string} line Workflow line without leading indentation.
 * @returns {boolean} True when the line declares a path filter key.
 */
function isPathFilterKey(line) {
   let start = 0;

   if (start < line.length && isQuote(line[start])) {
      start += 1;
   }

   return PATH_FILTER_KEYS.some(key => matchesPathFilterKey(line, start, key));
}

/**
 * The `Check submodule pins` job is a required status check on `master`. A `paths:` or
 * `paths-ignore:` filter on its `pull_request` trigger would leave the check unreported on most
 * pull requests, permanently blocking them, so the trigger must be unfiltered and the job must
 * skip its work itself.
 *
 * @param {string} relative File path relative to the root.
 * @param {string[]} lines Workflow lines.
 * @param {Report} report Failure sink.
 */
function checkRequiredPinCheckTrigger(relative, lines, report) {
   if (!relative.endsWith(REQUIRED_PIN_CHECK_WORKFLOW)) {
      return;
   }

   if (!contains(lines.join(BLOCK_JOIN), REQUIRED_PIN_CHECK_CONTEXT)) {
      report(`workflow must keep the "${REQUIRED_PIN_CHECK_CONTEXT}" job name (required status check)`);
   }

   const block = pullRequestTriggerBlock(lines);

   if (block.length === 0) {
      report('pull_request trigger is required (the pin check is a required status check)');
      return;
   }

   for (const raw of block) {
      if (!startsWith(trimmedStart(raw), COMMENT_MARKER) && isPathFilterKey(trimmedStart(raw).trim())) {
         report(`pull_request trigger must not filter paths: ${REQUIRED_PIN_CHECK_CONTEXT} must be reported on every pull request`);
      }
   }
}

/**
 * The `Compile and test` job is a required status check on `master`, so `pr-tests.yml` must
 * report it on every pull request: no `paths:`/`paths-ignore:` filter on the trigger, and the
 * `changes` gate feeding the build job with a `relevant` output.
 *
 * @param {string} relative File path relative to the root.
 * @param {string[]} lines Workflow lines.
 * @param {Report} report Failure sink.
 */
function checkRequiredPrTestsTrigger(relative, lines, report) {
   if (!relative.endsWith(REQUIRED_PR_TESTS_WORKFLOW)) {
      return;
   }

   const text = lines.join(BLOCK_JOIN);

   if (!contains(text, REQUIRED_PR_TESTS_CONTEXT)) {
      report(`workflow must keep the "${REQUIRED_PR_TESTS_CONTEXT}" job name (required status check)`);
   }

   const block = pullRequestTriggerBlock(lines);

   if (block.length === 0) {
      report('pull_request trigger is required (the test job is a required status check)');
      return;
   }

   for (const raw of block) {
      if (!startsWith(trimmedStart(raw), COMMENT_MARKER) && isPathFilterKey(trimmedStart(raw).trim())) {
         report(`pull_request trigger must not filter paths: ${REQUIRED_PR_TESTS_CONTEXT} must be reported on every pull request`);
      }
   }

   for (const job of REQUIRED_PR_TESTS_JOBS) {
      const found = splitBlocks(text, isJobHeader, JOB_BLOCK_END_INDENT)
         .some(candidate => jobName(candidate) === job);

      if (!found) {
         report(`workflow must keep the "${job}" job (relevance gate for ${REQUIRED_PR_TESTS_CONTEXT})`);
      }
   }
}

/**
 * @param {string[]} lines Workflow lines.
 * @returns {boolean} True when a top-level `permissions:` key is present.
 */
function hasTopLevelPermissions(lines) {
   return lines.some(raw => !isBlank(raw) && indentation(raw) === 0 && trimmedStart(raw).trim() === PERMISSIONS_KEY);
}

/**
 * Decides whether a generated name on a workflow line addresses a git branch or tag.
 *
 * @param {string} line Source line without its trailing comment.
 * @param {number} index Position of the generated name.
 * @returns {boolean} True when the name is a branch or tag reference.
 */
function namesGeneratedBranch(line, index, listKeyAbove) {
   const before = line.slice(Math.max(0, index - BRANCH_CONTEXT_BEFORE), index);
   const command = line.slice(0, index).split(/[;&|]/).at(-1) ?? '';
   if (listKeyAbove && /^\s*-\s*['"]?$/.test(before)) {
      return true;
   }
   if (BRANCH_REF_PREFIXES.some(prefix => before.includes(prefix))) {
      return true;
   }
   if (PATH_BRANCH_BEFORE.test(before)) {
      return true;
   }
   if (REMOTE_BRANCH_BEFORE.test(command) || CLI_BRANCH_OPTION_BEFORE.test(command)) {
      return true;
   }
   return BRANCH_VALUE_BEFORE.test(before) || GIT_BRANCH_COMMAND_BEFORE.test(command);
}

function isQuote(character) {
   return character === '"' || character === "'";
}

function nextQuote(quote, character) {
   if (quote === null) {
      return character;
   }
   if (quote === character) {
      return null;
   }
   return quote;
}

/**
 * @param {string} line Source line without its trailing comment.
 * @returns {string} The line with trailing comment removed (outside quoted strings).
 */
function stripTrailingComment(line) {
   let quote = null;
   for (let index = 0; index < line.length; index += 1) {
      const character = line[index];
      if (isQuote(character) && line[index - 1] !== '\\') {
         quote = nextQuote(quote, character);
      }
      const startsComment = character === '#' && (index === 0 || BLANKS.includes(line[index - 1]));
      if (quote === null && startsComment) {
         return line.slice(0, index);
      }
   }
   return line;
}

/**
 * Track the indentation of a `branches`/`tags` list key that subsequent list items belong to.
 *
 * @param {number|null} listIndent Current list key indentation.
 * @param {string} code Source line without its trailing comment.
 * @param {number} indent Indentation of `code`.
 * @returns {number|null} Updated list key indentation.
 */
function nextListIndent(listIndent, code, indent) {
   if (listIndent !== null && indent <= listIndent) {
      listIndent = null;
   }
   if (BRANCH_LIST_KEY.test(trimmedStart(code).trim())) {
      return indent;
   }
   return listIndent;
}

/**
 * @param {string} code Source line without its trailing comment.
 * @param {boolean} listKeyAbove True when the line is an item of a branch/tag list.
 * @param {number} lineNumber One-based line number.
 * @param {Report} report Failure sink.
 */
function reportGeneratedBranches(code, listKeyAbove, lineNumber, report) {
   GENERATED_BRANCH_PATTERN.lastIndex = 0;
   for (let match = GENERATED_BRANCH_PATTERN.exec(code); match !== null; match = GENERATED_BRANCH_PATTERN.exec(code)) {
      if (namesGeneratedBranch(code, match.index, listKeyAbove)) {
         report(`generated branch must not be targeted as a branch: ${match[0]}`, lineNumber);
      }
   }
}

/**
 * @param {string[]} lines Workflow lines.
 * @param {Report} report Failure sink.
 */
function checkGeneratedBranchReferences(lines, report) {
   let listIndent = null;
   for (const [index, raw] of lines.entries()) {
      if (!startsWith(trimmedStart(raw), COMMENT_MARKER)) {
         const code = stripTrailingComment(raw);
         if (!isBlank(code)) {
            const indent = indentation(code);
            listIndent = nextListIndent(listIndent, code, indent);
            const listKeyAbove = listIndent !== null && indent > listIndent;
            reportGeneratedBranches(code, listKeyAbove, index + 1, report);
         }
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

   return `${location.join(STATEMENT_END)}: ${message}`;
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
   checkGeneratedBranchReferences(lines, report);
   checkActionPins(lines, report);
   checkCheckoutCredentials(lines, report);

   if (!hasTopLevelPermissions(lines)) {
      failures.push(formatFailure(relative, 'missing top-level `permissions:` block'));
   }

   checkSecretGuards(text, report);
   checkPullRequestScan(text, report);
   checkRequiredPinCheckTrigger(relative, lines, report);
   checkRequiredPrTestsTrigger(relative, lines, report);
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
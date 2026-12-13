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
 * Commit an already published help-site checkout to the github-pages branch.
 *
 * Usage: GH_TOKEN=<app token> GITHUB_REPOSITORY=<owner/name> SOURCE_SHA=<sha> \
 *        node publish-site.mjs <pages-checkout>
 *
 * The checkout is expected to contain the output of `npm run publish`. Changes are committed with
 * the `createCommitOnBranch` mutation so GitHub signs them (satisfying a signed-commit rule) and
 * so an unexpected head is rejected instead of overwritten.
 */

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const BRANCH = "github-pages";
const HEADLINE = "Publish help site";
/** The mutation accepts a bounded number of file changes per commit. */
export const MAX_FILE_CHANGES = 50;
const MAX_GIT_OUTPUT = 64 * 1024 * 1024;
const CREATE_COMMIT = `
  mutation($input: CreateCommitOnBranchInput!) {
    createCommitOnBranch(input: $input) {
      commit { oid signature { isValid } }
    }
  }
`;

/** @returns {string} GraphQL endpoint, honouring the runner's API URL. */
function graphqlEndpoint() {
  const base = process.env.GITHUB_API_URL ?? "https://api.github.com";
  let end = base.length;

  // Trimmed by index: `/\/+$/` reads well but costs quadratically on a long input.
  while (end > 0 && base.charAt(end - 1) === "/") {
    end -= 1;
  }

  return `${base.slice(0, end)}/graphql`;
}

/**
 * @param {string} text Line to print on stdout.
 */
function writeLine(text) {
  process.stdout.write(`${text}\n`);
}

/**
 * @param {string} text Line to print on stderr.
 */
function writeErrorLine(text) {
  process.stderr.write(`${text}\n`);
}

/**
 * Record one `git diff --name-status` entry.
 *
 * @param {{additions: string[], deletions: string[], modifications: string[]}} changes Collected changes.
 * @param {string} status Status letter.
 * @param {string} path Affected path.
 */
function recordChange(changes, status, path) {
  if (status.startsWith("D")) {
    changes.deletions.push(path);
  } else if (status.startsWith("A")) {
    changes.additions.push(path);
  } else {
    changes.modifications.push(path);
  }
}

/**
 * Split the NUL-separated output of `git diff --cached --name-status -z --no-renames`.
 *
 * @param {string} output Git output.
 * @returns {{additions: string[], deletions: string[], modifications: string[]}} Paths by change.
 */
export function parseNameStatus(output) {
  const fields = output.split("\0");
  const changes = { additions: [], deletions: [], modifications: [] };

  for (let index = 0; index + 1 < fields.length; index += 2) {
    const path = fields[index + 1];
    // A NUL-terminated diff always ends with an empty field, which is not a change.
    if (path) {
      recordChange(changes, fields[index], path);
    }
  }

  return changes;
}

/**
 * Split changes into commits that stay under the mutation's file limit.
 *
 * @param {{additions: string[], deletions: string[], modifications: string[]}} changes Changes to split.
 * @param {number} size Maximum file changes per commit.
 * @returns {{additions: string[], deletions: string[], modifications: string[]}[]} Ordered batches.
 */
export function batches(changes, size = MAX_FILE_CHANGES) {
  const additions = [...changes.additions, ...changes.modifications];
  const { deletions } = changes;
  const total = Math.max(additions.length, deletions.length);
  const result = [];

  for (let start = 0; start < total; start += size) {
    result.push({
      additions: additions.slice(start, start + size),
      deletions: deletions.slice(start, start + size),
      modifications: []
    });
  }

  return result;
}

/**
 * Commit through the API so GitHub signs the result and a stale head is rejected.
 *
 * @param {object} options Commit options.
 * @param {string} options.token GitHub App token.
 * @param {object} options.input CreateCommitOnBranchInput values.
 * @param {string} [options.endpoint] GraphQL endpoint.
 * @returns {Promise<{oid: string, signature?: {isValid: boolean}}>} Created commit.
 */
export async function createCommit({ token, input, endpoint = graphqlEndpoint() }) {
  const response = await fetch(endpoint, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      "User-Agent": "vfrnav-publish-site"
    },
    body: JSON.stringify({ query: CREATE_COMMIT, variables: { input } })
  });
  const payload = await response.json();

  if (!response.ok || payload.errors || !payload.data?.createCommitOnBranch) {
    const messages = payload.errors?.map(error => error.message).join("; ");
    throw new Error(`GitHub refused the commit: ${messages || response.statusText}`);
  }

  const { commit } = payload.data.createCommitOnBranch;
  if (commit.signature?.isValid !== true) {
    throw new Error("GitHub did not return a verified commit signature.");
  }

  return commit;
}

/**
 * @param {string} directory Pages checkout.
 * @returns {(...args: string[]) => string} Bound git runner.
 */
function gitRunner(directory) {
  return (...args) =>
    // S4036: repository tooling must run the developer's own git; the directory comes from this
    // script's argument list and every other argument is a literal.
    execFileSync("git", ["-C", directory, ...args], { // NOSONAR
      encoding: "utf8",
      maxBuffer: MAX_GIT_OUTPUT
    });
}

/**
 * @param {string[]} pagesDirectory Command-line arguments; the first is the pages checkout.
 * @returns {Promise<void>} Resolves once the site is committed.
 */
export async function main([pagesDirectory] = []) {
  const token = process.env.GH_TOKEN;
  const repository = process.env.GITHUB_REPOSITORY;
  const source = process.env.SOURCE_SHA;

  if (!pagesDirectory || !token || !repository || !source) {
    writeErrorLine(
      "Usage: GH_TOKEN=<app token> GITHUB_REPOSITORY=<owner/name> SOURCE_SHA=<sha> " +
        "node publish-site.mjs <pages-checkout>"
    );
    process.exitCode = 1;
    return;
  }

  const git = gitRunner(pagesDirectory);
  git("add", "--all");
  const changes = parseNameStatus(
    git("diff", "--cached", "--name-status", "-z", "--no-renames")
  );
  const pending = batches(changes);

  if (pending.length === 0) {
    writeLine("The published site is already up to date.");
    return;
  }

  let expectedHeadOid = git("rev-parse", "HEAD").trim();

  for (const [index, batch] of pending.entries()) {
    const commit = await createCommit({
      token,
      input: {
        expectedHeadOid,
        branch: { repositoryNameWithOwner: repository, branchName: BRANCH },
        message: { headline: HEADLINE, body: `Built from ${repository}@${source}.` },
        fileChanges: {
          additions: batch.additions.map(path => ({
            path,
            contents: readFileSync(join(pagesDirectory, path)).toString("base64")
          })),
          deletions: batch.deletions.map(path => ({ path }))
        }
      }
    });

    expectedHeadOid = commit.oid;
    writeLine(
      `Published ${batch.additions.length + batch.deletions.length} file changes ` +
        `(${index + 1}/${pending.length}) in verified commit ${commit.oid}.`
    );
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  await main(process.argv.slice(2));
}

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
 * Read and update the persistent GitHub Pages data in a custom ref.
 *
 * Usage: GITHUB_TOKEN=<token> GITHUB_REPOSITORY=<owner/name> \
 *        node pages-data.mjs read <output-file>
 *        node pages-data.mjs write <snapshot-file>
 *
 * The snapshot lives at refs/github-pages/data rather than under refs/heads so a normal clone does
 * not fetch it. Updates use the Git Data API and a fast-forward-only reference update, so a
 * concurrent writer is retried instead of overwritten.
 */

import { readFile, writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";

export const DATA_REF = "refs/github-pages/data";
export const SNAPSHOT_PATH = "virustotal.json";
/** Read-only source for migrating the snapshot that was previously committed to this branch. */
export const LEGACY_SNAPSHOT_BRANCH = "github-pages";
const API_VERSION = "2022-11-28";
const MAX_WRITE_ATTEMPTS = 5;
const MAX_ERROR_DETAIL_LENGTH = 300;
const HTTP_STATUS_NOT_FOUND = 404;
const HTTP_STATUS_CONFLICT = 409;
const HTTP_STATUS_UNPROCESSABLE_ENTITY = 422;
const CONFLICT_STATUSES = new Set([HTTP_STATUS_CONFLICT, HTTP_STATUS_UNPROCESSABLE_ENTITY]);

class GitHubApiError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

/** @returns {string} GitHub REST API base URL without a trailing slash. */
function apiRoot(env = process.env) {
  const base = env.GITHUB_API_URL ?? "https://api.github.com";
  let end = base.length;
  while (end > 0 && base.charAt(end - 1) === "/") {
    end -= 1;
  }
  return base.slice(0, end);
}

/** @returns The reference path accepted by the Git References API. */
function referencePath(ref) {
  return ref.replace(/^refs\//, "");
}

/**
 * Validate the envelope of a VirusTotal snapshot.
 *
 * @param {string} contents Snapshot JSON.
 * @returns {object} Parsed snapshot.
 */
export function parseSnapshot(contents) {
  let snapshot;
  try {
    snapshot = JSON.parse(contents);
  } catch {
    throw new Error("VirusTotal snapshot is not valid JSON.");
  }
  const isRecord = value => value !== null && typeof value === "object" && !Array.isArray(value);
  if (!isRecord(snapshot) || !isRecord(snapshot.files)) {
    throw new Error("VirusTotal snapshot must contain a files object.");
  }
  const { checkedAt, files } = snapshot;
  const hasCheckedAt = Object.hasOwn(snapshot, "checkedAt");
  const isPending = checkedAt === null && hasCheckedAt;
  const isChecked = typeof checkedAt === "string"
    && Number.isFinite(Date.parse(checkedAt))
    && new Date(checkedAt).toISOString() === checkedAt;
  if (!isPending && !isChecked) {
    throw new Error("VirusTotal snapshot has an invalid checkedAt value.");
  }
  if (isPending && Object.keys(files).length > 0) {
    throw new Error("An unchecked VirusTotal snapshot cannot contain file results.");
  }
  return snapshot;
}

/**
 * @param {object} options Request options.
 * @param {string} options.apiUrl GitHub REST API base URL.
 * @param {string} options.repository Repository in owner/name form.
 * @param {string} options.token GitHub token.
 * @param {Function} options.fetchImpl Fetch implementation.
 */
function githubClient({ apiUrl, repository, token, fetchImpl }) {
  return async (path, { method = "GET", body } = {}) => {
    const headers = {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${token}`,
      "X-GitHub-Api-Version": API_VERSION,
      "User-Agent": "vfrnav-pages-data"
    };
    let payload;
    if (body !== undefined) {
      headers["Content-Type"] = "application/json";
      payload = JSON.stringify(body);
    }
    const response = await fetchImpl(`${apiUrl}/repos/${repository}${path}`, {
      method,
      headers,
      body: payload
    });
    if (!response.ok) {
      const detail = await response.text();
      throw new GitHubApiError(
        `GitHub API ${method} ${path} returned ${response.status}: ${detail.slice(0, MAX_ERROR_DETAIL_LENGTH)}`,
        response.status
      );
    }
    const text = await response.text();
    if (!text) {
      return null;
    }
    return JSON.parse(text);
  };
}

/** @returns The current custom ref, or null when it has not been created yet. */
async function readDataReference(request) {
  try {
    const reference = await request(`/git/ref/${referencePath(DATA_REF)}`);
    return reference.object.sha;
  } catch (error) {
    if (error instanceof GitHubApiError && error.status === HTTP_STATUS_NOT_FOUND) {
      return null;
    }
    throw error;
  }
}

/** @returns The commit and file contents stored in the custom ref. */
async function loadStoredSnapshot(request) {
  const commitSha = await readDataReference(request);
  if (!commitSha) {
    return null;
  }
  const commit = await request(`/git/commits/${commitSha}`);
  const tree = await request(`/git/trees/${commit.tree.sha}`);
  const entry = tree.tree?.find(item => item.path === SNAPSHOT_PATH && item.type === "blob");
  if (!entry) {
    return { commitSha, contents: null };
  }
  const blob = await request(`/git/blobs/${entry.sha}`);
  let contents = blob.content;
  if (blob.encoding === "base64") {
    contents = Buffer.from(blob.content.replaceAll("\r", "").replaceAll("\n", ""), "base64").toString("utf8");
  }
  return { commitSha, contents };
}

/**
 * Read the snapshot left on the retired branch so the first deployment keeps published results.
 * This is a read-only migration fallback: nothing is ever written there.
 *
 * @param {Function} request GitHub API client.
 * @returns {Promise<string | null>} Snapshot JSON, or null when the legacy snapshot is absent.
 */
async function readLegacySnapshot(request) {
  try {
    const file = await request(
      `/contents/${SNAPSHOT_PATH}?ref=${encodeURIComponent(LEGACY_SNAPSHOT_BRANCH)}`
    );
    if (file?.encoding !== "base64" || typeof file.content !== "string") {
      return null;
    }
    const contents = Buffer.from(file.content.replaceAll("\n", "").replaceAll("\r", ""), "base64").toString("utf8");
    parseSnapshot(contents);
    return contents;
  } catch (error) {
    if (error instanceof GitHubApiError && error.status === HTTP_STATUS_NOT_FOUND) {
      return null;
    }
    throw error;
  }
}

/**
 * Read the stored VirusTotal snapshot without creating the ref.
 *
 * @param {object} options Snapshot options.
 * @param {string} options.repository Repository in owner/name form.
 * @param {string} options.token GitHub token with contents read access.
 * @param {string} [options.apiUrl] GitHub REST API base URL.
 * @param {Function} [options.fetchImpl] Fetch implementation.
 * @param {string | null} [options.legacyBranch] Read-only migration source when the custom ref is absent.
 * @returns {Promise<{commitSha: string | null, contents: string} | null>} Stored snapshot, or null if absent.
 */
export async function readSnapshot({
  repository,
  token,
  apiUrl = apiRoot(),
  fetchImpl = fetch,
  legacyBranch = LEGACY_SNAPSHOT_BRANCH
}) {
  const request = githubClient({ apiUrl, repository, token, fetchImpl });
  const stored = await loadStoredSnapshot(request);
  if (stored?.contents) {
    parseSnapshot(stored.contents);
    return { commitSha: stored.commitSha, contents: stored.contents };
  }
  if (stored || !legacyBranch) {
    return null;
  }
  const contents = await readLegacySnapshot(request);
  if (contents === null) {
    return null;
  }
  return { commitSha: null, contents };
}

/**
 * Store a snapshot in the custom ref, retrying if another writer moves the ref concurrently.
 *
 * @param {object} options Snapshot options.
 * @param {string} options.repository Repository in owner/name form.
 * @param {string} options.token GitHub token with contents write access.
 * @param {string} options.contents Snapshot JSON.
 * @param {string} [options.apiUrl] GitHub REST API base URL.
 * @param {Function} [options.fetchImpl] Fetch implementation.
 * @param {Function} [options.now] Clock used for commit metadata.
 * @returns {Promise<{updated: boolean, commitSha: string}>} Commit holding the snapshot.
 */
export async function writeSnapshot({
  repository,
  token,
  contents,
  apiUrl = apiRoot(),
  fetchImpl = fetch,
  now = () => new Date()
}) {
  parseSnapshot(contents);
  const request = githubClient({ apiUrl, repository, token, fetchImpl });
  const current = await loadStoredSnapshot(request);
  if (current?.contents === contents) {
    return { updated: false, commitSha: current.commitSha };
  }

  const blob = await request("/git/blobs", {
    method: "POST",
    body: { content: Buffer.from(contents, "utf8").toString("base64"), encoding: "base64" }
  });
  const tree = await request("/git/trees", {
    method: "POST",
    body: {
      tree: [{ path: SNAPSHOT_PATH, mode: "100644", type: "blob", sha: blob.sha }]
    }
  });
  return commitSnapshot({ request, contents, current, now, treeSha: tree.sha });
}

/** @returns The parent commit SHAs of a new snapshot commit. */
function parentShas(current) {
  if (current) {
    return [current.commitSha];
  }
  return [];
}

/**
 * Create snapshot commits until the custom ref accepts one, reloading the ref after conflicts.
 *
 * @param {object} options Commit options.
 * @param {Function} options.request GitHub API client.
 * @param {string} options.contents Snapshot JSON.
 * @param {{commitSha: string, contents: string | null} | null} options.current Current stored snapshot.
 * @param {string} options.treeSha Git tree for the snapshot.
 * @param {Function} options.now Clock for commit metadata.
 * @returns {Promise<{updated: boolean, commitSha: string}>} Accepted commit, or the unchanged head.
 */
async function commitSnapshot({ request, contents, current, treeSha, now }) {
  let stored = current;
  let lastError = null;
  for (let attempt = 0; attempt < MAX_WRITE_ATTEMPTS; attempt += 1) {
    if (attempt !== 0) {
      stored = await loadStoredSnapshot(request);
      if (stored?.contents === contents) {
        return { updated: false, commitSha: stored.commitSha };
      }
    }
    const identity = snapshotIdentity(now);
    const commit = await request("/git/commits", {
      method: "POST",
      body: {
        message: "Update VirusTotal reports",
        tree: treeSha,
        parents: parentShas(stored),
        author: identity,
        committer: identity
      }
    });
    try {
      await moveDataReference(request, stored, commit.sha);
      return { updated: true, commitSha: commit.sha };
    } catch (error) {
      if (!(error instanceof GitHubApiError) || !CONFLICT_STATUSES.has(error.status)) {
        throw error;
      }
      lastError = error;
    }
  }
  if (lastError) {
    throw lastError;
  }
  throw new Error("Snapshot write attempts exhausted.");
}

/** @returns Git commit author and committer used for automatic snapshot commits. */
function snapshotIdentity(now) {
  const timestamp = now().toISOString();
  return {
    name: "github-actions[bot]",
    email: "41898282+github-actions[bot]@users.noreply.github.com",
    date: timestamp
  };
}

/** Fast-forward the custom ref, or create it if another writer has not done so meanwhile. */
async function moveDataReference(request, current, commitSha) {
  if (current) {
    await request(`/git/refs/${referencePath(DATA_REF)}`, {
      method: "PATCH",
      body: { sha: commitSha, force: false }
    });
    return;
  }
  try {
    await request("/git/refs", {
      method: "POST",
      body: { ref: DATA_REF, sha: commitSha }
    });
  } catch (error) {
    if (!(error instanceof GitHubApiError) || error.status !== HTTP_STATUS_UNPROCESSABLE_ENTITY) {
      throw error;
    }
    // Another writer created the custom ref between our read and create: retry on the next attempt.
    throw new GitHubApiError(error.message, HTTP_STATUS_CONFLICT);
  }
}

/** @returns Human-readable location of a restored snapshot. */
function describeSnapshotSource(commitSha) {
  if (commitSha === null) {
    return `the ${LEGACY_SNAPSHOT_BRANCH} branch for migration`;
  }
  return `${DATA_REF} at ${commitSha}`;
}

function usage() {
  return (
    "Usage: GITHUB_TOKEN=<token> GITHUB_REPOSITORY=<owner/name> " +
    "node pages-data.mjs <read <output-file> | write <snapshot-file>>"
  );
}

/**
 * @param {string[]} args Command-line arguments.
 * @param {NodeJS.ProcessEnv} env Environment.
 */
export async function main(args, env = process.env) {
  const [command, file] = args;
  const token = env.GITHUB_TOKEN;
  const repository = env.GITHUB_REPOSITORY;
  if (!command || !file || !token || !repository) {
    process.stderr.write(`${usage()}\n`);
    process.exitCode = 1;
    return;
  }

  const options = { repository, token, apiUrl: apiRoot(env) };
  if (command === "read") {
    const snapshot = await readSnapshot(options);
    if (!snapshot) {
      process.stdout.write("No stored VirusTotal snapshot; keeping the bundled fallback.\n");
      return;
    }
    await writeFile(file, snapshot.contents, "utf8");
    const source = describeSnapshotSource(snapshot.commitSha);
    process.stdout.write(`Restored VirusTotal snapshot from ${source}.\n`);
    return;
  }
  if (command === "write") {
    const contents = await readFile(file, "utf8");
    const result = await writeSnapshot({ ...options, contents });
    if (result.updated) {
      process.stdout.write(`Stored VirusTotal snapshot in ${DATA_REF} at ${result.commitSha}.\n`);
    } else {
      process.stdout.write(`VirusTotal snapshot in ${DATA_REF} is unchanged.\n`);
    }
    return;
  }
  process.stderr.write(`${usage()}\n`);
  process.exitCode = 1;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  try {
    await main(process.argv.slice(2));
  } catch (error) {
    process.stderr.write(`${error.stack ?? error}\n`);
    process.exitCode = 1;
  }
}

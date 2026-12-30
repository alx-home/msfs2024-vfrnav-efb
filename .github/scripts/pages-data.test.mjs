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

import assert from "node:assert/strict";
import { test } from "node:test";

import {
  DATA_REF,
  SNAPSHOT_PATH,
  parseSnapshot,
  readSnapshot,
  writeSnapshot
} from "./pages-data.mjs";

const apiUrl = "https://api.example.invalid";
const repository = "alx-home/msfs2024-vfrnav-efb";
const snapshot = `${JSON.stringify({
  checkedAt: "2026-12-30T06:53:58.558Z",
  files: {
    ["a".repeat(64)]: {
      analyzedAt: "2026-12-21T03:33:43.000Z",
      score: "0 / 62",
      vendors: []
    }
  }
}, null, 2)}\n`;

function respond(status, body) {
  let text = "";
  if (body !== undefined) {
    text = JSON.stringify(body);
  }
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText: String(status),
    async json() { return body; },
    async text() { return text; }
  };
}

function notFound() {
  return respond(404, { message: "Not Found" });
}

/** Minimal stateful fake of the GitHub Git Data API. */
class FakeGitHub {
  constructor({ refSha = null, snapshotContents = null, treeEntries = [] } = {}) {
    this.requests = [];
    this.refSha = refSha;
    this.blobs = new Map();
    this.commits = new Map();
    this.trees = new Map();
    this.legacyContents = null;
    this.counter = 0;
    this.seedRef(refSha, snapshotContents, treeEntries);
  }

  seedRef(refSha, snapshotContents, treeEntries) {
    if (!refSha) {
      return;
    }
    const tree = { sha: "base-tree", tree: treeEntries };
    this.trees.set(tree.sha, tree);
    this.commits.set(refSha, { sha: refSha, tree: { sha: tree.sha } });
    if (snapshotContents === null) {
      return;
    }
    this.blobs.set("snapshot-blob", { content: Buffer.from(snapshotContents).toString("base64"), encoding: "base64" });
    tree.tree.push({ path: SNAPSHOT_PATH, type: "blob", sha: "snapshot-blob" });
  }

  nextId(prefix) {
    this.counter += 1;
    return `${prefix}-${this.counter}`;
  }

  fetch(url, options = {}) {
    const path = url.slice(`${apiUrl}/repos/${repository}`.length);
    const method = options.method ?? "GET";
    let body;
    if (options.body) {
      body = JSON.parse(options.body);
    }
    this.requests.push({ path, method, body, headers: options.headers });
    if (method === "GET") {
      return this.get(path);
    }
    if (method === "POST") {
      return this.create(path, body);
    }
    if (method === "PATCH" && path === "/git/refs/github-pages/data") {
      return this.updateRef(body);
    }
    return respond(500, { message: `Unexpected request: ${method} ${path}` });
  }

  get(path) {
    if (path === "/git/ref/github-pages/data") {
      if (!this.refSha) {
        return notFound();
      }
      return respond(200, { ref: DATA_REF, object: { sha: this.refSha } });
    }
    if (path === `/contents/${SNAPSHOT_PATH}?ref=github-pages`) {
      if (this.legacyContents === null) {
        return notFound();
      }
      return respond(200, { content: Buffer.from(this.legacyContents).toString("base64"), encoding: "base64" });
    }
    const resources = [
      { prefix: "/git/commits/", store: this.commits },
      { prefix: "/git/trees/", store: this.trees },
      { prefix: "/git/blobs/", store: this.blobs }
    ];
    for (const { prefix, store } of resources) {
      if (path.startsWith(prefix)) {
        const resource = store.get(path.slice(prefix.length));
        if (resource) {
          return respond(200, resource);
        }
        return notFound();
      }
    }
    return respond(500, { message: `Unexpected request: GET ${path}` });
  }

  create(path, body) {
    switch (path) {
      case "/git/blobs": {
        const sha = this.nextId("blob");
        this.blobs.set(sha, { content: body.content, encoding: body.encoding });
        return respond(201, { sha });
      }
      case "/git/trees": {
        const sha = this.nextId("tree");
        this.trees.set(sha, { sha, tree: body.tree });
        return respond(201, { sha });
      }
      case "/git/commits": {
        const sha = this.nextId("commit");
        this.commits.set(sha, { sha, tree: { sha: body.tree }, parents: body.parents ?? [] });
        return respond(201, { sha });
      }
      case "/git/refs":
        this.refSha = body.sha;
        return respond(201, { ref: body.ref, object: { sha: body.sha } });
      default:
        return respond(500, { message: `Unexpected request: POST ${path}` });
    }
  }

  updateRef(body) {
    this.refSha = body.sha;
    return respond(200, { ref: DATA_REF, object: { sha: body.sha } });
  }
}

function fakeGitHub(options) {
  const state = new FakeGitHub(options);
  return { fetchImpl: state.fetch.bind(state), requests: state.requests, state };
}

test("parseSnapshot accepts checked and pending snapshots and rejects malformed envelopes", () => {
  assert.equal(parseSnapshot(snapshot).checkedAt, "2026-12-30T06:53:58.558Z");
  assert.deepEqual(parseSnapshot('{"checkedAt":null,"files":{}}'), { checkedAt: null, files: {} });
  assert.throws(() => parseSnapshot("not json"), /not valid JSON/);
  assert.throws(() => parseSnapshot('{"checkedAt":null,"files":{"a":{}}}'), /cannot contain file results/);
  assert.throws(() => parseSnapshot('{"checkedAt":"yesterday","files":{}}'), /invalid checkedAt/);
  assert.throws(() => parseSnapshot('{"files":{}}'), /invalid checkedAt/);
});

test("readSnapshot returns null when neither the custom ref nor a legacy snapshot exists", async () => {
  const { fetchImpl, requests } = fakeGitHub();
  const result = await readSnapshot({ repository, token: "token", apiUrl, fetchImpl });
  assert.equal(result, null);
  assert.equal(requests.length, 2);
  assert.equal(requests[0].path, "/git/ref/github-pages/data");
  assert.equal(requests[0].headers.Authorization, "Bearer token");
  assert.equal(requests[1].path, "/contents/virustotal.json?ref=github-pages");
  assert.ok(requests.every(request => request.method === "GET"));
});

test("readSnapshot restores the snapshot blob from the custom ref without using the legacy branch", async () => {
  const { fetchImpl, requests } = fakeGitHub({ refSha: "old-commit", snapshotContents: snapshot });
  const result = await readSnapshot({ repository, token: "token", apiUrl, fetchImpl });
  assert.deepEqual(result, { commitSha: "old-commit", contents: snapshot });
  assert.ok(requests.every(request => request.method === "GET" && !request.path.includes("refs/heads")));
  assert.ok(requests.every(request => !request.path.includes("/contents/")));
});

test("readSnapshot falls back to the read-only legacy snapshot before the first deployment", async () => {
  const { fetchImpl, requests, state } = fakeGitHub();
  state.legacyContents = snapshot;
  const result = await readSnapshot({ repository, token: "token", apiUrl, fetchImpl });
  assert.deepEqual(result, { commitSha: null, contents: snapshot });
  assert.ok(requests.every(request => request.method === "GET"));
  assert.ok(requests.every(request => !request.path.includes("refs/heads")));
});

test("writeSnapshot stores the snapshot in the custom ref", async () => {
  const { fetchImpl, requests } = fakeGitHub();
  const result = await writeSnapshot({
    repository,
    token: "token",
    contents: snapshot,
    apiUrl,
    fetchImpl,
    now: () => new Date("2026-12-30T12:00:00.000Z")
  });
  assert.equal(result.updated, true);
  const refCreate = requests.find(request => request.method === "POST" && request.path === "/git/refs");
  assert.deepEqual(refCreate.body, { ref: DATA_REF, sha: result.commitSha });
  assert.equal(DATA_REF, "refs/github-pages/data");
  const treeCreate = requests.find(request => request.path === "/git/trees");
  assert.deepEqual(treeCreate.body, { tree: [{ path: "virustotal.json", mode: "100644", type: "blob", sha: "blob-1" }] });
  const commitCreate = requests.find(request => request.path === "/git/commits");
  assert.deepEqual(commitCreate.body.parents, []);
  assert.equal(commitCreate.body.author.date, "2026-12-30T12:00:00.000Z");
  assert.ok(requests.every(request => !JSON.stringify(request.body ?? {}).includes("refs/heads")));
});

test("writeSnapshot fast-forwards an existing custom ref and skips unchanged snapshots", async () => {
  const { fetchImpl, requests, state } = fakeGitHub({ refSha: "old-commit", snapshotContents: '{"checkedAt":null,"files":{}}' });
  const result = await writeSnapshot({ repository, token: "token", contents: snapshot, apiUrl, fetchImpl });
  assert.equal(result.updated, true);
  const update = requests.find(request => request.method === "PATCH");
  assert.equal(update.path, "/git/refs/github-pages/data");
  assert.deepEqual(update.body, { sha: result.commitSha, force: false });
  assert.deepEqual(requests.find(request => request.path === "/git/commits").body.parents, ["old-commit"]);

  requests.length = 0;
  state.seedRef(result.commitSha, snapshot, []);
  const unchanged = await writeSnapshot({ repository, token: "token", contents: snapshot, apiUrl, fetchImpl });
  assert.deepEqual(unchanged, { updated: false, commitSha: result.commitSha });
  assert.ok(requests.every(request => request.method === "GET"));
});

test("writeSnapshot retries a fast-forward conflict against the new head", async () => {
  const { fetchImpl, requests, state } = fakeGitHub({ refSha: "a".repeat(40), snapshotContents: '{"checkedAt":null,"files":{}}' });
  const normalFetch = fetchImpl;
  let patchAttempts = 0;
  const conflictingFetch = async (url, options = {}) => {
    if (options.method === "PATCH" && patchAttempts === 0) {
      patchAttempts += 1;
      const concurrentSha = "b".repeat(40);
      state.commits.set(concurrentSha, { sha: concurrentSha, tree: { sha: "base-tree" } });
      state.refSha = concurrentSha;
      return { ok: false, status: 422, statusText: "Unprocessable Entity", async text() { return '{"message":"not a fast forward"}'; } };
    }
    return normalFetch(url, options);
  };
  const result = await writeSnapshot({ repository, token: "token", contents: snapshot, apiUrl, fetchImpl: conflictingFetch });
  assert.equal(result.updated, true);
  assert.equal(patchAttempts, 1);
  const commits = requests.filter(request => request.method === "POST" && request.path === "/git/commits");
  assert.deepEqual(commits.map(request => request.body.parents), [["a".repeat(40)], ["b".repeat(40)]]);
});

test("writeSnapshot rejects invalid snapshots before contacting GitHub", async () => {
  const { fetchImpl, requests } = fakeGitHub();
  await assert.rejects(
    () => writeSnapshot({ repository, token: "token", contents: "{}", apiUrl, fetchImpl }),
    /files object/
  );
  assert.equal(requests.length, 0);
});

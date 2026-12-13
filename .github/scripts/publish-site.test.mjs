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
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, unlinkSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

import {
  MAX_FILE_CHANGES,
  batches,
  createCommit,
  main,
  parseNameStatus
} from "./publish-site.mjs";

const nul = (fields) => `${fields.join("\0")}\0`;

test("parseNameStatus separates additions, modifications and deletions", () => {
  const output = nul([
    "A",
    "assets/index-abc.js",
    "M",
    "index.html",
    "T",
    "help/index.html",
    "D",
    "assets/index-old.js"
  ]);

  assert.deepEqual(parseNameStatus(output), {
    additions: ["assets/index-abc.js"],
    modifications: ["index.html", "help/index.html"],
    deletions: ["assets/index-old.js"]
  });
});

test("parseNameStatus ignores the empty trailing field and an empty diff", () => {
  assert.deepEqual(parseNameStatus(""), { additions: [], deletions: [], modifications: [] });
  assert.deepEqual(parseNameStatus(nul(["M", "my file.json"])), {
    additions: [],
    modifications: ["my file.json"],
    deletions: []
  });
});

test("batches stays under the file limit and preserves order", () => {
  const additions = Array.from({ length: 120 }, (_, index) => `new-${index}.js`);
  const deletions = Array.from({ length: 7 }, (_, index) => `old-${index}.js`);
  const result = batches({ additions, deletions, modifications: ["index.html"] });

  assert.equal(result.length, 3);
  for (const batch of result) {
    assert.ok(batch.additions.length <= MAX_FILE_CHANGES);
    assert.ok(batch.deletions.length <= MAX_FILE_CHANGES);
  }
  assert.deepEqual(
    result.flatMap((batch) => batch.additions),
    [...additions, "index.html"]
  );
  assert.deepEqual(
    result.flatMap((batch) => batch.deletions),
    deletions
  );
});

test("batches returns one empty batch for unchanged sites", () => {
  assert.deepEqual(batches({ additions: [], deletions: [], modifications: [] }), []);
});

/** Serve GitHub's GraphQL endpoint from memory and record the requests it receives. */
function stubGitHub(responses) {
  const requests = [];
  const server = createServer((request, response) => {
    let body = "";
    request.setEncoding("utf8");
    request.on("data", (chunk) => {
      body += chunk;
    });
    request.on("end", () => {
      const index = Math.min(requests.length, responses.length - 1);
      requests.push({ headers: request.headers, body: JSON.parse(body) });
      response.writeHead(200, { "Content-Type": "application/json" });
      response.end(JSON.stringify(responses[index]));
    });
  });

  return { server, requests };
}

/** Run `callback` against a local GraphQL stub. */
async function withStub(responses, callback) {
  const { server, requests } = stubGitHub(responses);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  const saved = {
    GH_TOKEN: process.env.GH_TOKEN,
    GITHUB_REPOSITORY: process.env.GITHUB_REPOSITORY,
    SOURCE_SHA: process.env.SOURCE_SHA,
    GITHUB_API_URL: process.env.GITHUB_API_URL
  };

  process.env.GH_TOKEN = "app-token";
  process.env.GITHUB_REPOSITORY = "alx-home/msfs2024-vfrnav-efb";
  process.env.SOURCE_SHA = "0123456789abcdef";
  process.env.GITHUB_API_URL = `http://127.0.0.1:${port}`;

  try {
    await callback(requests);
  } finally {
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = value;
      }
    }
    await new Promise((resolve) => server.close(resolve));
  }
}

/** Create a git checkout that mimics the github-pages branch. */
function pagesCheckout() {
  const directory = mkdtempSync(join(tmpdir(), "vfrnav-pages-"));
  const git = (...args) => execFileSync("git", ["-C", directory, ...args], { encoding: "utf8" });

  git("init", "-q");
  git("config", "user.email", "pages@example.com");
  git("config", "user.name", "Pages");
  writeFileSync(join(directory, "index.html"), "old");
  writeFileSync(join(directory, "removed.js"), "gone");
  git("add", "--all");
  git("commit", "-qm", "base");

  return { directory, git };
}

const verified = (oid) => ({
  data: { createCommitOnBranch: { commit: { oid, signature: { isValid: true } } } }
});

test("main publishes every change as a verified App commit", async () => {
  const { directory, git } = pagesCheckout();

  try {
    writeFileSync(join(directory, "index.html"), "new");
    unlinkSync(join(directory, "removed.js"));
    writeFileSync(join(directory, "added.js"), "fresh");

    await withStub([verified("oid-1")], async (requests) => {
      await main([directory]);

      assert.equal(requests.length, 1);
      assert.equal(requests[0].headers.authorization, "Bearer app-token");

      const { input } = requests[0].body.variables;
      assert.deepEqual(input.branch, {
        repositoryNameWithOwner: "alx-home/msfs2024-vfrnav-efb",
        branchName: "github-pages"
      });
      assert.equal(input.expectedHeadOid, git("rev-parse", "HEAD").trim());
      assert.deepEqual(input.message, {
        headline: "Publish help site",
        body: "Built from alx-home/msfs2024-vfrnav-efb@0123456789abcdef."
      });
      assert.deepEqual(input.fileChanges.deletions, [{ path: "removed.js" }]);
      assert.deepEqual(
        input.fileChanges.additions.map((addition) => addition.path).sort(),
        ["added.js", "index.html"]
      );
      const index = input.fileChanges.additions.find((addition) => addition.path === "index.html");
      assert.equal(Buffer.from(index.contents, "base64").toString(), "new");

      // The stub commit landed on the branch: a second run has nothing left to publish.
      git("add", "--all");
      git("commit", "-qm", "published");
      await main([directory]);
      assert.equal(requests.length, 1, "an unchanged site must not commit again");
    });
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("main chains batches from the commit GitHub returns", async () => {
  const { directory } = pagesCheckout();

  try {
    for (let index = 0; index < MAX_FILE_CHANGES + 2; index += 1) {
      writeFileSync(join(directory, `page-${index}.js`), String(index));
    }

    await withStub([verified("oid-1"), verified("oid-2")], async (requests) => {
      await main([directory]);

      assert.equal(requests.length, 2);
      assert.equal(requests[1].body.variables.input.expectedHeadOid, "oid-1");
    });
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("createCommit rejects unsigned and failed commits", async () => {
  await withStub(
    [
      { data: { createCommitOnBranch: { commit: { oid: "oid", signature: { isValid: false } } } } },
      { errors: [{ message: "branch was updated" }] }
    ],
    async (requests) => {
      await assert.rejects(
        () => createCommit({ token: "token", input: {} }),
        /verified commit signature/
      );
      await assert.rejects(
        () => createCommit({ token: "token", input: {} }),
        /branch was updated/
      );
      assert.equal(requests.length, 2);
    }
  );
});

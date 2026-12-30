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

import { COMMENT_MARKER, renderComment } from "./sonar-pr-comment.mjs";

test("renders a collapsed outer list with one collapsed section per file", () => {
   const body = renderComment({
      conclusion: "failure",
      annotations: [
         { path: "src/b.ts", start_line: 12, annotation_level: "failure", message: "Refactor `complex()` *now*" },
         { path: "src/a.ts", start_line: 3, annotation_level: "notice", message: "Use .includes() instead of .some()" },
         { path: "src/b.ts", start_line: 9, annotation_level: "warning", message: "Unexpected continue" }
      ]
   });

   assert.ok(body.startsWith(`${COMMENT_MARKER}\n`));
   assert.match(body, /## SonarQube PR analysis — Quality Gate failed/);
   assert.match(body, /\*\*3 new issues:\*\* ❌ 1 error · ⚠️ 1 warning · ℹ️ 1 notice\./);
   assert.ok(body.includes("<summary>Show 3 issues in 2 files</summary>"));

   const firstFile = body.indexOf("<summary><code>src/a.ts</code> — 1 issue: ℹ️ 1 notice.</summary>");
   const secondFile = body.indexOf("<summary><code>src/b.ts</code> — 2 issues: ❌ 1 error · ⚠️ 1 warning.</summary>");
   assert.ok(firstFile > 0);
   assert.ok(secondFile > firstFile);
   assert.ok(body.includes("- ℹ️ **Notice** · `L3` — Use .includes() instead of .some()"));
   assert.ok(body.includes("- ❌ **Error** · `L12` — Refactor \\`complex()\\` \\*now\\*"));
   assert.ok(body.includes("- ⚠️ **Warning** · `L9` — Unexpected continue"));
   assert.equal(body.match(/<details>/g)?.length, 3);
   assert.equal(body.match(/<\/details>/g)?.length, 3);
   assert.doesNotMatch(body, /<details\s+open/i);
   assert.doesNotMatch(body, /https?:\/\/|sonarqube\./i);
});

test("escapes file paths in HTML summaries", () => {
   const body = renderComment({
      conclusion: "failure",
      annotations: [
         { path: "src/<script>&`file`.ts", start_line: 1, annotation_level: "warning", message: "Finding" }
      ]
   });

   assert.ok(body.includes("<summary><code>src/&lt;script&gt;&amp;`file`.ts</code> — 1 issue: ⚠️ 1 warning.</summary>"));
   assert.doesNotMatch(body, /<script>/);
});

test("renders a passing comment when there are no annotations", () => {
   const body = renderComment({ conclusion: "success", annotations: [] });
   assert.match(body, /Quality Gate passed/);
   assert.match(body, /No new SonarQube issues were reported for this pull request\./);
   assert.match(body, /\*\*0 new issues:\*\*/);
   assert.doesNotMatch(body, /<details>/);
});

test("keeps only complete file sections when the comment is truncated", () => {
   const annotations = Array.from({ length: 100 }, (_, index) => ({
      path: `src/file-${String(index).padStart(3, "0")}.ts`,
      start_line: index + 1,
      annotation_level: "notice",
      message: `Finding number ${index}`
   }));

   const body = renderComment({ annotations, conclusion: "failure", maxLength: 900 });

   assert.ok(body.length <= 900, `comment length ${body.length} exceeded limit`);
   assert.match(body, /<summary>Show 100 issues in 100 files<\/summary>/);
   const footer = body.match(/_Showing the first (\d+) of 100 issues; (\d+) more are available as annotations/);
   assert.ok(footer, "truncated footer is present");
   const shown = Number(footer[1]);
   const omitted = Number(footer[2]);
   assert.ok(shown > 0 && shown < 100);
   assert.equal(shown + omitted, 100);
   assert.equal(body.match(/<details>/g)?.length, shown + 1);
   assert.equal(body.match(/<\/details>/g)?.length, shown + 1);
   assert.match(body, /_\n\n<\/details>\n$/);
   assert.ok(body.indexOf("_Showing the first") > body.indexOf("<details>\n<summary><code>src/file-000.ts</code>"));
   assert.doesNotMatch(body, /https?:\/\/|sonarqube\./i);
});

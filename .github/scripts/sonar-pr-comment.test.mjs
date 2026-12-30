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

test("renders annotations grouped by file with severity and line, without a SonarQube URL", () => {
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
   assert.match(body, /\*\*3 new issues:\*\* 1 errors, 1 warnings, 1 notices\./);
   assert.ok(body.includes("### `src/a.ts`\n- **Notice** L3 — Use .includes() instead of .some()"));
   assert.ok(body.includes("### `src/b.ts`\n- **Error** L12 — Refactor \\`complex()\\` \\*now\\*"));
   assert.ok(body.includes("- **Warning** L9 — Unexpected continue"));
   assert.ok(body.indexOf("### `src/a.ts`") < body.indexOf("### `src/b.ts`"));
   assert.doesNotMatch(body, /https?:\/\/|sonarqube\./i);
});

test("renders a passing comment when there are no annotations", () => {
   const body = renderComment({ conclusion: "success", annotations: [] });
   assert.match(body, /Quality Gate passed/);
   assert.match(body, /No new SonarQube issues were reported for this pull request\./);
   assert.match(body, /0 new issues/);
});

test("truncates very long issue lists within the requested limit", () => {
   const annotations = Array.from({ length: 100 }, (_, index) => ({
      path: `src/file-${String(index).padStart(3, "0")}.ts`,
      start_line: index + 1,
      annotation_level: "notice",
      message: `Finding number ${index}`
   }));

   const body = renderComment({ annotations, conclusion: "failure", maxLength: 900 });

   assert.ok(body.length <= 900, `comment length ${body.length} exceeded limit`);
   assert.match(body, /Showing the first \d+ of 100 issues; \d+ more are available as annotations/);
   assert.ok(!body.trimEnd().endsWith("### `src/file-000.ts`"));
   assert.doesNotMatch(body, /https?:\/\/|sonarqube\./i);
});

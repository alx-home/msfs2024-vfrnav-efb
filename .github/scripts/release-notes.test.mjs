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
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { test } from "node:test";

import {
  buildReleaseBody,
  findRelease,
  generate,
  parseBrief,
  parseNotes,
  renderDetails
} from "./release-notes.mjs";

const notes = [
  "### Installer/Server (new) ###",
  "***🔧 Improvements / Améliorations:***",
  "     - Added a donation page.",
  "       Ajout d'une page de dons.",
  "     - Added support for multiple languages. (#5)",
  "       Ajout de la prise en charge de plusieurs langues. (#5)",
  "",
  "***🐞 Fixes / Corrections:***",
  "     - Fixed a server crash.",
  "       Correction d'un plantage.",
  "",
  "### EFB ###",
  "***🔧 Improvements / Améliorations:***",
  "     - Performance improvements.",
  "       Améliorations des performances."
];

const brief = `# Flexible Asobo EFB and smarter map tracking

English brief.

<hr>

Résumé français.
`;

test("parseNotes groups areas, sections and bilingual items", () => {
  const areas = parseNotes(notes);

  assert.equal(areas.length, 2);
  assert.equal(areas[0].title, "Installer/Server (new)");
  assert.equal(areas[0].sections.length, 2);
  assert.deepEqual(areas[0].sections[0].items[1], {
    en: "Added support for multiple languages. (#5)",
    fr: "Ajout de la prise en charge de plusieurs langues. (#5)"
  });
  assert.deepEqual(areas[1].sections[0].items[0], {
    en: "Performance improvements.",
    fr: "Améliorations des performances."
  });
});

test("renderDetails matches the published markdown layout", () => {
  assert.equal(
    renderDetails(parseNotes(notes)),
    [
      "### Installer/Server (new)",
      "",
      "**🔧 Improvements / Améliorations:**",
      "",
      "- Added a donation page.\\",
      "  Ajout d'une page de dons.",
      "- Added support for multiple languages. (#5)\\",
      "  Ajout de la prise en charge de plusieurs langues. (#5)",
      "",
      "**🐞 Fixes / Corrections:**",
      "",
      "- Fixed a server crash.\\",
      "  Correction d'un plantage.",
      "",
      "### EFB",
      "",
      "**🔧 Improvements / Améliorations:**",
      "",
      "- Performance improvements.\\",
      "  Améliorations des performances."
    ].join("\n")
  );
});

test("parseBrief splits the title from the bilingual brief", () => {
  assert.deepEqual(parseBrief(brief), {
    title: "Flexible Asobo EFB and smarter map tracking",
    brief: "English brief.\n\n<hr>\n\nRésumé français."
  });
  assert.throws(() => parseBrief("no heading"), /level-1 heading/);
});

test("buildReleaseBody renders title, brief and details", () => {
  const { heading, body } = buildReleaseBody({
    version: "1.5.0",
    title: "Flexible Asobo EFB and smarter map tracking",
    brief: "English brief.\n\n<hr>\n\nRésumé français.",
    details: "### EFB\n\n- One\\\n  Un"
  });

  assert.equal(heading, "VFRNav 1.5.0 — Flexible Asobo EFB and smarter map tracking");
  assert.equal(
    body,
    [
      "# VFRNav 1.5.0 — Flexible Asobo EFB and smarter map tracking",
      "",
      "## Brief",
      "",
      "English brief.",
      "",
      "<hr>",
      "",
      "Résumé français.",
      "",
      "## Detailed changes",
      "",
      "### EFB",
      "",
      "- One\\",
      "  Un",
      ""
    ].join("\n")
  );
});

test("findRelease matches tags with or without a v prefix and rejects unknown versions", () => {
  const entries = [{ version: "1.4.0", notes: [] }, { version: "1.5.0", notes }];

  assert.equal(findRelease(entries, "1.5.0").version, "1.5.0");
  assert.equal(findRelease(entries, "v1.5.0").version, "1.5.0");
  assert.throws(() => findRelease(entries, "9.9.9"), /No release_notes entry/);
});

test("generate produces the full body from repository-shaped inputs", () => {
  const { body } = generate({
    releaseNotes: { release_notes: [{ version: "1.5.0", notes }] },
    brief,
    version: "1.5.0"
  });

  assert.match(body, /^# VFRNav 1\.5\.0 — Flexible Asobo EFB and smarter map tracking\n/);
  assert.match(body, /\n## Brief\n\nEnglish brief\./);
  assert.match(body, /\n## Detailed changes\n\n### Installer\/Server \(new\)\n/);
  assert.match(body, /- Added a donation page\.\\\n {2}Ajout d'une page de dons\./);
});

test("command line writes the body and prints the title", () => {
  const directory = mkdtempSync(join(tmpdir(), "release-notes-"));
  const notesPath = join(directory, "release_notes.json");
  const briefPath = join(directory, "brief.md");
  const outputPath = join(directory, "body.md");

  writeFileSync(notesPath, JSON.stringify({ release_notes: [{ version: "1.5.0", notes }] }));
  writeFileSync(briefPath, brief);

  const title = execFileSync(
    process.execPath,
    [join(import.meta.dirname, "release-notes.mjs"), notesPath, briefPath, outputPath, "1.5.0"],
    { encoding: "utf8" }
  );

  assert.equal(title, "VFRNav 1.5.0 — Flexible Asobo EFB and smarter map tracking");
  assert.equal(readFileSync(outputPath, "utf8").split("\n")[0], `# ${title}`);
});

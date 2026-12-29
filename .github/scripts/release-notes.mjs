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
 * Build the GitHub release body from the newest release_notes.json entry and brief.md.
 *
 * Usage: node release-notes.mjs <release-notes.json> <brief.md> <output.md> <version>
 *
 * The generated body contains the title, the brief, and the detailed changes. GitHub appends
 * the "What's Changed" and "Full Changelog" sections when the release is created with
 * `generate_release_notes`, so they are not produced here.
 */

import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

/*
 * Parsing patterns.
 *
 * The lines of a release entry are short, but they come from a file a pull request can edit, so
 * each pattern is written so the engine cannot backtrack between two quantifiers: runs are
 * matched with a negated class and a repetition is never followed by something it can also
 * consume. The area and section delimiters are therefore found with `[^\n]*` closed by a single
 * non-space character, rather than with a lazy `.+?` followed by `\s*`.
 */
const AREA = /^###[ \t]+(?<area>[^\n]*[^ \t\n])[ \t]*###$/;
// The status line of an entry has no space after its delimiter (`***🐞 Fixes:***`), while an area
// does (`### ALL ###`): the section delimiter therefore accepts none.
const SECTION = /^\*\*\*[ \t]*(?<section>[^\n]*[^ \t\n])[ \t]*\*\*\*$/;
const ENGLISH = /^[ \t]*-[ \t]+(?<text>[^ \t\n][^\n]*)$/;
const FRENCH = /^ {2,}(?<text>[^-\s][^\n]*)$/;

function addSection(area, title) {
  if (!area) {
    throw new Error(`Section "${title}" has no enclosing area.`);
  }
  const section = { title, items: [] };
  area.sections.push(section);
  return section;
}

function addNote(section, text, notes, index) {
  if (!section) {
    throw new Error(`Note "${text}" has no enclosing section.`);
  }
  const item = { en: text, fr: null };
  const frenchMatch = FRENCH.exec(notes[index + 1]?.trimEnd() ?? "");
  if (frenchMatch) {
    item.fr = frenchMatch.groups.text.trim();
  }
  section.items.push(item);
  return Boolean(frenchMatch);
}

/** Convert the flat note lines of a release entry into areas and sections. */
export function parseNotes(notes) {
  const areas = [];
  let area;
  let section;

  for (let index = 0; index < notes.length; index += 1) {
    const line = (notes[index] ?? "").trimEnd();
    const trimmed = line.trim();
    if (trimmed) {
      const areaMatch = AREA.exec(trimmed);
      const sectionMatch = SECTION.exec(trimmed);
      const englishMatch = ENGLISH.exec(line);
      if (areaMatch) {
        area = { title: areaMatch.groups.area.trim(), sections: [] };
        areas.push(area);
        section = null;
      } else if (sectionMatch) {
        section = addSection(area, sectionMatch.groups.section.trim());
      } else if (englishMatch && addNote(section, englishMatch.groups.text.trim(), notes, index)) {
        index += 1;
      }
    }
  }

  return areas;
}

/** Render parsed notes as the "Detailed changes" markdown body. */
function renderItems(items) {
  const lines = [];
  for (const item of items) {
    let entry = `- ${item.en}`;
    if (item.fr) { entry += "\\"; }
    lines.push(entry);
    if (item.fr) {
      lines.push(`  ${item.fr}`);
    }
  }
  return lines;
}

export function renderDetails(areas) {
  const blocks = [];
  for (const area of areas) {
    const lines = [`### ${area.title}`];
    for (const section of area.sections) {
      lines.push("", `**${section.title}**`, "", ...renderItems(section.items));
    }
    blocks.push(lines.join("\n"));
  }
  return blocks.join("\n\n");
}

/** Split brief.md into its title and the brief text. */
export function parseBrief(content) {
  const lines = content.replaceAll("\r\n", "\n").split("\n");
  const titleIndex = lines.findIndex(line => line.trim());
  if (titleIndex === -1 || !lines[titleIndex].startsWith("# ")) {
    throw new Error("brief.md must start with a level-1 heading holding the release title.");
  }

  return {
    title: lines[titleIndex].slice(2).trim(),
    brief: lines
      .slice(titleIndex + 1)
      .join("\n")
      .trim()
  };
}

/** Assemble the complete release body. */
export function buildReleaseBody({ version, title, brief, details }) {
  let heading = `VFRNav ${version}`;
  if (title) {
    heading += ` — ${title}`;
  }
  const sections = [`# ${heading}`];

  if (brief) {
    sections.push("## Brief", brief);
  }
  if (details) {
    sections.push("## Detailed changes", details);
  }

  return { heading, body: `${sections.join("\n\n")}\n` };
}

/** Find the release entry matching a tag, accepting the `v` prefix. */
export function findRelease(entries, version) {
  const wanted = version.replace(/^v/, "");
  const release = entries.find(entry => entry.version === wanted);
  if (!release) {
    const available = entries.map(entry => entry.version).join(", ") || "none";
    throw new Error(`No release_notes entry for version "${version}". Known versions: ${available}.`);
  }
  return release;
}

export function generate({ releaseNotes, brief, version }) {
  const release = findRelease(releaseNotes.release_notes ?? [], version);
  const { title, brief: briefText } = parseBrief(brief);
  const details = renderDetails(parseNotes(release.notes ?? []));

  return buildReleaseBody({ version: release.version, brief: briefText, details, title });
}

function main([notesPath, briefPath, outputPath, version] = []) {
  if (!notesPath || !briefPath || !outputPath || !version) {
    console.error(
      "Usage: node release-notes.mjs <release-notes.json> <brief.md> <output.md> <version>"
    );
    process.exitCode = 1;
    return;
  }

  const releaseNotes = JSON.parse(readFileSync(notesPath, "utf8"));
  const { heading, body } = generate({
    brief: readFileSync(briefPath, "utf8"),
    version,
    releaseNotes
  });

  writeFileSync(outputPath, body, "utf8");
  process.stdout.write(heading);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  main(process.argv.slice(2));
}

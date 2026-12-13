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

import { cpSync, copyFileSync, existsSync, mkdirSync, rmSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/** Standalone VirusTotal updater copied to the published branch, next to its workflow. */
const UPDATER_SCRIPTS = ["update-virustotal.mjs", "virustotal.adapter.mjs"];
/** Portable test harness copied to the published branch for the updater workflow. */
const TEST_FILES = ["CMakeLists.txt", "JsIntegration.cpp"];
/** Report refreshed on the published branch by the scheduled updater. */
const VIRUSTOTAL_REPORT = "virustotal.json";

const appRoot = fileURLToPath(new URL("../", import.meta.url));
const repositoryRoot = resolve(appRoot, "../..");
const buildRoot = resolve(repositoryRoot, "build/github_app/dist");
const siteRoot = resolve(pagesCheckout());

/** Path inside this app. */
const app = (...segments) => resolve(appRoot, ...segments);
/** Path inside the build output. */
const build = (...segments) => resolve(buildRoot, ...segments);
/** Path inside the Pages checkout being published. */
const site = (...segments) => resolve(siteRoot, ...segments);
/** Path inside the add-on repository. */
const repository = (...segments) => resolve(repositoryRoot, ...segments);

publishWebsite();
publishUpdater();

/** @returns {string} Pages checkout passed on the command line. */
function pagesCheckout() {
  const argument = process.argv[2];
  if (!argument) {
    throw new Error("Specify the GitHub Pages checkout: npm run publish -- <pages-repository>");
  }

  return argument;
}

/** Create a directory and every missing parent. */
function ensureDirectory(path) {
  mkdirSync(path, { recursive: true });
}

/** Remove a file or directory tree when it exists. */
function remove(path) {
  rmSync(path, { recursive: true, force: true });
}

/** Copy one file, creating its destination directory. */
function copyFile(source, destination) {
  ensureDirectory(dirname(destination));
  copyFileSync(source, destination);
}

/** Replace a published directory with the freshly built one. */
function replaceDirectory(source, destination) {
  remove(destination);
  cpSync(source, destination, { recursive: true });
}

/** Copy the site itself: the page, its hashed assets and the legacy help redirect. */
function publishWebsite() {
  copyFile(build("index.html"), site("index.html"));
  copyFile(build("releases.json"), site("releases.json"));

  // Hashed filenames change on every build, so the previous asset tree must not survive.
  replaceDirectory(build("assets"), site("assets"));

  // Scheduled reports belong to the published site; a rebuild must not reset them.
  if (!existsSync(site(VIRUSTOTAL_REPORT))) {
    copyFile(build(VIRUSTOTAL_REPORT), site(VIRUSTOTAL_REPORT));
  }

  // The legacy help page keeps its topic hashes and has no assets of its own.
  copyFile(build("help/index.html"), site("help/index.html"));
  remove(site("help/assets"));
}

/** Copy the scheduled VirusTotal updater and its tests to the published branch. */
function publishUpdater() {
  copyFile(
    repository(".github/workflows/virustotal.yml"),
    site(".github/workflows/virustotal.yml")
  );

  for (const script of UPDATER_SCRIPTS) {
    copyFile(app("scripts", script), site(".github/scripts", script));
  }
  // Earlier versions of this script copied their own test; it must not stay behind.
  remove(site(".github/scripts/virustotal.test.mjs"));

  for (const source of TEST_FILES) {
    copyFile(repository("tests", source), site("tests", source));
  }
}

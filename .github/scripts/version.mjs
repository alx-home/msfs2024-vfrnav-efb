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
 * Normalize and validate the CMake version argument, and update the CMake default version.
 *
 * Usage: node version.mjs <tag-or-version>
 *        node version.mjs --cmake-default <cmake-options.cmake> <tag-or-version>
 */

import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const NUMERIC_VERSION_PATTERN = /(?:^|\D)(\d+)\.(\d+)\.(\d+)(?:\.(\d+))?/;
const CMAKE_DEFAULT_VERSION_PATTERN = /(set\s*\(\s*VFRNAV_VERSION\s+")[^"]*("\s+CACHE\s+STRING\b)/;
const UPDATE_CMAKE_DEFAULT_ARGUMENT = "--cmake-default";

/** Normalize a tag or version to the value passed to CMake. */
export function normalizeVersion(value) {
  return String(value).replace(/^v/i, "");
}

/** Validate the version passed to CMake and return its normalized text. */
export function validateVersion(value) {
  const version = normalizeVersion(value);
  if (!NUMERIC_VERSION_PATTERN.test(version)) {
    throw new Error(`Cannot derive a numeric version from "${value}".`);
  }

  return version;
}

/** Render cmake/options.cmake with the VFRNAV_VERSION cache default set to value. */
export function renderCmakeDefaultVersion(content, value) {
  const version = validateVersion(value);
  if (!CMAKE_DEFAULT_VERSION_PATTERN.test(content)) {
    throw new Error("cmake/options.cmake is missing the VFRNAV_VERSION cache default.");
  }

  return content.replace(
    CMAKE_DEFAULT_VERSION_PATTERN,
    (_match, prefix, suffix) => `${prefix}${version}${suffix}`
  );
}

/** Update the VFRNAV_VERSION cache default in place and return the normalized version. */
export function updateCmakeDefaultVersion(path, value) {
  const content = readFileSync(path, "utf8");
  const updated = renderCmakeDefaultVersion(content, value);
  if (updated !== content) {
    writeFileSync(path, updated, "utf8");
  }

  return validateVersion(value);
}

function reportError(error) {
  process.stderr.write(`${error.message}\n`);
  process.exitCode = 1;
}

function updateCmakeDefault(args) {
  const [path, value] = args;
  if (!path || !value) {
    process.stderr.write(
      `Usage: node version.mjs ${UPDATE_CMAKE_DEFAULT_ARGUMENT} <cmake-options.cmake> <tag-or-version>\n`
    );
    process.exitCode = 1;
    return;
  }

  try {
    process.stdout.write(updateCmakeDefaultVersion(path, value));
  } catch (error) {
    reportError(error);
  }
}

function main(args) {
  const [first = ""] = args;
  if (first === UPDATE_CMAKE_DEFAULT_ARGUMENT) {
    updateCmakeDefault(args.slice(1));
    return;
  }

  if (!first) {
    process.stderr.write(
      `Usage: node version.mjs <tag-or-version>\n` +
        `       node version.mjs ${UPDATE_CMAKE_DEFAULT_ARGUMENT} <cmake-options.cmake> <tag-or-version>\n`
    );
    process.exitCode = 1;
    return;
  }

  try {
    process.stdout.write(validateVersion(first));
  } catch (error) {
    reportError(error);
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  main(process.argv.slice(2));
}

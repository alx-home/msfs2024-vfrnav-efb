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
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

import {
  normalizeVersion,
  renderCmakeDefaultVersion,
  validateVersion
} from "./version.mjs";

const cmakeOptions = [
  "set(MSFS_SDK_LOCATION \"C:/MSFS 2024 SDK\" CACHE STRING \"MSFS 2024 SDK Path\")",
  "set(VFRNAV_VERSION \"1.5.0\" CACHE STRING \"Application version (release tag or semantic version)\")"
].join("\r\n");

test("normalizes and validates version arguments for CMake", () => {
  assert.equal(normalizeVersion("v1.5.1"), "1.5.1");
  assert.equal(normalizeVersion("V1.5.1"), "1.5.1");
  assert.equal(validateVersion("alpha-1.5.1"), "alpha-1.5.1");
  assert.equal(validateVersion("1.5.1.2"), "1.5.1.2");
  assert.throws(() => validateVersion("nightly"), /numeric version/);
});

test("renderCmakeDefaultVersion updates only the VFRNAV_VERSION default", () => {
  const rendered = renderCmakeDefaultVersion(cmakeOptions, "v1.5.1");

  assert.equal(
    rendered,
    cmakeOptions.replace(
      'set(VFRNAV_VERSION "1.5.0" CACHE STRING',
      'set(VFRNAV_VERSION "1.5.1" CACHE STRING'
    )
  );
  assert.match(renderCmakeDefaultVersion(cmakeOptions, "alpha-1.5.1"), /"alpha-1\.5\.1"/);
  assert.throws(() => renderCmakeDefaultVersion("no version", "1.5.1"), /VFRNAV_VERSION cache default/);
});

test("command line prints the normalized version and updates cmake options", () => {
  const output = execFileSync(
    process.execPath,
    [join(import.meta.dirname, "version.mjs"), "v1.5.1"],
    { encoding: "utf8" }
  );
  assert.equal(output, "1.5.1");

  const directory = mkdtempSync(join(tmpdir(), "version-"));
  const optionsPath = join(directory, "options.cmake");
  writeFileSync(optionsPath, cmakeOptions, "utf8");
  const updated = execFileSync(
    process.execPath,
    [join(import.meta.dirname, "version.mjs"), "--cmake-default", optionsPath, "alpha-1.5.1"],
    { encoding: "utf8" }
  );
  assert.equal(updated, "alpha-1.5.1");
  assert.equal(
    readFileSync(optionsPath, "utf8"),
    cmakeOptions.replace('"1.5.0"', '"alpha-1.5.1"')
  );

  assert.throws(
    () =>
      execFileSync(
        process.execPath,
        [join(import.meta.dirname, "version.mjs"), "nightly"],
        { encoding: "utf8" }
      ),
    /numeric version/
  );
});

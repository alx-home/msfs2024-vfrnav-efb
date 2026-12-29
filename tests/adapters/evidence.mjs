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


const STACK_TRACE_FRAME_LIMIT = 5;

// Collect values for comparison by the Catch2 process; this module makes no assertions.
import { writeFileSync } from "node:fs";
import { join } from "node:path";
const records = [];
const identities = new WeakMap();
let nextIdentity = 0;
const identity = value => {
  if ((typeof value === "object" && value !== null) || typeof value === "function") {
    if (!identities.has(value)) {
      nextIdentity += 1;
      identities.set(value, nextIdentity);
    }
    return `identity:${identities.get(value)}`;
  }
  return canonical(value);
};
const canonicalValue = value => {
  if (value === undefined) { return ["undefined"]; }
  if (typeof value === "number") {
    if (Number.isNaN(value)) { return ["number", "NaN"]; }
    if (Object.is(value, -0)) { return ["number", "-0"]; }
    return ["number", String(value)];
  }
  if (value === null || typeof value !== "object") { return [typeof value, value]; }
  if (Array.isArray(value)) { return ["array", value.map(canonicalValue)]; }
  return ["object", Object.keys(value).sort((a, b) => a.localeCompare(b)).map(key => [key, canonicalValue(value[key])])];
};
const canonical = value => JSON.stringify(canonicalValue(value));
const text = value => Buffer.from(String(value), "utf8").toString("hex");
const emit = (kind, actual, expected, message = "", flags = "") => {
  const location = new Error("evidence location").stack.split("\n").slice(2, STACK_TRACE_FRAME_LIMIT).join("\n");
  records.push([kind, text(actual), text(expected), text(message || location), text(flags)].join("\t"));
};
export const evidence = {
  ok(value, message) { emit("eq", String(Boolean(value)), "true", message); },
  equal(actual, expected, message) { emit("eq", identity(actual), identity(expected), message); },
  notEqual(actual, expected, message) { emit("ne", identity(actual), identity(expected), message); },
  deepEqual(actual, expected, message) { emit("eq", canonical(actual), canonical(expected), message); },
  match(actual, pattern, message) {
    emit("eq", typeof actual, "string", message);
    emit("match", String(actual), pattern.source, message, pattern.flags);
  },
  throws(action, pattern) {
    let thrown = false;
    let message = "";
    try { action(); } catch (error) { thrown = true; message = String(error); }
    emit("eq", String(thrown), "true");
    if (pattern instanceof RegExp) { emit("match", message, pattern.source, "", pattern.flags); }
  }
};
export function writeEvidence() {
  writeFileSync(join(process.argv[4], "evidence"),
    records.map(record => Buffer.from(record, "utf8").toString("hex")).join("\n") + "\n");
}

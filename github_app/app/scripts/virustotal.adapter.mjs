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

// The Catch2 executable supplies the scenario and checks the observations.
import { collectReports, extractReport } from "./update-virustotal.mjs";

const hash = "a".repeat(64);
const otherHash = "b".repeat(64);
const categories = ["malicious", "suspicious", "harmless", "undetected", "timeout", "confirmed-timeout", "failure", "type-unsupported"];
const report = (id = hash) => ({ data: { id, attributes: {
  last_analysis_date: 1_794_610_000,
  last_analysis_stats: Object.fromEntries(categories.map((category) => [category, 1])),
  last_analysis_results: Object.fromEntries(categories.map((category, index) => [`engine-${index}`, {
    category, engine_name: `Vendor ${index}`, result: category === "malicious" ? "Trojan.Test" : null
  }]))
} } });
const manifest = [{ scans: [{ sha256: hash }, { sha256: otherHash }, { sha256: hash }] }];
const observations = [];
const observe = (value) => observations.push(JSON.stringify(value));
const failure = async (action) => {
  try {
    await action();
    return { name: "", message: "", syntaxError: false };
  } catch (error) {
    return { name: error.name, message: error.message, syntaxError: error instanceof SyntaxError };
  }
};

switch (process.argv[2]) {
  case "extract": {
    const analysis = extractReport(report(), hash);
    observe(analysis.score);
    observe(analysis.vendors);
    observe(analysis.analyzedAt);
    break;
  }
  case "invalid": {
    observe((await failure(() => extractReport(report(otherHash), hash))).message);
    const inconsistent = report();
    inconsistent.data.attributes.last_analysis_stats.malicious = 4;
    observe((await failure(() => extractReport(inconsistent, hash))).message);
    const invalid = report();
    invalid.data.attributes.last_analysis_results["engine-0"].result = {};
    observe((await failure(() => extractReport(invalid, hash))).message);
    break;
  }
  case "collect": {
    const calls = [];
    const pauses = [];
    const snapshot = await collectReports(manifest, "test-key", {
      fetchReport: async (url, options) => {
        calls.push({ url, options });
        return Response.json(report(url.split("/").at(-1)));
      },
      pause: async (milliseconds) => pauses.push(milliseconds),
      now: () => new Date("2026-11-13T23:00:00.000Z")
    });
    observe(calls.length);
    observe(calls[0].url);
    observe(calls[0].options.headers["x-apikey"]);
    observe(pauses);
    observe(snapshot.checkedAt);
    observe(Object.keys(snapshot.files));
    break;
  }
  case "failure": {
    observe((await failure(() => collectReports(manifest, ""))).message);
    let requests = 0;
    observe((await failure(() => collectReports(manifest, "test-key", {
      pause: async () => {},
      fetchReport: async () => ++requests === 1 ? Response.json(report()) : new Response("", { status: 429 })
    }))).message);
    observe(requests);
    observe((await failure(() => collectReports(manifest, "test-key", {
      fetchReport: async () => new Response("not JSON")
    }))).syntaxError);
    break;
  }
  default:
    throw new Error(`Unknown VirusTotal scenario: ${process.argv[2]}`);
}

for (const observation of observations) {
  process.stdout.write(`${Buffer.from(observation, "utf8").toString("hex")}\n`);
}

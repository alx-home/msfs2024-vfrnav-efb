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
const maliciousResult = category => {
  if (category === "malicious") {
    return "Trojan.Test";
  }
  return null;
};
const report = (id = hash) => ({ data: { id, attributes: {
  last_analysis_date: 1_794_610_000,
  last_analysis_stats: Object.fromEntries(categories.map(category => [category, 1])),
  last_analysis_results: Object.fromEntries(categories.map((category, index) => [`engine-${index}`, {
    category, engine_name: `Vendor ${index}`, result: maliciousResult(category)
  }]))
} } });
const manifest = [{ scans: [{ sha256: hash }, { sha256: otherHash }, { sha256: hash }] }];
const observations = [];
const observe = value => observations.push(JSON.stringify(value));
const failure = async action => {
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
    const otherFailure = await failure(() => extractReport(report(otherHash), hash));
    observe(otherFailure.message);
    const inconsistent = report();
    inconsistent.data.attributes.last_analysis_stats.malicious = 4;
    const inconsistentFailure = await failure(() => extractReport(inconsistent, hash));
    observe(inconsistentFailure.message);
    const invalid = report();
    invalid.data.attributes.last_analysis_results["engine-0"].result = {};
    const invalidFailure = await failure(() => extractReport(invalid, hash));
    observe(invalidFailure.message);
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
      pause: async milliseconds => pauses.push(milliseconds),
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
    const emptyKeyFailure = await failure(() => collectReports(manifest, ""));
    observe(emptyKeyFailure.message);
    let requests = 0;
    const rateLimitFailure = await failure(() => collectReports(manifest, "test-key", {
      pause: async () => {},
      fetchReport: async () => {
        requests += 1;
        if (requests === 1) {
      return Response.json(report());
    }
    return new Response("", { status: 429 });
      }
    }));
    observe(rateLimitFailure.message);
    observe(requests);
    const jsonFailure = await failure(() => collectReports(manifest, "test-key", {
      fetchReport: async () => new Response("not JSON")
    }));
    observe(jsonFailure.syntaxError);
    break;
  }
  default:
    throw new Error(`Unknown VirusTotal scenario: ${process.argv[2]}`);
}

for (const observation of observations) {
  process.stdout.write(`${Buffer.from(observation, "utf8").toString("hex")}\n`);
}

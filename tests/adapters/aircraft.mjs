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


const PROCESS_ARGV_MODULE_INDEX = 3;

import { pathToFileURL } from "node:url";
process.env.TSX_DISABLE_CACHE = "1";
const { tsImport } = await import("tsx/esm/api");
const { blocksCareerMode, matchesAircraft, pendingAircraftChanges, selectedCareerRisks } =
  await tsImport(pathToFileURL(process.argv[PROCESS_ARGV_MODULE_INDEX]).href, import.meta.url);

const C172_NAME = "C172sp G1000";
const A320_NAME = "Microsoft A320neo";
const observations = [];
const observe = value => observations.push(JSON.stringify(value));
const aircraft = {
  id: "test", name: "", container: "", presetCount: 1, presetNames: [],
  status: "available", efb: "none", reason: "", warnings: []
};
switch (process.argv[2]) {
  case "career": {
    for (const identity of [
      { name: C172_NAME, container: "" },
      { name: "", container: "Community/asobo_c172sp_g1000" },
      { name: "A320neo", container: "microsoft-aircraft-a320neo" },
      { name: "C172sp", container: "asobo_c172sp" },
      { name: "A320neo", container: "community/other-a320neo" }
    ]) { observe(blocksCareerMode({ ...aircraft, ...identity })); }
    const risks = [
      { ...aircraft, id: "c172", name: C172_NAME },
      { ...aircraft, id: "a320", container: "microsoft-aircraft-a320neo" },
      { ...aircraft, id: "patched", name: C172_NAME, status: "patched" },
      { ...aircraft, id: "installed", name: C172_NAME, installedOnly: true }
    ];
    observe(pendingAircraftChanges(risks, new Set(risks.map(item => item.id))).toPatch.filter(blocksCareerMode).map(item => item.id));
    break;
  }
  case "selected": {
    const base = { ...aircraft, id: "c172", name: C172_NAME, container: "asobo_c172sp_g1000" };
    const fleet = [
      base,
      { ...base, id: "a320", name: A320_NAME, container: "microsoft-a320neo" },
      { ...base, id: "patched", status: "patched" },
      { ...base, id: "installed", installedOnly: true },
      { ...base, id: "unsupported", status: "unsupported" },
      { ...base, id: "other", name: "C172sp", container: "asobo_c172sp" }
    ];
    observe(selectedCareerRisks(fleet, new Set()));
    observe(selectedCareerRisks(fleet, new Set(["c172", "a320", "patched", "installed", "unsupported", "other"])).map(item => item.id));
    observe(selectedCareerRisks(fleet, new Set(["a320"])).map(item => item.id));
    break;
  }
  case "search": {
    const item = { ...aircraft, id: "h500", name: "Oh6a", container: "SimObjects/Airplanes/oh6a",
      presetCount: 3, presetNames: ["500c", "500c_cargo", "oh6a"], status: "patched" };
    for (const search of ["500", "500C", " 500c_cargo ", "OH6A", "SimObjects/Airplanes", "", "Praetor"]) {
      observe(matchesAircraft(item, search));
    }
    observe(matchesAircraft({ ...item, presetNames: [] }, "500"));
    observe(matchesAircraft({ ...item, reason: "Requires Deep scan" }, "deep"));
    break;
  }
  case "unchanged": {
    const base = { ...aircraft, id: "installed", name: "Installed", container: "SimObjects/Airplanes/Installed", status: "patched" };
    for (const installedOnly of [false, true]) {
      const item = { ...base, installedOnly };
      observe(pendingAircraftChanges([item], new Set([item.id])));
      observe(pendingAircraftChanges([item], new Set()));
      observe(item);
    }
    observe(pendingAircraftChanges([], new Set()));
    break;
  }
  case "pending": {
    const base = { ...aircraft, id: "plane", name: "Plane", container: "SimObjects/Airplanes/Plane" };
    for (const status of ["available", "outdated"]) {
      const item = { ...base, status };
      observe(pendingAircraftChanges([item], new Set([item.id])));
      observe(item);
    }
    for (const status of ["unsupported", "foreign", "available"]) {
      observe(pendingAircraftChanges([{ ...base, status }], new Set()));
    }
    for (const status of ["unsupported", "foreign"]) {
      observe(pendingAircraftChanges([{ ...base, status }], new Set([base.id])));
    }
    const installed = { ...base, status: "outdated", installedOnly: true };
    observe(pendingAircraftChanges([installed], new Set([installed.id])));
    observe(pendingAircraftChanges([installed], new Set()));
    observe(installed);
    break;
  }
  default: throw new Error(`Unknown aircraft scenario: ${process.argv[2]}`);
}
for (const value of observations) {
  process.stdout.write(`${Buffer.from(value, "utf8").toString("hex")}\n`);
}

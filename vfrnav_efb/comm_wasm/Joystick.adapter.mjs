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
/* global process, globalThis */
import {
   createJoystickHarness as harness,
   MSFSSDK_STUB,
   scanGroup, joystickGroup, scanEvent, toggleEvent,
   FAILURE_CODE,
   PROCESS_ARGV_BINARY_INDEX,
   AIRCRAFT_INSTANCE_COUNT,
   AIRCRAFT_LOADED_EVENT,
   HEARTBEAT_EVENT,
   AIRCRAFT_A_SCALE,
   INITIAL_Y,
   UPDATED_HEIGHT,
   SYSTEM_STATE_EVENT,
   WASI_EEXIST,
   INVALID_POSE_X,
   UPDATED_PITCH,
   INITIAL_PITCH,
   SCAN_FRAME_ADVANCE,
   AIRCRAFT_B_BANK,
   DEFAULT_RETRY_DELAY_MS,
   UPDATED_BANK,
   INITIAL_BANK,
   AIRCRAFT_A_HEADING,
   DEFAULT_POSE_X,
   UPDATED_Y,
   DEFAULT_POSE_Z,
   UPDATED_ALTITUDE,
   UPDATED_SCALE,
   INITIAL_HEIGHT,
   LAST_BUTTON_INDEX,
   INITIAL_HEADING,
   INITIAL_Z,
   EXPECTED_MAPPING_COUNT,
   FRAME_BEFORE_RECORD,
   FRAME_STEP,
   DEFAULT_FRAME_STEP,
   RETRY_DELAY_MS,
   MAX_RETRY_ATTEMPTS,
   INITIAL_SCALE,
   UPDATED_GROUND,
   MAX_POSITION_COUNT_PLUS_ONE,
   SECOND_SCAN_FRAME_ADVANCE,
   RETRY_TIMEOUT_FRAME,
   SCAN_SETTLE_FRAME,
   INVALID_PARAMETER_VALUE,
   TEST_BINDING,
   BINDING_FILE,
   BACKUP_BINDING_FILE,
   POSE_FILE,
   BACKUP_POSE_FILE,
   SHORTCUT_REPLY,
   DEFAULT_REPLY,
   SAVED_BINDING,
} from "./Joystick.harness.mjs";

import { evidence, writeEvidence } from "../../tests/adapters/evidence.mjs";
const scenario = process.argv[2];
let matched = false;
const cleanup = [];
const after = callback => cleanup.push(callback);

import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL, URL } from "node:url";
import ts from "typescript";

const setGlobal = (name, value) => {
   globalThis[name] = value;
};

const createProjectLoader = async () => {
   const root = process.argv[4] ?? tmpdir();
   mkdirSync(root, { recursive: true });
   const importDir = mkdtempSync(join(root, "vfrnav-import-"));
   const stubPath = join(importDir, "msfssdk-stub.mjs");
   writeFileSync(stubPath, MSFSSDK_STUB);
   const configPath = join(importDir, "tsconfig.json");
   const efbRoot = fileURLToPath(new URL("../EFB/", import.meta.url));
   writeFileSync(configPath, JSON.stringify({
      extends: join(efbRoot, "tsconfig.EFB.json"),
      compilerOptions: {
         paths: {
            "@shared/*": [join(efbRoot, "..", "shared", "*")],
            "@microsoft/msfs-sdk": [stubPath],
            "@alx-home/efb-api": [stubPath]
         }
      }
   }));
   process.env.TSX_DISABLE_CACHE = "1";
   process.env.TSX_TSCONFIG_PATH = configPath;
   const { tsImport } = await import("tsx/esm/api");
   return {
      importFile: file => tsImport(pathToFileURL(file).href, import.meta.url),
      importDir
   };
};

if (scenario === "0") {
   matched = true;
   await (async () => {
      setGlobal("ViewListener", { ViewListener: class { call() { return Promise.resolve(); } } });
      setGlobal("GetStoredData", () => undefined);
      setGlobal("SetStoredData", () => undefined);
      setGlobal("DeleteStoredData", () => undefined);
      setGlobal("SearchStoredData", () => []);
      setGlobal("SimVar", { ["GetSimVarValue"]: () => 0 });
      setGlobal("__MSFS_EMBEDED__", false);
      setGlobal("__SIA_AUTH__", "");
      setGlobal("__SIA_ADDR__", "");
      setGlobal("__SIA_AZBA_ADDR__", "");
      setGlobal("__SIA_AZBA_DATE_ADDR__", "");
      setGlobal("window", { onmessage: null, location: { origin: "" }, ["vfrnav_postMessage"]: async () => { } });
      const { importFile, importDir } = await createProjectLoader();
      after(() => { rmSync(importDir, { recursive: true, force: true }); });
      const loadClass = async name => {
         const loaded = await importFile(fileURLToPath(new URL(`../EFB/src/${name}.tsx`, import.meta.url)));
         return loaded[name];
      };
      const Manager = await loadClass("Manager");
      const RecordManager = await loadClass("RecordManager");
      const calls = [];
      let failure;
      const records = Object.create(RecordManager.prototype);
      records.wasmComm = {
         async callWasm(event, action) {
            calls.push({ event, action });
            if (failure && action !== "get") { throw failure; }
            if (action === "clear") { return ""; }
            else { return TEST_BINDING; }
         }
      };
      const manager = Object.create(Manager.prototype);
      manager.recordManager = records;
      const parsedSource = ts.createSourceFile("MainPage.tsx",
         readFileSync(new URL("../EFB/src/Components/MainPage.tsx", import.meta.url), "utf8"),
         ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
      const declaration = parsedSource.statements.find(node => ts.isClassDeclaration(node)
         && node.name.text === "MainPage");
      const member = declaration.members.find(node => node.name?.getText(parsedSource) === "onTabletJoystickMessage");
      evidence.ok(member?.initializer);
      const replies = [];
      const handlerPath = join(importDir, "handler.mjs");
      const arrowSource = ts.transpileModule(`(${member.initializer.getText(parsedSource)})`, {
         compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext }
      }).outputText;
      writeFileSync(handlerPath,
         `export function createHandler(messageHandler) {\n  return ${arrowSource};\n}\n`);
      const handlerModule = await importFile(handlerPath);
      const handler = handlerModule.createHandler.call(
         { props: { manager } }, { send: message => replies.push(message) }
      );
      const actions = ["get", "capture", "cancel", "clear"];
      const dispatchAction = async ([index, action]) => {
         await handler({ action, requestId: index, binding: "" });
         evidence.equal(calls.at(-1).event, "VFRNAV_TABLET_JOYSTICK");
         evidence.equal(calls.at(-1).action, action);
         evidence.equal(replies.at(-1).requestId, index);
         evidence.equal(replies.at(-1).error, "");
         if (action === "clear") {
            evidence.equal(replies.at(-1).binding, "");
         } else {
            evidence.equal(replies.at(-1).binding, TEST_BINDING);
         }
      };
      await actions.entries().reduce((chain, entry) => chain.then(() => dispatchAction(entry)), Promise.resolve());
      failure = new Error("Capture failed");
      await handler({ action: "capture", requestId: 5, binding: "" });
      evidence.equal(replies.at(-1).error, "Capture failed");
      evidence.equal(replies.at(-1).binding, "Test Joystick - Button 4");
      evidence.equal(calls.at(-1).action, "get");
      const count = replies.length;
      await handler({ action: "response" });
      evidence.equal(replies.length, count);
   })();
}

if (scenario === "1") {
   matched = true;
   (t => {
      const h = harness(t);
      evidence.equal(h.reply(h.send("get")), "data:");
      const keyboard = h.send("Ctrl+Alt+K", "VFRNAV_SET_TABLET_SHORTCUT");
      h.frame();
      evidence.equal(h.reply(keyboard), SHORTCUT_REPLY);
      const id = h.send("capture");
      h.controllers();
      h.frame();
      const mappings = h.calls.filter(call => call.name === "SimConnect_MapInputEventToClientEvent_EX1"
         && call.args[1] === scanGroup);
      evidence.equal(mappings.length, 128);
      evidence.equal(mappings[0].definition, "joystick:7:button:0");
      evidence.equal(mappings[LAST_BUTTON_INDEX].definition, "joystick:7:button:127");
      evidence.ok(mappings.every(call => call.args[HEARTBEAT_EVENT] === 0), "capture must not mask aircraft controls");
      h.event(scanEvent, HEARTBEAT_EVENT);
      evidence.equal(h.reply(id), undefined, "a release without a captured press is ignored");
      h.event(scanEvent, AIRCRAFT_LOADED_EVENT);
      h.event(scanEvent, HEARTBEAT_EVENT);
      evidence.equal(h.reply(id), undefined, "mapping must be acknowledged before success");
      h.frame();
      evidence.equal(h.reply(id), DEFAULT_REPLY);
      const firstMapping = h.calls.findIndex(call => call.args[1] === joystickGroup
         && call.name === "SimConnect_MapInputEventToClientEvent_EX1");
      evidence.ok(firstMapping >= 0);
      evidence.ok(!h.calls.slice(0, firstMapping).some(call => call.args[1] === joystickGroup
         && call.name === "SimConnect_ClearInputGroup"), "never clear an uncreated joystick group");
      evidence.equal(readFileSync(join(h.folder, BINDING_FILE), "utf8"), SAVED_BINDING);
      evidence.equal(h.reply(h.send("", "VFRNAV_GET_TABLET_SHORTCUT")), SHORTCUT_REPLY);
      const before = h.variables.length;
      h.event(toggleEvent);
      evidence.equal(h.variables.length, before + 1);
      evidence.ok(h.calls.some(call => call.name === "SimConnect_ClearInputGroup" && call.args[1] === scanGroup));
      const clear = h.send("clear");
      h.frame();
      evidence.equal(h.reply(clear), "data:");
      evidence.equal(readFileSync(join(h.folder, BINDING_FILE), "utf8"), "");
      evidence.equal(h.reply(h.send("", "VFRNAV_GET_TABLET_SHORTCUT")), SHORTCUT_REPLY);
   })({ after });
}

if (scenario === "2") {
   matched = true;
   (t => {
      const h = harness(t);
      const capture = h.send("capture");
      h.controllers();
      h.frame();
      evidence.equal(h.reply(h.send("cancel")), "data:");
      evidence.match(h.reply(capture), /^error:.*cancelled/);
      h.event(scanEvent, 0);
      h.event(scanEvent, 1);
      h.frame();
      evidence.equal(h.reply(h.send("get")), "data:");
      const timeout = h.send("capture");
      h.controllers();
      h.frame(SCAN_SETTLE_FRAME);
      evidence.match(h.reply(timeout), /^error:No button captured/);
      evidence.equal(readFileSync(join(h.folder, BINDING_FILE), "utf8"), "");
   })({ after });
}

if (scenario === "3") {
   matched = true;
   (t => {
      const h = harness(t, SAVED_BINDING);
      h.controllers([{ id: 42, name: "Test Joystick", product: 123, composite: 1 }]);
      evidence.ok(h.calls.some(call => call.args[1] === joystickGroup && call.definition === "joystick:42:button:3"));
      const capture = h.send("capture");
      h.controllers();
      h.frame();
      h.event(scanEvent, 0);
      h.event(scanEvent, 1);
      const mapping = h.calls.findLast(call => call.args[1] === joystickGroup
         && call.name === "SimConnect_MapInputEventToClientEvent_EX1");
      h.exception(mapping.packet);
      evidence.match(h.reply(capture), /^error:.*joystick packet/);
      h.frame();
      evidence.equal(h.reply(h.send("get")), DEFAULT_REPLY);
      evidence.equal(readFileSync(join(h.folder, BINDING_FILE), "utf8"), SAVED_BINDING);
   })({ after });
}

if (scenario === "4") {
   matched = true;
   (t => {
      const h = harness(t);
      const first = h.send("capture");
      const enumeration = h.calls.findLast(call => call.name === "SimConnect_EnumerateControllers");
      h.exception(enumeration.packet);
      evidence.match(h.reply(first), /^error:/);
      const empty = h.send("capture");
      h.controllers([]);
      evidence.match(h.reply(empty), /^error:No joystick/);
      const duplicate = h.send("capture");
      h.controllers([
         { id: 1, name: "Same", product: 123, composite: 1 },
         { id: 2, name: "Same", product: 123, composite: 1 }
      ]);
      h.frame();
      h.event(scanEvent, 0);
      h.event(scanEvent, 1);
      evidence.match(h.reply(duplicate), /^error:Identical controllers/);
      const stalled = h.send("capture");
      h.frame(SECOND_SCAN_FRAME_ADVANCE);
      evidence.match(h.reply(stalled), /^error:Timed out enumerating/);
   })({ after });
}

if (scenario === "5") {
   matched = true;
   (t => {
      const h = harness(t);
      const capture = h.send("capture");
      h.controllers();
      h.frame();
      h.event(scanEvent, 0);
      h.event(scanEvent, 1);
      evidence.equal(h.reply(h.send("cancel")), "data:");
      evidence.match(h.reply(capture), /^error:.*cancelled/);
      h.frame();
      evidence.equal(h.reply(h.send("get")), "data:");
   })({ after });
}

if (scenario === "6") {
   matched = true;
   (t => {
      const h = harness(t, SAVED_BINDING);
      h.controllers();
      const capture = h.send("capture");
      h.controllers();
      h.frame();
      h.event(scanEvent, 0);
      h.event(scanEvent, 1);
      h.failSave();
      h.frame();
      evidence.match(h.reply(capture), /^error:Unable to save/);
      evidence.equal(h.reply(h.send("get")), DEFAULT_REPLY);
      evidence.equal(readFileSync(join(h.folder, BINDING_FILE), "utf8"), SAVED_BINDING);
   })({ after });
}

if (scenario === "7") {
   matched = true;
   (t => {
      const h = harness(t);
      const capture = h.send("capture");
      h.controllers([{ id: 2, name: "Stick", product: 1, composite: 1 }], 0, 2);
      evidence.equal(h.calls.filter(call => call.args[1] === scanGroup).length, 0);
      h.controllers([{ id: 9, name: "Throttle", product: 2, composite: 1 }], 1, 2);
      h.frame();
      h.event(scanEvent, 128 * 2);
      h.event(scanEvent, 128 * 2 + 1);
      h.frame();
      evidence.equal(h.reply(capture), "data:Throttle - Button 1");
      for (const group of [scanGroup, scanGroup + 1]) {
         evidence.ok(h.calls.some(call => call.name === "SimConnect_ClearInputGroup" && call.args[1] === group));
         evidence.ok(h.calls.some(call => call.name === "SimConnect_SetInputGroupState"
            && call.args[1] === group && call.args[2] === 0));
      }
   })({ after });
}

if (scenario === "8") {
   matched = true;
   (t => {
      const h = harness(t, "123 1 3\nMissing Joystick\n");
      h.controllers([]);
      const clear = h.send("clear");
      h.failSave();
      h.frame();
      evidence.match(h.reply(clear), /^error:/);
      evidence.ok(!h.calls.some(call => call.args[1] === joystickGroup && call.definition));
      evidence.equal(h.reply(h.send("get")), "data:Missing Joystick - Button 4");
   })({ after });
}

if (scenario === "9") {
   matched = true;
   (t => {
      const h = harness(t);
      const capture = h.send("capture");
      h.controllers([
         { id: 1, name: "Mouse", product: 1, composite: 0 },
         { id: 0, name: "Keyboard", product: 2, composite: 0 },
         { id: 6, name: "Rotor", product: 3, composite: 0 }
      ]);
      const mappings = h.calls.filter(call => call.name === "SimConnect_MapInputEventToClientEvent_EX1"
         && call.args[1] >= scanGroup);
      evidence.equal(mappings.length, EXPECTED_MAPPING_COUNT);
      evidence.ok(!h.calls.some(call => call.name === "SimConnect_SetInputGroupState"
         && call.args[1] >= scanGroup), "wait for mapping exceptions before enabling capture");
      for (const mapping of mappings) {
         const [, device, button] = /joystick:(\d+):button:(\d+)/.exec(mapping.definition);
         if (device !== "6" || Number(button) >= 64) {
            h.exception(mapping.packet, 1, INVALID_PARAMETER_VALUE);
         }
      }
      evidence.equal(h.reply(capture), undefined);
      h.frame();
      const enabled = h.calls.filter(call => call.name === "SimConnect_SetInputGroupState"
         && call.args[1] >= scanGroup && call.args[2] === 1);
      evidence.deepEqual(enabled.map(call => call.args[1]), [scanGroup + 2]);
      h.event(scanEvent, 0);
      h.event(scanEvent, 1);
      evidence.equal(h.reply(capture), undefined, "rejected definitions must never capture");
      h.event(scanEvent, 256 * 2);
      h.event(scanEvent, 256 * 2 + 1);
      h.frame();
      evidence.equal(h.reply(capture), "data:Rotor - Button 1");
      evidence.ok(h.calls.some(call => call.args[1] === joystickGroup
         && call.definition === "joystick:6:button:0"));
      for (const group of [scanGroup, scanGroup + 1]) {
         evidence.ok(!h.calls.some(call => call.args[1] === group
            && ["SimConnect_ClearInputGroup", "SimConnect_SetInputGroupState"].includes(call.name)),
            "do not operate on groups that were never created");
      }
   })({ after });
}

if (scenario === "10") {
   matched = true;
   (t => {
      const h = harness(t);
      const capture = h.send("capture");
      h.controllers([{ id: 0, name: "Keyboard", product: 1, composite: 0 }]);
      for (const mapping of h.calls.filter(call =>
         call.name === "SimConnect_MapInputEventToClientEvent_EX1" && call.args[1] === scanGroup)) {
         h.exception(mapping.packet, 1, INVALID_PARAMETER_VALUE);
      }
      h.frame();
      evidence.match(h.reply(capture), /^error:SimConnect found no usable joystick buttons/);
      evidence.ok(!h.calls.some(call => call.name === "SimConnect_SetInputGroupState"
         && call.args[1] === scanGroup));
   })({ after });
}

if (scenario === "11") {
   matched = true;
   (t => {
      const h = harness(t);
      const capture = h.send("capture");
      h.controllers();
      h.frame();
      const enable = h.calls.findLast(call => call.name === "SimConnect_SetInputGroupState"
         && call.args[1] === scanGroup);
      h.exception(enable.packet, 1, INVALID_PARAMETER_VALUE);
      evidence.match(h.reply(capture), /^error:SimConnect exception/);
   })({ after });
}

if (scenario === "12") {
   matched = true;
   (t => {
      const h = harness(t);
      for (const button of [0, PROCESS_ARGV_BINARY_INDEX]) {
         const capture = h.send("capture");
         h.controllers();
         h.frame();
         h.event(scanEvent, button * 2);
         h.event(scanEvent, button * 2 + 1);
         h.frame();
         evidence.equal(h.reply(capture), `data:Test Joystick - Button ${button + 1}`);
      }
      const clear = h.send("clear");
      h.frame();
      evidence.equal(h.reply(clear), "data:");
      const recapture = h.send("capture");
      h.controllers();
      h.frame();
      h.event(scanEvent, 2);
      h.event(scanEvent, PROCESS_ARGV_BINARY_INDEX);
      h.frame();
      evidence.equal(h.reply(recapture), "data:Test Joystick - Button 2");
   })({ after });
}

if (scenario === "13") {
   matched = true;
   (t => {
      const h = harness(t, SAVED_BINDING);
      h.controllers();
      const clear = h.send("clear");
      h.frame();
      evidence.equal(h.reply(clear), "data:");
      for (let attempt = 0; attempt < 2; ++attempt) {
         const capture = h.send("capture");
         h.controllers();
         h.frame();
         evidence.equal(h.reply(h.send("cancel")), "data:");
         h.frame();
         evidence.match(h.reply(capture), /^error:Joystick capture cancelled/);
      }
      evidence.equal(h.calls.filter(call => call.name === "SimConnect_ClearInputGroup"
         && call.args[1] === joystickGroup).length, 1);
   })({ after });
}

if (scenario === "14") {
   matched = true;
   (t => {
      const previous = SAVED_BINDING;
      const h = harness(t, previous);
      h.controllers();
      const capture = h.send("capture");
      h.controllers();
      h.frame();
      h.event(scanEvent, 0);
      h.event(scanEvent, 1);
      h.failCommit();
      h.frame();
      evidence.match(h.reply(capture), /^error:Unable to save.*commit new settings \(errno \d+\)/);
      evidence.equal(readFileSync(join(h.folder, BINDING_FILE), "utf8"), previous);
      evidence.equal(h.reply(h.send("get")), DEFAULT_REPLY);
      evidence.ok(h.renameCalls.some(call => call.from.endsWith(".bak")));
      evidence.ok(!existsSync(join(h.folder, "tablet-joystick.txt.tmp")));
   })({ after });
}

if (scenario === "15") {
   matched = true;
   (t => {
      const previous = SAVED_BINDING;
      const h = harness(t, previous);
      h.controllers();
      const capture = h.send("capture");
      h.controllers();
      h.frame();
      h.event(scanEvent, 0);
      h.event(scanEvent, 1);
      h.failWrite();
      h.frame();
      evidence.match(h.reply(capture), /^error:Unable to save.*write temporary settings/);
      evidence.equal(readFileSync(join(h.folder, BINDING_FILE), "utf8"), previous);
      evidence.equal(h.renameCalls.length, 0);
   })({ after });
}

if (scenario === "16") {
   matched = true;
   (t => {
      const h = harness(t, null, { backup: SAVED_BINDING });
      evidence.equal(h.reply(h.send("get")), DEFAULT_REPLY);
      h.controllers();
      const clear = h.send("clear");
      h.frame();
      evidence.equal(h.reply(clear), "data:");
      evidence.equal(readFileSync(join(h.folder, BINDING_FILE), "utf8"), "");
      evidence.ok(!existsSync(join(h.folder, BACKUP_BINDING_FILE)));
   })({ after });
}

if (scenario === "17") {
   matched = true;
   (t => {
      const previous = SAVED_BINDING;
      const h = harness(t, previous);
      h.controllers();
      const clear = h.send("clear");
      h.failCommit();
      h.failRestore();
      h.frame();
      evidence.match(h.reply(clear), /commit new settings.*unable to restore previous settings/);
      evidence.equal(readFileSync(join(h.folder, BACKUP_BINDING_FILE), "utf8"), previous);
      evidence.ok(!existsSync(join(h.folder, BINDING_FILE)));
   })({ after });
}

const poseFields = ["X", "Y", "Z", "PITCH", "BANK", "HEADING", "WIDTH", "HEIGHT"];
const defaultPose = [0, DEFAULT_POSE_X, DEFAULT_POSE_Z, 0, 0, 0, 1, 1];
const aircraftA = String.raw`SimObjects\Airplanes\Test\presets\Vendor\A\config\aircraft.cfg`;
const aircraftB = aircraftA.replace("\\A\\", "\\B\\");
const poseFile = (path, values) => `VFRNAV_TABLET_POSES 1\n${JSON.stringify(path.toLowerCase())} ${values.join(" ")}\n`;
const readPose = h => poseFields.map(field => h.getLvar(`VFRNAV_EFB_${field}`));
const setPose = (h, pose) => {
   for (const [index, field] of poseFields.entries()) {
      h.setLvar(`VFRNAV_EFB_${field}`, pose[index]);
   }
};
function loadAircraft(h, path = aircraftA, instance = 1) {
   h.setLvar("VFRNAV_EFB_INSTANCE", instance);
   h.setLvar("VFRNAV_EFB_READY", 1);
   h.frame(0);
   h.aircraft(path);
   h.frame(0);
}

if (scenario === "18") {
   matched = true;
   (t => {
      const initial = [INITIAL_SCALE, INITIAL_Y, -INITIAL_Z, INITIAL_PITCH, -INITIAL_BANK, INITIAL_HEADING, INITIAL_HEIGHT, INITIAL_HEIGHT];
      const h = harness(t, "", { poses: poseFile(aircraftA, initial) });
      h.setLvar("VFRNAV_EFB_READY", 1);
      h.frame(0);
      evidence.ok(!h.calls.some(call => call.name === "SimConnect_RequestSystemState"));
      h.setLvar("VFRNAV_EFB_INSTANCE", 1);
      h.setLvar("VFRNAV_EFB_READY", 0);
      h.frame(0);
      evidence.ok(!h.calls.some(call => call.name === "SimConnect_RequestSystemState"));
      loadAircraft(h);
      evidence.deepEqual(readPose(h), initial);
      evidence.equal(h.getLvar("VFRNAV_EFB_MODE"), 0);
      const updated = [UPDATED_SCALE, UPDATED_Y, -DEFAULT_POSE_Z, -SYSTEM_STATE_EVENT, WASI_EEXIST, -UPDATED_BANK, UPDATED_HEIGHT, UPDATED_HEIGHT];
      setPose(h, updated);
      h.frame(0);
      h.frame(FRAME_BEFORE_RECORD);
      evidence.equal(readFileSync(join(h.folder, POSE_FILE), "utf8"), poseFile(aircraftA, initial));
      h.frame(1);
      const saved = readFileSync(join(h.folder, POSE_FILE), "utf8");
      const next = harness(t, "", { poses: saved });
      loadAircraft(next);
      evidence.deepEqual(readPose(next), updated);
      evidence.ok(!existsSync(join(h.folder, "tablet-poses.txt.tmp")));
   })({ after });
}

if (scenario === "19") {
   matched = true;
   (t => {
      const h = harness(t, "", { missingFileIO: true });
      loadAircraft(h);
      const updated = [UPDATED_SCALE, UPDATED_Y, -DEFAULT_POSE_Z, -SYSTEM_STATE_EVENT, WASI_EEXIST, -UPDATED_BANK, UPDATED_HEIGHT, UPDATED_HEIGHT];
      setPose(h, updated);
      h.frame(0);
      h.frame(FRAME_STEP);
      const saved = readFileSync(join(h.folder, POSE_FILE), "utf8");
      const next = harness(t, "", { poses: saved, missingFileIO: true });
      loadAircraft(next);
      evidence.deepEqual(readPose(next), updated);
      setPose(next, defaultPose);
      next.frame(0);
      next.frame(FRAME_STEP);
      evidence.ok(!existsSync(join(next.folder, BACKUP_POSE_FILE)));
   })({ after });
}

if (scenario === "20") {
   matched = true;
   (t => {
      const original = poseFile(aircraftA, defaultPose);
      const h = harness(t, "", { poses: original, missingFileIO: true, unreadablePoses: true });
      loadAircraft(h);
      setPose(h, [1, FAILURE_CODE, PROCESS_ARGV_BINARY_INDEX, 10, WASI_EEXIST, UPDATED_PITCH, 1, 1]);
      h.frame(0);
      h.frame(FRAME_STEP);
      evidence.equal(readFileSync(join(h.folder, POSE_FILE), "utf8"), original);
   })({ after });
}

if (scenario === "21") {
   matched = true;
   (t => {
      const h = harness(t);
      loadAircraft(h);
      const a = [FAILURE_CODE, AIRCRAFT_A_SCALE, 1, INITIAL_PITCH, UPDATED_BANK, AIRCRAFT_A_HEADING, INITIAL_SCALE, INITIAL_SCALE];
      setPose(h, a);
      h.frame(0);
      h.aircraftLoaded();
      loadAircraft(h, aircraftB, 2);
      evidence.deepEqual(readPose(h), defaultPose, "new aircraft must not inherit the previous pose");
      const b = [-FAILURE_CODE, 1, INITIAL_HEIGHT, -WASI_EEXIST, -AIRCRAFT_B_BANK, DEFAULT_RETRY_DELAY_MS, FAILURE_CODE, FAILURE_CODE];
      setPose(h, b);
      h.frame(0);
      loadAircraft(h, aircraftA, PROCESS_ARGV_BINARY_INDEX);
      evidence.deepEqual(readPose(h), a);
      loadAircraft(h, aircraftB, 4);
      evidence.deepEqual(readPose(h), b);
      setPose(h, defaultPose);
      h.frame(0);
      loadAircraft(h, aircraftB, AIRCRAFT_INSTANCE_COUNT);
      evidence.deepEqual(readPose(h), defaultPose, "reset pose must be persisted too");
      const persisted = readFileSync(join(h.folder, POSE_FILE), "utf8");
      const next = harness(t, "", { poses: persisted });
      loadAircraft(next, aircraftA);
      evidence.deepEqual(readPose(next), a);
   })({ after });
}

if (scenario === "22") {
   matched = true;
   (t => {
      const h = harness(t, "", { poses: poseFile(aircraftA, [1, 1, 1, 0, 0, 0, 1, 1]) });
      h.setLvar("VFRNAV_EFB_INSTANCE", 1);
      h.setLvar("VFRNAV_EFB_READY", 1);
      h.frame(0);
      const old = h.calls.findLast(call => call.name === "SimConnect_RequestSystemState").args[1];
      h.setLvar("VFRNAV_EFB_INSTANCE", 2);
      h.frame(0);
      h.aircraft(aircraftA, old);
      h.frame(MAX_POSITION_COUNT_PLUS_ONE);
      const newest = h.calls.findLast(call => call.name === "SimConnect_RequestSystemState").args[1];
      evidence.notEqual(newest, old);
      h.aircraft(aircraftB);
      h.frame(0);
      evidence.deepEqual(readPose(h), defaultPose);
   })({ after });
}

if (scenario === "23") {
   matched = true;
   (t => {
      const saved = [1, FAILURE_CODE, PROCESS_ARGV_BINARY_INDEX, UPDATED_PITCH, -SCAN_FRAME_ADVANCE, DEFAULT_RETRY_DELAY_MS, 1, 1];
      const recovered = harness(t, "", { posesBackup: poseFile(aircraftA, saved) });
      loadAircraft(recovered);
      evidence.deepEqual(readPose(recovered), saved);
      for (const invalid of ["bad header\n", poseFile(aircraftA, [INVALID_POSE_X, 0, 1, 0, 0, 0, 1, 1]),
         poseFile(aircraftA, [0, 0, 1, 0, 0, 0, 1, 2]), poseFile(aircraftA, [0, 0, 1, Number.NaN, 0, 0, 1, 1])]) {
         const h = harness(t, "", { poses: invalid });
         loadAircraft(h);
         setPose(h, saved);
         h.frame(0);
         h.frame(DEFAULT_FRAME_STEP);
         evidence.equal(readFileSync(join(h.folder, POSE_FILE), "utf8"), invalid);
      }
   })({ after });
}

if (scenario === "24") {
   matched = true;
   (t => {
      const initial = poseFile(aircraftA, defaultPose);
      const h = harness(t, "", { poses: initial });
      loadAircraft(h);
      const updated = [.125, UPDATED_ALTITUDE, UPDATED_GROUND, SYSTEM_STATE_EVENT, UPDATED_PITCH, UPDATED_BANK, .5, .5];
      h.failCommit();
      setPose(h, updated);
      h.frame(0);
      h.frame(FRAME_STEP);
      evidence.equal(readFileSync(join(h.folder, POSE_FILE), "utf8"), initial);
      h.restoreStorage();
      h.frame(RETRY_TIMEOUT_FRAME);
      const saved = readFileSync(join(h.folder, POSE_FILE), "utf8");
      const next = harness(t, "", { poses: saved });
      loadAircraft(next);
      evidence.deepEqual(readPose(next), updated);
      setPose(h, defaultPose);
      h.frame(0);
      h.shutdown();
      const stopped = harness(t, "", { poses: readFileSync(join(h.folder, POSE_FILE), "utf8") });
      loadAircraft(stopped);
      evidence.deepEqual(readPose(stopped), defaultPose);
   })({ after });
}

if (scenario === "25") {
   matched = true;
   (t => {
      const h = harness(t);
      const mapping = h.calls.find(call => call.name === "SimConnect_MapClientEventToSimEvent"
         && call.definition === "VFRNAV.GET_PORT");
      evidence.ok(mapping, "the port request must map to a named SimConnect event");
      const id = h.send("", "VFRNAV_GET_PORT");
      evidence.equal(h.reply(id), "data:");
      const transmit = h.calls.find(call => call.name === "SimConnect_TransmitClientEvent");
      evidence.ok(transmit);
      evidence.equal(transmit.args[2], mapping.args[1]);

      const failed = harness(t, "", { failPortTransmit: true });
      evidence.equal(failed.reply(failed.send("", "VFRNAV_GET_PORT")),
         "error:Unable to request the server port through SimConnect");
   })({ after });
}

if (scenario === "26") {
   matched = true;
   await (async () => {
      const calls = [];
      class FakeListener {
         constructor(name) { this.name = name.toUpperCase(); this.handlers = new Map(); }
         on(name, callback) {
            let handlers = this.handlers.get(name);
            if (!handlers) {
               handlers = new Set();
               this.handlers.set(name, handlers);
            }
            handlers.add(callback);
         }
         off(name, callback) { this.handlers.get(name)?.delete(callback); }
         call(name, ...args) { calls.push({ name, args }); return Promise.resolve(); }
      }
      let connected;
      let listener;
      setGlobal("ViewListener", { ViewListener: FakeListener });
      setGlobal("RegisterViewListenerT", (name, callback, type) => {
         listener = new type(name);
         connected = callback;
         return listener;
      });
      const { importFile, importDir } = await createProjectLoader();
      after(() => { rmSync(importDir, { recursive: true, force: true }); });
      const loaded = await importFile(fileURLToPath(new URL("../EFB/src/WasmComm.tsx", import.meta.url)));
      const comm = new loaded.WasmComm();
      const emit = (name, ...args) => {
         for (const callback of listener.handlers.get(name) ?? []) {
            callback(...args);
         }
      };
      const delay = milliseconds => new Promise(resolve => globalThis.setTimeout(resolve, milliseconds));
      const until = async (predicate, message, attempt = 0) => {
         if (predicate()) {
            return;
         }
         if (attempt >= MAX_RETRY_ATTEMPTS) {
            throw new Error(message);
         }
         await delay(DEFAULT_RETRY_DELAY_MS);
         await until(predicate, message, attempt + 1);
      };
      const inits = () => calls.filter(call => call.name === "COMM_BUS_WASM_CALLBACK"
         && call.args[0] === "VFRNAV_WASM_INIT");
      const requests = () => calls.filter(call => call.name === "COMM_BUS_WASM_CALLBACK"
         && call.args[0] === "VFRNAV_GET_PORT");

      const first = comm.callWasm("VFRNAV_GET_PORT", "");
      await until(() => connected !== undefined, "the listener must be registered");
      connected();
      await until(() => inits().length >= PROCESS_ARGV_BINARY_INDEX, "initialization must be retried while the module loads");
      evidence.equal(requests().length, 0, "requests must wait for a loaded module to answer init");
      evidence.equal(inits().every(call => call.args[1] === "0:init"), true);

      emit("VFRNAV_WASM_INIT", "data:3");
      await until(() => requests().length === 1, "the first request must be sent after initialization");
      evidence.equal(requests()[0].args[1], "4:");
      emit("VFRNAV_WASM_RESPONSE", "4:response:");
      evidence.equal(await first, "");

      const settledInits = inits().length;
      await delay(RETRY_DELAY_MS);
      evidence.equal(inits().length, settledInits, "retries must stop once initialized");

      const second = comm.callWasm("VFRNAV_GET_TABLET_SHORTCUT", "");
      await until(
         () => calls.some(call => call.args[0] === "VFRNAV_GET_TABLET_SHORTCUT"),
         "subsequent requests must use the initialized listener"
      );
      const shortcut = calls.find(call => call.args[0] === "VFRNAV_GET_TABLET_SHORTCUT");
      evidence.equal(shortcut.args[1], "5:");
      emit("VFRNAV_WASM_RESPONSE", "5:response:Ctrl+T");
      evidence.equal(await second, "Ctrl+T");
      evidence.equal(inits().length, settledInits, "subsequent requests must not reinitialize");
   })();
}

if (!matched) { throw new Error(`Unknown joystick scenario: ${scenario}`); }
const cleanupCallbacks = cleanup.toReversed();
await cleanupCallbacks.reduce((chain, callback) => chain.then(() => callback()), Promise.resolve());
writeEvidence();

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

import { evidence, writeEvidence } from "../../tests/adapters/evidence.mjs";
const scenario = process.argv[2];
let matched = false;
const cleanup = [];
const after = callback => cleanup.push(callback);
import console from "node:console";
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmdirSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { URL } from "node:url";
import { TextDecoder, TextEncoder } from "node:util";
import { WASI } from "node:wasi";
import { createRequire } from "node:module";
import { runInNewContext } from "node:vm";

const require = createRequire(import.meta.url);
const ts = require("../node_modules/typescript");

const binary = readFileSync(process.argv[3]);
const module = new WebAssembly.Module(binary);
const scanGroup = 0x20000;
const joystickGroup = 0x10002;
const scanEvent = 0x10006;
const toggleEvent = 0x10007;

if (scenario === "0") {
  matched = true;
  await (async () => {
   const transpile = source => ts.transpileModule(source, {
      compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS }
   }).outputText;
   const loadClass = name => {
      const source = readFileSync(new URL(`../EFB/src/${name}.tsx`, import.meta.url), "utf8");
      const exports = {};
      runInNewContext(transpile(source), { exports, require: () => ({}) });
      return exports[name];
   };
   const Manager = loadClass("Manager");
   const RecordManager = loadClass("RecordManager");
   const calls = [];
   let failure;
   const records = Object.create(RecordManager.prototype);
   records.wasm_comm = {
      async callWasm(event, action) {
         calls.push({ event, action });
         if (failure && action !== "get") { throw failure; }
         return action === "clear" ? "" : "Test Joystick - Button 4";
      }
   };
   const manager = Object.create(Manager.prototype);
   manager.recordManager = records;
   const source = ts.createSourceFile("MainPage.tsx",
      readFileSync(new URL("../EFB/src/Components/MainPage.tsx", import.meta.url), "utf8"),
      ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
   const declaration = source.statements.find(node => ts.isClassDeclaration(node)
      && node.name.text === "MainPage");
   const member = declaration.members.find(node => node.name?.getText(source) === "onTabletJoystickMessage");
   evidence.ok(member?.initializer);
   const replies = [];
   const handler = runInNewContext(transpile(`(${member.initializer.getText(source)})`), {
      props: { manager },
      messageHandler: { send: message => replies.push(message) },
      Error, console
   });
   for (const [index, action] of ["get", "capture", "cancel", "clear"].entries()) {
      await handler({ action, requestId: index, binding: "" });
      evidence.equal(calls.at(-1).event, "VFRNAV_TABLET_JOYSTICK");
      evidence.equal(calls.at(-1).action, action);
      evidence.equal(replies.at(-1).requestId, index);
      evidence.equal(replies.at(-1).error, "");
      evidence.equal(replies.at(-1).binding, action === "clear" ? "" : "Test Joystick - Button 4");
   }
   failure = new Error("Capture failed");
   await handler({ action: "capture", requestId: 5, binding: "" });
   evidence.equal(replies.at(-1).error, "Capture failed");
   evidence.equal(replies.at(-1).binding, "Test Joystick - Button 4");
   evidence.equal(calls.at(-1).action, "get");
   const count = replies.length;
   await handler({ action: "response" });
   evidence.equal(replies.length, count);
})({ after });
}

function harness(t, saved = "", { backup, poses, posesBackup, missingFileIO = false, unreadablePoses = false, failPortTransmit = false } = {}) {
   const folder = mkdtempSync(join(process.argv[4], "vfrnav-joystick-"));
   if (saved !== null) { writeFileSync(join(folder, "tablet-joystick.txt"), saved); }
   if (backup !== undefined) { writeFileSync(join(folder, "tablet-joystick.txt.bak"), backup); }
   if (poses !== undefined) { writeFileSync(join(folder, "tablet-poses.txt"), poses); }
   if (posesBackup !== undefined) { writeFileSync(join(folder, "tablet-poses.txt.bak"), posesBackup); }
   const wasi = new WASI({ version: "preview1", preopens: { "/work": folder }, returnOnExit: true });
   let instance;
   let dispatch;
   let packet = 0;
   let request = 0;
   let clock = 1_000_000_000n;
   let failSave = false;
   let failCommit = false;
   let failRestore = false;
   let failWrite = false;
   const renameCalls = [];
   const registrations = new Map();
   const calls = [];
   const inputGroups = new Set();
   const pendingExceptions = [];
   const responses = [];
   const variables = [];
   const lvarIds = new Map();
   const lvars = new Map();
   const memory = () => new DataView(instance.exports.memory.buffer);
   const text = ptr => {
      const bytes = new Uint8Array(instance.exports.memory.buffer);
      return new TextDecoder().decode(bytes.subarray(ptr, bytes.indexOf(0, ptr)));
   };
   const env = {
      fsCommBusRegister(name, callback, context) {
         registrations.set(text(name), { callback, context });
         return 0;
      },
      fsCommBusCall(name, ptr, length) {
         responses.push({
            event: text(name),
            value: new TextDecoder().decode(new Uint8Array(instance.exports.memory.buffer, ptr, length))
         });
         return 0;
      },
      fsCommBusUnregisterAll() { return 0; },
      fsVarsRegisterLVar(name) {
         const key = text(name);
         if (!lvarIds.has(key)) { lvarIds.set(key, lvarIds.size + 1); }
         return lvarIds.get(key);
      },
      fsVarsGetUnitId() { return 1; },
      fsVarsLVarSet(...args) { variables.push(args); lvars.set(args[0], args[2]); return 0; },
      fsVarsLVarGet(id, _unit, ptr) {
         memory().setFloat64(ptr, lvars.get(id) ?? 0, true);
         return 0;
      },
      SimConnect_Open(ptr) { memory().setUint32(ptr, 1, true); return 0; },
      SimConnect_CallDispatch(_handle, callback, context) { dispatch = { callback, context }; return 0; },
      SimConnect_GetLastSentPacketID(_handle, ptr) { memory().setUint32(ptr, packet, true); return 0; },
   };
   for (const entry of WebAssembly.Module.imports(module)) {
      if (entry.module === "env" && !(entry.name in env)) {
      evidence.match(entry.name, /^(SimConnect_|__wasm_eac_reserved_import_slot)/,
         `Unexpected unresolved project import: ${entry.name}`);
      env[entry.name] = (...args) => {
         packet += 1;
         calls.push({ name: entry.name, args, packet,
            definition: (entry.name === "SimConnect_MapInputEventToClientEvent_EX1"
               || entry.name === "SimConnect_MapClientEventToSimEvent") && args[2] ? text(args[2]) : undefined });
         if (entry.name === "SimConnect_TransmitClientEvent" && failPortTransmit) { return -2147467259; }
         if (entry.name === "SimConnect_MapInputEventToClientEvent_EX1") {
            inputGroups.add(args[1]);
         } else if (entry.name === "SimConnect_ClearInputGroup" && !inputGroups.delete(args[1])) {
            pendingExceptions.push({ packet, code: 3, parameter: 1 });
         }
         return 0;
      };
      }
   }
   instance = new WebAssembly.Instance(module, {
      env,
      wasi_snapshot_preview1: {
         ...wasi.wasiImport,
         commit_pages() { return 0; },
         path_open(...args) {
            if (failSave && text(args[2]).startsWith("tablet-joystick.txt")) { return 2; }
            const path = text(args[2]);
            if (unreadablePoses && path === "tablet-poses.txt") { return 29; }
            if (missingFileIO && !existsSync(join(folder, path)) && !(args[4] & 1)) { return 29; }
            return wasi.wasiImport.path_open(...args);
         },
         path_unlink_file(...args) {
            if (missingFileIO && !existsSync(join(folder, text(args[1])))) { return 29; }
            return wasi.wasiImport.path_unlink_file(...args);
         },
         path_rename(...args) {
            const from = text(args[1]);
            const to = text(args[4]);
            renameCalls.push({ from, to });
            if ((failCommit && from.endsWith(".tmp")) || (failRestore && from.endsWith(".bak"))) { return 2; }
            // MSFS uses a Windows-backed filesystem: rename must not assume replacement.
            if (existsSync(join(folder, to))) { return 20; }
            return wasi.wasiImport.path_rename(...args);
         },
         fd_write(...args) {
            if (failWrite && args[0] > 2) { return 2; }
            return wasi.wasiImport.fd_write(...args);
         },
         clock_time_get(_id, _precision, ptr) { memory().setBigUint64(ptr, clock, true); return 0; }
      }
   });
   wasi.initialize(instance);
   instance.exports.__wasm_call_ctors();
   instance.exports.module_init();
   t.after(() => {
      instance.exports.module_deinit();
      for (const file of readdirSync(folder)) {
         unlinkSync(join(folder, file));
      }
      rmdirSync(folder);
   });

   const invoke = (callback, context, bytes) => {
      const ptr = instance.exports.malloc(bytes.length);
      new Uint8Array(instance.exports.memory.buffer, ptr, bytes.length).set(bytes);
      instance.exports.__indirect_function_table.get(callback)(ptr, bytes.length, context);
      instance.exports.free(ptr);
   };
   const receive = (id, fields, size = 32) => {
      const bytes = new Uint8Array(size);
      const view = new DataView(bytes.buffer);
      view.setUint32(0, size, true);
      view.setUint32(8, id, true);
      fields(view, bytes);
      invoke(dispatch.callback, dispatch.context, bytes);
   };
   return {
      calls, responses, variables, folder, renameCalls,
      setLvar(name, value) { evidence.ok(lvarIds.has(name)); lvars.set(lvarIds.get(name), value); },
      getLvar(name) { return lvars.get(lvarIds.get(name)) ?? 0; },
      aircraft(path, requestId = calls.findLast(call => call.name === "SimConnect_RequestSystemState")?.args[1]) {
         evidence.notEqual(requestId, undefined);
         receive(15, (view, bytes) => {
            view.setUint32(12, requestId, true);
            bytes.set(new TextEncoder().encode(path), 24);
         }, 284);
      },
      aircraftLoaded() { receive(6, view => view.setUint32(16, 0x10008, true), 288); },
      shutdown() { instance.exports.module_deinit(); },
      failSave() { failSave = true; },
      failCommit() { failCommit = true; },
      failRestore() { failRestore = true; },
      failWrite() { failWrite = true; },
      restoreStorage() { failSave = false; failCommit = false; failRestore = false; failWrite = false; },
      send(action, event = "VFRNAV_TABLET_JOYSTICK") {
         request += 1;
         const id = request;
         const registration = registrations.get(event);
         evidence.ok(registration, `Missing CommBus event ${event}`);
         invoke(registration.callback, registration.context, new TextEncoder().encode(`${id}:${action}\0`));
         return id;
      },
      reply(id) {
         return responses.find(response => response.value.startsWith(`${id}:`))?.value.slice(`${id}:`.length);
      },
      controllers(items = [{ id: 7, name: "Test Joystick", product: 123, composite: 1 }], page = 0, pages = 1) {
         receive(32, (view, bytes) => {
            view.setUint32(16, items.length, true);
            view.setUint32(20, page, true);
            view.setUint32(24, pages, true);
            for (const [index, item] of items.entries()) {
               const offset = 28 + index * 276;
               bytes.set(new TextEncoder().encode(item.name), offset);
               view.setUint32(offset + 256, item.id, true);
               view.setUint32(offset + 260, item.product, true);
               view.setUint32(offset + 264, item.composite, true);
            }
         }, 28 + 276 * items.length);
      },
      event(event, value = 0) {
         receive(4, view => {
            view.setUint32(16, event, true);
            view.setUint32(20, value, true);
         });
      },
      frame(milliseconds = 600) {
         for (const error of pendingExceptions.splice(0)) {
            receive(1, view => {
               view.setUint32(12, error.code, true);
               view.setUint32(16, error.packet, true);
               view.setUint32(20, error.parameter, true);
            });
         }
         clock += BigInt(milliseconds) * 1_000_000n;
         receive(7, view => view.setUint32(16, 0x10005, true));
      },
      exception(packet, code = 1, parameter = 0) {
         receive(1, view => {
            view.setUint32(12, code, true);
            view.setUint32(16, packet, true);
            view.setUint32(20, parameter, true);
         });
      }
   };
}

if (scenario === "1") {
  matched = true;
  await (t => {
   const h = harness(t);
   evidence.equal(h.reply(h.send("get")), "data:");
   const keyboard = h.send("Ctrl+Alt+K", "VFRNAV_SET_TABLET_SHORTCUT");
   h.frame();
   evidence.equal(h.reply(keyboard), "data:Ctrl+Alt+K");
   const id = h.send("capture");
   h.controllers();
   h.frame();
   const mappings = h.calls.filter(call => call.name === "SimConnect_MapInputEventToClientEvent_EX1"
      && call.args[1] === scanGroup);
   evidence.equal(mappings.length, 128);
   evidence.equal(mappings[0].definition, "joystick:7:button:0");
   evidence.equal(mappings[127].definition, "joystick:7:button:127");
   evidence.ok(mappings.every(call => call.args[7] === 0), "capture must not mask aircraft controls");
   h.event(scanEvent, 7);
   evidence.equal(h.reply(id), undefined, "a release without a captured press is ignored");
   h.event(scanEvent, 6);
   h.event(scanEvent, 7);
   evidence.equal(h.reply(id), undefined, "mapping must be acknowledged before success");
   h.frame();
   evidence.equal(h.reply(id), "data:Test Joystick - Button 4");
   const firstMapping = h.calls.findIndex(call => call.args[1] === joystickGroup
      && call.name === "SimConnect_MapInputEventToClientEvent_EX1");
   evidence.ok(firstMapping >= 0);
   evidence.ok(!h.calls.slice(0, firstMapping).some(call => call.args[1] === joystickGroup
      && call.name === "SimConnect_ClearInputGroup"), "never clear an uncreated joystick group");
   evidence.equal(readFileSync(join(h.folder, "tablet-joystick.txt"), "utf8"), "123 1 3\nTest Joystick\n");
   evidence.equal(h.reply(h.send("", "VFRNAV_GET_TABLET_SHORTCUT")), "data:Ctrl+Alt+K");
   const before = h.variables.length;
   h.event(toggleEvent);
   evidence.equal(h.variables.length, before + 1);
   evidence.ok(h.calls.some(call => call.name === "SimConnect_ClearInputGroup" && call.args[1] === scanGroup));
   const clear = h.send("clear");
   h.frame();
   evidence.equal(h.reply(clear), "data:");
   evidence.equal(readFileSync(join(h.folder, "tablet-joystick.txt"), "utf8"), "");
   evidence.equal(h.reply(h.send("", "VFRNAV_GET_TABLET_SHORTCUT")), "data:Ctrl+Alt+K");
})({ after });
}

if (scenario === "2") {
  matched = true;
  await (t => {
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
   h.frame(8100);
   evidence.match(h.reply(timeout), /^error:No button captured/);
   evidence.equal(readFileSync(join(h.folder, "tablet-joystick.txt"), "utf8"), "");
})({ after });
}

if (scenario === "3") {
  matched = true;
  await (t => {
   const h = harness(t, "123 1 3\nTest Joystick\n");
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
   evidence.equal(h.reply(h.send("get")), "data:Test Joystick - Button 4");
   evidence.equal(readFileSync(join(h.folder, "tablet-joystick.txt"), "utf8"), "123 1 3\nTest Joystick\n");
})({ after });
}

if (scenario === "4") {
  matched = true;
  await (t => {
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
   h.frame(3100);
   evidence.match(h.reply(stalled), /^error:Timed out enumerating/);
})({ after });
}

if (scenario === "5") {
  matched = true;
  await (t => {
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
  await (t => {
   const h = harness(t, "123 1 3\nTest Joystick\n");
   h.controllers();
   const capture = h.send("capture");
   h.controllers();
   h.frame();
   h.event(scanEvent, 0);
   h.event(scanEvent, 1);
   h.failSave();
   h.frame();
   evidence.match(h.reply(capture), /^error:Unable to save/);
   evidence.equal(h.reply(h.send("get")), "data:Test Joystick - Button 4");
   evidence.equal(readFileSync(join(h.folder, "tablet-joystick.txt"), "utf8"), "123 1 3\nTest Joystick\n");
})({ after });
}

if (scenario === "7") {
  matched = true;
  await (t => {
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
  await (t => {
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
  await (t => {
   const h = harness(t);
   const capture = h.send("capture");
   h.controllers([
      { id: 1, name: "Mouse", product: 1, composite: 0 },
      { id: 0, name: "Keyboard", product: 2, composite: 0 },
      { id: 6, name: "Rotor", product: 3, composite: 0 }
   ]);
   const mappings = h.calls.filter(call => call.name === "SimConnect_MapInputEventToClientEvent_EX1"
      && call.args[1] >= scanGroup);
   evidence.equal(mappings.length, 384);
   evidence.ok(!h.calls.some(call => call.name === "SimConnect_SetInputGroupState"
      && call.args[1] >= scanGroup), "wait for mapping exceptions before enabling capture");
   for (const mapping of mappings) {
      const [, device, button] = /joystick:(\d+):button:(\d+)/.exec(mapping.definition);
      if (device !== "6" || Number(button) >= 64) {
         h.exception(mapping.packet, 1, 0xffffffff);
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
  await (t => {
   const h = harness(t);
   const capture = h.send("capture");
   h.controllers([{ id: 0, name: "Keyboard", product: 1, composite: 0 }]);
   for (const mapping of h.calls.filter(call =>
      call.name === "SimConnect_MapInputEventToClientEvent_EX1" && call.args[1] === scanGroup)) {
      h.exception(mapping.packet, 1, 0xffffffff);
   }
   h.frame();
   evidence.match(h.reply(capture), /^error:SimConnect found no usable joystick buttons/);
   evidence.ok(!h.calls.some(call => call.name === "SimConnect_SetInputGroupState"
      && call.args[1] === scanGroup));
})({ after });
}

if (scenario === "11") {
  matched = true;
  await (t => {
   const h = harness(t);
   const capture = h.send("capture");
   h.controllers();
   h.frame();
   const enable = h.calls.findLast(call => call.name === "SimConnect_SetInputGroupState"
      && call.args[1] === scanGroup);
   h.exception(enable.packet, 1, 0xffffffff);
   evidence.match(h.reply(capture), /^error:SimConnect exception/);
})({ after });
}

if (scenario === "12") {
  matched = true;
  await (t => {
   const h = harness(t);
   for (const button of [0, 3]) {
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
   const capture = h.send("capture");
   h.controllers();
   h.frame();
   h.event(scanEvent, 2);
   h.event(scanEvent, 3);
   h.frame();
   evidence.equal(h.reply(capture), "data:Test Joystick - Button 2");
})({ after });
}

if (scenario === "13") {
  matched = true;
  await (t => {
   const h = harness(t, "123 1 3\nTest Joystick\n");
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
  await (t => {
   const previous = "123 1 3\nTest Joystick\n";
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
   evidence.equal(readFileSync(join(h.folder, "tablet-joystick.txt"), "utf8"), previous);
   evidence.equal(h.reply(h.send("get")), "data:Test Joystick - Button 4");
   evidence.ok(h.renameCalls.some(call => call.from.endsWith(".bak")));
   evidence.ok(!existsSync(join(h.folder, "tablet-joystick.txt.tmp")));
})({ after });
}

if (scenario === "15") {
  matched = true;
  await (t => {
   const previous = "123 1 3\nTest Joystick\n";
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
   evidence.equal(readFileSync(join(h.folder, "tablet-joystick.txt"), "utf8"), previous);
   evidence.equal(h.renameCalls.length, 0);
})({ after });
}

if (scenario === "16") {
  matched = true;
  await (t => {
   const h = harness(t, null, { backup: "123 1 3\nTest Joystick\n" });
   evidence.equal(h.reply(h.send("get")), "data:Test Joystick - Button 4");
   h.controllers();
   const clear = h.send("clear");
   h.frame();
   evidence.equal(h.reply(clear), "data:");
   evidence.equal(readFileSync(join(h.folder, "tablet-joystick.txt"), "utf8"), "");
   evidence.ok(!existsSync(join(h.folder, "tablet-joystick.txt.bak")));
})({ after });
}

if (scenario === "17") {
  matched = true;
  await (t => {
   const previous = "123 1 3\nTest Joystick\n";
   const h = harness(t, previous);
   h.controllers();
   const clear = h.send("clear");
   h.failCommit();
   h.failRestore();
   h.frame();
   evidence.match(h.reply(clear), /commit new settings.*unable to restore previous settings/);
   evidence.equal(readFileSync(join(h.folder, "tablet-joystick.txt.bak"), "utf8"), previous);
   evidence.ok(!existsSync(join(h.folder, "tablet-joystick.txt")));
})({ after });
}

const poseFields = ["X", "Y", "Z", "PITCH", "BANK", "HEADING", "WIDTH", "HEIGHT"];
const defaultPose = [0, .35, 1.2, 0, 0, 0, 1, 1];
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
  await (t => {
   const initial = [1.25, .6, -2.3, 35, -72, 140, 1.5, 1.5];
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
   const updated = [1.4, .75, -1.2, -15, 20, -60, .8, .8];
   setPose(h, updated);
   h.frame(0);
   h.frame(499);
   evidence.equal(readFileSync(join(h.folder, "tablet-poses.txt"), "utf8"), poseFile(aircraftA, initial));
   h.frame(1);
   const saved = readFileSync(join(h.folder, "tablet-poses.txt"), "utf8");
   const next = harness(t, "", { poses: saved });
   loadAircraft(next);
   evidence.deepEqual(readPose(next), updated);
   evidence.ok(!existsSync(join(h.folder, "tablet-poses.txt.tmp")));
})({ after });
}

if (scenario === "19") {
  matched = true;
  await (t => {
   const h = harness(t, "", { missingFileIO: true });
   loadAircraft(h);
   const updated = [1.4, .75, -1.2, -15, 20, -60, .8, .8];
   setPose(h, updated);
   h.frame(0);
   h.frame(500);
   const saved = readFileSync(join(h.folder, "tablet-poses.txt"), "utf8");
   const next = harness(t, "", { poses: saved, missingFileIO: true });
   loadAircraft(next);
   evidence.deepEqual(readPose(next), updated);
   setPose(next, defaultPose);
   next.frame(0);
   next.frame(500);
   evidence.ok(!existsSync(join(next.folder, "tablet-poses.txt.bak")));
})({ after });
}

if (scenario === "20") {
  matched = true;
  await (t => {
   const original = poseFile(aircraftA, defaultPose);
   const h = harness(t, "", { poses: original, missingFileIO: true, unreadablePoses: true });
   loadAircraft(h);
   setPose(h, [1, 2, 3, 10, 20, 30, 1, 1]);
   h.frame(0);
   h.frame(500);
   evidence.equal(readFileSync(join(h.folder, "tablet-poses.txt"), "utf8"), original);
})({ after });
}

if (scenario === "21") {
  matched = true;
  await (t => {
   const h = harness(t);
   loadAircraft(h);
   const a = [2, .4, 1, 35, 60, 75, 1.25, 1.25];
   setPose(h, a);
   h.frame(0);
   h.aircraftLoaded();
   loadAircraft(h, aircraftB, 2);
   evidence.deepEqual(readPose(h), defaultPose, "new aircraft must not inherit the previous pose");
   const b = [-2, 1, 1.5, -20, -45, 50, 2, 2];
   setPose(h, b);
   h.frame(0);
   loadAircraft(h, aircraftA, 3);
   evidence.deepEqual(readPose(h), a);
   loadAircraft(h, aircraftB, 4);
   evidence.deepEqual(readPose(h), b);
   setPose(h, defaultPose);
   h.frame(0);
   loadAircraft(h, aircraftB, 5);
   evidence.deepEqual(readPose(h), defaultPose, "reset pose must be persisted too");
   const persisted = readFileSync(join(h.folder, "tablet-poses.txt"), "utf8");
   const next = harness(t, "", { poses: persisted });
   loadAircraft(next, aircraftA);
   evidence.deepEqual(readPose(next), a);
})({ after });
}

if (scenario === "22") {
  matched = true;
  await (t => {
   const h = harness(t, "", { poses: poseFile(aircraftA, [1, 1, 1, 0, 0, 0, 1, 1]) });
   h.setLvar("VFRNAV_EFB_INSTANCE", 1);
   h.setLvar("VFRNAV_EFB_READY", 1);
   h.frame(0);
   const old = h.calls.findLast(call => call.name === "SimConnect_RequestSystemState").args[1];
   h.setLvar("VFRNAV_EFB_INSTANCE", 2);
   h.frame(0);
   h.aircraft(aircraftA, old);
   h.frame(3001);
   const newest = h.calls.findLast(call => call.name === "SimConnect_RequestSystemState").args[1];
   evidence.notEqual(newest, old);
   h.aircraft(aircraftB);
   h.frame(0);
   evidence.deepEqual(readPose(h), defaultPose);
})({ after });
}

if (scenario === "23") {
  matched = true;
  await (t => {
   const saved = [1, 2, 3, 30, -40, 50, 1, 1];
   const recovered = harness(t, "", { posesBackup: poseFile(aircraftA, saved) });
   loadAircraft(recovered);
   evidence.deepEqual(readPose(recovered), saved);
   for (const invalid of ["bad header\n", poseFile(aircraftA, [21, 0, 1, 0, 0, 0, 1, 1]),
      poseFile(aircraftA, [0, 0, 1, 0, 0, 0, 1, 2]), poseFile(aircraftA, [0, 0, 1, NaN, 0, 0, 1, 1])]) {
      const h = harness(t, "", { poses: invalid });
      loadAircraft(h);
      setPose(h, saved);
      h.frame(0);
      h.frame(600);
      evidence.equal(readFileSync(join(h.folder, "tablet-poses.txt"), "utf8"), invalid);
   }
})({ after });
}

if (scenario === "24") {
  matched = true;
  await (t => {
   const initial = poseFile(aircraftA, defaultPose);
   const h = harness(t, "", { poses: initial });
   loadAircraft(h);
   const updated = [.125, 1.3, 2.45, 15, 30, 60, .5, .5];
   h.failCommit();
   setPose(h, updated);
   h.frame(0);
   h.frame(500);
   evidence.equal(readFileSync(join(h.folder, "tablet-poses.txt"), "utf8"), initial);
   h.restoreStorage();
   h.frame(5000);
   const saved = readFileSync(join(h.folder, "tablet-poses.txt"), "utf8");
   const next = harness(t, "", { poses: saved });
   loadAircraft(next);
   evidence.deepEqual(readPose(next), updated);
   setPose(h, defaultPose);
   h.frame(0);
   h.shutdown();
   const stopped = harness(t, "", { poses: readFileSync(join(h.folder, "tablet-poses.txt"), "utf8") });
   loadAircraft(stopped);
   evidence.deepEqual(readPose(stopped), defaultPose);
})({ after });
}

if (scenario === "25") {
  matched = true;
  await (t => {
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
   const transpile = source => ts.transpileModule(source, {
      compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS }
   }).outputText;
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
   const sandbox = {
      exports: {},
      require: () => ({}),
      ViewListener: { ViewListener: FakeListener },
      RegisterViewListenerT: (name, callback, type) => {
         listener = new type(name);
         connected = callback;
         return listener;
      },
      Promise, Map, Set, Number, Error, String, console, setTimeout, clearTimeout
   };
   runInNewContext(transpile(
      readFileSync(new URL("../EFB/src/WasmComm.tsx", import.meta.url), "utf8")
   ), sandbox);
   const comm = new sandbox.exports.WasmComm();
   const emit = (name, ...args) => {
      for (const callback of [...(listener.handlers.get(name) ?? [])]) {
         callback(...args);
      }
   };
   const delay = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds));
   const until = async (predicate, message) => {
      for (let attempt = 0; attempt < 100; ++attempt) {
         if (predicate()) { return; }
         await delay(50);
      }
      throw new Error(message);
   };
   const inits = () => calls.filter(call => call.name === "COMM_BUS_WASM_CALLBACK"
      && call.args[0] === "VFRNAV_WASM_INIT");
   const requests = () => calls.filter(call => call.name === "COMM_BUS_WASM_CALLBACK"
      && call.args[0] === "VFRNAV_GET_PORT");

   const first = comm.callWasm("VFRNAV_GET_PORT", "");
   await until(() => connected !== undefined, "the listener must be registered");
   connected();
   await until(() => inits().length >= 3, "initialization must be retried while the module loads");
   evidence.equal(requests().length, 0, "requests must wait for a loaded module to answer init");
   evidence.equal(inits().every(call => call.args[1] === "0:init"), true);

   emit("VFRNAV_WASM_INIT", "data:3");
   await until(() => requests().length === 1, "the first request must be sent after initialization");
   evidence.equal(requests()[0].args[1], "4:");
   emit("VFRNAV_WASM_RESPONSE", "4:data:");
   evidence.equal(await first, "");

   const settledInits = inits().length;
   await delay(650);
   evidence.equal(inits().length, settledInits, "retries must stop once initialized");

   const second = comm.callWasm("VFRNAV_GET_TABLET_SHORTCUT", "");
   await until(
      () => calls.some(call => call.args[0] === "VFRNAV_GET_TABLET_SHORTCUT"),
      "subsequent requests must use the initialized listener"
   );
   const shortcut = calls.find(call => call.args[0] === "VFRNAV_GET_TABLET_SHORTCUT");
   evidence.equal(shortcut.args[1], "5:");
   emit("VFRNAV_WASM_RESPONSE", "5:data:Ctrl+T");
   evidence.equal(await second, "Ctrl+T");
   evidence.equal(inits().length, settledInits, "subsequent requests must not reinitialize");
  })();
}

if (!matched) { throw new Error(`Unknown joystick scenario: ${scenario}`); }
for (const callback of cleanup.reverse()) {
   await callback();
}
writeEvidence();

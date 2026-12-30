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
import { evidence } from "../../tests/adapters/evidence.mjs";
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmdirSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { TextDecoder } from "node:util";
import { WASI } from "node:wasi";

export const MSFSSDK_STUB = `
export class EventBus {}
export class FacilityLoader {}
export const FacilityRepository = { getRepository() { return {}; } };
export const FacilitySearchType = { Airport: 1 };
export const FacilityType = { Airport: 1 };
export class NearestAirportSearchSession {}
export class NearestIcaoSearchSessionDataType {}
export const UnitType = {};
export const FSComponent = { createRef: () => ({ instance: {} }) };
export class GamepadUiView { constructor(props) { this.props = props; } destroy() {} }
export class EfbSettingsManager {}
export const RequiredProps = undefined;
export const TVNode = undefined;
export const UiViewProps = undefined;
`;
export const scanGroup = 0x20000;
export const joystickGroup = 0x10002;
export const scanEvent = 0x10006;
export const toggleEvent = 0x10007;

export const FAILURE_CODE = 2;
export const PROCESS_ARGV_BINARY_INDEX = 3;
export const AIRCRAFT_INSTANCE_COUNT = 5;
export const AIRCRAFT_LOADED_EVENT = 6;
export const HEARTBEAT_EVENT = 7;
export const AIRCRAFT_A_SCALE = 0.4;
export const INITIAL_Y = 0.6;
export const UPDATED_HEIGHT = 0.8;
export const SYSTEM_STATE_REQUEST_OFFSET = 12;
export const SYSTEM_STATE_EVENT = 15;
export const WASI_EEXIST = 20;
export const INVALID_POSE_X = 21;
export const DEVICE_LIST_HEADER_SIZE = 28;
export const WASI_ENOENT = 29;
export const UPDATED_PITCH = 30;
export const INITIAL_PITCH = 35;
export const SCAN_FRAME_ADVANCE = 40;
export const AIRCRAFT_B_BANK = 45;
export const DEFAULT_RETRY_DELAY_MS = 50;
export const UPDATED_BANK = 60;
export const INITIAL_BANK = 72;
export const AIRCRAFT_A_HEADING = 75;
export const DEFAULT_POSE_X = 0.35;
export const UPDATED_Y = 0.75;
export const DEFAULT_POSE_Z = 1.2;
export const UPDATED_ALTITUDE = 1.3;
export const UPDATED_SCALE = 1.4;
export const INITIAL_HEIGHT = 1.5;
export const LAST_BUTTON_INDEX = 127;
export const INITIAL_HEADING = 140;
export const INITIAL_Z = 2.3;
export const DEVICE_PRODUCT_OFFSET = 260;
export const DEVICE_COMPOSITE_OFFSET = 264;
export const DEVICE_RECORD_SIZE = 276;
export const SYSTEM_STATE_REPLY_SIZE = 284;
export const AIRCRAFT_LOADED_REPLY_SIZE = 288;
export const EXPECTED_MAPPING_COUNT = 384;
export const FRAME_BEFORE_RECORD = 499;
export const FRAME_STEP = 500;
export const DEFAULT_FRAME_STEP = 600;
export const RETRY_DELAY_MS = 650;
export const MAX_RETRY_ATTEMPTS = 99;
export const INITIAL_SCALE = 1.25;
export const UPDATED_GROUND = 2.45;
export const MAX_POSITION_COUNT_PLUS_ONE = 3001;
export const SECOND_SCAN_FRAME_ADVANCE = 3100;
export const RETRY_TIMEOUT_FRAME = 5000;
export const SCAN_SETTLE_FRAME = 8100;
export const HEARTBEAT_CODE = 0x10005;
export const AIRCRAFT_LOADED_CODE = 0x10008;
export const INVALID_PARAMETER_VALUE = 0xffffffff;
export const SIMCONNECT_UNKNOWN_ERROR = 2147467259;

export const TEST_BINDING = "Test Joystick - Button 4";
export const BINDING_FILE = "tablet-joystick.txt";
export const BACKUP_BINDING_FILE = "tablet-joystick.txt.bak";
export const POSE_FILE = "tablet-poses.txt";
export const BACKUP_POSE_FILE = "tablet-poses.txt.bak";
export const SHORTCUT_REPLY = "data:Ctrl+Alt+K";
export const DEFAULT_REPLY = "data:Test Joystick - Button 4";
export const SAVED_BINDING = "123 1 3\nTest Joystick\n";

const binary = readFileSync(process.argv[PROCESS_ARGV_BINARY_INDEX]);
const wasmModule = new WebAssembly.Module(binary);

const createEnv = ({
   text, memory, getPacket, setPacket, calls, registrations, responses, lvarIds, lvars, variables,
   inputGroups, pendingExceptions, failPortTransmit, setDispatch: contextSetDispatch
}) => {
   const env = {
      fsCommBusRegister(name, callback, context) {
         registrations.set(text(name), { callback, context });
         return 0;
      },
      fsCommBusCall(name, ptr, length) {
         responses.push({
            event: text(name),
            value: new TextDecoder().decode(new Uint8Array(memory().buffer, ptr, length))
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
      simConnectOpen: ptr => { memory().setUint32(ptr, 1, true); return 0; },
      simConnectCallDispatch: (_handle, callback, context) => {
         contextSetDispatch({ callback, context });
         return 0;
      },
      simConnectGetLastSentPacketId: (_handle, ptr) => {
         memory().setUint32(ptr, getPacket(), true);
         return 0;
      }
   };

   env["SimConnect_Open"] = env.simConnectOpen;
   env["SimConnect_CallDispatch"] = env.simConnectCallDispatch;
   env["SimConnect_GetLastSentPacketID"] = env.simConnectGetLastSentPacketId;

   for (const entry of WebAssembly.Module.imports(wasmModule)) {
      if (entry.module === "env" && !(entry.name in env)) {
         evidence.match(entry.name, /^(SimConnect_|__wasm_eac_reserved_import_slot)/,
            `Unexpected unresolved project import: ${entry.name}`);
         env[entry.name] = (...args) => {
            const packet = getPacket() + 1;
            setPacket(packet);
            const hasDefinition = ((entry.name === "SimConnect_MapInputEventToClientEvent_EX1"
               || entry.name === "SimConnect_MapClientEventToSimEvent") && Boolean(args[2]));
            let definition;
            if (hasDefinition) {
               definition = text(args[2]);
            }
            calls.push({ name: entry.name, definition, args, packet });
            if (entry.name === "SimConnect_TransmitClientEvent" && failPortTransmit) { return -SIMCONNECT_UNKNOWN_ERROR; }
            if (entry.name === "SimConnect_MapInputEventToClientEvent_EX1") {
               inputGroups.add(args[1]);
            } else if (entry.name === "SimConnect_ClearInputGroup" && !inputGroups.delete(args[1])) {
               pendingExceptions.push({ packet, code: 3, parameter: 1 });
            } else {
               // Other imports do not track input groups.
            }
            return 0;
         };
      } else {
         // Non-env imports are supplied by WASI or already defined above.
      }
   }

   return env;
};

const createWasi = (wasi, context) => {
   const wasiImpl = {
      ...wasi.wasiImport,
      commitPages() { return 0; },
      pathOpen(...args) {
         const { failSave, unreadablePoses, missingFileIO, folder, text } = context;
         if (failSave && text(args[2]).startsWith(BINDING_FILE)) { return 2; }
         const path = text(args[2]);
         if (unreadablePoses && path === POSE_FILE) { return WASI_ENOENT; }
         if (missingFileIO && !existsSync(join(folder, path)) && !(args[4] & 1)) { return WASI_ENOENT; }
         return wasi.wasiImport.path_open(...args);
      },
      pathUnlinkFile(...args) {
         const { missingFileIO, folder, text } = context;
         if (missingFileIO && !existsSync(join(folder, text(args[1])))) { return WASI_ENOENT; }
         return wasi.wasiImport.path_unlink_file(...args);
      },
      pathRename(...args) {
         const { failCommit, failRestore, renameCalls, folder, text } = context;
         const from = text(args[1]);
         const to = text(args[4]);
         renameCalls.push({ from, to });
         if ((failCommit && from.endsWith(".tmp")) || (failRestore && from.endsWith(".bak"))) { return 2; }
         // MSFS uses a Windows-backed filesystem: rename must not assume replacement.
         if (existsSync(join(folder, to))) { return WASI_EEXIST; }
         return wasi.wasiImport.path_rename(...args);
      },
      fdWrite(...args) {
         if (context.failWrite && args[0] > 2) { return 2; }
         return wasi.wasiImport.fd_write(...args);
      },
      clockTimeGet(_id, _precision, ptr) { context.memory().setBigUint64(ptr, context.getClock(), true); return 0; }
   };

   wasiImpl["commit_pages"] = wasiImpl.commitPages;
   wasiImpl["path_open"] = wasiImpl.pathOpen;
   wasiImpl["path_unlink_file"] = wasiImpl.pathUnlinkFile;
   wasiImpl["path_rename"] = wasiImpl.pathRename;
   wasiImpl["fd_write"] = wasiImpl.fdWrite;
   wasiImpl["clock_time_get"] = wasiImpl.clockTimeGet;
   return wasiImpl;
};

export function createJoystickHarness(t, saved, { backup, poses, posesBackup, missingFileIO = false, unreadablePoses = false, failPortTransmit = false } = {}) {
   const folder = mkdtempSync(join(process.argv[4], "vfrnav-joystick-"));
   let binding = saved;
   if (binding === undefined) {
      binding = "";
   }
   if (binding !== null) { writeFileSync(join(folder, BINDING_FILE), binding); }
   if (backup !== undefined) { writeFileSync(join(folder, BACKUP_BINDING_FILE), backup); }
   if (poses !== undefined) { writeFileSync(join(folder, POSE_FILE), poses); }
   if (posesBackup !== undefined) { writeFileSync(join(folder, BACKUP_POSE_FILE), posesBackup); }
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
   const context = {
      getPacket: () => packet,
      setPacket: value => { packet = value; },
      getClock: () => clock,
      getDispatch: () => dispatch,
      setDispatch: value => { dispatch = value; },
      get failSave() { return failSave; },
      get failCommit() { return failCommit; },
      get failRestore() { return failRestore; },
      get failWrite() { return failWrite; },
      get missingFileIO() { return missingFileIO; },
      get unreadablePoses() { return unreadablePoses; },
      text, memory, folder, renameCalls, inputGroups, pendingExceptions, failPortTransmit,
      calls, registrations, responses, lvarIds, lvars, variables
   };
   const env = createEnv(context);
   instance = new WebAssembly.Instance(wasmModule, {
      env,
      wasi_snapshot_preview1: createWasi(wasi, context)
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

   const invoke = (callback, instanceContext, bytes) => {
      const ptr = instance.exports.malloc(bytes.length);
      new Uint8Array(instance.exports.memory.buffer, ptr, bytes.length).set(bytes);
      instance.exports.__indirect_function_table.get(callback)(ptr, bytes.length, instanceContext);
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
   const assertNoPendingExceptions = () => {
      for (const error of pendingExceptions.splice(0)) {
         receive(1, view => {
            view.setUint32(SYSTEM_STATE_REQUEST_OFFSET, error.code, true);
            view.setUint32(16, error.packet, true);
            view.setUint32(WASI_EEXIST, error.parameter, true);
         });
      }
   };
   const handleControllers = (items, page, pages) => {
      receive(32, (view, bytes) => {
         view.setUint32(16, items.length, true);
         view.setUint32(WASI_EEXIST, page, true);
         view.setUint32(24, pages, true);
         for (const [index, item] of items.entries()) {
            const offset = DEVICE_LIST_HEADER_SIZE + index * DEVICE_RECORD_SIZE;
            bytes.set(new TextEncoder().encode(item.name), offset);
            view.setUint32(offset + 256, item.id, true);
            view.setUint32(offset + DEVICE_PRODUCT_OFFSET, item.product, true);
            view.setUint32(offset + DEVICE_COMPOSITE_OFFSET, item.composite, true);
         }
      }, DEVICE_LIST_HEADER_SIZE + DEVICE_RECORD_SIZE * items.length);
   };
   const handleEvent = (event, value) => {
      receive(4, view => {
         view.setUint32(16, event, true);
         view.setUint32(WASI_EEXIST, value, true);
      });
   };
   const handleFrame = milliseconds => {
      assertNoPendingExceptions();
      clock += BigInt(milliseconds) * 1_000_000n;
      receive(HEARTBEAT_EVENT, view => view.setUint32(16, HEARTBEAT_CODE, true));
   };
   const handleException = (exceptionPacket, code, parameter) => {
      receive(1, view => {
         view.setUint32(SYSTEM_STATE_REQUEST_OFFSET, code, true);
         view.setUint32(16, exceptionPacket, true);
         view.setUint32(WASI_EEXIST, parameter, true);
      });
   };
   return {
      calls, responses, variables, folder, renameCalls,
      setLvar(name, value) { evidence.ok(lvarIds.has(name)); lvars.set(lvarIds.get(name), value); },
      getLvar(name) { return lvars.get(lvarIds.get(name)) ?? 0; },
      aircraft(path, requestId = calls.findLast(call => call.name === "SimConnect_RequestSystemState")?.args[1]) {
         evidence.notEqual(requestId, undefined);
         receive(SYSTEM_STATE_EVENT, (view, bytes) => {
            view.setUint32(SYSTEM_STATE_REQUEST_OFFSET, requestId, true);
            bytes.set(new TextEncoder().encode(path), 24);
         }, SYSTEM_STATE_REPLY_SIZE);
      },
      aircraftLoaded() { receive(AIRCRAFT_LOADED_EVENT, view => view.setUint32(16, AIRCRAFT_LOADED_CODE, true), AIRCRAFT_LOADED_REPLY_SIZE); },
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
         handleControllers(items, page, pages);
      },
      event(event, value = 0) {
         handleEvent(event, value);
      },
      frame(milliseconds = 600) {
         handleFrame(milliseconds);
      },
      exception(exceptionPacket, code = 1, parameter = 0) {
         handleException(exceptionPacket, code, parameter);
      }
   };
}

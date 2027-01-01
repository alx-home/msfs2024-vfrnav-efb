/*
 * SPDX-License-Identifier: (GNU General Public License v3.0 only)
 * Copyright © 2024 Alexandre GARCIN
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

import { EventBus, FacilityLoader, FacilityRepository, FacilitySearchType, FacilityType } from "@microsoft/msfs-sdk";
import { AirportFacility, GetFacilities, GetFacility, GetICAOS, GetLatLon, GetMetar, MetarResult } from "@shared/Facilities";
import { FileExist, FileResponseMessage, GetFile, OpenFile, SaveFile } from "@shared/Files";
import { GetFuel, Tank } from "@shared/Fuel";
import { isMessage, MessageId, MessageType } from "@shared/MessageHandler";
import { ExportNav, FuelPoint } from "@shared/NavData";
import { ExportPdfs, PdfBlob, PdfProcessed } from "@shared/Pdfs";
import { DeviationPreset, FuelPreset, Settings, SharedSettingsRecord, TabletJoystickAction } from "@shared/Settings";
import {
   SyncSettings, SyncedSettingsMessage, SyncedSnapshot, SyncedValue, defaultSyncedSnapshot,
   encodeSynced, isSyncedPath, knownSyncedDate, knownSyncedPaths, mergeSynced, overlaySynced,
   parseSyncedDocument, syncedDocumentOf
} from "@shared/SyncedSettings";
import { fill } from "@shared/Types";
import {
   LEGACY_DEVIATION_PRESETS_RECORD, LEGACY_FUEL_PRESETS_RECORD, LEGACY_PRESET_NAME_RECORD,
   LANGUAGE_DATE_RECORD, LANGUAGE_RECORD, SETTINGS_RECORD, SYNCED_SETTINGS_RECORD, matchesShape
} from "@shared/StoredRecords";
import { DeleteStoredSetting, GetStoredSetting, SetStoredSetting } from "./Storage";
import { RecordManager } from './RecordManager';
import { FacilityManager } from "./FacilitiesManager";
import { GetDate } from "@shared/Date";
const RECONNECT_DELAY_MS = 5000;
const SOCKET_CLOSE_DELAY_MS = 1000;
const FILE_RESPONSE_IDS: MessageId[] = [
   "__GET_FILE_RESPONSE__",
   "__OPEN_FILE_RESPONSE__",
   "__SAVE_FILE_RESPONSE__",
   "__FILE_EXISTS_RESPONSE__",
   "__FILE_BLOB__"
];
const isFileResponse = (content: MessageType): content is FileResponseMessage =>
   FILE_RESPONSE_IDS.some(id => isMessage(id, content));
const ICAO_OFFSET = 7;
const ICAO_FIELD_WIDTH = 12;


export class Manager {
   private readonly facilityLoader: FacilityLoader;
   private readonly facilityManager = new Map<number, FacilityManager>();

   private socket: WebSocket | null = null;
   private socketTimeout: NodeJS.Timeout | null = null;
   private messageHandler: ((_message: MessageType) => void) | null = null
   private serverMessageHandler: ((_id: number, _message: MessageType) => void) | null = null

   public readonly recordManager = new RecordManager(this);

   private langWatchers: [number, number][] = [];

   /** @brief Local copy of the settings synchronised with the other EFB clients. */
   private syncedSettings: SyncedSnapshot = defaultSyncedSnapshot();


   constructor(private readonly bus: EventBus) {
      this.facilityLoader = new FacilityLoader(FacilityRepository.getRepository(this.bus));
      this.facilityManager.set(0, new FacilityManager(this.facilityLoader));

      this.loadSyncedSettings();

      this.connectToServer();
   }

   public start() {
      this.recordManager.requestServerPort().catch((error: unknown) => {
         console.error("Failed to request the server port", error);
      });
   }

   /**
    * @brief Read the settings kept by the simulator storage.
    *
    * The whole scope is restored, the leaves only this client owns included. A copy written
    * by another version is kept as-is: its unknown leaves are preserved so the other clients
    * receive them back instead of losing their values.
    */
   private loadSyncedSettings() {
      this.syncedSettings = parseSyncedDocument(
         GetStoredSetting("synced-settings", SYNCED_SETTINGS_RECORD)
      );

      this.adoptStoredPresets();

      this.saveSyncedSettings();
   }

   /**
    * @brief Seed one leaf of the snapshot with a value an earlier release stored apart.
    *
    * A leaf this client already has an opinion on is left alone: the value being restored
    * comes from a release that came after the one that wrote the entry.
    *
    * @param path Dotted path of the leaf.
    * @param value Value to seed.
    */
   private adoptLeaf(path: string, value: SyncedValue) {
      if ((this.syncedSettings[path]?.date ?? 0) === 0) {
         this.syncedSettings[path] = { value, date: Date.now() };
      }
   }

   /**
    * @brief Take over the charts an earlier release kept in their own storage entries.
    *
    * The presets and the selection are leaves of the synchronised settings now, so the
    * entries are read once, seeded into them, and dropped: kept, they would be read again by
    * a release that no longer owns them.
    */
   private adoptStoredPresets() {
      const fuel = GetStoredSetting("fuel-presets", LEGACY_FUEL_PRESETS_RECORD);

      // Only an entry that still looks like ours is adopted: anything else under that name
      // belongs to another add-on, or to a layout this release cannot read, and is left.
      if (fuel && matchesShape(fuel, LEGACY_FUEL_PRESETS_RECORD.record)) {
         const presets: FuelPreset[] = fuel
            .filter(preset => preset.curve.length)
            .map(preset => ({
               name: preset.name,
               curve: preset.curve.map((line): [number, FuelPoint[]] => [
                  line.thrust,
                  line.points.map((point): FuelPoint => [point.alt, point.values])
               ])
            }));

         if (presets.length) {
            this.adoptLeaf('fuelPresets', presets);
         }

         DeleteStoredSetting("fuel-presets");
      }

      const deviation = GetStoredSetting("deviation-presets", LEGACY_DEVIATION_PRESETS_RECORD);

      if (deviation && matchesShape(deviation, LEGACY_DEVIATION_PRESETS_RECORD.record)) {
         const presets: DeviationPreset[] = deviation
            .filter(preset => preset.curve.length)
            .map(preset => ({ name: preset.name, curve: preset.curve }));

         if (presets.length) {
            this.adoptLeaf('deviationPresets', presets);
         }

         DeleteStoredSetting("deviation-presets");
      }

      const fuelPreset = GetStoredSetting("fuel-preset.default", LEGACY_PRESET_NAME_RECORD);

      if (fuelPreset) {
         this.adoptLeaf('fuelPreset', fuelPreset);
         DeleteStoredSetting("fuel-preset.default");
      }

      const deviationPreset =
         GetStoredSetting("deviation-preset.default", LEGACY_PRESET_NAME_RECORD);

      if (deviationPreset) {
         this.adoptLeaf('deviationPreset', deviationPreset);
         DeleteStoredSetting("deviation-preset.default");
      }
   }

   /** @brief Persist the synchronised settings in the simulator storage. */
   private saveSyncedSettings() {
      SetStoredSetting("synced-settings", syncedDocumentOf(this.syncedSettings),
         SYNCED_SETTINGS_RECORD);
   }

   /**
    * @brief Share the settings changed here with the server.
    *
    * Only the exchanged leaves are sent: the ones this client owns stay in its storage. An
    * empty list is a request, answered with the leaves newer than the date of the last sync,
    * which is how this client adopts the changes made while it was disconnected without
    * transferring the whole snapshot again.
    */
   private publishSyncedSettings() {
      const entries = encodeSynced(this.syncedSettings)
         .filter(entry => isSyncedPath(entry.name) && (entry.date > 0));

      this.serverMessageHandler?.(0, {
         __SYNC_SETTINGS__: true,

         since: knownSyncedDate(this.syncedSettings),
         entries
      });
   }

   /**
    * @brief Merge the leaves relayed by the server and forward them to the embedded app.
    *
    * @param message Leaves accepted by the server, or the ones this client must adopt.
    */
   onSyncedSettings(message: SyncedSettingsMessage) {
      const { merged, adopted } = mergeSynced(this.syncedSettings, message.entries);

      if (adopted.length) {
         this.syncedSettings = merged;
         this.saveSyncedSettings();
      }

      // Relay to the app embedded in the tablet panel so it adopts the merged values too.
      this.messageHandler?.(message);
   }

   /**
    * @brief Relay a change made by the embedded app, merged like any other editor's one.
    *
    * @param message Leaves the embedded app changed.
    */
   onSyncSettingsFromUI(message: SyncSettings) {
      const { merged, adopted } = mergeSynced(this.syncedSettings, message.entries);

      if (adopted.length) {
         this.syncedSettings = merged;
         this.saveSyncedSettings();
         this.serverMessageHandler?.(0, {
            __SYNC_SETTINGS__: true,

            entries: adopted,
            since: knownSyncedDate(this.syncedSettings)
         });
      }

      // Answer with what the other clients already agreed on, which also acknowledges
      // the entries that were just accepted. Only exchanged leaves are relayed.
      const known = encodeSynced(this.syncedSettings)
         .filter(entry => isSyncedPath(entry.name) && (entry.date > 0));

      if (known.length) {
         this.messageHandler?.({ __SYNCED_SETTINGS__: true, entries: known });
      }
   }

   public get isServerConnected() {
      return !!this.serverMessageHandler;
   }

   openEFB(messageHandler: (_: MessageType) => void) {
      this.messageHandler = messageHandler;
   }

   closeEFB() {
      this.messageHandler = null;
   }

   private handleHello(requestId: number) {
      console.assert(requestId === 1);
      this.serverMessageHandler = (id: number, message: MessageType) => {
         this.socket?.send(JSON.stringify({ id, content: message }));
      };

      this.messageHandler?.({ "__SERVER_STATE__": true, state: true });

      // On reconnect, push stored language for newest-selection arbitration.
      const storedLang = GetStoredSetting("Language", LANGUAGE_RECORD);
      if (storedLang) {
         this.serverMessageHandler?.(1, {
            "__SET_LANG__": true,
            value: storedLang,
            date: this.getLangDate()
         });
      }

      this.recordManager.onGetPlaneRecords(1);
      this.publishSyncedSettings();
   }

   private scheduleConnect(delay: number) {
      this.socketTimeout = setTimeout(this.connectToServer.bind(this), delay);
   }

   private handleLangMessage(data: { id: number, content: MessageType }): boolean {
      const content = data.content;
      if (isMessage("__GET_LANG__", content)) {
         this.onGetLang(data.id, content.id);
         return true;
      }
      if (isMessage("__GET_LANG_RESPONSE__", content)) {
         console.assert(data.id === 1);
         this.onSetLang(content.result, content.date, false);
         return true;
      }
      if (isMessage("__SET_LANG__", content)) {
         this.onSetLang(content.value, content.date);
         return true;
      }
      if (isMessage("__WATCH_LANG__", content)) {
         this.onWatchLang(data.id, content.id);
         return true;
      }
      if (isMessage("__GET_ATC_ID__", content)) {
         this.onGetATCId(data.id, content.id);
         return true;
      }
      return false;
   }

   private handleDataMessage(data: { id: number, content: MessageType }): boolean {
      const content = data.content;
      if (isMessage("__SYNCED_SETTINGS__", content)) {
         this.onSyncedSettings(content);
         return true;
      }
      if (isMessage("__SETTINGS__", content) || isMessage("__SET_SETTINGS__", content) || isMessage("__GET_SETTINGS__", content)) {
         console.assert(false);
         return true;
      }
      if (isMessage("__GET_FUEL__", content)) {
         this.onGetFuel(data.id, content);
         return true;
      }
      if (isMessage("__CLEAN_PLANE_RECORDS__", content)) {
         this.recordManager.onCleanPlaneRecords();
         return true;
      }
      if (isMessage("__GET_RECORDS__", content)) {
         this.recordManager.onGetPlaneRecords(data.id);
         return true;
      }
      if (isMessage("__GET_DATE__", content)) {
         this.onGetDate(data.id, content);
         return true;
      }
      return false;
   }

   private handleServerMessage(data: { id: number, content: MessageType }) {
      const content = data.content;
      if (isMessage("__HELLO_WORLD__", content)) {
         this.handleHello(data.id);
         return;
      }
      if (this.handleDataMessage(data) || this.handleLangMessage(data)) {
         return;
      }
      this.handleAsyncServerMessage(data);
   }

   private handleAsyncServerMessage(data: { id: number, content: MessageType }) {
      const content = data.content;
      if (this.handleFacilityMessage(data) || this.handleRecordMessage(data) || this.handleExportMessage(data)) {
         return;
      }
      if (isFileResponse(content)) {
         this.onFileResponse(content);
      }
   }

   private handleFacilityMessage(data: { id: number, content: MessageType }): boolean {
      const content = data.content;
      if (isMessage("__GET_FACILITIES__", content)) {
         void this.onGetFacilities(data.id, content).catch(() => undefined);
         return true;
      }
      if (isMessage("__GET_FACILITY__", content)) {
         void this.onGetFacility(data.id, content).catch(() => undefined);
         return true;
      }
      if (isMessage("__GET_ICAOS__", content)) {
         void this.onGetIcaos(data.id, content).catch(() => undefined);
         return true;
      }
      if (isMessage("__GET_LAT_LON__", content)) {
         void this.onGetLatLon(data.id, content).catch(() => undefined);
         return true;
      }
      if (isMessage("__GET_METAR__", content)) {
         void this.onGetMetar(data.id, content).catch(() => undefined);
         return true;
      }
      return false;
   }

   private handleRecordMessage(data: { id: number, content: MessageType }): boolean {
      const content = data.content;
      if (isMessage("__REMOVE_RECORD__", content)) {
         this.recordManager.onRemoveRecord(content);
         return true;
      }
      if (isMessage("__EDIT_RECORD__", content)) {
         this.recordManager.onEditRecord(content);
         return true;
      }
      if (isMessage("__GET_PLANE_BLOB__", content)) {
         this.recordManager.onGetPlaneBlob(data.id, content);
         return true;
      }
      return false;
   }

   private handleExportMessage(data: { id: number, content: MessageType }): boolean {
      const content = data.content;
      if (isMessage("__EXPORT_NAV__", content)) {
         this.onExportNav(content);
         return true;
      }
      if (isMessage("__EXPORT_PDFS__", content)) {
         this.onExportPdfs(data.id, content);
         return true;
      }
      if (isMessage("__PDF_BLOB__", content)) {
         this.onPdfBlob(data.id, content);
         return true;
      }
      return false;
   }

   private connectToServer() {
      if (this.socketTimeout) {
         clearTimeout(this.socketTimeout);
      }
      this.socketTimeout = null;

      if (this.socket) {
         this.socket.close();
         // Leave rooms for socket to be correctly closed
         this.scheduleConnect(SOCKET_CLOSE_DELAY_MS);
         return;
      }

      const serverPort = Number.parseInt(SimVar.GetSimVarValue('L:VFRNAV_SET_PORT', 'number'), 10);
      if (!serverPort) {
         this.scheduleConnect(RECONNECT_DELAY_MS);
         return;
      }

      try {
         this.socket = new WebSocket("ws://localhost:" + serverPort);
         const state = { done: false };
         const onClose = () => {
            if (state.done) {
               return;
            }
            state.done = true;
            this.serverMessageHandler = null;
            this.messageHandler?.({ "__SERVER_STATE__": true, state: false });
            this.socket = null;
            if (this.socketTimeout) {
               clearTimeout(this.socketTimeout);
            }
            this.scheduleConnect(RECONNECT_DELAY_MS);
         };

         this.socket.onmessage = event => {
            const data = JSON.parse(event.data) as { id: number, content: MessageType };
            // Leave room for msfs in case of multiple consecutive messages to avoid blocking the main thread
            // Which may cause stuttering
            setTimeout(() => this.handleServerMessage(data), 0);
         };
         this.socket.onclose = onClose;
         this.socket.onerror = onClose;
         this.socket.onopen = () => {
            this.socket?.send(JSON.stringify({ __HELLO_WORLD__: "EFB" }));
         };
      } catch (e) {
         console.error(e);
         this.scheduleConnect(RECONNECT_DELAY_MS);
      }
   }

   private getFuel() {
      const result: Tank[] = [];

      for (let index = 1; ; ++index) {
         const capacity = SimVar.GetSimVarValue(`FUELSYSTEM TANK CAPACITY:${index}`, 'gallons');
         if (capacity === 0) {
            break;
         }

         result[result.length] = {
            capacity,
            value: SimVar.GetSimVarValue(`FUELSYSTEM TANK TOTAL QUANTITY:${index}`, 'gallons')
         };
      }
      return result
   }

   /**
    * @brief Read the cockpit tablet shortcut from the simulator WASM module.
    *
    * @returns The active shortcut.
    *
    * @throws If the WASM request fails or returns an empty response.
    */
   public async getTabletShortcut(): Promise<string> {
      return this.recordManager.getTabletShortcut();
   }

   /**
    * @brief Execute a joystick binding operation.
    *
    * @param action Operation to perform: read, capture, cancel capture, or clear the binding.
    *
    * @returns The binding label, or an empty string if no binding exists.
    *
    * @throws If the WASM request fails or returns no response.
    */
   public async tabletJoystick(action: TabletJoystickAction): Promise<string> {
      return this.recordManager.tabletJoystick(action);
   }

   /**
    * @brief Apply a cockpit tablet shortcut.
    *
    * @param shortcut Shortcut to apply.
    *
    * @returns The accepted shortcut.
    *
    * @throws If the WASM request fails or returns an empty response.
    */
   public async setTabletShortcut(shortcut: string): Promise<string> {
      return this.recordManager.setTabletShortcut(shortcut);
   }

   public broadCastMessage(message: MessageType) {
      this.messageHandler?.(message);
      this.serverMessageHandler?.(1, message);
   }

   public sendMessage(id: number, message: MessageType) {
      if (id === 0) {
         // id 0 corresponds to the EFB instance within the simulator.
         this.messageHandler?.(message);
      } else {
         // Other ids correspond to server instances (Web Browser, executable EFBs).
         this.serverMessageHandler?.(id, message);
      }
   }

   async getMetar(ident: string, lat: number, lon: number): Promise<MetarResult> {
      const result: MetarResult = {
         icao: ident
      };


      return Promise.all([this.facilityLoader.getMetar(ident).then(metar => {
         result.metar = metar?.metarString
         if (metar?.cavok) {
            result.cavok = (result.cavok ?? true) && metar.cavok;
         }
      }), this.facilityLoader.getTaf(ident).then(taf => {
         result.taf = taf?.tafString
         if (taf?.cavok) {
            result.cavok = (result.cavok ?? true) && taf.cavok;
         }
      }), this.facilityLoader.searchTaf(lat, lon).then(taf => {
         result.localTaf = taf?.tafString
      }), this.facilityLoader.searchMetar(lat, lon).then(metar => {
         result.localMetar = metar?.metarString
      })]).catch(e => {
         console.error(e)
      }).then(() => result);
   }

   async getIcaos(name: string): Promise<string[]> {
      const matches = await this.facilityLoader.searchByIdent(FacilitySearchType.Airport, name.toUpperCase(), 10);
      const result = [...new Set(matches.map(value => value.substring(ICAO_OFFSET)))];
      result.sort((a, b) => a.localeCompare(b));
      return result.map(value => value.replace(' ', ''));
   }

   async getLatLon(name: string): Promise<{ lat: number, lon: number }> {
      const result = await this.facilityLoader.getFacility(FacilityType.Airport, ('A      ' + name).padEnd(ICAO_FIELD_WIDTH, ' '));
      return { lat: result.lat, lon: result.lon };
   }

   async getFacilitiesList(id: number, lat: number, lon: number): Promise<Set<string>> {
      let manager = this.facilityManager.get(id);
      if (!manager) {
         manager = new FacilityManager(this.facilityLoader);
         this.facilityManager.set(id, manager);
      }

      return manager.getFacilitiesList(lat, lon);
   }

   async getFacility(id: number, icao: string): Promise<AirportFacility> {
      let manager = this.facilityManager.get(id);
      if (!manager) {
         manager = new FacilityManager(this.facilityLoader);
         this.facilityManager.set(id, manager);
      }

      return manager.getFacility(icao);
   }

   /**
    * @brief Settings exposed to the embedded app, with the synchronised leaves applied.
    *
    * @returns The stored settings, overlaid with the leaves merged with the other clients.
    */
   GetSettings() {
      const storedSettings = GetStoredSetting("settings", SETTINGS_RECORD);
      if (storedSettings) {
         const settings = fill(storedSettings, SharedSettingsRecord.defaultValues);

         // Patch SIA AZBA addresses with default values (legacy support)
         settings.SIAAZBAAddr = SharedSettingsRecord.defaultValues.SIAAZBAAddr;
         settings.SIAAZBADateAddr = SharedSettingsRecord.defaultValues.SIAAZBADateAddr;
         settings.SIAAuth = SharedSettingsRecord.defaultValues.SIAAuth;

         // The synchronised settings live in their own timestamped store.
         return overlaySynced(settings, this.syncedSettings, knownSyncedPaths(this.syncedSettings));
      }

      return SharedSettingsRecord.defaultValues;
   }

   onGetSettings(id: number, mId: number) {
      const settings = this.GetSettings();

      if (settings) {
         this.sendMessage(id, {
            __SETTINGS__: true,

            id: mId,
            result: settings
         });
      }
   }

   onGetFuel(id: number, message: GetFuel) {
      this.sendMessage(id, {
         __FUEL__: true,

         id: message.id,
         result: this.getFuel()
      });
   }

   onGetDate(id: number, message: GetDate) {
      // Offset between year 1 and Unix epoch (1970-01-01)
      const EPOCH_OFFSET_SECONDS = 62135596800;
      const unixSeconds = SimVar.GetSimVarValue("E:ABSOLUTE TIME", "Seconds") - EPOCH_OFFSET_SECONDS;
      const offset = SimVar.GetSimVarValue("E:TIME ZONE OFFSET", "Seconds");

      this.sendMessage(id, {
         __DATE_RESPONSE__: true,

         id: message.id,
         result: {
            date: unixSeconds * 1000,
            timezone: offset * 1000
         }
      });
   }

   onGetLang(id: number, mId: number) {
      const lang = GetStoredSetting("Language", LANGUAGE_RECORD) ?? '';

      this.sendMessage(id, {
         __GET_LANG_RESPONSE__: true,

         id: mId,
         result: lang,
         date: this.getLangDate()
      });
   }

   private getLangDate(): number {
      return GetStoredSetting("LanguageDate", LANGUAGE_DATE_RECORD) ?? 0;
   }

   onSetLang(lang: string, date: number, notify = true) {
      // Last-write-wins: a selection queued before a reconnection, or a slower peer,
      // must not override a more recent one.
      if (date < this.getLangDate()) {
         return;
      }

      SetStoredSetting("Language", lang, LANGUAGE_RECORD);
      SetStoredSetting("LanguageDate", date, LANGUAGE_DATE_RECORD);

      for (const [id, mId] of this.langWatchers) {
         this.sendMessage(id, {
            __GET_LANG_RESPONSE__: true,

            id: mId,
            result: lang,
            date
         });
      }

      if (notify) {
         this.serverMessageHandler?.(1, { __GET_LANG_RESPONSE__: true, id: 0, result: lang, date });
      }
      this.langWatchers = [];
   }

   onWatchLang(id: number, mId: number) {
      this.langWatchers.push([id, mId]);
   }

   onGetATCId(id: number, mId: number) {
      this.sendMessage(id, {
         __ATC_ID_RESPONSE__: true,

         id: mId,
         result: SimVar.GetSimVarValue("ATC ID", "String")
      });
   }

   onGetServerState(id: number) {
      this.sendMessage(id, { __SERVER_STATE__: true, state: !!this.serverMessageHandler })
   }

   async onGetFacilities(id: number, message: GetFacilities) {
      const list = await this.getFacilitiesList(id, message.lat, message.lon);
      this.sendMessage(id, {
         __FACILITIES__: true,

         id: message.id,
         result: Array.from(list.values())
      });
   }

   async onGetFacility(id: number, message: GetFacility) {
      const facility = await this.getFacility(id, message.icao);
      this.sendMessage(id, {
         __FACILITY__: true,

         id: message.id,
         result: JSON.stringify(facility)
      });
   }

   async onGetIcaos(id: number, message: GetICAOS) {
      const list = await this.getIcaos(message.icao);
      this.sendMessage(id, {
         __ICAOS__: true,

         id: message.id,
         result: Array.from(list.values())
      });
   }

   async onGetLatLon(id: number, message: GetLatLon) {
      const result = await this.getLatLon(message.icao);
      this.sendMessage(id, {
         __LAT_LON__: true,

         id: message.id,
         result: { icao: message.icao, ...result }
      });
   }

   async onGetMetar(id: number, message: GetMetar) {
      this.sendMessage(id, {
         __METAR__: true,

         id: message.id,
         result: await this.getMetar(message.icao, message.lat, message.lon)
      });
   }

   onSharedSettings(message: Settings) {
      SetStoredSetting("settings", message.result, SETTINGS_RECORD);
   }

   onExportNav(message: ExportNav) {
      this.messageHandler?.(message);
   }

   onExportPdfs(id: number, message: ExportPdfs) {
      // Save the id to be able to send the acknowledgment back to the correct requester
      this.messageHandler?.({ ...message, id });
   }

   onPdfBlob(id: number, message: PdfBlob) {
      this.messageHandler?.({ ...message, pdf_id: id });
   }

   onPdfProcessed(message: PdfProcessed) {
      this.sendMessage(message.id, message);
   }

   onFileResponse(message: FileResponseMessage) {
      this.messageHandler?.(message);
   }

   onGetFile(message: GetFile) {
      this.serverMessageHandler?.(1, message);
   }

   onOpenFile(message: OpenFile) {
      if (this.serverMessageHandler) {
         this.serverMessageHandler(1, message);
      } else {
         this.messageHandler?.({ __OPEN_FILE_RESPONSE__: true, id: message.id, result: "" });
      }
   }

   onSaveFile(message: SaveFile) {
      if (this.serverMessageHandler) {
         this.serverMessageHandler(1, message);
      } else {
         this.messageHandler?.({ __SAVE_FILE_RESPONSE__: true, id: message.id, result: "" });
      }
   }

   onFileExists(message: FileExist) {
      this.serverMessageHandler?.(1, message);
   }

};

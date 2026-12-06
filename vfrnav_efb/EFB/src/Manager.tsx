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
import { DefaultDeviationPreset, DeleteDeviationPreset, SetDeviationCurve as DeviationCurve, DeviationPresets, GetDeviationPresets } from "@shared/Deviation";
import { AirportFacility, GetFacilities, GetFacility, GetICAOS, GetLatLon, GetMetar, MetarResult } from "@shared/Facilities";
import { FileBlob, FileExist, FileExistResponse, GetFile, GetFileResponse, OpenFile, OpenFileResponse } from "@shared/Files";
import { DefaultFuelPreset, DeleteFuelPreset, SetFuelCurve as FuelCurve, FuelPresets, GetFuel, GetFuelPresets, Tank } from "@shared/Fuel";
import { isMessage, MessageType } from "@shared/MessageHandler";
import { ExportNav } from "@shared/NavData";
import { ExportPdfs, PdfBlob, PdfProcessed } from "@shared/Pdfs";
import { Settings, SharedSettings, SharedSettingsRecord } from "@shared/Settings";
import { fill } from "@shared/Types";
import { RecordManager } from './RecordManager';
import { FacilityManager } from "./FacilitiesManager";
import { GetDate } from "@shared/Date";

export class Manager {
   private readonly facilityLoader: FacilityLoader;
   private readonly facilityManager = new Map<number, FacilityManager>();

   private socket: WebSocket | undefined;
   private socketTimeout: NodeJS.Timeout | undefined;
   private messageHandler: ((_message: MessageType) => void) | undefined = undefined
   private serverMessageHandler: ((_id: number, _message: MessageType) => void) | undefined = undefined

   private readonly fuelPresets = new Map<string, FuelCurve>()
   private defaultFuelPreset: { name: string, date: number } | undefined = undefined
   private fuelPresetsInit = true

   private readonly deviationPresets = new Map<string, DeviationCurve>()
   private defaultDeviationPreset: { name: string, date: number } | undefined = undefined
   private deviationPresetsInit = true;

   public readonly recordManager = new RecordManager(this);

   private langWatchers: [number, number][] = [];


   constructor(private readonly bus: EventBus) {
      this.facilityLoader = new FacilityLoader(FacilityRepository.getRepository(this.bus));
      this.facilityManager.set(0, new FacilityManager(this.facilityLoader));

      this.loadFuelPresets();
      this.loadDefaultFuelPreset();
      this.loadDeviationPresets();
      this.loadDefaultDeviationPreset();

      this.recordManager.requestServerPort().catch((error: unknown) => {
         console.error("Failed to request the server port", error);
      });
      this.connectToServer();
   }

   private loadFuelPresets() {
      const presetsStr = GetStoredData("fuel-presets");
      if (presetsStr === '') {
         this.fuelPresetsInit = false;
         return
      }

      const presets = JSON.parse(presetsStr as string);

      if (!Array.isArray(presets)) {
         this.fuelPresetsInit = false;
         return
      }

      this.fuelPresets.clear();
      for (const preset of (presets as FuelCurve[])) {
         this.fuelPresets.set(preset.name, preset)
      }
   }

   private saveFuelPresets() {
      SetStoredData('fuel-presets', JSON.stringify(Array.from(this.fuelPresets.values())
         .filter(elem => elem.curve.length)))
   }

   private loadDefaultFuelPreset() {
      this.defaultFuelPreset = {
         name: GetStoredData("fuel-preset.default") as string,
         date: 0
      };
      if (this.defaultFuelPreset.name === '') {
         this.defaultFuelPreset = undefined
      }
   }

   private saveDefaultFuelPreset() {
      if (this.defaultFuelPreset) {
         SetStoredData('fuel-preset.default', this.defaultFuelPreset.name)
      } else {
         DeleteStoredData('fuel-preset.default')
      }
   }


   private loadDeviationPresets() {
      const presetsStr = GetStoredData("deviation-presets");
      if (presetsStr === '') {
         this.deviationPresetsInit = false;
         return
      }

      const presets = JSON.parse(presetsStr as string);

      if (!Array.isArray(presets)) {
         this.deviationPresetsInit = false;
         return
      }

      this.deviationPresets.clear();
      for (const preset of (presets as DeviationCurve[])) {
         this.deviationPresets.set(preset.name, preset)
      }
   }

   private saveDeviationPresets() {
      SetStoredData('deviation-presets', JSON.stringify(Array.from(this.deviationPresets.values())
         .filter(elem => elem.curve.length)))
   }

   private loadDefaultDeviationPreset() {
      this.defaultDeviationPreset = {
         name: GetStoredData("deviation-preset.default") as string,
         date: 0
      };
      if (this.defaultDeviationPreset.name === '') {
         this.defaultDeviationPreset = undefined
      }
   }

   private saveDefaultDeviationPreset() {
      if (this.defaultDeviationPreset) {
         SetStoredData('deviation-preset.default', this.defaultDeviationPreset.name)
      } else {
         DeleteStoredData('deviation-preset.default')
      }
   }

   public get isServerConnected() {
      return !!this.serverMessageHandler;
   }

   openEFB(messageHandler: (_: MessageType) => void) {
      this.messageHandler = messageHandler;
   }

   closeEFB() {
      this.messageHandler = undefined;
   }

   private connectToServer() {
      if (this.socketTimeout) {
         clearTimeout(this.socketTimeout);
      }
      this.socketTimeout = undefined;

      if (this.socket) {
         this.socket.close();

         // Leave rooms for socket to be correctly closed
         this.socketTimeout = setTimeout(this.connectToServer.bind(this), 1000);
         return;
      }

      const serverPort = Number.parseInt(SimVar.GetSimVarValue('L:VFRNAV_SET_PORT', 'number'), 10);

      if (serverPort) {
         try {
            this.socket = new WebSocket("ws://localhost:" + serverPort);

            const onClose = () => {
               if (!state.done) {
                  state.done = true;
                  this.serverMessageHandler = undefined;
                  this.messageHandler?.({
                     "__SERVER_STATE__": true,

                     state: false
                  });

                  this.socket = undefined;
                  if (this.socketTimeout) {
                     clearTimeout(this.socketTimeout)
                  }
                  this.socketTimeout = setTimeout(this.connectToServer.bind(this), 5000);
               }
            }

            const state = {
               done: false
            };

            this.socket.onmessage = (event) => {
               const data = (JSON.parse(event.data) as {
                  id: number,
                  content: MessageType
               });

               // Leave room for msfs in case of multiple consecutive messages to avoid blocking the main thread
               // Which may cause stuttering
               setTimeout(() => {
                  if (isMessage("__HELLO_WORLD__", data.content)) {
                     console.assert(data.id === 1);
                     // Message sent by the Server

                     this.serverMessageHandler = (id: number, message: MessageType) => {
                        this.socket?.send(JSON.stringify({
                           id: id,
                           content: message
                        }))
                     };

                     this.messageHandler?.({
                        "__SERVER_STATE__": true,

                        state: true
                     });

                     // Reconnection: push our stored language so the server can adopt
                     // it when it is the newest selection (last-write-wins by date).
                     const storedLang = GetStoredData("Language") as string | undefined;
                     if (storedLang) {
                        this.serverMessageHandler?.(1, {
                           "__SET_LANG__": true,

                           value: storedLang,
                           date: this.getLangDate()
                        });
                     }

                     this.recordManager.onGetPlaneRecords(1);
                  } else if (isMessage("__SETTINGS__", data.content)) {
                     console.assert(false);
                  } else if (isMessage("__SET_SETTINGS__", data.content)) {
                     console.assert(false);
                  } else if (isMessage("__GET_SETTINGS__", data.content)) {
                     console.assert(false);
                  } else if (isMessage("__GET_FUEL__", data.content)) {
                     this.onGetFuel(data.id, data.content);
                  } else if (isMessage("__CLEAN_PLANE_RECORDS__", data.content)) {
                     this.recordManager.onCleanPlaneRecords();
                  } else if (isMessage("__GET_RECORDS__", data.content)) {
                     this.recordManager.onGetPlaneRecords(data.id);
                  } else if (isMessage("__GET_DATE__", data.content)) {
                     this.onGetDate(data.id, data.content);
                  } else if (isMessage("__GET_LANG__", data.content)) {
                     this.onGetLang(data.id, data.content.id);
                  } else if (isMessage("__GET_LANG_RESPONSE__", data.content)) {
                     console.assert(data.id === 1);
                     this.onSetLang(data.content.result, data.content.date, false);
                  } else if (isMessage("__SET_LANG__", data.content)) {
                     this.onSetLang(data.content.value, data.content.date);
                  } else if (isMessage("__WATCH_LANG__", data.content)) {
                     this.onWatchLang(data.id, data.content.id);
                  } else if (isMessage("__GET_ATC_ID__", data.content)) {
                     this.onGetATCId(data.id, data.content.id);
                  } else if (isMessage("__GET_FACILITIES__", data.content)) {
                     this.onGetFacilities(data.id, data.content);
                  } else if (isMessage("__GET_FACILITY__", data.content)) {
                     this.onGetFacility(data.id, data.content);
                  } else if (isMessage("__GET_ICAOS__", data.content)) {
                     this.onGetIcaos(data.id, data.content);
                  } else if (isMessage("__GET_LAT_LON__", data.content)) {
                     this.onGetLatLon(data.id, data.content);
                  } else if (isMessage("__GET_METAR__", data.content)) {
                     this.onGetMetar(data.id, data.content);
                  } else if (isMessage("__REMOVE_RECORD__", data.content)) {
                     this.recordManager.onRemoveRecord(data.content);
                  } else if (isMessage("__EDIT_RECORD__", data.content)) {
                     this.recordManager.onEditRecord(data.content);
                  } else if (isMessage("__GET_PLANE_BLOB__", data.content)) {
                     this.recordManager.onGetPlaneBlob(data.id, data.content);
                  } else if (isMessage("__EXPORT_NAV__", data.content)) {
                     this.onExportNav(data.content);
                  } else if (isMessage("__FUEL_PRESETS__", data.content)) {
                     this.onFuelPresets(data.id, data.content);
                  } else if (isMessage("__GET_FUEL_PRESETS__", data.content)) {
                     this.onGetFuelPresets(data.id, data.content);
                  } else if (isMessage("__DELETE_FUEL_PRESET__", data.content)) {
                     this.onDeleteFuelPreset(data.content);
                  } else if (isMessage("__FUEL_CURVE__", data.content)) {
                     this.onFuelCurve(data.id, data.content);
                  } else if (isMessage("__DEFAULT_FUEL_PRESET__", data.content)) {
                     this.onDefaultFuelPreset(data.id, data.content)
                  } else if (isMessage("__DEVIATION_PRESETS__", data.content)) {
                     this.onDeviationPresets(data.id, data.content);
                  } else if (isMessage("__GET_DEVIATION_PRESETS__", data.content)) {
                     this.onGetDeviationPresets(data.id, data.content);
                  } else if (isMessage("__DELETE_DEVIATION_PRESET__", data.content)) {
                     this.onDeleteDeviationPreset(data.content);
                  } else if (isMessage("__DEVIATION_CURVE__", data.content)) {
                     this.onDeviationCurve(data.id, data.content);
                  } else if (isMessage("__DEFAULT_DEVIATION_PRESET__", data.content)) {
                     this.onDefaultDeviationPreset(data.id, data.content)
                  } else if (isMessage("__EXPORT_PDFS__", data.content)) {
                     this.onExportPdfs(data.id, data.content);
                  } else if (isMessage("__PDF_BLOB__", data.content)) {
                     this.onPdfBlob(data.id, data.content);
                  } else if (isMessage("__GET_FILE_RESPONSE__", data.content)
                     || isMessage("__OPEN_FILE_RESPONSE__", data.content)
                     || isMessage("__FILE_EXISTS_RESPONSE__", data.content)
                     || isMessage("__FILE_BLOB__", data.content)) {
                     this.onFileResponse(data.content);
                  }
               }, 0);
            };

            this.socket.onclose = () => {
               onClose()
            };

            this.socket.onerror = () => {
               onClose();
            }

            this.socket.onopen = () => {
               this.socket?.send(JSON.stringify({
                  __HELLO_WORLD__: "EFB"
               }));
            };
         } catch (e) {
            console.error(e);
            this.socketTimeout = setTimeout(this.connectToServer.bind(this), 5000);
         }
      } else {
         this.socketTimeout = setTimeout(this.connectToServer.bind(this), 5000);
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
            capacity: capacity,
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
   public async tabletJoystick(action: "get" | "capture" | "cancel" | "clear"): Promise<string> {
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
      const result = [...new Set((await this.facilityLoader.searchByIdent(FacilitySearchType.Airport, name.toUpperCase(), 10)).map(value => value.substring(7)))];
      result.sort((a, b) => a.localeCompare(b));
      return result.map(value => value.replace(' ', ''));
   }

   async getLatLon(name: string): Promise<{ lat: number, lon: number }> {
      const result = await this.facilityLoader.getFacility(FacilityType.Airport, ('A      ' + name).padEnd(12, ' '));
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

   GetSettings() {
      const storedSettings = GetStoredData("settings");
      if (storedSettings) {
         const settings = fill(JSON.parse(storedSettings as string) as SharedSettings, SharedSettingsRecord.defaultValues);

         // Patch SIA AZBA addresses with default values (legacy support)
         settings.SIAAZBAAddr = SharedSettingsRecord.defaultValues.SIAAZBAAddr;
         settings.SIAAZBADateAddr = SharedSettingsRecord.defaultValues.SIAAZBADateAddr;
         settings.SIAAuth = SharedSettingsRecord.defaultValues.SIAAuth;

         return settings;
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
      const lang = GetStoredData("Language");

      this.sendMessage(id, {
         __GET_LANG_RESPONSE__: true,

         id: mId,
         result: lang,
         date: this.getLangDate()
      });
   }

   private getLangDate(): number {
      const date = Number(GetStoredData("LanguageDate"));
      return Number.isNaN(date) ? 0 : date;
   }

   onSetLang(lang: string, date: number, notify = true) {
      // Last-write-wins: a selection queued before a reconnection, or a slower peer,
      // must not override a more recent one.
      if (date < this.getLangDate()) {
         return;
      }

      SetStoredData("Language", lang);
      SetStoredData("LanguageDate", date.toString());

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
      SetStoredData("settings", JSON.stringify(message.result));
   }

   onExportNav(message: ExportNav) {
      this.messageHandler?.(message);
   }

   onFuelPresets(id: number, message: FuelPresets) {
      console.assert(id === 1 || id === 0);

      if (id === 0) {
         // From EFB

         if (this.fuelPresetsInit) {
            this.fuelPresetsInit = false

            message.data.forEach(preset => {
               if (preset.remove) {
                  const elem = this.fuelPresets.get(preset.name)
                  if (elem) {
                     this.sendMessage(0, {
                        __FUEL_CURVE__: true,

                        name: elem.name,
                        date: elem.date,
                        curve: elem.curve
                     })
                  }
               } else {
                  const elem = this.fuelPresets.get(preset.name)

                  if (elem) {
                     this.sendMessage(0, {
                        __FUEL_CURVE__: true,

                        name: elem.name,
                        date: elem.date,
                        curve: elem.curve
                     })
                  } else {
                     this.sendMessage(0, {
                        __DELETE_FUEL_PRESET__: true,

                        name: preset.name,
                        date: preset.date,
                     })
                  }
               }
            })

            this.fuelPresets.forEach(preset => {
               const elem = message.data.find(elem => elem.name === preset.name);

               if (!elem) {
                  this.sendMessage(0, {
                     __FUEL_CURVE__: true,

                     name: preset.name,
                     date: preset.date,
                     curve: preset.curve
                  })
               }
            })
         } else {
            this.fuelPresets.clear();
            message.data.forEach(preset => {
               if (preset.remove) {
                  this.fuelPresets.set(preset.name, {
                     __FUEL_CURVE__: true,

                     name: preset.name,
                     date: preset.date,
                     curve: []
                  })
               } else {
                  // Will be updated later on fuel curve message
                  this.sendMessage(0, {
                     __GET_FUEL_CURVE__: true,

                     name: preset.name
                  })
               }
            })

            this.saveFuelPresets()
         }

         this.sendMessage(1, {
            __FUEL_PRESETS__: true,

            data: Array.from(this.fuelPresets.values()).map(preset => ({
               name: preset.name,
               date: preset.date,
               remove: preset.curve.length === 0
            }))
         })

         if (this.defaultFuelPreset) {
            this.sendMessage(0, {
               __DEFAULT_FUEL_PRESET__: true,

               ...this.defaultFuelPreset
            })
         }
      } else {
         console.assert(false)
      }
   }

   onGetFuelPresets(id: number, message: GetFuelPresets) {
      console.assert(id === 1);
      this.sendMessage(0, message)
   }

   onDeleteFuelPreset(message: DeleteFuelPreset) {
      // From Server

      const preset = this.fuelPresets.get(message.name)

      if (preset) {
         if (preset.date < message.date) {
            this.fuelPresets.delete(message.name)
            this.saveFuelPresets();

            this.sendMessage(0, message)
         } else {
            this.sendMessage(1, {
               __FUEL_PRESETS__: true,

               data: Array.from(this.fuelPresets.values()).map(elem => ({
                  name: elem.name,
                  date: elem.date,
                  remove: elem.curve.length === 0
               }))
            })
         }
      }
   }

   onDefaultFuelPreset(id: number, message: DefaultFuelPreset) {
      if (message.date > (this.defaultFuelPreset?.date ?? (message.date - 1))) {
         this.defaultFuelPreset = { name: message.name, date: message.date };
         this.saveDefaultFuelPreset();

         if (id === 0) {
            this.sendMessage(1, message)
         } else {
            console.assert(id === 1)
            this.sendMessage(0, message)
         }
      } else if (message.date < this.defaultFuelPreset!.date) {
         console.assert(id === 1)
         this.sendMessage(1, {
            __DEFAULT_FUEL_PRESET__: true,

            name: this.defaultFuelPreset!.name,
            date: this.defaultFuelPreset!.date
         })
      }
   }

   onFuelCurve(id: number, message: FuelCurve) {
      if (id === 0) {
         // From EFB

         this.fuelPresets.set(message.name, {
            __FUEL_CURVE__: true,

            name: message.name,
            date: message.date,
            curve: message.curve
         })

         this.saveFuelPresets();
         this.sendMessage(1, message)
      } else {
         // From Server

         console.assert(id === 1);

         const preset = this.fuelPresets.get(message.name);
         if (preset) {
            if (preset.date < message.date) {
               preset.date = message.date;
               preset.curve = message.curve;

               this.saveFuelPresets();
               this.sendMessage(0, message)
            } else {
               this.sendMessage(1, {
                  __FUEL_PRESETS__: true,

                  data: Array.from(this.fuelPresets.values()).map(elem => ({
                     name: elem.name,
                     date: elem.date,
                     remove: elem.curve.length === 0
                  }))
               })

               if (this.defaultFuelPreset) {
                  this.sendMessage(1, {
                     __DEFAULT_FUEL_PRESET__: true,

                     ...this.defaultFuelPreset
                  })
               }
            }
         } else {
            this.fuelPresets.set(message.name, {
               __FUEL_CURVE__: true,

               name: message.name,
               date: message.date,
               curve: message.curve
            });

            this.saveFuelPresets();
            this.sendMessage(0, message)
         }
      }
   }





   onDeviationPresets(id: number, message: DeviationPresets) {
      console.assert(id === 1 || id === 0);

      if (id === 0) {
         // From EFB

         if (this.deviationPresetsInit) {
            this.deviationPresetsInit = false

            message.data.forEach(preset => {
               if (preset.remove) {
                  const elem = this.deviationPresets.get(preset.name)
                  if (elem) {
                     this.sendMessage(0, {
                        __DEVIATION_CURVE__: true,

                        name: elem.name,
                        date: elem.date,
                        curve: elem.curve
                     })
                  }
               } else {
                  const elem = this.deviationPresets.get(preset.name)

                  if (elem) {
                     this.sendMessage(0, {
                        __DEVIATION_CURVE__: true,

                        name: elem.name,
                        date: elem.date,
                        curve: elem.curve
                     })
                  } else {
                     this.sendMessage(0, {
                        __DELETE_DEVIATION_PRESET__: true,

                        name: preset.name,
                        date: preset.date,
                     })
                  }
               }
            })

            this.deviationPresets.forEach(preset => {
               const elem = message.data.find(elem => elem.name === preset.name);

               if (!elem) {
                  this.sendMessage(0, {
                     __DEVIATION_CURVE__: true,

                     name: preset.name,
                     date: preset.date,
                     curve: preset.curve
                  })
               }
            })
         } else {
            this.deviationPresets.clear();
            message.data.forEach(preset => {
               if (preset.remove) {
                  this.deviationPresets.set(preset.name, {
                     __DEVIATION_CURVE__: true,

                     name: preset.name,
                     date: preset.date,
                     curve: []
                  })
               } else {
                  // Will be updated later on deviation curve message
                  this.sendMessage(0, {
                     __GET_DEVIATION_CURVE__: true,

                     name: preset.name
                  })
               }
            })

            this.saveDeviationPresets()
         }

         this.sendMessage(1, {
            __DEVIATION_PRESETS__: true,

            data: Array.from(this.deviationPresets.values()).map(preset => ({
               name: preset.name,
               date: preset.date,
               remove: preset.curve.length === 0
            }))
         })

         if (this.defaultDeviationPreset) {
            this.sendMessage(0, {
               __DEFAULT_DEVIATION_PRESET__: true,

               ...this.defaultDeviationPreset
            })
         }
      } else {
         console.assert(false)
      }
   }

   onGetDeviationPresets(id: number, message: GetDeviationPresets) {
      console.assert(id === 1);
      this.sendMessage(0, message)
   }

   onDeleteDeviationPreset(message: DeleteDeviationPreset) {
      // From Server

      const preset = this.deviationPresets.get(message.name)

      if (preset) {
         if (preset.date < message.date) {
            this.deviationPresets.delete(message.name)
            this.saveDeviationPresets();

            this.sendMessage(0, message)
         } else {
            this.sendMessage(1, {
               __DEVIATION_PRESETS__: true,

               data: Array.from(this.deviationPresets.values()).map(elem => ({
                  name: elem.name,
                  date: elem.date,
                  remove: elem.curve.length === 0
               }))
            })
         }
      }
   }

   onDefaultDeviationPreset(id: number, message: DefaultDeviationPreset) {
      if (message.date > (this.defaultDeviationPreset?.date ?? (message.date - 1))) {
         this.defaultDeviationPreset = { name: message.name, date: message.date };
         this.saveDefaultDeviationPreset();

         if (id === 0) {
            this.sendMessage(1, message)
         } else {
            console.assert(id === 1)
            this.sendMessage(0, message)
         }
      } else if (message.date < this.defaultDeviationPreset!.date) {
         console.assert(id === 1)
         this.sendMessage(1, {
            __DEFAULT_DEVIATION_PRESET__: true,

            name: this.defaultDeviationPreset!.name,
            date: this.defaultDeviationPreset!.date
         })
      }
   }

   onDeviationCurve(id: number, message: DeviationCurve) {
      if (id === 0) {
         // From EFB

         this.deviationPresets.set(message.name, {
            __DEVIATION_CURVE__: true,

            name: message.name,
            date: message.date,
            curve: message.curve
         })

         this.saveDeviationPresets();
         this.sendMessage(1, message)
      } else {
         // From Server

         console.assert(id === 1);

         const preset = this.deviationPresets.get(message.name);
         if (preset) {
            if (preset.date < message.date) {
               preset.date = message.date;
               preset.curve = message.curve;

               this.saveDeviationPresets();
               this.sendMessage(0, message)
            } else {
               this.sendMessage(1, {
                  __DEVIATION_PRESETS__: true,

                  data: Array.from(this.deviationPresets.values()).map(elem => ({
                     name: elem.name,
                     date: elem.date,
                     remove: elem.curve.length === 0
                  }))
               })

               if (this.defaultDeviationPreset) {
                  this.sendMessage(1, {
                     __DEFAULT_DEVIATION_PRESET__: true,

                     ...this.defaultDeviationPreset
                  })
               }
            }
         } else {
            this.deviationPresets.set(message.name, {
               __DEVIATION_CURVE__: true,

               name: message.name,
               date: message.date,
               curve: message.curve
            });

            this.saveDeviationPresets();
            this.sendMessage(0, message)
         }
      }
   }

   onExportPdfs(id: number, message: ExportPdfs) {
      // Save the id to be able to send the acknowledgment back to the correct requester
      this.messageHandler?.({ ...message, id: id });
   }

   onPdfBlob(id: number, message: PdfBlob) {
      this.messageHandler?.({ ...message, pdf_id: id });
   }

   onPdfProcessed(message: PdfProcessed) {
      this.sendMessage(message.id, message);
   }

   onFileResponse(message: GetFileResponse | FileExistResponse | OpenFileResponse | FileBlob) {
      this.messageHandler?.(message);
   }

   onGetFile(message: GetFile) {
      this.serverMessageHandler?.(1, message);
   }

   onOpenFile(message: OpenFile) {
      this.serverMessageHandler?.(1, message);
   }

   onFileExists(message: FileExist) {
      this.serverMessageHandler?.(1, message);
   }

};

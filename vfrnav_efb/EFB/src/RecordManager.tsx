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

import { EditRecord, encodePlaneBlob, GetPlaneBlob, PlanePos, PlaneRecord, PlaneRecordsRecord, RemoveRecord } from "@shared/PlanPos";
import { WasmComm } from "./WasmComm";
import { Manager } from "./Manager";
import { fill } from "@shared/Types";
const MAX_RECORDED_POSITIONS = 3000;
const MIN_RECORD_DURATION_MS = 5000;
const MAX_STORED_FLIGHTS = 15;



export class RecordManager {
   private readonly wasmComm = new WasmComm();

   private promise = Promise.resolve();

   private readonly planePosBlob: PlanePos[] = [];
   private currentRecord: PlaneRecord | undefined = undefined;
   private flighStartDate: number | undefined = undefined;
   private blobId = this.GetCurrentBlobID();
   private flying = false;

   private readonly flights: Promise<PlaneRecord[]> = (async () => {
      const flightsStr = GetStoredData("flights");
      if (flightsStr) {
         if (flightsStr === '') {
            DeleteStoredData("flights");
            return []
         }

         const flights = JSON.parse(flightsStr as string);
         if (!Array.isArray(flights)) {
            DeleteStoredData("flights");
            return []
         }
         console.log("Applying cloud error fix for plane records leaks"); // NOSONAR: diagnostic logging is intentional

         // Fix for cloud error due to plane records leaks on previous versions
         let max = flights.reduce((acc, record) => Math.max(acc, record.id), -1);
         let start = 0;

         // Recursively delete records in batches until all leaked records are deleted
         do {
            for (let id = start; id <= max; ++id) {
               if (GetStoredData(`record-${id}`)) {
                  DeleteStoredData(`record-${id}`);
               }
            }

            start = max + 1;
            max += 100;
         } while ((SearchStoredData("record-") as string[]).length);

         DeleteStoredData("flights");
         console.log("Cloud error fix applied"); // NOSONAR: diagnostic logging is intentional
      }

      return this.GetFlights();
   })();


   constructor(private readonly manager: Manager) {
      this.manager = manager;

      setInterval(this.fetchPosition.bind(this), 100);
   }

   requestServerPort() {
      return this.wasmComm.callWasm("VFRNAV_GET_PORT", "");
   }

   private encodePayload(key: string, data = "") {
      return `${key}:${data}`;
   }

   private decodeBlobPayload(payload: string) {
      const sepIndex = payload.indexOf(":");
      if (sepIndex === -1) {
         console.error(`Received malformed blob payload: ${payload}`); // NOSONAR: diagnostic logging is intentional
         return undefined;
      }

      return {
         key: payload.substring(0, sepIndex),
         data: payload.substring(sepIndex + 1)
      };
   }

   private async StoreLastSavedBlobID(id: number) {
      await this.wasmComm.callWasm("VFRNAV_STORE_LAST_SAVED_BLOB_ID", id.toString())
   }

   private async GetCurrentBlobID() {
      const result = await this.wasmComm.callWasm("VFRNAV_GET_CURRENT_BLOB_ID", "")
      return result ? Number.parseInt(result, 10) : 0;
   }

   private async StoreCurrentBlobID(id: number) {
      await this.wasmComm.callWasm("VFRNAV_STORE_CURRENT_BLOB_ID", id.toString())
   }

   private async StoreFlights(flights: PlaneRecord[]) {
      await this.wasmComm.callWasm("VFRNAV_STORE_FLIGHTS", JSON.stringify(flights));
   }

   private async GetFlights(): Promise<PlaneRecord[]> {
      const flights = await this.wasmComm.callWasm("VFRNAV_GET_FLIGHTS", "");

      if (flights) {
         return JSON.parse(flights);
      }

      return [];
   }

   private async saveBlobToDisk(key: string, data: string) {
      await this.wasmComm
         .callWasm("VFRNAV_STORE_BLOB", this.encodePayload(key, data))
         .catch(error => {
            console.error(`Cannot save blob to disk with key ${key}`, error); // NOSONAR: diagnostic logging is intentional
         });
   }

   private async deleteBlobFromDisk(key: string) {
      await this.wasmComm
         .callWasm("VFRNAV_DELETE_BLOB", this.encodePayload(key))
         .catch(error => {
            console.error(`Cannot delete blob from disk with key ${key}`, error); // NOSONAR: diagnostic logging is intentional
         });
   }

   private async getBlobFromDisk(key: string) {
      return this.wasmComm
         .callWasm("VFRNAV_GET_BLOB", this.encodePayload(key))
         .then(response => {
            if (response) {
               const payload = this.decodeBlobPayload(response);

               if (payload) {
                  console.assert(payload.key === key);
                  return payload.data;
               }
            }

            console.error(`Received malformed blob response for key ${key}: ${response}`); // NOSONAR: diagnostic logging is intentional
            return undefined;
         })
         .catch(error => {
            console.error(`Cannot load blob from disk with key ${key}`, error); // NOSONAR: diagnostic logging is intentional
            return undefined;
         });
   }

   private async SaveBlob() {
      const encoded = encodePlaneBlob(this.planePosBlob);

      let blobId = await this.blobId;
      await this.saveBlobToDisk(`blob-${blobId}`, encoded);
      ++blobId;
      this.blobId = Promise.resolve(blobId);

      await this.StoreCurrentBlobID(blobId);
      this.currentRecord!.blobs.push(blobId - 1);
      this.currentRecord!.size += encoded.length;
      this.planePosBlob.length = 0;
   }

   /**
    * @brief Retrieve the persisted tablet shortcut from WASM.
    *
    * @returns The active shortcut.
    *
    * @throws If WASM returns an empty response or the request fails.
    */
   public async getTabletShortcut(): Promise<string> {
      const shortcut = await this.wasmComm.callWasm("VFRNAV_GET_TABLET_SHORTCUT", "");
      if (!shortcut) {
         throw new Error("The WASM module returned an empty tablet shortcut");
      }

      return shortcut;
   }

   /**
    * @brief Run a joystick binding operation.
    *
    * @param action Operation to perform: read, capture, cancel capture, or clear the binding.
    *
    * @returns The current binding label, or an empty string if no binding exists.
    *
    * @throws If WASM returns no response or the request fails.
    */
   public async tabletJoystick(action: "get" | "capture" | "cancel" | "clear"): Promise<string> {
      const binding = await this.wasmComm.callWasm("VFRNAV_TABLET_JOYSTICK", action);
      if (binding === undefined) {
         throw new Error("The WASM module returned no tablet joystick response");
      }

      return binding;
   }

   /**
    * @brief Apply a shortcut through WASM.
    *
    * @param shortcut Shortcut to apply.
    *
    * @returns The accepted shortcut returned by WASM.
    *
    * @throws If WASM returns an empty acknowledgement or the request fails.
    */
   public async setTabletShortcut(shortcut: string): Promise<string> {
      const result = await this.wasmComm.callWasm("VFRNAV_SET_TABLET_SHORTCUT", shortcut);
      if (!result) {
         throw new Error("The WASM module returned an empty tablet shortcut response");
      }

      return result;
   }

   public fetchPosition() {
      const info: PlanePos = {
         __PLANE_POS__: true,

         date: Date.now(),
         lat: SimVar.GetSimVarValue('PLANE LATITUDE', 'degrees'),
         lon: SimVar.GetSimVarValue('PLANE LONGITUDE', 'degrees'),
         altitude: SimVar.GetSimVarValue('PLANE ALTITUDE', 'feet'),
         ground: SimVar.GetSimVarValue('GROUND ALTITUDE', 'feet'),
         heading: SimVar.GetSimVarValue('PLANE HEADING DEGREES MAGNETIC', 'degrees'),
         verticalSpeed: SimVar.GetSimVarValue('VERTICAL SPEED', 'feet/second'),
         windVelocity: SimVar.GetSimVarValue('AMBIENT WIND VELOCITY', 'knots'),
         windDirection: SimVar.GetSimVarValue('AMBIENT WIND DIRECTION', 'degrees'),
         indicatedAirSpeed: SimVar.GetSimVarValue('AIRSPEED INDICATED', 'knots'),
         trueAirSpeed: SimVar.GetSimVarValue('AIRSPEED TRUE', 'knots'),
         groundVelocity: SimVar.GetSimVarValue('GROUND VELOCITY', 'knots')
      };

      // Chain position fetches to avoid concurrent fetches in case fetching and saving blobs takes longer than the fetch interval
      this.promise = this.promise.then(async () => {
         this.flying = !SimVar.GetSimVarValue('SIM ON GROUND', 'bool');

         if (this.flying) {
            if (!this.flighStartDate) {
               this.flighStartDate = info.date;
               this.planePosBlob.length = 0;
               this.currentRecord = {
                  name: new Date(info.date).toLocaleString(),
                  id: 0,
                  touchdown: 0,
                  active: false,
                  blobs: [],
                  size: 0
               };
            }

            this.planePosBlob.push(info)

            // Save plane position every 5 minutes to avoid filling up storage with plane positions
            if (this.planePosBlob.length > MAX_RECORDED_POSITIONS) {
               await this.SaveBlob();
            }
         } else if (this.flighStartDate) {
            const touchDownSpeed = SimVar.GetSimVarValue('PLANE TOUCHDOWN NORMAL VELOCITY', 'feet per seconds') * 60;
            // Save record if flight lasted more than 5 seconds to avoid saving very short flights due to plane on ground vibrations
            // Also avoid saving records with 0 touchdown speed, as these are likely caused by the simulator just being launched (first on-ground position over sea)
            if ((info.date - this.flighStartDate > MIN_RECORD_DURATION_MS) && (touchDownSpeed !== 0)) {
               const flights = await this.flights;

               // Keep only 15 last records to avoid filling up storage with plane records
               if (flights.length === MAX_STORED_FLIGHTS) {
                  flights.splice(0, 1);
               }

               console.assert(!!this.currentRecord);
               if (this.currentRecord) {
                  if (this.planePosBlob.length) {
                     // Save remaining plane positions in a blob
                     await this.SaveBlob();
                  }

                  this.currentRecord.id = flights.length ? (+flights.at(-1)!.id + 1) : 0;
                  this.currentRecord.touchdown = touchDownSpeed;
                  this.currentRecord.active = false;
                  flights.push(this.currentRecord);

                  console.assert(!!this.currentRecord.blobs.length);
                  await this.StoreLastSavedBlobID(this.currentRecord.blobs[this.currentRecord.blobs.length - 1]);
               }

               await this.StoreFlights(flights);
               this.manager.broadCastMessage({ __RECORDS__: true, result: flights });
            } else if (this.currentRecord?.blobs.length) {
               const promises: Promise<void>[] = [];
               // Delete blobs created during this flight as they are not valid due to short flight duration, 
               // which is likely caused by plane on ground vibrations
               for (const staleBlobId of this.currentRecord.blobs) {
                  console.assert(false); // This should not happen as blobs should only be created after 5min of flight, 
                  // but just in case, delete blobs of invalid records to avoid filling up storage with invalid blobs
                  promises.push(this.deleteBlobFromDisk(`blob-${staleBlobId}`));
               }
               await Promise.all(promises);

               const blobId = this.currentRecord.blobs[0];
               this.blobId = Promise.resolve(blobId);
               await this.StoreCurrentBlobID(blobId);
            }

            this.currentRecord = undefined;
            this.planePosBlob.length = 0;
            this.flighStartDate = undefined;
         }

         this.manager.broadCastMessage(info);
      });
   };

   onEditRecord({ id, name }: EditRecord) {
      this.promise = this.promise.then(async () => {
         const flights = await this.flights;
         flights.find(elem => elem.id === id)!.name = name

         await this.StoreFlights(flights);
         this.manager.broadCastMessage({ __RECORDS__: true, result: flights });
      });
   }

   onRemoveRecord({ id }: RemoveRecord) {
      this.promise = this.promise.then(async () => {
         const flights = await this.flights;
         const record = flights.splice(flights.findIndex(elem => elem.id === id), 1)[0];
         const promises: Promise<void>[] = [];
         for (const blobId of record.blobs) {
            promises.push(this.deleteBlobFromDisk(`blob-${blobId}`));
         }
         await Promise.all(promises);

         await this.StoreFlights(flights);
         this.manager.broadCastMessage({ __RECORDS__: true, result: flights });
      });
   }

   onGetPlaneBlob(id: number, { id: reqId, blob: blobId }: GetPlaneBlob) {
      this.promise = this.promise.then(async () => {
         const blob = await this.getBlobFromDisk(`blob-${blobId}`);
         if (blob) {
            const sep = blob.indexOf(':');
            if (sep !== -1) {
               const version = Number.parseInt(blob.substring(0, sep), 10);

               if (Number.isNaN(version) || (version !== 1 && version !== 2)) {
                  console.error(`Received blob with unsupported version ${version} for blob id ${blobId}`); // NOSONAR: diagnostic logging is intentional
                  this.manager.sendMessage(id, { __PLANE_BLOB__: true, id: reqId, result: { blob: blobId, value: encodePlaneBlob([]), version: 2 } });
                  return;
               }
               this.manager.sendMessage(id, { __PLANE_BLOB__: true, id: reqId, result: { blob: blobId, value: blob.substring(sep + 1), version } });
               return;
            }


            console.error(`Blob with id ${blobId} not found on disk`); // NOSONAR: diagnostic logging is intentional
            this.manager.sendMessage(id, { __PLANE_BLOB__: true, id: reqId, result: { blob: blobId, value: encodePlaneBlob([]), version: 2 } });
         }
      });
   }

   onGetPlaneRecords(id: number) {
      this.promise = this.promise.then(async () => {
         const flights = await this.flights;
         this.manager.sendMessage(id, fill({ __RECORDS__: true, result: flights }, PlaneRecordsRecord.defaultValues));
      });
   }

   onCleanPlaneRecords() {
      this.promise = this.promise.then(async () => {
         const flights = await this.flights;
         const promise: Promise<void>[] = [];
         for (const record of flights) {
            for (const blobId of record.blobs) {
               promise.push(this.deleteBlobFromDisk(`blob-${blobId}`));
            }
         }
         await Promise.all(promise);

         flights.length = 0;
         await this.StoreFlights(flights);
         this.manager.broadCastMessage({ __RECORDS__: true, result: flights });
      });
   }

};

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

import { PlaneRecord } from "./PlanPos";
import { SharedSettings } from "./Settings";
import { SyncedDocument } from "./SyncedSettings";

/**
 * @brief Chart of one preset, as the releases before the settings kept it.
 *
 * The curves are settings now, so nothing reads this layout any more: it is only named so the
 * entry it lives in can be taken over and dropped, see `LegacyFuelPreset`.
 */
export interface LegacyFuelCurve {
   thrust: number,
   points: {
      alt: number,
      values: [number, number][]
   }[]
}

/** @brief Preset an earlier release kept under its own storage entry. */
export interface LegacyFuelPreset {
   name: string,
   date: number,
   curve: LegacyFuelCurve[]
}

/** @brief Deviation preset an earlier release kept under its own storage entry. */
export interface LegacyDeviationPreset {
   name: string,
   date: number,
   curve: [number, number][]
}

/**
 * @brief Shape a value stored by a release has to have.
 *
 * An entry written by a previous release is only adopted when it still has the shape this
 * release reads, so the migration has to answer "is this really our value, or something else
 * that ended up under the same name?". Comparing the whole tree, not just "it parses as JSON",
 * is what makes that answer safe: `{"id":12}` is valid JSON and is not a settings document.
 *
 * - `'text'`, `'number'`, `'boolean'`: a scalar, as typed.
 * - `{ array: shape }`: an array whose every element matches `shape`.
 * - `{ object: fields }`: an object holding every listed field with its shape; unlisted
 *   fields are accepted, so a value written by a newer release still counts.
 * - `{ anyOf: shapes }`: any of the shapes, for a value whose layout changed over releases.
 */
export type StoredShape =
   | 'text'
   | 'number'
   | 'boolean'
   | { array: StoredShape }
   | { object: Record<string, StoredShape> }
   | { anyOf: readonly StoredShape[] };

/**
 * @brief How an entry of a storage is written, and what it holds.
 *
 * The type parameter is the value itself: reading hands it back decoded and writing takes it,
 * so a record and the value it describes cannot drift apart. `record` is the shape of that
 * value; `legacy` lists the layouts of the previous releases, which are obsolete â€” they cannot
 * be read any more â€” and are therefore removed when met.
 *
 * Records are declared with `storedRecord`, which supplies `type`: it is what lets a caller
 * write `GetStoredSetting('settings', SETTINGS_RECORD)` and get a `SharedSettings` back, without
 * naming the type again.
 */
export interface StoredRecord<T> {
   /** @brief Whether the value is written as JSON, or as the bare text of a string. */
   encoding: 'json' | 'text',

   /** @brief Shape the value has, checked on the values read back and on the legacy ones. */
   record: StoredShape,

   /** @brief Layouts of the previous releases, removed when met. */
   legacy?: readonly StoredShape[],

   /** @brief Ties the record to its type, never read. */
   type: (_value: T) => T
}

/**
 * @brief Declare a record, its type inferred from the call.
 *
 * @param spec Encoding, shape and obsolete layouts of the entry.
 *
 * @returns The record, with the identity function tying it to its type.
 */
export const storedRecord = <T,>(spec: Omit<StoredRecord<T>, 'type'>): StoredRecord<T> =>
   ({ ...spec, type: value => value });

/** @brief Text a storage handles, rejected when empty. */
export const isStoredText = (value: unknown): value is string =>
   (typeof value === 'string') && (value !== '');

/**
 * @brief Whether a value matches a shape, walking the whole tree.
 *
 * @param value Value to check, already decoded.
 * @param shape Shape it must have.
 *
 * @returns Whether every level of the value matches.
 */
export const matchesShape = (value: unknown, shape: StoredShape): boolean => {
   if (typeof shape === 'string') {
      return (shape === 'text') ? (typeof value === 'string') : (typeof value === shape);
   }

   if ('anyOf' in shape) {
      return shape.anyOf.some(candidate => matchesShape(value, candidate));
   }

   if ('array' in shape) {
      return Array.isArray(value) && value.every(element => matchesShape(element, shape.array));
   }

   if ((typeof value !== 'object') || (value === null) || Array.isArray(value)) {
      return false;
   }

   return Object.entries(shape.object).every(([key, sub]) =>
      matchesShape((value as Record<string, unknown>)[key], sub));
};

/**
 * @brief Whether an obsolete entry of a previous release is under that name.
 *
 * @param value Raw entry.
 * @param record Record of the entry.
 *
 * @returns Whether the entry has one of the layouts to drop.
 */
export const matchesLegacy = <T,>(value: unknown, record: StoredRecord<T>) =>
   (record.legacy ?? []).some(shape => matchesShape(value, shape));

/** @brief Shape of the entries of the synchronised settings document. */
const SYNCED_ENTRY_SHAPE: StoredShape = {
   object: { name: 'text', value: 'text', date: 'number' }
};

/**
 * @brief Record of the synchronised settings document.
 *
 * Nothing to migrate: the entry has always been written under the namespaced key, so this
 * record only describes what is read back. Both layouts are readable â€” the bare array and the
 * versioned document â€” so both are accepted.
 */
export const SYNCED_SETTINGS_RECORD = storedRecord<SyncedDocument>({
   encoding: 'json',
   record: {
      anyOf: [
         { object: { entries: { array: SYNCED_ENTRY_SHAPE } } },
         { array: SYNCED_ENTRY_SHAPE },
      ]
   }
});

/** @brief Record of the full settings document kept by the simulator. */
export const SETTINGS_RECORD = storedRecord<SharedSettings>({
   encoding: 'json',
   record: { object: { defaultSpeed: 'number' } }
});

/** @brief Shape of one preset of the entries the settings replaced. */
const LEGACY_PRESET_SHAPE: StoredShape = {
   object: { name: 'text', date: 'number', curve: { array: { array: 'number' } } }
};

/**
 * @brief Record of the fuel presets an earlier release kept under `fuel-presets`.
 *
 * The curves are settings now, read once by `Manager` so the presets they hold survive the
 * change, then dropped.
 */
export const LEGACY_FUEL_PRESETS_RECORD = storedRecord<LegacyFuelPreset[]>({
   encoding: 'json',
   record: {
      array: {
         object: {
            name: 'text',
            date: 'number',
            curve: {
               array: {
                  object: {
                     thrust: 'number',
                     points: {
                        array: { object: { alt: 'number', values: { array: { array: 'number' } } } }
                     }
                  }
               }
            }
         }
      }
   }
});

/**
 * @brief Record of the deviation presets an earlier release kept under `deviation-presets`.
 *
 * Read once like the fuel presets, then dropped.
 */
export const LEGACY_DEVIATION_PRESETS_RECORD = storedRecord<LegacyDeviationPreset[]>({
   encoding: 'json',
   record: { array: LEGACY_PRESET_SHAPE }
});

/** @brief Record of the name of the preset an earlier release selected by default. */
export const LEGACY_PRESET_NAME_RECORD = storedRecord<string>({
   encoding: 'text',
   record: 'text'
});

/** @brief Record of the plane records index. */
export const FLIGHTS_RECORD = storedRecord<PlaneRecord[]>({
   encoding: 'json',
   record: { array: { object: { id: 'number' } } },

   // The first releases kept a single record per entry instead of an index.
   legacy: [{ object: { id: 'number' } }]
});

/** @brief Record of one plane record, stored under `record-<id>`. */
export const PLANE_RECORD = storedRecord<PlaneRecord>({
   encoding: 'json',
   record: { object: { id: 'number' } }
});

/** @brief Geometry of the tablet panel, as the embedded EFB remembers it. */
export interface EfbResize {
   enabled?: boolean,
   captionBar?: boolean,
   x?: number,
   y?: number,
   width: number,
   height: number,
   borderScale?: number,
   dpiScale?: number,
   menuDpiScale?: number
}

/** @brief Record of the geometry of the tablet panel. */
export const EFB_RESIZE_RECORD = storedRecord<EfbResize>({
   encoding: 'json',
   record: { object: { width: 'number', height: 'number' } },

   // Geometry stored without the fields the resize needs to be applied.
   legacy: [{ object: { enabled: 'boolean' } }]
});

/** @brief Record of the selected language. */
export const LANGUAGE_RECORD = storedRecord<string>({
   encoding: 'text',
   record: 'text'
});

/** @brief Record of the date the selected language was chosen at, in milliseconds. */
export const LANGUAGE_DATE_RECORD = storedRecord<number>({
   encoding: 'json',
   record: 'number'
});

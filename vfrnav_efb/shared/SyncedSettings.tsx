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

const FNV_PRIME = 0x01000193;

import { GenRecord } from "./Types";
import { SharedSettings, SharedSettingsRecord, SyncChoice, SyncedSettings } from "./Settings";

/** @brief Field of `SharedSettings` synchronised between the embedded, web and app EFB. */
/** @brief Field of `SharedSettings` exchanged between every client through the server. */
export type SyncedKey = keyof SyncedSettings;

/** @brief Field of `SharedSettings` kept by each client, whether shared or not. */
export type LocalKey = keyof SharedSettings;

/**
 * @brief Settings exchanged between the embedded EFB, the web EFB and the app EFB.
 *
 * Every leaf carries its own timestamp. Clients edited while disconnected are therefore
 * merged leaf by leaf: when one changes `a.b.c` and the other `a.b.d`, both changes survive
 * instead of the most recent `a` replacing the whole subtree.
 *
 * An array is a leaf of its own: it is transferred as its JSON text and replaced as a
 * whole when it is the most recent value, so its elements are never merged.
 *
 * A field added to `SyncedSettings` must be listed here as well, see `MissingSyncedKey`. A
 * field of `SharedSettings` that a client keeps for itself belongs to `LOCAL_KEYS` only.
 */
export const SYNCED_KEYS = [
   'defaultSpeed',
   'SIAAuth',
   'SIAAddr',
   'SIAAZBAAddr',
   'SIAAZBADateAddr',
   'azba',
   'plane',
   'airports',
   'OACI',
   'germany',
   'openaipmaps',
   'openflightmaps',
   'openflightmapsBase',
   'USSectional',
   'USIFRHigh',
   'USIFRLow',
   'opentopo',
   'mapforfree',
   'googlemap',
   'openstreet',

   // The charts of the aircraft: the presets, the one selected and the chart in use, so every
   // client shows and applies the same one.
   'fuelPresets',
   'fuelPreset',
   'fuelCurve',
   'deviationPresets',
   'deviationPreset',
   'deviationCurve',

   // How each setting travels: always exchanged, so every client agrees on what is shared.
   'sync',
] as const satisfies readonly SyncedKey[];

/**
 * @brief Every field of `SharedSettings`, including the ones only kept locally.
 *
 * The map styling is part of it: it is not exchanged with the other clients, but each
 * client still persists it in its own channel (the browser tabs share it, the simulator
 * keeps it in its storage and the desktop window relies on the server).
 */
export const LOCAL_KEYS = [
   ...SYNCED_KEYS,
   'map',
] as const satisfies readonly LocalKey[];

/**
 * @brief Fail to compile when `SharedSettings` holds a field missing from `LOCAL_KEYS`.
 *
 * An unlisted field would otherwise be silently never persisted.
 */
type MissingLocalKey = Exclude<LocalKey, typeof LOCAL_KEYS[number]>;
export const LOCAL_KEYS_ARE_EXHAUSTIVE: MissingLocalKey extends never ? true : MissingLocalKey = true;

/**
 * @brief Value a leaf can hold: a scalar, or a whole array replaced as one.
 *
 * Array elements are opaque: an array is compared and transferred as a single value,
 * never merged element by element.
 */
export type SyncedValue = number | string | boolean | unknown[];

/** @brief Wire form of a leaf setting: dotted path, string-encoded value, timestamp. */
export interface SyncedEntry {
   name: string,
   value: string,
   date: number
}

/** @brief Most recent local value of a leaf and the date it was last changed. */
export interface SyncedStamp {
   value: SyncedValue,
   date: number
}

/** @brief Leaf path ("map.azba.range") to its most recent value and timestamp. */
export type SyncedSnapshot = Record<string, SyncedStamp>;

/** @brief Read one leaf of a snapshot. */
const stampOf = (snapshot: SyncedSnapshot, path: string): SyncedStamp | undefined => snapshot[path];

/**
 * @brief Compare two leaf values, structurally for arrays.
 *
 * An array is a single value, so it only counts as changed when its content changed.
 *
 * @param left First value.
 * @param right Second value.
 *
 * @returns Whether both values are equivalent.
 */
const sameValue = (left: SyncedValue, right: SyncedValue) =>
   (Array.isArray(left) || Array.isArray(right))
      ? (JSON.stringify(left) === JSON.stringify(right))
      : (left === right);

/**
 * @brief Wire form of a leaf value: JSON text for an array, plain text otherwise.
 *
 * @param value Value to encode.
 *
 * @returns The string carried by an entry.
 */
const encodeValue = (value: SyncedValue) =>
   Array.isArray(value) ? JSON.stringify(value) : String(value);

/**
 * @brief Walk a setting down to its leaves and collect them as dotted paths.
 *
 * Objects are recursed into, while scalars and arrays become leaves: an array is kept
 * whole so it can be replaced as one value.
 *
 * @param value Setting to flatten.
 * @param prefix Path of `value` in the settings object, empty at the root.
 * @param into Receives one entry per leaf.
 */
const flatten = (value: unknown, prefix: string, into: Map<string, SyncedValue>) => {
   if ((value === null) || (value === undefined)) {
      return;
   }

   if (Array.isArray(value)) {
      into.set(prefix, [...value]);
   } else if (typeof value === 'object') {
      for (const [key, sub] of Object.entries(value as Record<string, unknown>)) {
         flatten(sub, prefix ? `${prefix}.${key}` : key, into);
      }
   } else if (
      (typeof value === 'number') || (typeof value === 'string') || (typeof value === 'boolean')
   ) {
      into.set(prefix, value);
   }
};

/**
 * @brief Value a leaf of each scalar type decodes against.
 *
 * Used for an optional leaf that no default value defines, so its type is still known.
 */
const TYPE_SAMPLE = {
   number: 0,
   string: '',
   boolean: false,
   bigint: 0
} as const;

type ScalarType = keyof typeof TYPE_SAMPLE;

const isScalarType = (record: unknown): record is ScalarType =>
   (typeof record === 'string') && Object.hasOwn(TYPE_SAMPLE, record);

/** @brief Whether a record describes an optional field (`{ optional: true, record }`). */
const isOptionalRecord = (record: unknown): record is { optional: true, record: unknown } =>
   (typeof record === 'object') && (record !== null) && ('optional' in record) && ('record' in record);

/** @brief Whether a record describes an array field (`{ array: true, record }`). */
const isArrayRecord = (record: unknown): record is { array: true, record: unknown } =>
   (typeof record === 'object') && (record !== null) && ('array' in record) && ('record' in record);

/**
 * @brief Collect the leaves of one field by walking its type record.
 *
 * The record describes the shape of the settings, including the optional leaves that no
 * default value defines (the zoom bounds of a layer, for instance): those are known leaves
 * too, so they must be synchronised and decoded like the others.
 *
 * @param record Type record of the field.
 * @param defaultValue Default value of the field, when it has one.
 * @param prefix Dotted path of the field.
 * @param into Receives one entry per leaf.
 */
const collectObjectLeaves = (
   record: Record<string, unknown>, defaultValue: unknown, prefix: string, into: Map<string, SyncedValue>
) => {
   for (const [key, sub] of Object.entries(record)) {
      if (key !== 'defaultValues') {
         const subDefault = ((typeof defaultValue === 'object') && (defaultValue !== null))
            ? (defaultValue as Record<string, unknown>)[key]
            : undefined;

         collectLeaves(sub, subDefault, prefix ? `${prefix}.${key}` : key, into);
      }
   }
};

const collectLeaves = (
   record: unknown, defaultValue: unknown, prefix: string, into: Map<string, SyncedValue>
) => {
   if (isOptionalRecord(record)) {
      collectLeaves(record.record, defaultValue, prefix, into);
      return;
   }

   if (isArrayRecord(record)) {
      // An array travels whole: its default content is the reference used to decode it.
      into.set(prefix, Array.isArray(defaultValue) ? [...defaultValue] : []);
      return;
   }

   if (isScalarType(record)) {
      const usable = (typeof defaultValue === typeof TYPE_SAMPLE[record]);
      into.set(prefix, usable ? (defaultValue as SyncedValue) : TYPE_SAMPLE[record]);
      return;
   }

   if ((typeof record !== 'object') || (record === null)) {
      return;
   }

   collectObjectLeaves(record as Record<string, unknown>, defaultValue, prefix, into);
};

/**
 * @brief Build the leaf paths and value types of one scope.
 *
 * Taken from `SharedSettingsRecord`, so a field added to the scope is picked up without
 * listing its leaves, and so are the optional ones a default value does not define.
 *
 * @param keys Fields making up the scope.
 *
 * @returns Leaf path to the value its type decodes to.
 */
const buildSchema = (keys: readonly LocalKey[]) => {
   const values = new Map<string, SyncedValue>();

   for (const key of keys) {
      collectLeaves(SharedSettingsRecord[key], SharedSettingsRecord.defaultValues[key], key, values);
   }

   return values;
};

/**
 * @brief Settings this client may exchange with the others, whatever the choice made for them.
 *
 * Every field of `SharedSettings` is in it: the scope of `SyncedSettings` and the map styling
 * alike. What actually travels is the choice stored for each row, and the defaults differ —
 * `SyncedSettings` is exchanged and shared, the map styling is only shared with the instances
 * of this client — so nothing leaves the machine until the user asks for it.
 */
const SHAREABLE_KEYS = [...SYNCED_KEYS, 'map'] as const satisfies readonly LocalKey[];

/** @brief Leaves a client may exchange, decoded like the ones it keeps for itself. */
const SYNCED_SCHEMA = buildSchema(SHAREABLE_KEYS);

/**
 * @brief Leaves of one setting, whatever the choice made for it.
 *
 * @param key Setting to look up.
 *
 * @returns The leaves belonging to it.
 */
const schemaOf = (key: LocalKey) => buildSchema([key]);

/** @brief Leaves kept by this client: the exchanged ones plus the ones only it owns. */
const LOCAL_SCHEMA = buildSchema(LOCAL_KEYS);

/**
 * @brief Fingerprint of the persisted scope, changing with any leaf added or removed.
 *
 * Persisted snapshots carry it so a client can tell that the stored copy predates the
 * current shape of `SharedSettings`, drop the legacy leaves and rewrite it.
 */
export const SYNCED_SCHEMA_VERSION = (() => {
   let hash = 0x811c9dc5;

   for (const path of [...LOCAL_SCHEMA.keys()].sort((a, b) => a.localeCompare(b))) {
      for (let index = 0; index < path.length; ++index) {
         hash ^= path.codePointAt(index)!;
         hash = Math.imul(hash, FNV_PRIME) >>> 0;
      }

      hash ^= 0x0a;
      hash = Math.imul(hash, FNV_PRIME) >>> 0;
   }

   return hash;
})();

/**
/**
 * @brief Whether a leaf can be exchanged with the other clients at all.
 *
 * Every leaf of `SharedSettings` is a candidate — the map styling included — since each of them
 * can be switched to cross-device sharing. Whether one is actually exchanged depends on its
 * choice, see `isSharedPath`.
 *
 * @param path Dotted path to test.
 *
 * @returns Whether the path belongs to a setting a client may exchange.
 */
export const isSyncedPath = (path: string) => SYNCED_SCHEMA.has(path);

/**
 * @brief Paths of the map styling that are tuning parameters rather than styling.
 *
 * The AZBA margin lives under `map.azba` for historical reasons, but it decides how a leg is
 * considered active, exactly like the layer switches do: it belongs to the navigation settings
 * and therefore travels between the different clients by default, unlike the colours and sizes
 * around it.
 */
const TUNING_PATHS: ReadonlySet<string> = new Set(['map.azba.range']);

/**
 * @brief Choice a path gets before any row writes one.
 *
 * The defaults follow the two scopes: the settings of `SyncedSettings` travel between the
 * different clients *and* between the instances of one client, the ones only `SharedSettings`
 * declares (the map styling) stay between the instances of one client, and a path belonging to
 * neither scope is shared at all. Nothing changes for the user until they ask for it, and a
 * client that was just installed does not publish anything over what the others agreed on.
 *
 * @param path Dotted leaf path.
 *
 * @returns The choice that applies when nothing covers the path.
 */
export const defaultChoiceOf = (path: string): SyncChoice => {
   if (TUNING_PATHS.has(path)) {
      return { name: path, global: true, local: true };
   }

   const key = path.split('.')[0] as LocalKey;

   if ((SYNCED_KEYS as readonly string[]).includes(key)) {
      return { name: path, global: true, local: true };
   }

   // The whole `map` styling, down to the colours of a leaf: a row names the setting it edits
   // (a colour object, say) as often as a single leaf.
   if ((LOCAL_KEYS as readonly string[]).includes(key)) {
      return { name: path, global: false, local: true };
   }

   return { name: path, global: false, local: false };
};

/**
 * @brief Read the choice that decides for one leaf.
 *
 * The most specific path wins: a row editing `azba.minZoom` overrides the `azba` entry,
 * which overrides nothing at all. That is how the visibility rows stay independent from the
 * layer rows that share the same setting.
 *
 * Cross-device sharing is a superset of same-device sharing: a setting that does not travel
 * between the instances of this client has no reason to travel between the different clients,
 * so the global way is reported off whenever the local one is. Every reader therefore sees the
 * same, consistent answer whatever a stored copy holds.
 *
 * @param choices Choices made so far.
 * @param path Dotted leaf path, or the path of the row asking.
 *
 * @returns The choice covering the path.
 */
export const choiceOf = (choices: readonly SyncChoice[], path: string): SyncChoice => {
   let best: SyncChoice | undefined;
   let bestLength = -1;

   for (const choice of choices) {
      const covers = (choice.name === '')
         || (choice.name === path)
         || path.startsWith(`${choice.name}.`);

      if (covers && (choice.name.length > bestLength)) {
         best = choice;
         bestLength = choice.name.length;
      }
   }

   const resolved = best ?? defaultChoiceOf(path);

   return resolved.local ? resolved : { ...resolved, global: false };
};

/**
 * @brief Whether a leaf really travels to the other clients.
 *
 * @param path Dotted path of the leaf.
 * @param choices Choices made for every row.
 *
 * @returns Whether the row owning the path is switched to global.
 */
export const isSharedPath = (path: string, choices: readonly SyncChoice[]) =>
   isSyncedPath(path) && choiceOf(choices, path).global;

/** @brief Labels of the settings that can be tuned, for the settings rows. */
export const SYNC_CHOICE_KEYS = LOCAL_KEYS;

/** @brief Leaves of one setting, used when its choice changes. */
export const leavesOf = (key: LocalKey) => [...schemaOf(key).keys()];

/**
 * @brief Every path a row can switch, the choices themselves excluded.
 *
 * The master toggles of the settings page use it: they write one choice per path, so every row
 * follows them and nothing keeps an opinion of its own that would contradict them.
 *
 * @returns Dotted leaf paths of every setting, sorted.
 */
export const ALL_SYNC_PATHS = LOCAL_KEYS
   .filter(key => key !== 'sync')
   .flatMap(key => leavesOf(key))
   .sort((a, b) => a.localeCompare(b));

/**
 * @brief Whether a path is a leaf persisted by this client, exchanged or not.
 *
 * @param path Dotted path to test.
 *
 * @returns Whether the path belongs to the persisted scope.
 */
export const isLocalPath = (path: string) => LOCAL_SCHEMA.has(path);

/** @brief Snapshot holding the default value of every persisted leaf, all at date 0. */
export const defaultSyncedSnapshot = (): SyncedSnapshot => {
   const snapshot: SyncedSnapshot = {};

   for (const [path, value] of LOCAL_SCHEMA) {
      snapshot[path] = { value, date: 0 };
   }

   return snapshot;
};

/**
 * @brief Paths to apply on the settings: the persisted leaves this client has an opinion on.
 *
 * A leaf nobody changed locally keeps date 0 and keeps the value handed by the caller.
 * Paths a stored copy inherited from another version are not part of the current scope, so
 * they are kept in the snapshot for the other clients but never written into the settings.
 *
 * @param snapshot Local snapshot.
 *
 * @returns Dotted scope paths carrying a timestamp, sorted.
 */
export const knownSyncedPaths = (snapshot: SyncedSnapshot) =>
   Object.keys(snapshot)
      .filter(path => LOCAL_SCHEMA.has(path) && ((stampOf(snapshot, path)?.date ?? 0) > 0))
      .sort((a, b) => a.localeCompare(b));

/**
 * @brief Adopt the given settings for the leaves this client has no opinion on yet.
 *
 * A leaf is unopinionated until the user changes it locally, which is what a date of 0
 * means here: it takes the value handed by the caller, while every timestamped leaf is
 * left untouched. The whole persisted scope is covered, the leaves only this client owns
 * included.
 *
 * @param snapshot Local snapshot, updated in place.
 * @param settings Settings to take the unopinionated leaves from.
 */
export const seedSyncedSnapshot = (snapshot: SyncedSnapshot, settings: SharedSettings) => {
   for (const key of LOCAL_KEYS) {
      const values = new Map<string, SyncedValue>();
      flatten(settings[key], key, values);

      for (const [path, value] of values) {
         if ((stampOf(snapshot, path)?.date ?? 0) === 0) {
            snapshot[path] = { value, date: 0 };
         }
      }
   }
};

/**
 * @brief Timestamp the leaves whose value changed locally and return their paths.
 *
 * The whole persisted scope is covered, so a local-only leaf is persisted too; the caller
 * decides which paths it forwards to the other clients. Dates are strictly increasing so
 * two edits in the same millisecond still order.
 *
 * @param snapshot Local snapshot, updated in place.
 * @param settings Current settings of this client.
 *
 * @returns Dotted paths that were just restamped, sorted.
 */
export const stampSyncedSettings = (snapshot: SyncedSnapshot, settings: SharedSettings) => {
   const changed: string[] = [];

   for (const key of LOCAL_KEYS) {
      const values = new Map<string, SyncedValue>();
      flatten(settings[key], key, values);

      for (const [path, value] of values) {
         const stamp = stampOf(snapshot, path);

         if (!stamp) {
            snapshot[path] = { value, date: 0 };
         } else if (!sameValue(stamp.value, value)) {
            snapshot[path] = { value, date: Math.max(Date.now(), stamp.date + 1) };
            changed.push(path);
         }
      }
   }

   return changed.sort((a, b) => a.localeCompare(b));
};

/**
 * @brief Decode a wire value into the type its leaf holds.
 *
 * An array leaf is decoded from its JSON text and always yields a whole array.
 *
 * @param reference Default value of the leaf, giving its type.
 * @param value String received on the wire.
 *
 * @returns The typed value, or undefined when it cannot be decoded.
 */
const decode = (reference: SyncedValue, value: string): SyncedValue | undefined => {
   if (Array.isArray(reference)) {
      try {
         const parsed: unknown = JSON.parse(value);

         return Array.isArray(parsed) ? parsed : undefined;
      } catch {
         return undefined;
      }
   }

   if (typeof reference === 'number') {
      const parsed = Number(value);
      return (value.trim() !== '') && Number.isFinite(parsed) ? parsed : undefined;
   }

   if (typeof reference === 'boolean') {
      if (value === 'true') {
         return true;
      } else if (value === 'false') {
         return false;
      }

      return undefined;
   }

   return value;
};

/**
 * @brief Wire form of the whole snapshot, or of the given paths only (the diff).
 *
 * @param snapshot Snapshot to encode.
 * @param paths Dotted paths to carry, all of them by default.
 *
 * @returns One entry per path, sorted by name.
 */
export const encodeSynced = (
   snapshot: SyncedSnapshot, paths: readonly string[] = Object.keys(snapshot)
): SyncedEntry[] => {
   const entries: SyncedEntry[] = [];

   for (const path of [...paths].sort((a, b) => a.localeCompare(b))) {
      const stamp = stampOf(snapshot, path);

      if (stamp) {
         entries.push({ name: path, value: encodeValue(stamp.value), date: stamp.date });
      }
   }

   return entries;
};

/**
 * @brief Merge incoming leaves into a snapshot, leaf by leaf.
 *
 * An incoming entry only replaces a local one when it is more recent, so each side keeps the
 * changes it made while the other was unreachable. Two clients can still produce the very same
 * date — two edits in the same millisecond, or a clock that is not quite the same — and a strict
 * comparison would then leave each side with its own value for ever, the server refusing both.
 * The value itself therefore breaks the tie: the greater text wins, which is an order every
 * client computes the same way, so the pair converges on one value without exchanging more.
 *
 * Entries carrying a path outside the exchanged scope are kept verbatim: they either belong to
 * another version, or to a leaf this client keeps for itself, and must never reach the settings
 * from the wire.
 *
 * @param snapshot Local snapshot to merge into; left untouched.
 * @param entries Leaves received from another client.
 *
 * @returns The merged snapshot and the exchanged entries the caller has to apply.
 */
const MAX_BMP_CODE_UNIT = 0xffff;
const SURROGATE_HIGH_BASE = 0xd800;
const ASTRAL_CODE_POINT_BASE = 0x10000;
const SURROGATE_SHIFT = 10;

const codeUnitAt = (value: string, index: number): number => {
   const codePoint = value.codePointAt(index) ?? 0;
   return codePoint > MAX_BMP_CODE_UNIT
      ? SURROGATE_HIGH_BASE + ((codePoint - ASTRAL_CODE_POINT_BASE) >> SURROGATE_SHIFT)
      : codePoint;
};

const compareCodeUnits = (left: string, right: string): number => {
   const length = Math.min(left.length, right.length);
   for (let index = 0; index < length; ++index) {
      const difference = codeUnitAt(left, index) - codeUnitAt(right, index);

      if (difference !== 0) {
         return difference;
      }
   }

   return left.length - right.length;
};

const isNewerEntry = (entry: SyncedEntry, current: { value: SyncedValue, date: number } | undefined): boolean => {
   const currentDate = current?.date ?? 0;
   if (entry.date !== currentDate) {
      return entry.date > currentDate;
   }

   return (current !== undefined) && (compareCodeUnits(encodeValue(current.value), entry.value) < 0);
};

const mergeKnownEntry = (
   merged: SyncedSnapshot, adopted: SyncedEntry[], reference: SyncedValue, entry: SyncedEntry
) => {
   const current = stampOf(merged, entry.name);
   const value = decode(reference, entry.value);

   // The same value at the same date is what both sides already agreed on: adopting it
   // would only rewrite the settings with what they hold.
   if ((value === undefined) || !isNewerEntry(entry, current) || (current && sameValue(current.value, value))) {
      return;
   }

   merged[entry.name] = { value, date: entry.date };
   adopted.push({ name: entry.name, value: encodeValue(value), date: entry.date });
};

const mergeEntry = (
   schema: Map<string, SyncedValue>, merged: SyncedSnapshot, adopted: SyncedEntry[], entry: SyncedEntry
) => {
   if (typeof entry.date !== 'number') {
      return;
   }

   const reference = schema.get(entry.name);
   if (reference !== undefined) {
      mergeKnownEntry(merged, adopted, reference, entry);
   } else if (!LOCAL_SCHEMA.has(entry.name) && isNewerEntry(entry, stampOf(merged, entry.name))) {
      // Outside this scope: only a path no client knows is kept, so another version can
      // receive it back. A leaf this client owns locally is never taken from the wire.
      merged[entry.name] = { value: entry.value, date: entry.date };
   }
};

const mergeWith = (
   schema: Map<string, SyncedValue>, snapshot: SyncedSnapshot, entries: SyncedEntry[]
) => {
   const merged: SyncedSnapshot = { ...snapshot };
   const adopted: SyncedEntry[] = [];

   for (const entry of entries) {
      mergeEntry(schema, merged, adopted, entry);
   }

   return { merged, adopted };
};

/**
 * @brief Merge leaves received from another client into a snapshot.
 *
 * Only the exchanged leaves are applied; a leaf this client keeps for itself is ignored even
 * when a peer sends it, and a path no client knows is kept for the version that owns it.
 *
 * @param snapshot Local snapshot to merge into; left untouched.
 * @param entries Leaves received from another client.
 *
 * @returns The merged snapshot and the exchanged entries the caller has to apply.
 */
export const mergeSynced = (snapshot: SyncedSnapshot, entries: SyncedEntry[]) =>
   mergeWith(SYNCED_SCHEMA, snapshot, entries);

/**
 * @brief Merge leaves received from another instance of the same client type.
 *
 * The whole persisted scope is applied, the leaves a client keeps for itself included: two
 * tabs of the same browser, or two windows of the same client, share their map styling as
 * well as the exchanged leaves.
 *
 * @param snapshot Local snapshot to merge into; left untouched.
 * @param entries Leaves received from the peer.
 *
 * @returns The merged snapshot and the entries the caller has to apply.
 */
export const mergeLocalSynced = (snapshot: SyncedSnapshot, entries: SyncedEntry[]) =>
   mergeWith(LOCAL_SCHEMA, snapshot, entries);

/**
 * @brief Write one leaf of a settings object, copying only the objects along its path.
 *
 * The input is never mutated and untouched siblings keep their identity, so a single
 * changed leaf does not invalidate the rest of the tree. An array leaf is copied, so the
 * settings never share it with the snapshot.
 *
 * @param target Settings object to update in place.
 * @param path Dotted path of the leaf.
 * @param value Value to store.
 */
const setPath = (target: Record<string, unknown>, path: string, value: SyncedValue) => {
   const parts = path.split('.');
   let node = target;

   for (const part of parts.slice(0, -1)) {
      const next = node[part];

      // Copy along the modified path only: untouched siblings are shared, not rewritten.
      node[part] = ((next === null) || (typeof next !== 'object') || Array.isArray(next))
         ? {}
         : { ...(next as Record<string, unknown>) };
      node = node[part] as Record<string, unknown>;
   }

   node[parts.at(-1)!] = Array.isArray(value) ? [...value] : value;
};

/**
 * @brief Copy the given synchronised leaves from a snapshot over the full settings.
 *
 * Settings outside the synchronised scope are preserved untouched.
 *
 * @param settings Settings to copy over; left untouched.
 * @param snapshot Snapshot holding the values to apply.
 * @param paths Dotted paths to apply.
 *
 * @returns A new settings object with the given leaves replaced.
 */
export const overlaySynced = (
   settings: SharedSettings, snapshot: SyncedSnapshot, paths: readonly string[]
): SharedSettings => {
   const result = { ...settings } as unknown as Record<string, unknown>;

   for (const path of paths) {
      const stamp = stampOf(snapshot, path);

      if (stamp) {
         setPath(result, path, stamp.value);
      }
   }

   return result as unknown as SharedSettings;
};

/**
 * @brief Persisted form of a snapshot: the entries, tagged with the scope that wrote them.
 *
 * The version is informational. The bare array is the layout of the first releases, and is
 * still read when restoring.
 */
export type SyncedDocument =
   | { version: number, entries: SyncedEntry[] }
   | SyncedEntry[];

/**
 * @brief Build the persistable form of a snapshot.
 *
 * @param snapshot Snapshot to serialize.
 *
 * @returns The document, ready to be stored as JSON.
 */
export const syncedDocumentOf = (snapshot: SyncedSnapshot): SyncedDocument => ({
   version: SYNCED_SCHEMA_VERSION,
   entries: encodeSynced(snapshot)
});

/**
 * @brief Persistable form of a snapshot, tagged with the scope it was written from.
 *
 * The version is informational: it records which layout wrote the copy, while the entries
 * keep carrying every leaf, including the ones another version owns.
 *
 * @param snapshot Snapshot to serialize.
 *
 * @returns A `{ version, entries }` payload.
 */
export const serializeSyncedSnapshot = (snapshot: SyncedSnapshot) =>
   JSON.stringify(syncedDocumentOf(snapshot));

/**
 * @brief Merge a document read back from a storage into a fresh snapshot.
 *
 * The stored copy is trusted with both scopes: it holds the leaves this client owns too. Both
 * layouts are read, so a copy written by an older release is restored like a current one.
 *
 * @param document Document as read back, whatever its layout.
 * @param snapshot Snapshot holding the defaults.
 *
 * @returns The restored snapshot.
 */
const snapshotOfDocument = (document: unknown, snapshot: SyncedSnapshot): SyncedSnapshot => {
   if (Array.isArray(document)) {
      // Copy written before the document was wrapped with its version.
      return mergeWith(LOCAL_SCHEMA, snapshot, document as SyncedEntry[]).merged;
   }

   const entries = (document as { entries?: unknown } | null)?.entries;

   if (Array.isArray(entries)) {
      return mergeWith(LOCAL_SCHEMA, snapshot, entries as SyncedEntry[]).merged;
   }

   return snapshot;
};

/**
 * @brief Restore a snapshot from its persisted form.
 *
 * A missing, corrupted or foreign payload yields the defaults instead of throwing, so a
 * damaged local copy can never block a client from starting. Leaves added since the copy was
 * written keep their default value, which `seedSyncedSnapshot` then replaces with the
 * effective one, while leaves owned by another version are preserved and relayed as-is. The
 * leaves this client owns (the map styling) are restored from it like the exchanged ones.
 *
 * @param content Persisted payload, if any.
 *
 * @returns The restored snapshot, defaults included.
 */
export const parseSyncedSnapshot = (content: string | undefined | null): SyncedSnapshot => {
   const snapshot = defaultSyncedSnapshot();

   if (!content) {
      return snapshot;
   }

   try {
      return snapshotOfDocument(JSON.parse(content) as unknown, snapshot);
   } catch {
      // Corrupted or foreign payload: start from the defaults.
   }

   return snapshot;
};

/**
 * @brief Restore a snapshot from the document a storage keeps.
 *
 * Used when the storage hands the value back decoded instead of as text.
 *
 * @param document Persisted document, if any.
 *
 * @returns The restored snapshot, defaults included.
 */
export const parseSyncedDocument = (
   document: SyncedDocument | undefined | null
): SyncedSnapshot => {
   const snapshot = defaultSyncedSnapshot();

   return document ? snapshotOfDocument(document, snapshot) : snapshot;
};

/**
 * @brief Newest date held by a snapshot, the watermark carried by a pull request.
 *
 * Everything at or below it was either written here or received from another client, so asking
 * the server for what is newer is enough to converge. 0 means "nothing yet", i.e. ask for the
 * whole state.
 *
 * @param snapshot Snapshot to look at.
 *
 * @returns The newest date it holds.
 */
export const knownSyncedDate = (snapshot: SyncedSnapshot) =>
   Object.values(snapshot).reduce((newest, stamp) => Math.max(newest, stamp.date), 0);

/**
 * @brief Publish the leaves this client changed, or request the current state.
 *
 * An empty `entries` list is a pull, and `since` is the date of the last sync: the server only
 * answers with the leaves newer than it, so a client that already converged asks for — and
 * receives — almost nothing. A `since` of 0 asks for everything, which is what a client that
 * just started sends.
 */
export interface SyncSettings {
   __SYNC_SETTINGS__: true,

   entries: SyncedEntry[],

   /** @brief Date of the last sync: only the leaves newer than it are sent back. */
   since: number
}

export const SyncSettingsRecord = GenRecord<SyncSettings>({
   __SYNC_SETTINGS__: true,

   entries: [],
   // Date of the last sync: 0 asks for everything.
   since: 0
}, {
   entries: { array: true, record: GenRecord<SyncedEntry>({ name: '', value: '', date: 0 }, {}) }
});

/**
 * @brief Relay accepted leaves to every client, or hand the caller what it must adopt.
 *
 * Receiving an entry also acknowledges it: the client stops republishing that leaf.
 */
export interface SyncedSettingsMessage {
   __SYNCED_SETTINGS__: true,

   entries: SyncedEntry[]
}

export const SyncedSettingsMessageRecord = GenRecord<SyncedSettingsMessage>({
   __SYNCED_SETTINGS__: true,

   entries: []
}, {
   entries: { array: true, record: GenRecord<SyncedEntry>({ name: '', value: '', date: 0 }, {}) }
});

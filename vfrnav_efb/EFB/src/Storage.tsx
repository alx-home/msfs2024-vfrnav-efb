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

import {
   isStoredText, matchesLegacy, matchesShape, StoredRecord
} from "@shared/StoredRecords";

/**
 * @brief Prefix every entry this application writes to the simulator storage carries.
 *
 * The simulator storage is shared with every other add-on and with the simulator itself: a
 * plain `settings` or `Language` entry is asking to be overwritten by someone else. Everything
 * this application owns therefore lives under its own namespace.
 */
export const STORAGE_PREFIX = 'alx-home.vfrnav:';

/** @brief Decode a raw entry as JSON, undefined when it is not JSON at all. */
const decodeJson = (raw: string): unknown => {
   try {
      return JSON.parse(raw);
   } catch {
      return undefined;
   }
};

/**
 * @brief Text an entry keeps for a value.
 *
 * @param value Value to write.
 * @param record Record of the entry, giving its encoding.
 *
 * @returns What the storage keeps.
 */
const encode = <T,>(value: T, record: StoredRecord<T>) =>
   (record.encoding === 'json') ? JSON.stringify(value) : String(value);

/**
 * @brief Decode the text an entry keeps.
 *
 * @param raw What the storage kept.
 * @param record Record of the entry, giving its encoding.
 *
 * @returns The value, undefined when it cannot be decoded.
 */
const decode = <T,>(raw: string, record: StoredRecord<T>): T | undefined => {
   if (record.encoding === 'text') {
      return raw as T;
   }

   try {
      return JSON.parse(raw) as T;
   } catch {
      return undefined;
   }
};

/**
 * @brief Whether a raw entry already holds the value this release reads.
 *
 * Plain text is a layout of its own, JSON a different one: both are told apart by the shape the
 * record declares, so `Language` is never mistaken for the settings document.
 *
 * @param raw Raw entry.
 * @param record Record of the entry.
 *
 * @returns Whether the entry can be adopted as-is.
 */
const matchesRecord = <T,>(raw: string, record: StoredRecord<T>) => {
   const decoded = decodeJson(raw);

   return matchesShape(raw, record.record)
      || ((decoded !== undefined) && matchesShape(decoded, record.record));
};

/**
 * @brief Move a legacy entry under the namespaced key, or drop it.
 *
 * An entry written by a previous release has no prefix: it is adopted when it still has the
 * layout this release reads, and removed when it has one of the obsolete layouts listed by the
 * record. Anything else under that name belongs to another add-on: it is left where it is.
 *
 * @param key Name of the entry, without the prefix.
 * @param record Record of the entry.
 *
 * @returns The adopted text, undefined when there is nothing to adopt.
 */
const migrate = <T,>(key: string, record: StoredRecord<T>) => {
   const legacy = GetStoredData(key);

   if (!isStoredText(legacy)) {
      return undefined;
   }

   if (matchesRecord(legacy, record)) {
      SetStoredData(STORAGE_PREFIX + key, legacy);
      DeleteStoredData(key);

      return legacy;
   }

   const decoded = decodeJson(legacy);

   if ((decoded !== undefined) && matchesLegacy(decoded, record)) {
      DeleteStoredData(key);
   }

   return undefined;
};

/**
 * @brief Read an entry of the simulator storage.
 *
 * The first read of a name also performs the migration of the entry an earlier release wrote
 * without the prefix, so it happens once, on the client that reads it, without a startup pass
 * listing every key ever used.
 *
 * @param key Name of the entry, without the prefix.
 * @param record Record of the entry, describing the value it holds.
 *
 * @returns The value, undefined when there is none.
 */
export const GetStoredSetting = <T,>(key: string, record: StoredRecord<T>): T | undefined => {
   const stored = GetStoredData(STORAGE_PREFIX + key);
   const raw = isStoredText(stored) ? stored : migrate(key, record);

   return (raw === undefined) ? undefined : decode(raw, record);
};

/**
 * @brief Write an entry of the simulator storage.
 *
 * A legacy copy of that name is dropped, but only once it is recognised as ours: another
 * add-on using the same name keeps its own value.
 *
 * @param key Name of the entry, without the prefix.
 * @param value Value to write.
 * @param record Record of the entry, describing the value it holds.
 */
export const SetStoredSetting = <T,>(key: string, value: T, record: StoredRecord<T>) => {
   SetStoredData(STORAGE_PREFIX + key, encode(value, record));

   const legacy = GetStoredData(key);

   if (isStoredText(legacy) && matchesRecord(legacy, record)) {
      // Left behind, it would be read again by an older release, over this value.
      DeleteStoredData(key);
   }
};

/**
 * @brief Drop an entry of the simulator storage, prefixed or legacy.
 *
 * @param key Name of the entry, without the prefix.
 */
export const DeleteStoredSetting = (key: string) => {
   DeleteStoredData(STORAGE_PREFIX + key);
   DeleteStoredData(key);
};

/**
 * @brief Names of the entries whose name contains a fragment, prefix left out.
 *
 * Both namespaces are searched, so a cleanup reaches the entries a previous release wrote and
 * the ones this one writes.
 *
 * @param fragment Part of the name to look for.
 *
 * @returns The matching names, without the prefix, without duplicates.
 */
export const SearchStoredSettings = (fragment: string): string[] => {
   const names = new Set<string>();

   for (const key of (SearchStoredData(fragment) as string[] | undefined) ?? []) {
      names.add(key.startsWith(STORAGE_PREFIX) ? key.slice(STORAGE_PREFIX.length) : key);
   }

   return [...names];
};

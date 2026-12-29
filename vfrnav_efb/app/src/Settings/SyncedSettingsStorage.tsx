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
   SYNCED_SCHEMA_VERSION, SyncedSnapshot, encodeSynced, parseSyncedSnapshot, serializeSyncedSnapshot
} from "@shared/SyncedSettings";
import { SharedSettings } from "@shared/Settings";
import { syncChoice } from "./SyncChoices";

/**
 * @brief Where the EFB app keeps its copy of the synchronised settings.
 *
 * Only the context living inside the simulator is special: it relies on the in-sim EFB, which
 * owns the simulator storage. Every other instance — a browser tab and a desktop window alike —
 * keeps its copy in `localStorage`, so instances of the same type share their settings.
 */
export type SyncedSettingsChannel = 'message' | 'local';

/** @brief Namespace every entry this application writes to a browser storage carries. */
const STORAGE_PREFIX = 'alx-home.vfrnav:';

/** @brief Entry holding the synchronised settings, under the shared namespace. */
const SYNCED_STORAGE_KEY = STORAGE_PREFIX + 'synced-settings';

/**
 * @brief Select the persistence channel of the current context.
 *
 * The simulator panel keeps no copy of its own: the in-sim EFB persists the settings in the
 * simulator storage and relays the merged state, so the panel only talks to it through
 * messages. Everything else keeps a local copy.
 *
 * @returns The channel the app must use.
 */
export const syncedSettingsChannel = (): SyncedSettingsChannel =>
   __MSFS_EMBEDED__ ? 'message' : 'local';

/**
 * @brief Read the payload kept by the browser, if any.
 *
 * The storage is shared by every tab of the origin, so the copy survives a reload or a
 * restart even when the desktop application is not running. A damaged copy simply yields the
 * defaults, which is what `parseSyncedSnapshot` does with a payload it cannot read.
 *
 * @returns The restored snapshot, undefined when nothing is stored.
 */
const readLocal = (): SyncedSnapshot | undefined => {
   try {
      const stored = window.localStorage.getItem(SYNCED_STORAGE_KEY);

      return (stored === null) ? undefined : parseSyncedSnapshot(stored);
   } catch {
      return undefined;
   }
};

/**
 * @brief Store the snapshot for the browser, ignoring a rejected write.
 *
 * @param snapshot Snapshot to store.
 */
const writeLocal = (snapshot: SyncedSnapshot) => {
   try {
      window.localStorage.setItem(SYNCED_STORAGE_KEY, serializeSyncedSnapshot(snapshot));
   } catch {
      // Storage unavailable: the snapshot stays in memory until the next session.
   }
};

/**
 * @brief Read the local copy through the channel of the current context.
 *
 * A missing or unreadable copy yields the defaults, so a damaged store can never block the
 * app from starting. Whatever was read is kept for good: a copy written by another version
 * keeps the leaves this one does not know, and they are relayed back to the server.
 *
 * @returns The restored snapshot, defaults included.
 */
export const loadSyncedSnapshot = (): SyncedSnapshot => {
   switch (syncedSettingsChannel()) {
      case 'message':
         // The in-sim EFB owns the copy and pushes it through `__SYNCED_SETTINGS__`.
         return parseSyncedSnapshot(undefined);
      case 'local':
         return readLocal() ?? parseSyncedSnapshot(undefined);
   }
};

/**
 * @brief Store the local copy through the channel of the current context.
 *
 * The browser copy is announced to the other tabs of the origin, so they converge even when
 * the desktop application is not running.
 *
 * @param snapshot Snapshot to store.
 * @param announceToPeers Whether the other tabs must be told about it. A change received
 * from a peer is stored silently, otherwise two tabs would answer each other forever.
 */
export const saveSyncedSnapshot = (
   snapshot: SyncedSnapshot, settings: SharedSettings, announceToPeers = true
) => {
   switch (syncedSettingsChannel()) {
      case 'message':
         // The in-sim EFB persists what this panel publishes, nothing to store here.
         return;
      case 'local': {
         writeLocal(snapshot);

         // Announcing is the local sharing: only the settings switched on locally travel, and a
         // change received from a peer is stored without being announced again.
         if (announceToPeers) {
            const shared = encodeSynced(snapshot).filter(
               entry => syncChoice(settings, entry.name).local
            );

            if (shared.length) {
               window.announceSyncedSettings?.(
                  JSON.stringify({ version: SYNCED_SCHEMA_VERSION, entries: shared })
               );
            }
         }
         return;
      }
   }
};

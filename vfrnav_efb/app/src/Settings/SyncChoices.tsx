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

import { SharedSettings, SyncChoice } from "@shared/Settings";
import { choiceOf } from "@shared/SyncedSettings";

/** @brief The two ways a row can travel. */
export type SyncKind = 'global' | 'local';

/**
 * @brief Read every choice from the settings.
 *
 * The choices are settings like the others: they travel to every client, so all of them agree
 * on what is exchanged and what stays local.
 *
 * @param settings Settings of this client.
 *
 * @returns The choice made for each row.
 */
export const syncChoices = (settings: SharedSettings) => settings.sync;

/**
 * @brief Read the choice made for one row.
 *
 * A row is identified by the setting or leaf path it edits, and the most specific path wins,
 * so the visibility rows (`azba.minZoom`) are independent from the layer rows (`azba`).
 *
 * @param settings Settings of this client.
 * @param path Path of the row.
 *
 * @returns The choice, defaulting to both ways when nothing covers the path.
 */
export const syncChoice = (settings: SharedSettings, path: string): SyncChoice =>
   choiceOf(settings.sync, path);

/**
 * @brief Build the settings with one choice changed.
 *
 * The two ways are not independent: same-device sharing is the base cross-device sharing is
 * built on, so switching the local way off switches the global one off too, and switching the
 * global way on switches the local one on. The page can therefore never show a setting shared
 * between devices but not between the windows of the same device.
 *
 * @param settings Settings of this client.
 * @param path Path of the row.
 * @param kind Way it travels.
 * @param value Whether it is enabled.
 *
 * @returns A new settings object, the input being left untouched.
 */
export const withSyncChoice = (
   settings: SharedSettings, path: string, kind: SyncKind, value: boolean
): SharedSettings => {
   const current = syncChoice(settings, path);
   let { local, global } = current;

   if (kind === 'local') {
      local = value;

      // A setting that stops travelling between the instances of this client cannot keep
      // travelling between the different clients: the local way off silences the global one.
      if (!local) {
         global = false;
      }
   } else {
      global = value;
      // Cross-device sharing is built on same-device sharing, so the global way on needs the
      // local one on.
      local ||= global;
   }

   const entry: SyncChoice = { local, name: path, global: local && global };

   return {
      ...settings,
      sync: [...settings.sync.filter(choice => choice.name !== path), entry]
   };
};

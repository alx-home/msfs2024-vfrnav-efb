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

import { MessageType } from "@shared/MessageHandler";
import { Manager } from "../Manager";
import { createLanguageMessages } from "./Language";
import { createDateMessages } from "./Date";
import { createFilesMessages } from "./Files";
import { createServerStateMessages } from "./ServerState";
import { createRecordsMessages } from "./Records";
import { createSettingsMessages } from "./Settings";
import { createSyncedSettingsMessages } from "./SyncedSettings";
import { createFacilitiesMessages } from "./Facilities";
import { createAtcIdMessages } from "./AtcId";
import { createPlanePosMessages } from "./PlanePos";
import { createPdfsMessages } from "./Pdfs";
import { createFuelMessages } from "./Fuel";

export const createMessages = async () => {
   if (window.__WEB_SERVER__) {
      window.manager = new Manager();
      window.vfrnav_postMessage = async (message: MessageType, oneShot: boolean) => {
         await (window.manager as Manager).postMessage(message, oneShot);
      };
   }

   await createLanguageMessages();
   await createRecordsMessages();
   await createSettingsMessages();
   await createSyncedSettingsMessages();
   await createFacilitiesMessages();
   await createAtcIdMessages();
   await createDateMessages();
   await createPlanePosMessages();
   await createPdfsMessages();
   await createFuelMessages();

   if (__MSFS_EMBEDED__ || window.__WEB_SERVER__) {
      await createFilesMessages();
      await createServerStateMessages();
   }
};
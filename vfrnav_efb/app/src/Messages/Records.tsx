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

import { messageHandler } from "@shared/MessageHandler";
import { PlaneRecords } from "@shared/PlanPos";

export const createRecordsMessages = async () => {
   window.getRecords = () => new Promise<PlaneRecords>(resolve => {
      const callback = (message: PlaneRecords) => {
         messageHandler.unsubscribe("__RECORDS__", callback);
         resolve(message);
      };

      messageHandler.subscribe("__RECORDS__", callback);
      messageHandler.send({ __GET_RECORDS__: true }, false);
   });
};

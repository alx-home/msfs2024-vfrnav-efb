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

import { useEvent } from "react-use-event-hook";

const DEFAULT_REFRESH_MS = 200;

export const useSimDate = () => {
   return useEvent(async (timeout?: number) => {
      return new Promise<Date>((resolve, reject) => {
         const timeoutId = setTimeout(() => {
            reject(new Error("Timeout while waiting for date response"));
         }, timeout ?? DEFAULT_REFRESH_MS);


         window.getDate().then(date => {
            clearTimeout(timeoutId);
            resolve(new Date(date.date - date.timezone));
         }).catch(reject);
      });
   });
};
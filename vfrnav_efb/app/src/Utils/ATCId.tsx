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

export const useATCId = () => {
   return useEvent(async (timeout?: number) => {

      return new Promise<string>((resolve, reject) => {
         const timeoutId = setTimeout(() => {
            reject(new Error("Timeout while waiting for ATC ID response"));
         }, timeout ?? DEFAULT_REFRESH_MS);

         window.getATCId().then(value => {
            clearTimeout(timeoutId);
            resolve(value);
         }).catch(error => {
            clearTimeout(timeoutId);
            reject(error instanceof Error ? error : new Error(String(error)));
         });

      });
   });
};
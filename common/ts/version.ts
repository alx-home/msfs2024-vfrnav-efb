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

const VERSION_ARGUMENT = "--version";

/** Read the application version passed to the build from CMake's VFRNAV_VERSION option. */
export const readAppVersion = (): string => {
   const index = process.argv.indexOf(VERSION_ARGUMENT);
   const version = index >= 0 ? process.argv[index + 1] : process.env.VFRNAV_VERSION;
   if (!version) {
      throw new Error("VFRNAV_VERSION is not set; configure and build through CMake.");
   }

   return version.replace(/^v/i, "");
};

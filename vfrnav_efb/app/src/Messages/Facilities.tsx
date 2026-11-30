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

import { declareRequest } from "@shared/MessageHandler";

export const createFacilitiesMessages = async () => {
   window.getFacilities = declareRequest("__GET_FACILITIES__", "__FACILITIES__", (lat: number, lon: number) => ({ lat, lon }));
   window.getFacility = declareRequest("__GET_FACILITY__", "__FACILITY__", (icao: string) => ({ icao }));

   window.getMetar = declareRequest("__GET_METAR__", "__METAR__", (icao: string, lat: number, lon: number) => ({ icao, lat, lon }));
   window.getIcaos = declareRequest("__GET_ICAOS__", "__ICAOS__", (icao: string) => ({ icao }));
   window.getLatLon = declareRequest("__GET_LAT_LON__", "__LAT_LON__", (icao: string) => ({ icao }));
};

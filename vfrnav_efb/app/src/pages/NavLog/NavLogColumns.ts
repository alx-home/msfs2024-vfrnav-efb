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

export const NAVLOG_MODES = ['Enroute', 'Vor', 'Weather', 'Remarks', 'Full'] as const;

export type NavlogMode = typeof NAVLOG_MODES[number];

export type NavlogColumn =
   | 'Waypoint' | 'Altitude' | 'Dist' | 'VOR' | 'OBS'
   | 'Wind' | 'OAT' | 'VAR' | 'IAS' | 'ATA'
   | 'CH' | 'MH' | 'TAS' | 'GS' | 'ETE' | 'ETA'
   | 'Fuel' | 'Remarks' | 'checkbox';

/**
 * Tab that owns each NavLog column. `null` marks columns shown in every tab.
 */
export const NAVLOG_COLUMN_MODES: Readonly<Record<NavlogColumn, NavlogMode | null>> = {
   Waypoint: null,
   Altitude: 'Enroute',
   Dist: 'Enroute',
   VOR: 'Vor',
   OBS: 'Vor',
   Wind: 'Weather',
   OAT: 'Weather',
   VAR: 'Weather',
   IAS: 'Enroute',
   ATA: 'Enroute',
   CH: 'Full',
   MH: 'Vor',
   TAS: 'Full',
   GS: 'Full',
   ETE: 'Full',
   ETA: 'Enroute',
   Fuel: 'Enroute',
   Remarks: 'Remarks',
   checkbox: null
};

/**
 * @param column Column identifier rendered by a NavLog grid cell.
 * @param currentMode Active NavLog tab.
 * @returns Whether the column belongs to the active tab or the tab displays all columns.
 * @throws {TypeError} When the column has no declared tab mapping.
 */
export const isNavlogColumnVisible = (column: NavlogColumn, currentMode: NavlogMode): boolean => {
   if (!Object.hasOwn(NAVLOG_COLUMN_MODES, column)) {
      throw new TypeError(`Unknown NavLog column: ${String(column)}`);
   }

   const columnMode = NAVLOG_COLUMN_MODES[column];
   return columnMode === null || currentMode === columnMode || currentMode === 'Full';
};

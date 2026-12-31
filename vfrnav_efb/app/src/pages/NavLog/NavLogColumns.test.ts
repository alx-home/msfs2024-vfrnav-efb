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

import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
   isNavlogColumnVisible,
   NAVLOG_COLUMN_MODES,
   NAVLOG_MODES,
   type NavlogColumn,
   type NavlogMode
} from './NavLogColumns';

const ALL_COLUMNS = Object.keys(NAVLOG_COLUMN_MODES) as NavlogColumn[];

const visibleColumns = (mode: NavlogMode, columns: NavlogColumn[] = ALL_COLUMNS): NavlogColumn[] =>
   columns.filter(column => isNavlogColumnVisible(column, mode));

test('filters the read table to each tab owned columns', () => {
   const readColumns: NavlogColumn[] = [
      'Waypoint', 'Altitude', 'Dist', 'VOR', 'OBS', 'Wind', 'OAT', 'VAR',
      'CH', 'MH', 'IAS', 'TAS', 'GS', 'ETE', 'ETA',
      'Fuel', 'Remarks', 'checkbox'
   ];

   assert.deepEqual(visibleColumns('Enroute', readColumns), [
      'Waypoint', 'Altitude', 'Dist', 'IAS', 'ETA', 'Fuel', 'checkbox'
   ]);
   assert.deepEqual(visibleColumns('Vor', readColumns), ['Waypoint', 'VOR', 'OBS', 'MH', 'checkbox']);
   assert.deepEqual(visibleColumns('Weather', readColumns), ['Waypoint', 'Wind', 'OAT', 'VAR', 'checkbox']);
   assert.deepEqual(visibleColumns('Remarks', readColumns), ['Waypoint', 'Remarks', 'checkbox']);
   assert.deepEqual(visibleColumns('Full', readColumns), readColumns);
});

test('filters the edit table to each tab owned columns', () => {
   const editColumns: NavlogColumn[] = [
      'Waypoint', 'Altitude', 'VOR', 'OBS', 'Wind', 'OAT', 'VAR', 'IAS', 'ATA', 'Fuel', 'Remarks'
   ];

   assert.deepEqual(visibleColumns('Enroute', editColumns), [
      'Waypoint', 'Altitude', 'IAS', 'ATA', 'Fuel'
   ]);
   assert.deepEqual(visibleColumns('Vor', editColumns), ['Waypoint', 'VOR', 'OBS']);
   assert.deepEqual(visibleColumns('Weather', editColumns), ['Waypoint', 'Wind', 'OAT', 'VAR']);
   assert.deepEqual(visibleColumns('Remarks', editColumns), ['Waypoint', 'Remarks']);
   assert.deepEqual(visibleColumns('Full', editColumns), editColumns);
});

test('keeps only waypoint and checkbox visible in every tab', () => {
   assert.deepEqual(
      ALL_COLUMNS.filter(column => NAVLOG_COLUMN_MODES[column] === null),
      ['Waypoint', 'checkbox']
   );
});

test('exposes every declared column to exactly one tab and covers all tabs', () => {
   const ownedModes = new Set(NAVLOG_MODES);
   assert.deepEqual(ownedModes, new Set(['Enroute', 'Vor', 'Weather', 'Remarks', 'Full']));
   assert.equal(ALL_COLUMNS.length, 19);
   for (const column of ALL_COLUMNS) {
      const owner = NAVLOG_COLUMN_MODES[column];
      if (owner === null) {
         continue;
      }

      assert.ok(NAVLOG_MODES.includes(owner), `${column} references unknown mode ${owner}`);
      const expected = owner === 'Full'
         ? ALL_COLUMNS
         : ALL_COLUMNS.filter(candidate =>
            NAVLOG_COLUMN_MODES[candidate] === null || NAVLOG_COLUMN_MODES[candidate] === owner
         );
      assert.deepEqual(visibleColumns(owner), expected);
   }
});

test('rejects columns without a declared tab mapping', () => {
   assert.throws(
      () => isNavlogColumnVisible('UnknownColumn' as NavlogColumn, 'Enroute'),
      TypeError
   );
});

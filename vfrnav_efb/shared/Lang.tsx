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

import { GenRecord } from './Types';

export interface WatchLang {
  __WATCH_LANG__: true,

  id: number
}

export const WatchLangRecord = GenRecord<WatchLang>({
  __WATCH_LANG__: true,

  id: -1
}, {});

export interface GetLang {
  __GET_LANG__: true,

  id: number
}

export const GetLangRecord = GenRecord<GetLang>({
  __GET_LANG__: true,

  id: -1
}, {});


export interface GetLangResponse {
  __GET_LANG_RESPONSE__: true,

  id: number,
  result: string,
  date: number
}

export const GetLangResponseRecord = GenRecord<GetLangResponse>({
  __GET_LANG_RESPONSE__: true,

  id: -1,
  result: 'default',
  date: 0
}, {});


export interface SetLang {
  __SET_LANG__: true,

  value: string,
  date: number
}

export const SetLangRecord = GenRecord<SetLang>({
  __SET_LANG__: true,

  value: 'default',
  date: 0
}, {});

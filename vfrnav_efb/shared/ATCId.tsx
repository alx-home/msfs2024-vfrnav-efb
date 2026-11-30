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

import { GenRecord } from './Types';

export interface GetATCId {
   __GET_ATC_ID__: true,

   id: number
};

export interface ATCIDResponse {
   __ATC_ID_RESPONSE__: true,

   id: number,
   result: string
};


export const ATCIDResponseRecord = GenRecord<ATCIDResponse>({
   __ATC_ID_RESPONSE__: true,

   id: -1,
   result: ""
}, {});

export const GetATCIdRecord = GenRecord<GetATCId>({
   __GET_ATC_ID__: true,

   id: -1
}, {});
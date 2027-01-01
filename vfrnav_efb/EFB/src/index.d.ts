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

declare const BASE_URL: string;
declare const __VERSION__: string;

declare module "*.svg";
declare module "*.sass";

declare function OnDataStorageReady(): void;
// eslint-disable-next-line no-var
declare var datastorage: unknown;
declare function GetDataStorage(): unknown;
declare function GetStoredData(_key: unknown): unknown;
declare function SearchStoredData(_key: unknown): unknown;
declare function SetStoredData(_key: unknown, _data: unknown): unknown;
declare function DeleteStoredData(_key: unknown): unknown;

interface CommBusListener {
   callWasm: (_eventName: string, _data: string) => void;
   on: (_eventName: string, _handler: (_data: string) => void) => void;
   off: (_eventName: string, _handler: (_data: string) => void) => void;
}

declare function RegisterCommBusListener(_onConnected?: () => void): CommBusListener;

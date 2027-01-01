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

import { GenRecord } from "./Types";

export type FileExist = {
   __FILE_EXISTS__: true

   id: number,
   path: string
};

export type FileExistResponse = {
   __FILE_EXISTS_RESPONSE__: true

   id: number,
   result: boolean
};

export type OpenFile = {
   __OPEN_FILE__: true

   id: number

   path: string
   filters: {
      name: string,
      value: string[]
   }[]
};

export type OpenFileResponse = {
   __OPEN_FILE_RESPONSE__: true

   id: number,
   result: string
};

export type SaveFile = {
   __SAVE_FILE__: true

   id: number

   name: string
   filters: {
      name: string,
      value: string[]
   }[]
   content: string
};

export type SaveFileResponse = {
   __SAVE_FILE_RESPONSE__: true

   id: number,
   result: string
};

export type GetFile = {
   __GET_FILE__: true

   id: number,
   path: string
};

export type GetFileResponse = {
   __GET_FILE_RESPONSE__: true

   id: number,
   num_blobs: number
};

export type FileBlob = {
   __FILE_BLOB__: true

   file_id: number,
   id: number,
   data: string
};

/** @brief Any asynchronous response carrying a file result. */
export type FileResponseMessage = GetFileResponse | FileExistResponse | OpenFileResponse | FileBlob | SaveFileResponse;

export const FileExistRecord = GenRecord<FileExist>({
   "__FILE_EXISTS__": true,

   path: "undef",
   id: -1
}, {});

export const FileExistResponseRecord = GenRecord<FileExistResponse>({
   "__FILE_EXISTS_RESPONSE__": true,

   id: -1,
   result: false,
}, {});

export const OpenFileRecord = GenRecord<OpenFile>({
   "__OPEN_FILE__": true,

   id: -1,

   path: "undef",
   filters: []
}, {
   filters: {
      array: true,
      record: {
         name: "string",
         value: { array: true, record: "string" }
      }
   }
});

export const OpenFileResponseRecord = GenRecord<OpenFileResponse>({
   "__OPEN_FILE_RESPONSE__": true,

   id: -1,
   result: "undef",
}, {});

export const SaveFileRecord = GenRecord<SaveFile>({
   "__SAVE_FILE__": true,

   id: -1,

   name: "undef",
   filters: [],
   content: ""
}, {
   filters: {
      array: true,
      record: {
         name: "string",
         value: { array: true, record: "string" }
      }
   }
});

export const SaveFileResponseRecord = GenRecord<SaveFileResponse>({
   "__SAVE_FILE_RESPONSE__": true,

   id: -1,
   result: "undef",
}, {});

export const GetFileRecord = GenRecord<GetFile>({
   "__GET_FILE__": true,

   id: -1,
   path: "undef"
}, {});

export const GetFileResponseRecord = GenRecord<GetFileResponse>({
   "__GET_FILE_RESPONSE__": true,

   id: -1,
   num_blobs: 0,
}, {});

export const FileBlobRecord = GenRecord<FileBlob>({
   "__FILE_BLOB__": true,

   file_id: -1,
   id: -1,
   data: ""
}, {});
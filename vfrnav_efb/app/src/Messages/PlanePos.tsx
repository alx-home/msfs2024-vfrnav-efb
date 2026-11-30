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

import { declareMessage, declareRequest } from "@shared/MessageHandler";

export const createPlanePosMessages = async () => {
   window.getPlaneBlob = declareRequest("__GET_PLANE_BLOB__", "__PLANE_BLOB__", (blob: number) => ({ blob }));
   window.removeRecord = declareMessage("__REMOVE_RECORD__", (id: number) => ({ id }));
   window.editRecord = declareMessage("__EDIT_RECORD__", (id: number, name: string) => ({ id, name }));
};

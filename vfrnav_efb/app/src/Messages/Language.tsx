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

export const createLanguageMessages = async () => {
   window.watchLang = declareRequest("__WATCH_LANG__", "__GET_LANG_RESPONSE__");

   window.getLang = declareRequest("__GET_LANG__", "__GET_LANG_RESPONSE__");
   window.setLang = declareMessage("__SET_LANG__", (value: string, date: number) => ({ value, date }));
};

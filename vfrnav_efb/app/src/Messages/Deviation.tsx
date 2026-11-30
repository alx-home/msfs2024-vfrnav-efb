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

import { DeviationPresets, SetDeviationCurve } from "@shared/Deviation";
import { declareMessage } from "@shared/MessageHandler";

export const createDeviationMessages = async () => {
   window.setDeviationCurve = declareMessage("__DEVIATION_CURVE__", (name: string, date: number, curve: SetDeviationCurve['curve']) => ({
      name,
      date,
      curve
   }));

   window.setDeviationPresets = declareMessage("__DEVIATION_PRESETS__", (data: DeviationPresets['data']) => ({ data }));

   window.setDefaultDeviationPreset = declareMessage("__DEFAULT_DEVIATION_PRESET__", (name: string, date: number) => ({
      name,
      date
   }));
};

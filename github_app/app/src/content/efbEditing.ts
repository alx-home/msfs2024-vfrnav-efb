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
import type { LocaleMap } from "./types";
import editingGuideData from "./data/efbEditing.json";

type EditingGuide = {
  title: string; setup: string; controls: string; tip: string;
  steps: readonly (readonly [string, string])[];
};

export const efbEditing = editingGuideData as unknown as LocaleMap<EditingGuide>;

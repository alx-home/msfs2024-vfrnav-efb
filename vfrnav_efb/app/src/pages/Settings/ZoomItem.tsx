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

import { DualSliderItem } from "./DualSliderItem";
import { LayerKey } from "@Settings/Settings";
import { useSettings } from "@Settings/SettingsStore";
import { SharedSettingsRecord } from "@shared/Settings";
import { useMemo } from "react";
import { useEvent } from "react-use-event-hook";
import { useShallow } from "zustand/react/shallow";
import { useResetToken } from "./useResetToken";

export const ZoomItem = Object.assign(({ name, settingKey, resetToken }: {
   name: string,
   settingKey: LayerKey,
   resetToken?: number
}) => {
   const setting = useSettings(useShallow(settings => ({
      minZoom: settings[settingKey].minZoom,
      maxZoom: settings[settingKey].maxZoom,
      setMinZoom: settings[settingKey].setMinZoom,
      setMaxZoom: settings[settingKey].setMaxZoom
   })));
   const defaultSetting = SharedSettingsRecord.defaultValues[settingKey];
   const range = useMemo(() => ({ min: 0, max: 30 }), []);
   const onChange = useEvent((min: number, max: number) => {
      setting.setMaxZoom(range.max - min);
      setting.setMinZoom(range.max - max);
   });
   const defaultValue = useMemo(() => ({ max: range.max - (defaultSetting.minZoom ?? 0), min: range.max - (defaultSetting.maxZoom ?? range.max) }), [defaultSetting.maxZoom, defaultSetting.minZoom, range.max]);
   const value = useMemo(() => ({ max: range.max - (setting.minZoom ?? 0), min: range.max - (setting.maxZoom ?? range.max) }), [range.max, setting.maxZoom, setting.minZoom]);

   const applyDefault = useEvent(() => onChange(defaultValue.min, defaultValue.max));
   useResetToken(resetToken, applyDefault);

   // The name is the row title, so the label and the toggles share one line: leaving the label
   // inside the slider put the toggles on an empty line above it.
   return <DualSliderItem name={name} onChange={onChange} range={range}
      value={value}
      defaultValue={defaultValue}
      sync={[`${settingKey}.minZoom`, `${settingKey}.maxZoom`]}
      className={"max-w-3xl"} />;
}, {
   /** @brief Paths this row edits, read by the section grouping it.
    *
    * The zoom bounds are their own leaves, so the visibility rows stay independent from the
    * rows that switch the very same layers on and off. */
   syncPaths: ({ settingKey }: { settingKey: LayerKey }) =>
      [`${settingKey}.minZoom`, `${settingKey}.maxZoom`]
});

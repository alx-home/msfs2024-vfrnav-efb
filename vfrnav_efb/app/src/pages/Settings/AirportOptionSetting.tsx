/*
 * SPDX-License-Identifier: (GNU General Public License v3.0 only)
 * Copyright © 2024 Alexandre GARCIN
 */

import { CheckBox } from "@alx-home/Utils";
import { AirportLayerSettingSetter } from "@Settings/Settings";
import { useSettings } from "@Settings/SettingsStore";
import { AirportLayerOptions, SharedSettingsRecord } from "@shared/Settings";
import { PropsWithChildren } from "react";
import { useEvent } from "react-use-event-hook";
import { useResetToken } from "./useResetToken";
import { useShallow } from "zustand/react/shallow";

type AirportOptionKey = Extract<keyof AirportLayerOptions, string>;

const airportOptionSetters = {
   hardRunway: 'enableHardRunway',
   softRunway: 'enableSoftRunway',
   waterRunway: 'enableWaterRunway',
   private: 'enablePrivate',
   helipads: 'enableHelipads'
} as const satisfies Record<AirportOptionKey, keyof AirportLayerSettingSetter>;

export const AirportOptionSetting = Object.assign(({ settingKey, children, resetToken }: PropsWithChildren<{
   settingKey: AirportOptionKey,
   resetToken?: number
}>) => {
   const keySetter = airportOptionSetters[settingKey];
   const setting = useSettings(useShallow(settings => ({
      active: settings.airports.active,
      enabled: settings.airports.enabled,
      value: settings.airports[settingKey],
      setValue: settings.airports[keySetter]
   })));

   const defaultValue = SharedSettingsRecord.defaultValues.airports[settingKey];
   const applyDefault = useEvent(() => setting.setValue(defaultValue));
   useResetToken(resetToken, applyDefault);

   // The row only makes sense once the airports layer is used at all: until then it is shown
   // greyed out and cannot be operated, its own value being kept as it is.
   return <div className={'flex flex-row items-center w-full py-0.5 '
      + (setting.enabled ? '' : 'opacity-30 pointer-events-none')}>
      <CheckBox onChange={setting.setValue} value={setting.value}
         defaultValue={defaultValue} active={setting.active}>
         {children}
      </CheckBox>
   </div>;
}, {
   /** @brief Path this row edits, read by the section grouping it. */
   syncPaths: ({ settingKey }: { settingKey: AirportOptionKey }) => [`airports.${settingKey}`]
});

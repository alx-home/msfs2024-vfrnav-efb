/*
 * SPDX-License-Identifier: (GNU General Public License v3.0 only)
 * Copyright © 2024 Alexandre GARCIN
 */

import { CheckBox } from "@alx-home/Utils";
import { LayerKey } from "@Settings/Settings";
import { useSettings } from "@Settings/SettingsStore";
import { SharedSettingsRecord } from "@shared/Settings";
import { PropsWithChildren } from "react";
import { useEvent } from "react-use-event-hook";
import { useResetToken } from "./useResetToken";
import { useShallow } from "zustand/react/shallow";

export const LayerActivationSetting = Object.assign(({ settingKey, children, disable, resetToken }: PropsWithChildren<{
   settingKey: LayerKey,
   disable?: boolean,
   resetToken?: number
}>) => {
   const setting = useSettings(useShallow(settings => ({
      enabled: settings[settingKey].enabled,
      setEnabled: settings[settingKey].setEnabled
   })));

   const defaultValue = SharedSettingsRecord.defaultValues[settingKey].enabled;
   const applyDefault = useEvent(() => setting.setEnabled(defaultValue));
   useResetToken(resetToken, applyDefault);

   // The row has no toggles of its own: the section above it carries them, from the paths
   // the row declares below. This one edits the activation of its layer, and a layer that
   // cannot be used is greyed out as a whole.
   return <div className={'flex flex-row items-center w-full py-0.5 '
      + ((disable ?? false) ? 'opacity-30 pointer-events-none' : '')}>
      <CheckBox onChange={setting.setEnabled} active={!(disable ?? false)}
         value={setting.enabled} defaultValue={defaultValue}>
         {children}
      </CheckBox>
   </div>;
}, {
   /** @brief Path this row edits, read by the section grouping it. */
   syncPaths: ({ settingKey }: { settingKey: LayerKey }) => [`${settingKey}.enabled`]
});

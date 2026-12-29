/*
 * SPDX-License-Identifier: (GNU General Public License v3.0 only)
 * Copyright © 2024 Alexandre GARCIN
 */

import { useSettings } from "@Settings/SettingsStore";
import { SharedSettingsRecord } from "@shared/Settings";
import { useTranslation } from "@shared/i18n/I18nContext";
import { PropsWithChildren, useMemo } from "react";
import { useEvent } from "react-use-event-hook";
import { useShallow } from "zustand/react/shallow";
import { Group } from "./Group";
import { InputItem } from "./InputItem";
import { SliderItem } from "./SliderItem";

const ErrorMessage = ({ children }: PropsWithChildren<{ type: string }>) => children;

export const NavigationSettings = () => {
   const { t } = useTranslation();
   const azba = useSettings(useShallow(settings => ({
      range: settings.map.azba.range,
      setRange: settings.map.azba.setRange
   })));
   const defaultSpeed = useSettings(settings => settings.defaultSpeed);
   const setDefaultSpeed = useSettings(settings => settings.setDefaultSpeed);
   const setSpeed = useEvent((value: string) => {
      // An empty text (the field erased, or the row reset) means "no speed was given": it is
      // stored as such, so the field shows its placeholder and every client agrees on the
      // state. A route flown from it uses the default speed, see `usableSpeed`.
      setDefaultSpeed(value.trim() === '' ? 0 : +value);
   });
   // An unset speed is shown as an empty field, with the default as its placeholder.
   const speedText = defaultSpeed === 0 ? '' : defaultSpeed.toString();
   const validate = useEvent((value: string) => Promise.resolve(/^\d*$/g.test(value)));
   const AZBARange = useMemo(() => {
      const hours = Math.floor(azba.range / 60);
      const minutes = Math.floor(azba.range - hours * 60);
      const hoursText = hours ? `${hours}h` : '';
      return `${hoursText}${minutes < 10 ? '0' : ''}${minutes}min`;
   }, [azba.range]);

   return <Group name={t('settings.groups.navigation')}>
      <SliderItem category="AZBA" sync={['map.azba.range']} name={t('settings.navigation.margin')} range={{ min: 0, max: 24 * 60 }}
         defaultValue={SharedSettingsRecord.defaultValues.map.azba.range} value={azba.range} onChange={azba.setRange}>
         <div className="flex flex-row">
            <div className="flex flex-col justify-center">{t('settings.navigation.marginDescription', { range: AZBARange })}</div>
         </div>
      </SliderItem>
      <InputItem name={t('settings.navigation.speed')} sync={['defaultSpeed']} type="text" placeholder={SharedSettingsRecord.defaultValues.defaultSpeed.toString()} inputMode="decimal"
         value={speedText}
         validate={validate} onChange={setSpeed}>
         <div>{t('settings.navigation.speedDescription')}</div>
         <ErrorMessage type="Error">{t('settings.navigation.speedError')}</ErrorMessage>
      </InputItem>
   </Group>;
};

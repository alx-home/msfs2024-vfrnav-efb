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

import { useKeyUp } from "@alx-home/Events";
import { Button, Input } from "@alx-home/Utils";
import { useSettings } from "@Settings/SettingsStore";
import { useEffect, useState } from 'react';
import { useEvent } from 'react-use-event-hook';
import { useTranslation } from "@shared/i18n/I18nContext";

const DEFAULT_FUEL_LITERS = 145;

export const PresetPopup = ({ validate }: {
   validate: (_fuel: number) => void
}) => {
   const { t } = useTranslation();
   const setPopup = useSettings(settings => settings.setPopup);
   const emptyPopup = useSettings(settings => settings.emptyPopup);
   const [fuel, setFuel] = useState(DEFAULT_FUEL_LITERS);
   const key = useKeyUp();

   // Stable handlers: passed to memoized widgets and to the key listener.
   const done = useEvent(() => {
      validate(fuel)
      setPopup(emptyPopup);
   });

   const cancel = useEvent(() => setPopup(emptyPopup));
   const onFuelChange = useEvent((value: string) => setFuel(+value));
   const ValidateFuel = useEvent(value =>
      Promise.resolve(/^\d+(\.\d*)?$/.test(value))
   );

   useEffect(() => {
      if (key === 'Escape') {
         cancel();
      }
   }, [cancel, key])


   return <div className='flex flex-col p-2 w-full max-h-full'>
      <div className='text-2xl mt-4 mb-6 flex flex-row'>
         {t('navlog.fuel.preset.title')}
      </div>
      <div className="flex flex-row justify-center [&_.invalid]:text-red-500">
         <div className="flex shrink text-base my-auto">{t('navlog.fuel.preset.baseConsumption')}</div>
         <Input className="ml-4 max-w-28" active={true} defaultValue={fuel.toFixed(0)} placeholder="145" inputMode="numeric"
            validate={ValidateFuel}
            onChange={onFuelChange}
            onValidate={done} />
      </div>
      <div className='flex flex-row w-full min-h-0 shrink-0 pt-8 justify-end [&>*]:mx-1' >
         <Button active={true} className='px-2'
            onClick={cancel}>{t('navlog.actions.cancel')}</Button>
         <Button active={true} className='px-2'
            onClick={done}>{t('navlog.actions.validate')}</Button>
      </div>
   </div >;
};

export const EditPresetPopup = ({ validate, hardPresets, current }: {
   // Receives the preset being edited and the new name, so the caller does not have to
   // capture the preset in a per-row closure.
   validate: (_current: string, _name: string) => void,
   hardPresets: string[],
   current: string
}) => {
   const { t } = useTranslation();
   const setPopup = useSettings(settings => settings.setPopup);
   const emptyPopup = useSettings(settings => settings.emptyPopup);
   const [name, setName] = useState('')
   const [valid, setValid] = useState(false);
   const key = useKeyUp();

   const ValidatePresetName = useEvent(value => {
      const isValid = (value.length !== 0) && ([...hardPresets, 'custom'].includes(value) === undefined);
      setValid(isValid);
      return Promise.resolve(isValid);
   });

   const done = useEvent(() => {
      validate(current, name)
      setPopup(emptyPopup);
   });

   const cancel = useEvent(() => setPopup(emptyPopup));


   useEffect(() => {
      if (key === 'Escape') {
         cancel();
      }
   }, [cancel, key])


   return <div className='flex flex-col p-2 w-full max-h-full'>
      <div className='text-2xl mt-4 mb-6 flex flex-row'>
         {t('navlog.fuel.preset.title')}
      </div>
      <div className="flex flex-row justify-center [&_.invalid]:text-red-500">
         <div className="flex shrink text-base my-auto">{t('navlog.preset.name')}</div>
         <Input className="ml-4 max-w-64" active={true} placeholder={current} inputMode="text"
            validate={ValidatePresetName}
            onChange={setName}
            onValidate={done} />
      </div>
      <div className='flex flex-row w-full min-h-0 shrink-0 pt-8 justify-end [&>*]:mx-1' >
         <Button active={true} className='px-2'
            onClick={cancel}>{t('navlog.actions.cancel')}</Button>
         <Button active={true} disabled={!valid} className='px-2'
            onClick={done}>{t('navlog.actions.validate')}</Button>
      </div>
   </div >;
};
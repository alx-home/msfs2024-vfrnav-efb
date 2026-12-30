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

import { useSettings } from '@Settings/SettingsStore';
import { useMapSubSettings } from '@pages/Map/MapSettings';
import { useMemo } from 'react';
import { PresetSelect, usePresetSettings } from '../PresetSettings';
import { Select, SelectOption } from '@alx-home/Utils';
import { FuelUnit } from '@shared/NavData';

import { useTranslation } from "@shared/i18n/I18nContext";
import { useEvent } from "react-use-event-hook";

export const Settings = ({ active }:
   {
      active: boolean
   }) => {
   const { t } = useTranslation();
   const { fuelUnit, setFuelUnit, savedFuelCurves, setSavedFuelCurves, fuelCurve,
      updateFuelPreset: updatePreset, fuelPreset: preset } = useMapSubSettings(settings => ({
         fuelUnit: settings.fuelUnit,
         setFuelUnit: settings.setFuelUnit,
         savedFuelCurves: settings.savedFuelCurves,
         setSavedFuelCurves: settings.setSavedFuelCurves,
         fuelCurve: settings.fuelCurve,
         updateFuelPreset: settings.updateFuelPreset,
         fuelPreset: settings.fuelPreset
      }));
   const setPopup = useSettings(settings => settings.setPopup);
   const hardPresets = useMemo(() => (['simple']), []);

   const { presetSelectKey, editPreset, deletePreset } = usePresetSettings({
      titleKey: 'navlog.fuel.preset.title',
      isValidName: value => (value.length !== 0) && ([...hardPresets, 'custom'].includes(value) === undefined),
      savedCurves: savedFuelCurves,
      setSavedCurves: setSavedFuelCurves,
      curve: fuelCurve,
      preset,
      updatePreset,
      setPopup
   });
   const labelFor = useEvent((name: string) => {
      if (name === 'custom') { return t('navlog.preset.unsaved'); }
      if (name === 'simple') { return t('navlog.preset.simple'); }

      return name;
   });

   return active
      ? < div className="flex flex-row shrink text-sm justify-center m-auto mb-4 pt-2" >
         <PresetSelect presetSelectKey={presetSelectKey} savedCurves={savedFuelCurves}
            hardPresets={hardPresets} preset={preset} updatePreset={updatePreset}
            editPreset={editPreset} deletePreset={deletePreset}
            labelFor={labelFor} />
         <div className="flex flex-col text-sm justify-center w-24">
            <div className="flex flex-row">
               <Select active={true} value={fuelUnit} onChange={setFuelUnit}>
                  <SelectOption<FuelUnit> id={'gal'}>{t('navlog.fuel.unit.gallon')}</SelectOption>
                  <SelectOption<FuelUnit> id={'liter'}>{t('navlog.fuel.unit.liter')}</SelectOption>
               </Select>
            </div>
         </div>
      </div >
      : <></>
}
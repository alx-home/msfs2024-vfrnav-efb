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

import { useMemo } from 'react';
import { useMapSubSettings } from '@pages/Map/MapSettings';
import { useSettings } from "@Settings/SettingsStore";
import { PresetSelect, usePresetSettings } from "../PresetSettings";
import { useTranslation } from "@shared/i18n/I18nContext";
import { useEvent } from "react-use-event-hook";

export const Settings = ({ active }: {
   active: boolean
}) => {
   const { t } = useTranslation();
   const setPopup = useSettings(settings => settings.setPopup);
   const { savedDeviationCurves, setSavedDeviationCurves, deviationCurve,
      deviationPreset: preset, updateDeviationPreset: updatePreset } = useMapSubSettings(settings => ({
         savedDeviationCurves: settings.savedDeviationCurves,
         setSavedDeviationCurves: settings.setSavedDeviationCurves,
         deviationCurve: settings.deviationCurve,
         deviationPreset: settings.deviationPreset,
         updateDeviationPreset: settings.updateDeviationPreset
      }));
   const hardPresets = useMemo(() => (['none']), []);

   const { presetSelectKey, editPreset, deletePreset } = usePresetSettings({
      titleKey: 'navlog.deviation.preset.title',
      isValidName: value => (value.length !== 0) && ('custom' !== value),
      savedCurves: savedDeviationCurves,
      setSavedCurves: setSavedDeviationCurves,
      curve: deviationCurve,
      preset,
      updatePreset,
      setPopup
   });
   const labelFor = useEvent((name: string) => {
      if (name === 'custom') { return t('navlog.preset.unsaved'); }
      if (name === 'none') { return t('navlog.preset.none'); }
      return name;
   });

   return active ? <div className="flex flex-row shrink text-sm justify-center m-auto mb-4 pt-2" >
      <PresetSelect presetSelectKey={presetSelectKey} savedCurves={savedDeviationCurves}
         hardPresets={hardPresets} preset={preset} updatePreset={updatePreset}
         editPreset={editPreset} deletePreset={deletePreset}
         labelFor={labelFor} />
   </div>
      : <></>
}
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
import { useMemo, useState } from 'react';
import { EditPresetPopup } from './PresetPopup';
import { Select, SelectOption } from '@alx-home/Utils';
import { FuelUnit } from '@shared/NavData';

import EditImg from '@alx-home/images/edit.svg?react';
import DeleteImg from '@alx-home/images/delete.svg?react';
import { useTranslation } from "@shared/i18n/I18nContext";
import { useEvent } from 'react-use-event-hook';


/** One entry of the preset dropdown, with its own stable edit/delete handlers. */
const PresetOptionBody = function PresetOptionBody({
   name, editable, deletable, onEdit, onDelete, label
}: {
   name: string,
   editable: boolean,
   deletable: boolean,
   onEdit: (_name: string) => void,
   onDelete: (_name: string) => void,
   label: string
}) {
   const edit = useEvent((event: React.MouseEvent<SVGSVGElement>) => {
      event.stopPropagation();
      onEdit(name);
   });
   const remove = useEvent((event: React.MouseEvent<SVGSVGElement>) => {
      event.stopPropagation();
      onDelete(name);
   });

   return <div className='relative flex flex-row px-2 grow'>
      <div className="flex flex-row grow justify-center min-w-0 py-1 px-1">
         {label}
      </div>
      {
         editable
            ? <div className="absolute flex flex-row w-full h-full justify-end pr-2">
               <div className='edit transition-all justify-end flex flex-row w-0 max-h-full'>
                  <EditImg className="bg-msfs mr-1 hover:brightness-125 focus:border-2 focus:border-with w-6 h-6 mt-auto mb-auto justify-center cursor-pointer"
                     onClick={edit} />
                  {
                     deletable
                        ? <DeleteImg className="bg-red-600 hover:brightness-125 focus:border-2 focus:border-with w-6 h-6 mt-auto mb-auto justify-center cursor-pointer"
                           onClick={remove} />
                        : <></>
                  }
               </div>
            </div>
            : <></>
      }
   </div>;
};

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

   const hardPresets = useMemo(() => (['simple']), [])

   // Remounting the select is how it is closed: the widget owns its open state.
   const [presetSelectKey, setPresetSelectKey] = useState(0);
   const closePreset = useEvent(() => setPresetSelectKey(key => key + 1));

   // Stable handler handed to the rename popup: it receives the preset being edited, so
   // no per-row closure is needed.
   const renamePreset = useEvent((name: string, newName: string) => {
      // The preset being edited is the curve on screen, which may not be saved yet.
      const curve = (name === preset)
         ? fuelCurve
         : savedFuelCurves.find(saved => saved.name === name)?.curve

      if (!curve) {
         return;
      }

      const renamed = { name: newName, curve };
      const target = savedFuelCurves.findIndex(saved => saved.name === newName)

      setSavedFuelCurves(saved => {
         if (target !== -1) {
            // Renaming onto a preset that exists replaces it, the old entry disappears.
            return saved
               .filter(elem => elem.name !== name)
               .map(elem => ((elem.name === newName) ? renamed : elem))
         }

         return saved.some(elem => elem.name === name)
            ? saved.map(elem => ((elem.name === name) ? renamed : elem))
            // A curve that had no name yet is appended to the list.
            : [...saved, renamed]
      })

      if (name === preset) {
         updatePreset(newName)
      }
   });

   const editPreset = useEvent((name: string) => {
      closePreset();
      setPopup(<EditPresetPopup current={name} hardPresets={hardPresets} validate={renamePreset} />)
   });

   const deletePreset = useEvent((name: string) => {
      closePreset();
      if (preset === name) {
         updatePreset('custom')
      }
      setSavedFuelCurves(saved => saved.filter(elem => elem.name !== name))
   });

   return active
      ? < div className="flex flex-row shrink text-sm justify-center m-auto mb-4 pt-2" >
         <div className="flex flex-col pr-2 text-sm justify-center w-[17.4rem]">
            <div className="flex flex-row">
               <Select key={presetSelectKey} active={true} value={preset} className="[&_.option:hover_.edit]:w-full [&_.option:focus-within_.edit]:w-full [&_.option]:p-0"
                  onChange={updatePreset}>
                  {[...savedFuelCurves
                     .map(elem => elem.name)
                     .filter(name => !hardPresets.includes(name)), ...hardPresets,
                  ...(preset === 'custom' ? ['custom'] : [])]
                     .map(name => <SelectOption<string> key={name} id={name}>
                     <PresetOptionBody name={name}
                        editable={!hardPresets.includes(name)}
                        deletable={name !== 'custom'}
                        onEdit={editPreset}
                        onDelete={deletePreset}
                        label={(() => {
                           if (name === 'custom') { return t('navlog.preset.unsaved'); }
                           if (name === 'simple') { return t('navlog.preset.simple'); }
                           return name;
                        })()}
                     />
                  </SelectOption>)}
               </Select>
            </div>
         </div>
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
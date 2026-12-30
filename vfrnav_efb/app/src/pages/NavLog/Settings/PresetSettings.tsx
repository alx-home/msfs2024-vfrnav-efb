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

import { Select, SelectOption } from "@alx-home/Utils";
import EditImg from "@alx-home/images/edit.svg?react";
import DeleteImg from "@alx-home/images/delete.svg?react";
import { Dispatch, ReactElement, SetStateAction, useState } from 'react';
import { useEvent } from 'react-use-event-hook';
import { TranslationKey } from '@shared/i18n/I18nContext';
import { EditPresetPopup } from './PresetEditPopup';

/** One entry of the preset dropdown, with its own stable edit/delete handlers. */
const PresetOptionBody = ({
   name, editable, deletable, onEdit, onDelete, label
}: {
   name: string,
   editable: boolean,
   deletable: boolean,
   onEdit: (_name: string) => void,
   onDelete: (_name: string) => void,
   label: string
}) => {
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

export const usePresetSettings = <TCurve, TPreset extends { name: string, curve: TCurve }>({
   savedCurves, setSavedCurves, curve, preset, updatePreset, setPopup, titleKey, isValidName
}: {
   savedCurves: TPreset[],
   setSavedCurves: Dispatch<SetStateAction<TPreset[]>>,
   curve: TCurve,
   preset: string,
   updatePreset: (_name: string) => void,
   setPopup: Dispatch<SetStateAction<ReactElement>>,
   titleKey: TranslationKey,
   isValidName: (_value: string) => boolean
}) => {
   // Remounting the select is how it is closed: the widget owns its open state.
   const [presetSelectKey, setPresetSelectKey] = useState(0);
   const closePreset = useEvent(() => setPresetSelectKey(key => key + 1));

   // Stable handler handed to the rename popup: it receives the preset being edited, so
   // no per-row closure is needed.
   const renamePreset = useEvent((name: string, newName: string) => {
      // The preset being edited is the curve on screen, which may not be saved yet.
      const selectedCurve = (name === preset)
         ? curve
         : savedCurves.find(saved => saved.name === name)?.curve

      if (selectedCurve === undefined) {
         return;
      }

      const renamed = { name: newName, curve: selectedCurve } as TPreset;
      const target = savedCurves.findIndex(saved => saved.name === newName)

      setSavedCurves(saved => {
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
      setPopup(<EditPresetPopup current={name} titleKey={titleKey}
         isValidName={isValidName} validate={renamePreset} />);
   });

   const deletePreset = useEvent((name: string) => {
      closePreset();
      if (preset === name) {
         updatePreset('custom')
      }
      setSavedCurves(saved => saved.filter(elem => elem.name !== name))
   });

   return { presetSelectKey, editPreset, deletePreset };
};

export const PresetSelect = <T extends { name: string }>({
   presetSelectKey, savedCurves, hardPresets, preset, updatePreset,
   editPreset, deletePreset, labelFor
}: {
   presetSelectKey: number,
   savedCurves: T[],
   hardPresets: string[],
   preset: string,
   updatePreset: (_name: string) => void,
   editPreset: (_name: string) => void,
   deletePreset: (_name: string) => void,
   labelFor: (_name: string) => string
}) => {
   const names = [...savedCurves
      .map(elem => elem.name)
      .filter(name => !hardPresets.includes(name)), ...hardPresets,
   ...(preset === 'custom' ? ['custom'] : [])];

   return <div className="flex flex-col pr-2 text-sm justify-center w-[17.4rem]">
      <div className="flex flex-row">
         <Select key={presetSelectKey} active={true} value={preset} className="[&_.option:hover_.edit]:w-full [&_.option:focus-within_.edit]:w-full [&_.option]:p-0"
            onChange={updatePreset}>
            {names.map(name => <SelectOption<string> key={name} id={name}>
               <PresetOptionBody name={name}
                  editable={!hardPresets.includes(name)}
                  deletable={name !== 'custom'}
                  onEdit={editPreset}
                  onDelete={deletePreset}
                  label={labelFor(name)}
               />
            </SelectOption>)}
         </Select>
      </div>
   </div>;
};

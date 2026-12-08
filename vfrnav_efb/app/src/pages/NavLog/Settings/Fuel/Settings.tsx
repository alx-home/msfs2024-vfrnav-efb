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

import { messageHandler } from '@shared/MessageHandler';
import { useSettings } from '@Settings/SettingsStore';
import { useMapSubSettings } from '@pages/Map/MapSettings';
import { useMemo, useState, useEffect, useRef } from 'react';
import { EditPresetPopup } from './PresetPopup';
import { Select, SelectOption } from '@alx-home/Utils';
import { FuelUnit } from '@shared/NavData';

import EditImg from '@alx-home/images/edit.svg?react';
import DeleteImg from '@alx-home/images/delete.svg?react';
import { DefaultFuelPreset, DeleteFuelPreset, GetFuelCurve, SetFuelCurve } from '@shared/Fuel';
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
   const [defaultPreset, setDefaultPreset] = useState<string | undefined>(undefined)
   const notifyPresets = useRef<() => void>(null);

   // Remounting the select is how it is closed: the widget owns its open state.
   const [presetSelectKey, setPresetSelectKey] = useState(0);
   const closePreset = useEvent(() => setPresetSelectKey(key => key + 1));

   // Stable handler handed to the rename popup: it receives the preset being edited, so
   // no per-row closure is needed.
   const renamePreset = useEvent((name: string, newName: string) => {
      setSavedFuelCurves(saved => {
         const oldIndex = saved.findIndex(value => value[0] === name)
         const newCurves = (oldIndex === -1 ? saved : saved.toSpliced(oldIndex, 1, [name, (new Date()).getTime(), []]))
         const index = newCurves.findIndex(value => value[0] === newName)

         const values = name === preset ? fuelCurve : savedFuelCurves[oldIndex][2];

         if (index === -1) {
            return newCurves.toSpliced(saved.length, 0, [
               newName, Date.now(), values
            ])
         }

         return newCurves.toSpliced(index, 1, [
            newName, Date.now(), values
         ])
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
      setSavedFuelCurves(saved => {
         const index = saved.findIndex(value => value[0] === name)

         if (index !== -1) {
            // Mark curve to be removed
            return saved.toSpliced(index, 1, [saved[index][0], (new Date()).getTime(), []])
         }

         return saved
      })
   });

   useEffect(() => {
      const callback = ({ name }: GetFuelCurve) => {
         window.setFuelCurve(name, savedFuelCurves.find(curve => curve[0] === name)![1],
            savedFuelCurves.find(curve => curve[0] === name)![2].map(curve => ({
               thrust: curve[0],
               points: curve[1].map(elem => ({
                  alt: elem[0],
                  values: elem[1]
               }))
            })))
      }

      messageHandler.subscribe('__GET_FUEL_CURVE__', callback)
      return () => { messageHandler.unsubscribe('__GET_FUEL_CURVE__', callback) }
   }, [savedFuelCurves])

   useEffect(() => {
      notifyPresets.current = () => {
         window.setFuelPresets(savedFuelCurves
            .filter(elem => (elem[0] !== 'custom') && (!hardPresets.find(name => name === elem[0])))
            .map(elem => ({
               name: elem[0],
               date: elem[1],
               remove: elem[2].length === 0
            })))
      }

      messageHandler.subscribe('__GET_FUEL_PRESETS__', notifyPresets.current)
      return () => messageHandler.unsubscribe('__GET_FUEL_PRESETS__', notifyPresets.current!)
   }, [hardPresets, preset, savedFuelCurves])


   useEffect(() => {
      notifyPresets.current?.()
   }, [savedFuelCurves])

   useEffect(() => {
      const callback = ({ name, curve, date }: SetFuelCurve) => {
         const curentDate = savedFuelCurves.find(elem => elem[0] === name)?.[1] ?? 0

         if (date > curentDate) {
            setSavedFuelCurves(curves => {
               const index = curves.findIndex(curve => curve[0] === name);

               if (index === -1) {
                  if (curve.length) {
                     return curves.toSpliced(curves.length, 0,
                        [name, date, curve.map(elem => ([
                           elem.thrust,
                           elem.points.map(elem => ([
                              elem.alt,
                              elem.values
                           ]))
                        ]))]);
                  } else {
                     return curves
                  }
               }

               if (curve.length) {
                  return curves.toSpliced(index, 1,
                     [name, date, curve.map(elem => ([
                        elem.thrust,
                        elem.points.map(elem => ([
                           elem.alt,
                           elem.values
                        ]))
                     ]))]);
               } else {
                  return curves.toSpliced(index, 1)
               }
            })

            if (name === preset) {
               updatePreset('custom')
            }
         } else if (date < curentDate) {
            notifyPresets.current?.()
         }
      }

      messageHandler.subscribe('__FUEL_CURVE__', callback)
      return () => messageHandler.unsubscribe('__FUEL_CURVE__', callback)
   }, [preset, savedFuelCurves, setSavedFuelCurves, updatePreset])


   useEffect(() => {
      const callback = ({ name, date }: DeleteFuelPreset) => {
         const savedCurve = savedFuelCurves.find(curve => curve[0] === name);

         if (savedCurve) {
            if (date > savedCurve[1]) {
               if (preset === name) {
                  updatePreset('custom')
               }
               setSavedFuelCurves(curves => curves.filter(elem => elem[0] !== name))
            } else if (date < savedCurve[1]) {
               notifyPresets.current?.()
            }
         }
      }

      messageHandler.subscribe('__DELETE_FUEL_PRESET__', callback)
      return () => messageHandler.unsubscribe('__DELETE_FUEL_PRESET__', callback)
   }, [preset, savedFuelCurves, setSavedFuelCurves, updatePreset])

   useEffect(() => {
      const callback: { current: (((_msg: DefaultFuelPreset) => void) | undefined) } = {
         current: ({ name }: DefaultFuelPreset) => {
            if (callback.current) {
               messageHandler.unsubscribe('__DEFAULT_FUEL_PRESET__', callback.current)
               callback.current = undefined;
            }
            setDefaultPreset(name);
         }
      }
      // No timeout: the preset may arrive at any time (sim start, EFB reload), and the
   // handler is idempotent.
   messageHandler.subscribe('__DEFAULT_FUEL_PRESET__', callback.current!)

      return () => {
         if (callback.current) {
            messageHandler.unsubscribe('__DEFAULT_FUEL_PRESET__', callback.current)
            callback.current = undefined;
         }
      }
   }, [updatePreset])

   useEffect(() => {
      if (defaultPreset) {
         updatePreset(defaultPreset, false)
      }
   }, [defaultPreset, updatePreset])

   return active
      ? < div className="flex flex-row shrink text-sm justify-center m-auto mb-4 pt-2" >
         <div className="flex flex-col pr-2 text-sm justify-center w-[17.4rem]">
            <div className="flex flex-row">
               <Select key={presetSelectKey} active={true} value={preset} className="[&_.option:hover_.edit]:w-full [&_.option:focus-within_.edit]:w-full [&_.option]:p-0"
                  onChange={updatePreset}>
                  {[...savedFuelCurves
                     .filter(curve => curve[2].length).map(elem => elem[0]), ...hardPresets, ...(preset === 'custom' ? ['custom'] : [])]
                     .map(name => <SelectOption<string> key={name} id={name}>
                     <PresetOptionBody name={name}
                        editable={!hardPresets.includes(name)}
                        deletable={name !== 'custom'}
                        onEdit={editPreset}
                        onDelete={deletePreset}
                        label={name === 'custom' ? t('navlog.preset.unsaved') : (name === 'simple' ? t('navlog.preset.simple') : name)}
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
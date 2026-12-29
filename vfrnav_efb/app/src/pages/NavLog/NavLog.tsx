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

import { NavData } from "@pages/Map/MapMenu/Menus/Nav";
import { Coordinate } from "ol/coordinate";
import { PropsWithChildren, useCallback, useMemo, useState, useEffect, useRef, memo } from 'react';

import Arrow from '@alx-home/images/arrow.svg?react';
import { CheckBox, Input, Scroll, Select, SelectOption, Tabs, useDelayed } from "@alx-home/Utils";
import { JSX } from "react/jsx-runtime";

import UndoImg from '@alx-home/images/undo.svg?react';
import { useSimDate } from "@Utils/SimDate";
import { useEvent } from "react-use-event-hook";
import { useMapSubSettings } from "@pages/Map/MapSettings";
import { Properties } from "@shared/NavData";
import { useTranslation } from "@shared/i18n/I18nContext";

const modes = ['Enroute', 'Vor', 'Weather', 'Remarks', 'Full'] as const;
const LITERS_PER_GALLON = 3.785411784;
const SECONDS_PER_HOUR = 3600;
const SECONDS_PER_HALF_DAY = 43200;
const SECONDS_PER_DAY = 86400;
const SECONDS_PER_MINUTE = 60;
const FULL_MODE_SEPARATORS = [2, 4, 7, 8, 10] as const;
const FULL_READ_SEPARATORS = [3, 5, 7, 10, 13] as const;
const WEATHER_SEPARATORS = [3] as const;
const ENROUTE_EDIT_SEPARATORS = [2, 3] as const;
const ENROUTE_READ_SEPARATORS = [3, 4] as const;
type Modes = typeof modes[number];

const GridElem = ({ children, className, col: colProp, row: rowProp, size, active, edit, currentMode }: PropsWithChildren<{
   col?: number,
   size?: number,
   row?: number,
   className?: string,
   active: boolean
   edit: boolean,
   mode?: Modes,
   currentMode: Modes
}>) => {
   const row = rowProp ?? 0;
   const col = colProp ?? 0;
   const sep = (() => {
      if (currentMode === "Full") {
         if (edit) {
            return FULL_MODE_SEPARATORS.find(elem => elem === col)
         } else {
            return FULL_READ_SEPARATORS.find(elem => elem === col)
         }
      } else if (currentMode === "Weather") {
         return WEATHER_SEPARATORS.find(elem => elem === col)
      } else if (currentMode === "Enroute") {
         if (edit) {
            return ENROUTE_EDIT_SEPARATORS.find(elem => elem === col)
         } else {
            return ENROUTE_READ_SEPARATORS.find(elem => elem === col)
         }
      }

      return false;
   })()

   let verticalShift = '';
   if (col > 0) {
      verticalShift = row > 0 ? ' -translate-y-1/2' : ' translate-y-1/2';
   }
   const classes = [
      'flex border-slate-700 p-2 grow h-14',
      ((row === 0) || (col < (size ?? 0) - 1) || (size === 1) || edit) ? 'border-r-2 border-b-2 [--tw-shadow-opacity:0.2] shadow-xl' : '',
      verticalShift,
      ((col === 1) || (col === 0)) ? 'border-l-2' : '',
      (sep || (col === 1)) ? 'ml-1 border-l-2' : '',
      (row === 0) ? 'border-t-2' : '',
      className ?? ''
   ];
   return <div className={classes.filter(Boolean).join(' ')}
      style={{ gridColumn: col + 1, gridRow: row + 1 }}>
      <div className={
         "flex justify-center m-auto w-full whitespace-nowrap"
         + ((edit || active || col === (size ?? 0) - 1) ? '' : ' opacity-20')}>
         {(col === 1 && row > 1) ? <Arrow className="rotate-180 h-8 -ml-5" height={30} width={20} /> : <></>}
         <div className={"flex flex-row justify-center m-auto grow" + (edit ? "" : " [&_*]:overflow-hidden [&_*]:text-ellipsis")}>
            {children}
         </div>
      </div>
   </div>
}

const Reset = ({ onReset, children, className }: PropsWithChildren<{
   className?: string,
   onReset?: () => void
}>) => {
   // Reset applied straight from the event: no state flag, no render-time side effect.
   const requestReset = useEvent(() => onReset?.());

   return <div className={'relative flex flex-row grow ' + className}>
      {children}
      <div className="absolute right-0 top-0 -mt-2 -mr-3">
         <button className="p-1 bg-transparent" tabIndex={-1}
            onClick={requestReset} >
            <UndoImg className="w-5 h-5 invert hover:filter-msfs cursor-pointer" />
         </button>
      </div>
   </div>
}

const useFuel = () => {
   const delayFuel = useDelayed<number>();

   const getFuel = useCallback((): Promise<number> => {
      const promise = window.getFuel().then(tanks =>
         tanks.reduce((result, tank) => result + tank.value, 0) * LITERS_PER_GALLON
      );

      return delayFuel(promise, 1000)
   }, [delayFuel])

   return { getFuel }
}

const useLegs = ({ departureTime, taxiTime, loadedFuel, taxiConso, coords, waypoints, actives,
   properties, edit, mode, collapseWaypoints, id, delayedRef, fromUnit, toUnit, requestDelayedFlush
}: {
   departureTime: number,
   taxiTime: number,
   loadedFuel: number,
   taxiConso: number,
   coords: Coordinate[],
   waypoints: string[],
   actives: boolean[],
   properties: Properties[],
   edit: boolean,
   mode: Modes,
   collapseWaypoints: boolean,
   id: number,
   delayedRef: React.MutableRefObject<(() => void)[]>,
   fromUnit: (_value: number) => number,
   toUnit: (_value: number) => number,
   requestDelayedFlush: () => void,
}) => {
   const [editNavProperties, updateWaypoints, navDatas, activeNav] = useMapSubSettings(settings => ([
      settings.editNavProperties,
      settings.updateWaypoints,
      settings.navData,
      settings.activeNav
   ]));
   const getSimDate = useSimDate();
   const { getFuel } = useFuel();

   let time = (departureTime - new Date().getTimezoneOffset() + taxiTime) * SECONDS_PER_MINUTE;
   let estFuel = (loadedFuel - taxiConso);
   let estFuel2 = estFuel;
   let deltaEta = 0;

   const setActive = useEvent((index: number) => {
      const value = !actives[index];
      const newProperties = [...properties];

      if (value) {
         for (let i = index; i < newProperties.length; ++i) {
            newProperties[i].active = value;
            newProperties[i].ata = -1;
            newProperties[i].curFuel = 0;
         }
      } else {
         for (let i = 0; i <= index; ++i) {
            newProperties[i].active = value;
         }

         if (newProperties[index].ata === -1) {
            getSimDate().catch(() => new Date()).then(date => {
               editNavProperties(id, props => {
                  props[index].ata = date.getHours() * SECONDS_PER_MINUTE + date.getMinutes();
                  return props;
               });
            })
         }

         if (newProperties[index].curFuel === 0) {
            getFuel().then(fuel => {
               delayedRef.current.push(() => {
                  editNavProperties(id, props => {
                     props[index].curFuel = fromUnit(fuel)
                     return props;
                  });
               })

               requestDelayedFlush()
            }).catch(() => { });

            editNavProperties(id, newProperties);

            if (index === actives.length - 1) {
               activeNav(id, false);
               for (const nav of navDatas) {
                  if (+nav.link === id) {
                     activeNav(nav.id, true);
                  }

               }
            }
         }
      }

      editNavProperties(id, newProperties);
   });

   const [lastWaypoints, setLastWaypoints] = useState<string[]>([]);


   return coords.map((_value, row) => {
      const name = waypoints[row];
      const result: JSX.Element[] = [];

      if (row >= lastWaypoints.length) {
         setLastWaypoints(prev => {
            const newLastWaypoints = [...prev];
            newLastWaypoints[row] = name;
            return newLastWaypoints;
         });
      }

      result.push(<GridElem key={"Waypoint"} active={true} edit={edit} currentMode={mode}>
         {
            edit ?
               <Input active={true} className="w-36" value={name} onChange={value => {
                  waypoints[row] = value
                  setLastWaypoints(prev => {
                     const newLastWaypoints = [...prev];
                     newLastWaypoints[row] = value;
                     return newLastWaypoints;
                  });
                  updateWaypoints(id, waypoints);
               }} />
               : <div className={"m-auto text-center transition-all " + ((collapseWaypoints) ? "w-0" : "w-36")}>{name}</div>
         }
      </GridElem>);

      if (row > 0) {
         const active = actives[row - 1];
         const navProps = properties[row - 1];
         const { altitude, dist, vor, wind, remark, CH, MH, GS, ias, tas, magVar, oat, conso, curFuel, ata } = navProps;
         const { ident: vorIndent, freq: vorFreq, obs: vorObs } = vor;
         const { direction: windDir, speed: windVel } = wind;

         // WHY ??
         // eslint-disable-next-line react-hooks/immutability
         estFuel -= conso;
         if (curFuel) {
            estFuel2 = curFuel
         } else {
            estFuel2 -= conso;
         }
         const deltaFuel = Math.round(estFuel2 - estFuel);

         const ataStr = (() => {
            if (ata === -1) {
               return ''
            }
            const hours = Math.floor(ata / SECONDS_PER_MINUTE);
            const minutes = Math.round(ata - 60 * hours);

            return `${hours}h${minutes < 10 ? '0' : ''}${minutes}`
         })()

         const dur = (() => {
            const { days, hours, minutes, seconds } = navProps.dur;

            const dayText = days ? `${days}d` : '';
            const hoursText = (days || hours) ? `${String(hours).padStart(2, '0')}h` : '';
            const minutesText = (days || hours || minutes) ? `${String(minutes).padStart(2, '0')}:` : '';
            const secondsText = String(seconds).padStart(2, '0');
            return `${dayText}${hoursText}${minutesText}${secondsText}`
         })()

         time += navProps.dur.full;

         const eta = (() => {
            const displayTime = time + new Date().getTimezoneOffset() * SECONDS_PER_MINUTE;
            let h = Math.floor(displayTime / SECONDS_PER_HOUR);
            const m = Math.floor((displayTime / SECONDS_PER_MINUTE - h * SECONDS_PER_MINUTE))
            h %= 24;

            const minutesText = (h || m) ? String(m).padStart(2, '0') : '';
            return `${String(h).padStart(2, '0')}h${minutesText}`
         })()

         if (ata !== -1) {
            deltaEta = Math.round(time - ata * SECONDS_PER_MINUTE);

            //Past Midnight
            if (deltaEta > SECONDS_PER_HALF_DAY) {
               deltaEta = deltaEta - SECONDS_PER_DAY
            } else if (deltaEta < -SECONDS_PER_HALF_DAY) {
               deltaEta = deltaEta + SECONDS_PER_DAY
            }
         }

         const eta2 = (() => {
            if (deltaEta === 0) {
               return ''
            }

            const time2 = time - deltaEta + new Date().getTimezoneOffset() * SECONDS_PER_MINUTE;
            let h = Math.floor(time2 / SECONDS_PER_HOUR);
            const m = Math.floor((time2 / SECONDS_PER_MINUTE - h * SECONDS_PER_MINUTE))
            h %= 24;

            const minutesText = (h || m) ? String(m).padStart(2, '0') : '';
            return `${String(h).padStart(2, '0')}h${minutesText}`
         })()

         result.push(
            <GridElem key={"Altitude"} active={active} edit={edit} mode="Enroute" currentMode={mode}>
               <div className="flex flex-row grow h-full">
                  <div className="flex grow [&_.invalid]:text-red-500">
                     {
                        edit ?
                           <Input active={true} className="w-16" value={altitude.toFixed(0)} validate={value => Promise.resolve(/^\d+$/.test(value))} onChange={value => {
                              navProps.altitude = +value;
                              editNavProperties(id, properties);
                           }} inputMode="decimal" />
                           : <div className="w-16 m-auto text-center">{altitude}</div>
                     }
                  </div>
               </div>
            </GridElem>
         )

         if (!edit) {
            result.push(
               <GridElem key={"Dist"} active={active} edit={edit} mode="Enroute" currentMode={mode}>
                  <div className="w-10 m-auto text-center">{Math.round(dist).toString()}</div>
               </GridElem>
            )
         }

         result.push(
            <GridElem key={"VOR"} active={active} edit={edit} mode="Vor" currentMode={mode}>
               <div className="flex flex-row grow">
                  {
                     edit ?
                        <div className="flex flex-row [&_.invalid]:text-red-500">
                           <Input active={true} className="w-14" value={vorIndent} onChange={value => {
                              navProps.vor.ident = value;
                              editNavProperties(id, properties);
                           }} />
                           <Input active={true} className="w-14" value={vorFreq.toString()} onChange={value => {
                              navProps.vor.freq = +value;
                              editNavProperties(id, properties);
                           }} validate={value => Promise.resolve(/^\d*(\.\d*)?$/.test(value))} inputMode='decimal' />
                        </div>
                        :
                        <div className="flex flex-col grow">
                           <div className="w-full m-auto text-center">{vorIndent}</div>
                           <div className="w-full m-auto text-center">{vorFreq}</div>
                        </div>
                  }
               </div>
            </GridElem>,
            <GridElem key={"OBS"} active={active} edit={edit} mode="Vor" currentMode={mode}>
               <div className="[&_.invalid]:text-red-500">
                  {
                     edit ?
                        <Input active={true} className="w-11" value={vorObs.toFixed(0)} onChange={value => {
                           navProps.vor.obs = +value;
                           editNavProperties(id, properties);
                        }} validate={value => Promise.resolve(/^[-+]?\d*$/.test(value))} inputMode='decimal' />
                        : <div className="w-11 m-auto text-center">{vorObs}</div>
                  }
               </div>
            </GridElem>
         )

         if (edit) {
            result.push(
               <GridElem key={"Wind"} active={active} edit={edit} mode="Weather" currentMode={mode}>
                  <div className="flex flex-row [&_.invalid]:text-red-500">
                     <Input active={true} className="w-12" value={windDir.toString()} onChange={value => {
                        navProps.wind.direction = +value;
                        editNavProperties(id, properties);
                     }} validate={value => Promise.resolve(/^[-+]?\d*$/.test(value))} inputMode='decimal' />
                     <Input active={true} className="w-12" value={windVel.toString()} onChange={value => {
                        navProps.wind.speed = +value;
                        editNavProperties(id, properties);
                     }} validate={value => Promise.resolve(/^[-+]?\d*$/.test(value))} inputMode='decimal' />
                  </div>
               </GridElem>,
               <GridElem key={"OAT"} active={active} edit={edit} mode="Weather" currentMode={mode}>
                  <div className="[&_.invalid]:text-red-500">
                     <Input active={true} className="w-10" onChange={value => {
                        navProps.oat = +value;
                        editNavProperties(id, properties);
                     }} value={oat.toString()} validate={value => Promise.resolve(/^[-+]?\d*(\.\d*)?$/.test(value))} inputMode='decimal' />
                  </div>
               </GridElem>,
               <GridElem key={"VAR"} active={active} edit={edit} mode="Weather" currentMode={mode}>
                  <div className="flex flex-row [&_.invalid]:text-red-500">
                     <Input active={true} className="w-12" value={magVar.toString()} onChange={value => {
                        navProps.magVar = +value;
                        editNavProperties(id, properties);
                     }} validate={value => Promise.resolve(/^[-+]?\d*(\.\d*)?$/.test(value))} inputMode='decimal' />
                  </div>
               </GridElem>,
               <GridElem key={"IAS"} active={active} edit={edit} mode="Enroute" currentMode={mode}>
                  <div className="[&_.invalid]:text-red-500">
                     <Input active={true} className="w-12" onChange={value => {
                        navProps.ias = +value;
                        editNavProperties(id, properties);
                     }} value={ias.toString()} validate={value => Promise.resolve(/^[+]?\d*$/.test(value) && (+value > 0))} inputMode='decimal' />
                  </div>
               </GridElem>,
               <GridElem key={"ATA"} active={active} edit={edit} mode="Enroute" currentMode={mode}>
                  <div className="[&_.invalid]:text-red-500">

                     <Reset className="flex-row justify-end" onReset={() => {
                        navProps.ata = -1;
                     }}>
                        <Input active={true} className="w-16" onChange={value => {
                           if (value.length) {
                              const data = value.split('h');
                              navProps.ata = +data[0] * SECONDS_PER_MINUTE + +data[1]
                           } else {
                              navProps.ata = -1
                           }

                           editNavProperties(id, properties);
                        }} value={ataStr}
                           validate={value => {
                              if (!value.length) {
                                 return Promise.resolve(true)
                              }

                              if (/^\d+h\d*$/.test(value)) {
                                 const data = value.split('h');
                                 return Promise.resolve((+data[0] < 24) && (+data[1] < 60));
                              }

                              return Promise.resolve(false);
                           }} />
                     </Reset>
                  </div>
               </GridElem>
            )

         } else if (mode === 'Weather') {
            result.push(
               <GridElem key={"Wind"} active={active} edit={edit} mode="Weather" currentMode={mode}>
                  <div className="flex flex-row grow h-full">
                     <div className="flex flex-row grow justify-center m-auto">{windDir} / {windVel}</div>
                  </div>
               </GridElem>,
               <GridElem key={"VAR"} active={active} edit={edit} mode="Weather" currentMode={mode}>
                  <div className="flex flex-row">{magVar}</div>
               </GridElem>,
               <GridElem key={"OAT"} active={active} edit={edit} mode="Weather" currentMode={mode}>
                  <div className="flex flex-row">{oat + '\u00b0'}</div>
               </GridElem>
            )
         } else {
            result.push(
               <GridElem key={"CH"} active={active} edit={edit} mode="Full" currentMode={mode}>
                  <div className="w-10 m-auto text-center">{Math.round(CH).toString() + "\u00b0 "}</div>
               </GridElem>,
               <GridElem key={"MH"} active={active} edit={edit} mode="Vor" currentMode={mode}>
                  <div className="w-10 m-auto text-center">{Math.round(MH).toString() + "\u00b0 "}</div>
               </GridElem>,
               <GridElem key={"IAS"} active={active} edit={edit} mode="Enroute" currentMode={mode}>
                  <div className="w-10 m-auto text-center">{Math.round(ias)}</div>
               </GridElem>,
               <GridElem key={"TAS"} active={active} edit={edit} mode="Full" currentMode={mode}>
                  <div className="w-10 m-auto text-center">{Math.round(tas)}</div>
               </GridElem>,
               <GridElem key={"GS"} active={active} edit={edit} mode="Full" currentMode={mode}>
                  <div className="w-10 m-auto text-center">{Math.round(GS).toString()}</div>
               </GridElem>,
               <GridElem key={"ETE"} active={active} edit={edit} mode="Full" currentMode={mode}>
                  <div className="m-auto text-center">{dur}</div>
               </GridElem>,
               <GridElem key={"ETA"} active={active} edit={edit} mode="Enroute" currentMode={mode}>
                  <div className="flex flex-col shrink m-auto justify-center">
                     <div className="flex grow justify-center">{eta}</div>
                     {
                        deltaEta === 0 ? <></>
                           :
                           <div className="flex flex-col grow">
                              <div className={"text-center justify-center" + (deltaEta < 0 ? ' text-red-600' : ' text-green-600')}>
                                 {eta2}
                              </div>
                           </div>
                     }
                  </div>
               </GridElem>
            )
         }

         result.push(<GridElem key={"Fuel"} active={active} edit={edit} mode="Enroute" currentMode={mode}>
            {
               edit ?
                  <div className="[&_.invalid]:text-red-500">
                     <Reset className="flex-row justify-end" onReset={() => {
                        navProps.curFuel = 0;
                        editNavProperties(id, properties);
                     }}>
                        <Input active={true} className="w-12" onChange={value => {
                           navProps.curFuel = fromUnit(+value);
                           editNavProperties(id, properties);
                        }} value={toUnit(curFuel).toString()} validate={value => Promise.resolve(/^[+]?\d*$/.test(value))} inputMode='decimal' />
                     </Reset>
                  </div>
                  : <div className="flex flex-col shrink m-auto justify-center">
                     <div className="flex grow justify-center">{Math.round(toUnit(estFuel)) + ''}</div>
                     {
                        deltaFuel === 0 ? <></>
                           :
                           <div className="flex flex-col grow">
                              <div className={"text-center justify-center" + (deltaFuel > 0 ? ' text-green-600' : ' text-red-600')}>
                                 {Math.round(toUnit(estFuel2))}
                              </div>
                           </div>
                     }
                  </div>
            }
         </GridElem>)

         result.push(<GridElem key={"Remarks"} active={active} edit={edit} mode="Remarks" currentMode={mode}>
            <div className="flex flex-row grow h-full">
               {
                  edit ?
                     <Input active={true} className="w-32" value={remark} onChange={value => {
                        navProps.remark = value;
                        editNavProperties(id, properties);
                     }} />
                     : <div className="min-w-32 m-auto text-center">{remark}</div>
               }
            </div>
         </GridElem>)

         if (!edit) {
            result.push(<GridElem key={"checkbox"} active={active} edit={edit} currentMode={mode}>
               <CheckBox value={!active} onChange={() => setActive(row - 1)} />
            </GridElem>)
         }
      }

      return result
         .filter(elem => !elem.props.mode || mode === elem.props.mode || mode === 'Full')
         .map((elem, index, all) => <elem.type key={elem.key} {...elem.props} row={row + 1} col={index} size={all.length} />);
   })
}

export const Navlog = memo(function NavLog({ tab, currentTab, coords, edit, navData }: {
   currentTab: string,
   tab: string,
   coords: Coordinate[],
   edit: boolean,
   navData: NavData
}) {
   const { t } = useTranslation();
   const [fuelUnit, setLoadedFuel,
      setDepartureTime, setTaxiTime, setTaxiConso, setLinks, navDatas] = useMapSubSettings(settings => ([
         settings.fuelUnit,
         settings.setLoadedFuel,
         settings.setDepartureTime,
         settings.setTaxiTime,
         settings.setTaxiConso,
         settings.setLink,
         settings.navData
      ]));
   const { properties, waypoints, departureTime, link, taxiTime, taxiConso, loadedFuel, id } = navData;
   const getSimDate = useSimDate();
   const actives = useMemo(() => properties.map(value => edit ? true : value.active), [edit, properties]);
   const toUnit = useCallback((value: number) =>
      fuelUnit === 'gal' ? value * LITERS_PER_GALLON : value
      , [fuelUnit])
   const fromUnit = useCallback((value: number) =>
      fuelUnit === 'gal' ? value / LITERS_PER_GALLON : value
      , [fuelUnit])

   const fuelUnitStr = useMemo(() => fuelUnit === 'gal' ? 'gal' : 'l', [fuelUnit])
   const departureTimeStr = useMemo(() => {
      const time = departureTime;
      const hours = Math.floor(time / SECONDS_PER_MINUTE);
      const minutes = Math.round(time - 60 * hours);

      return `${hours % 24}h${minutes < 10 ? '0' : ''}${minutes}`
   }, [departureTime])
   const taxiTimeStr = useMemo(() => {
      const hours = Math.floor(taxiTime / SECONDS_PER_MINUTE);
      const minutes = Math.round(taxiTime - 60 * hours);

      return `${hours % 24}h${minutes < 10 ? '0' : ''}${minutes}`
   }, [taxiTime])

   const loadedFuelStr = useMemo(() => toUnit(loadedFuel).toString(), [loadedFuel, toUnit])
   const taxiFuelStr = useMemo(() => toUnit(taxiConso).toString(), [taxiConso, toUnit])
   const { getFuel } = useFuel();

   const modeNames = useMemo((): Record<Modes, string> => ({
      'Enroute': t('navlog.mode.enroute'),
      'Vor': t('navlog.mode.vor'),
      'Weather': t('navlog.mode.weather'),
      'Remarks': t('navlog.mode.remarks'),
      'Full': t('navlog.mode.full')
   }), [t]);

   const [mode, setMode] = useState<Modes>('Enroute');
   const [collapseWaypoints, setCollapseWaypoints] = useState(true);
   const delayedRef = useRef<(() => void)[]>([])
   // Each request increments the counter, so the queued callbacks flush exactly once
   // without a flag that would have to be cleared afterwards.
   const [delayedFlush, setDelayedFlush] = useState(0)
   const requestDelayedFlush = useEvent(() => setDelayedFlush(count => count + 1))

   const linkOptions = useMemo(() => {
      const links = new Set<number>()

      const addLinks = (linkId: number) => {
         for (const elem of navDatas) {
            if (+elem.link === linkId) {
               links.add(elem.id);
               addLinks(elem.id)
            }
         }
      }

      addLinks(navData.id);

      return navDatas
         .filter(elem => (elem.id !== navData.id) && !links.has(elem.id))
         .map(elem => <SelectOption key={elem.id} id={elem.id.toString()}>{elem.name}</SelectOption>)
   }, [navData, navDatas])


   const header = useMemo(() => {
      return [
         <GridElem key="Waypoint" active={true} edit={edit} currentMode={mode}>{(collapseWaypoints) ? "" : t('navlog.table.waypoint')}</GridElem>,
         <GridElem key="Altitude" active={true} edit={edit} mode="Enroute" currentMode={mode}>{t('navlog.table.altitude')}</GridElem>,
         ...(edit ? [] : [<GridElem key="Dist" active={true} edit={edit} mode="Enroute" currentMode={mode}>{t('navlog.table.dist')}</GridElem>]),
         <GridElem key="VOR Ind/Freq" active={true} edit={edit} mode="Vor" currentMode={mode}>{t('navlog.table.vorIndFreq')}</GridElem>,
         <GridElem key="OBS" active={true} edit={edit} mode="Vor" currentMode={mode}>{t('navlog.table.obs')}</GridElem>,

         ...(edit ?
            [
               <GridElem key="Wind Dir/Vel" active={true} edit={edit} mode="Weather" currentMode={mode}>{t('navlog.table.windDirVel')}</GridElem>,
               <GridElem key="OAT" active={true} edit={edit} mode="Weather" currentMode={mode}>{t('navlog.table.oat')}</GridElem>,
               <GridElem key="VAR" active={true} edit={edit} mode="Weather" currentMode={mode}>{t('navlog.table.var')}</GridElem>,
               <GridElem key="IAS" active={true} edit={edit} mode="Enroute" currentMode={mode}>{t('navlog.table.ias')}</GridElem>,
               <GridElem key="ATA" active={true} edit={edit} mode="Enroute" currentMode={mode}>{t('navlog.table.ata')}</GridElem>
            ]
            : (mode === 'Weather') ? [
               <GridElem key="Wind Dir/Vel" active={true} edit={edit} mode="Weather" currentMode={mode}>{t('navlog.table.windDirVel')}</GridElem>,
               <GridElem key="OAT" active={true} edit={edit} mode="Weather" currentMode={mode}>{t('navlog.table.oat')}</GridElem>,
               <GridElem key="VAR" active={true} edit={edit} mode="Weather" currentMode={mode}>{t('navlog.table.var')}</GridElem>,
            ] : [
               <GridElem key="CH" active={true} edit={edit} mode="Full" currentMode={mode}>{t('navlog.table.ch')}</GridElem>,
               <GridElem key="MH" active={true} edit={edit} mode="Vor" currentMode={mode}>{t('navlog.table.mh')}</GridElem>,
               <GridElem key="IAS" active={true} edit={edit} mode="Enroute" currentMode={mode}>{t('navlog.table.ias')}</GridElem>,
               <GridElem key="TAS" active={true} edit={edit} mode="Full" currentMode={mode}>{t('navlog.table.tas')}</GridElem>,
               <GridElem key="GS" active={true} edit={edit} mode="Full" currentMode={mode}>{t('navlog.table.gs')}</GridElem>,
               <GridElem key="ETE" active={true} edit={edit} mode="Full" currentMode={mode}>{t('navlog.table.ete')}</GridElem>,
               <GridElem key="ETA" active={true} edit={edit} mode="Enroute" currentMode={mode}>{t('navlog.table.eta')}</GridElem>
            ]
         ),
         <GridElem key="Fuel" active={true} edit={edit} mode="Enroute" currentMode={mode}>{t('navlog.table.fuel', { unit: fuelUnit === 'gal' ? 'gal' : 'l' })}</GridElem>,
         <GridElem key="Remarks" active={true} edit={edit} mode="Remarks" currentMode={mode}>{t('navlog.table.remarks')}</GridElem>
      ].filter(elem => !elem.props.mode || mode === elem.props.mode || mode === 'Full').map((elem, index, all) => <elem.type key={elem.key} {...elem.props} col={index} size={all.length} />)
   }, [collapseWaypoints, edit, fuelUnit, mode, t]);

   const legs = useLegs({
      departureTime, taxiTime, loadedFuel, taxiConso,
      coords, waypoints, actives, properties, edit, mode, collapseWaypoints, id,
      delayedRef, fromUnit, toUnit, requestDelayedFlush
   });

   const tabs = useMemo(() => Array.from(modes), []);

   useEffect(() => {
      if (delayedFlush) {
         for (const callback of delayedRef.current) {
            callback();
         }

         delayedRef.current = []
      }
   }, [delayedFlush])

   return (tab === currentTab)
      ? <div className={'flex flex-col text-sm h-full overflow-hidden [&>:last-child]:h-full'
         + ((tab === currentTab) ? '' : ' opacity-0 select-none pointer-events-none max-h-0')
      }>
         <div className="flex flex-row min-w-0 shrink-0 pt-2 ml-8">
            <div className="h-4 w-4 shrink-0 border-l-2 border-b-2 border-slate-700 mr-1 shadow-md"></div>
            <Scroll className="[&>div]:shrink-0 [&_button]:shrink-0 [&_button]:whitespace-nowrap">
               <Tabs tabs={tabs} activeTab={mode} names={modeNames} switchTab={setMode} />
            </Scroll>
         </div>
         <Scroll className={
            'block [&>:not(:first-child)]:mt-8'
         }>
            <div className="flex flex-col w-full min-h-max">
               <div className="flex flex-row w-full">
                  <div className='flex flex-col min-h-max ml-5 min-w-max'>
                     <div className={"flex flex-col w-full h-full pb-8"}>
                        <div className={"relative max-w-min"}>
                           <div className={`absolute top-0 bottom-0 left-0 w-4 bg-slate-900 hocus:bg-msfs shadow-md m-[0.1rem] ${edit ? "hidden " : ''}select-none transition-all cursor-pointer opacity-40 hocus:opacity-100`}>
                              <button className="flex bg-slate-900 w-4 h-full hocus:bg-msfs select-none transition-all cursor-pointer justify-center text-center"
                                 onClick={e => {
                                    setCollapseWaypoints(value => !value)
                                    e.currentTarget.blur()
                                 }}
                              >
                                 <Arrow width={20} height={15} className={'transition-all m-auto' + (collapseWaypoints ? ' rotate-180' : ' ')} />
                              </button>
                           </div>
                           <div className="grid">
                              {header}
                              {legs}
                           </div>
                        </div>
                     </div>
                  </div>
               </div >
               {
                  edit ?
                     <div className="flex flex-col mx-auto shrink">
                        <div className="flex flex-row text-sm justify-center">
                           <div className="flex m-auto grow">{t('navlog.nav.after')}</div>
                           <div className="flex flex-row shrink [&_.invalid]:text-red-500 w-32 mr-4 ml-4">
                              <Select active={true} value={link} className="my-1 max-w-32"
                                 onChange={value => {
                                    setLinks(id, value);
                                 }} >
                                 <SelectOption id='None'>
                                    {t('navlog.nav.none')}
                                 </SelectOption>
                                 {linkOptions}
                              </Select>
                           </div>
                        </div>
                        {
                           link === 'None'
                              ? <>
                                 <div className="flex flex-row text-sm justify-center">
                                    <div className="flex m-auto grow">{t('navlog.nav.loadedFuel')}</div>
                                    <Reset className="flex-row justify-end min-w-20" onReset={() => {
                                       getFuel().then(fuel => {
                                          delayedRef.current.push(() => {
                                             setLoadedFuel(id, fuel)
                                          })
                                          requestDelayedFlush()
                                       }).catch()
                                    }}>
                                       <div className="flex flex-row shrink [&_.invalid]:text-red-500 w-16">
                                          <Input active={true} className="my-1 max-w-16" value={loadedFuelStr} inputMode="decimal"
                                             onChange={value => {
                                                setLoadedFuel(id, fromUnit(+value));
                                             }} validate={value => Promise.resolve(/^\d*(\.\d*)?$/.test(value))} />
                                       </div>
                                    </Reset>
                                    <div className="flex shrink ml-1 my-auto w-3">{fuelUnitStr}</div>
                                 </div>
                                 <div className="flex flex-row text-sm justify-center">
                                    <div className="flex mr-2 m-auto grow">{t('navlog.nav.departureTime')}</div>
                                    <Reset className="justify-end min-w-20" onReset={async () => {
                                       const date = await getSimDate().catch(() => new Date());
                                       setDepartureTime(id, date.getHours() * SECONDS_PER_MINUTE + date.getMinutes() + new Date().getTimezoneOffset());
                                    }}>
                                       <div className="flex flex-row [&_.invalid]:text-red-500 w-16">
                                          <Input active={true} className="my-1 max-w-16" value={departureTimeStr}
                                             onChange={value => {
                                                const data = value.split('h');
                                                setDepartureTime(id, +data[0] * SECONDS_PER_MINUTE + +data[1]);
                                             }} validate={value => {
                                                if (/^\d+h\d*$/.test(value)) {
                                                   const data = value.split('h');
                                                   return Promise.resolve((+data[0] < 24) && (+data[1] < 60));
                                                }

                                                return Promise.resolve(false);
                                             }} />
                                       </div>
                                    </Reset>
                                    <div className="flex ml-1 m-auto w-3"></div>
                                 </div>
                                 <div className="flex flex-row text-sm justify-center">
                                    <div className="flex mr-2 m-auto grow">{t('navlog.nav.taxiDuration')}</div>
                                    <Reset className="justify-end min-w-20" onReset={() => {
                                       setTaxiTime(id, 15);
                                    }}>
                                       <div className="flex flex-row [&_.invalid]:text-red-500 w-16">
                                          <Input active={true} className="my-1 max-w-16" value={taxiTimeStr}
                                             onChange={value => {
                                                if (/^\d+h\d*$/.test(value)) {
                                                   const data = value.split('h');
                                                   setTaxiTime(id, +data[0] * SECONDS_PER_MINUTE + +data[1]);
                                                } else {
                                                   setTaxiTime(id, +value);
                                                }
                                             }} validate={value => {
                                                if (/^\d+h\d*$/.test(value)) {
                                                   const data = value.split('h');
                                                   return Promise.resolve((+data[0] < 24) && (+data[1] < 60));
                                                } else if (/^\d+$/.test(value)) {
                                                   return Promise.resolve(+value < 60);
                                                }

                                                return Promise.resolve(false);
                                             }} />
                                       </div>
                                    </Reset>
                                    <div className="flex ml-1 m-auto w-3"></div>
                                 </div>
                                 <div className="flex flex-row text-sm justify-center">
                                    <div className="flex mr-2 m-auto grow">{t('navlog.nav.taxiConso')}</div>
                                    <Reset className="justify-end min-w-20" onReset={() => {
                                       setTaxiConso(id, 30);
                                    }}>
                                       <div className="flex flex-row [&_.invalid]:text-red-500 w-16">
                                          <Input active={true} className="my-1 max-w-16" value={taxiFuelStr} inputMode="decimal"
                                             onChange={value => {
                                                setTaxiConso(id, fromUnit(+value));
                                             }} validate={value => Promise.resolve(/^\d*(\.\d*)?$/.test(value))} />
                                       </div>
                                    </Reset>
                                    <div className="flex ml-1 m-auto w-3"></div>
                                 </div>
                              </>
                              : <>
                                 <div className="flex flex-row text-sm justify-center">
                                    <div className="flex mr-2 m-auto grow">{t('navlog.nav.timeOffset')}</div>
                                    <Reset className="justify-end min-w-20" onReset={() => {
                                       setTaxiTime(id, 0);
                                    }}>
                                       <div className="flex flex-row [&_.invalid]:text-red-500 w-16">
                                          <Input active={true} className="my-1 max-w-16" value={taxiTimeStr}
                                             onChange={value => {
                                                if (/^\d+h\d*$/.test(value)) {
                                                   const data = value.split('h');
                                                   setTaxiTime(id, +data[0] * SECONDS_PER_MINUTE + +data[1]);
                                                } else {
                                                   setTaxiTime(id, +value);
                                                }
                                             }} validate={value => {
                                                if (/^\d+h\d*$/.test(value)) {
                                                   const data = value.split('h');
                                                   return Promise.resolve((+data[0] < 24) && (+data[1] < 60));
                                                } else if (/^\d+$/.test(value)) {
                                                   return Promise.resolve(+value < 60);
                                                }

                                                return Promise.resolve(false);
                                             }} />
                                       </div>
                                    </Reset>
                                    <div className="flex ml-1 m-auto w-3"></div>
                                 </div>
                                 <div className="flex flex-row text-sm justify-center">
                                    <div className="flex mr-2 m-auto grow">{t('navlog.nav.consoOffset')}</div>
                                    <Reset className="justify-end min-w-20" onReset={() => {
                                       setTaxiConso(id, 30);
                                    }}>
                                       <div className="flex flex-row [&_.invalid]:text-red-500 w-16">
                                          <Input active={true} className="my-1 max-w-16" value={taxiFuelStr} inputMode="decimal"
                                             onChange={value => {
                                                setTaxiConso(id, fromUnit(+value));
                                             }} validate={value => Promise.resolve(/^\d*(\.\d*)?$/.test(value))} />
                                       </div>
                                    </Reset>
                                    <div className="flex ml-1 m-auto w-3"></div>
                                 </div>
                              </>
                        }
                     </div>
                     : <></>
               }
               <div className="flex flex-row p-4 pt-4">
                  <div className="flex flex-col mx-auto text-sm border-2 border-slate-700 shadow-lg py-4 px-10 whitespace-nowrap">
                     {edit ? <>
                        <div className="flex flex-row"><div className="w-24">{t('navlog.legend.obs')}</div>{t('navlog.legend.obsFull')}</div>
                        <div className="flex flex-row"><div className="w-24">{t('navlog.legend.var')}</div>{t('navlog.legend.varFull')}</div>
                        <div className="flex flex-row"><div className="w-24">{t('navlog.legend.ias')}</div>{t('navlog.legend.iasFull')}</div>
                        <div className="flex flex-row"><div className="w-24">{t('navlog.legend.oat')}</div>{t('navlog.legend.oatFull')}</div>
                        <div className="flex flex-row"><div className="w-24">{t('navlog.legend.ata')}</div>{t('navlog.legend.ataFull')}</div>
                        <div className="flex flex-row"><div className="w-24">{t('navlog.legend.fuel')}</div>{t('navlog.legend.fuelFull')}</div>
                     </> : <>
                        <div className="flex flex-row"><div className="w-24">{t('navlog.legend.obs')}</div>{t('navlog.legend.obsFull')}</div>
                        <div className="flex flex-row"><div className="w-24">{t('navlog.legend.ch')}</div>{t('navlog.legend.chFull')}</div>
                        <div className="flex flex-row"><div className="w-24">{t('navlog.legend.mh')}</div>{t('navlog.legend.mhFull')}</div>
                        <div className="flex flex-row mt-2"><div className="w-24">{t('navlog.legend.ias')}</div>{t('navlog.legend.iasFull')}</div>
                        <div className="flex flex-row"><div className="w-24">{t('navlog.legend.gs')}</div>{t('navlog.legend.gsFull')}</div>
                        <div className="flex flex-row mt-2"><div className="w-24">{t('navlog.legend.ete')}</div>{t('navlog.legend.eteFull')}</div>
                        <div className="flex flex-row"><div className="w-24">{t('navlog.legend.eta')}</div>{t('navlog.legend.etaFull')}</div>
                        <div className="flex flex-row mt-2"><div className="w-24">{t('navlog.legend.fuel')}</div>
                           <div className="flex flex-col">
                              <div>{t('navlog.legend.estFuelFull')}</div>
                              <div>{t('navlog.legend.estFuelHint')}</div>
                           </div>
                        </div>
                     </>
                     }
                  </div>
               </div>
            </div>
         </Scroll >
      </div >
      : <></>
});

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

import { PropsWithChildren, useEffect, useMemo, useState, useCallback, useRef } from 'react';
import { useSettings } from "@Settings/SettingsStore";

import { Tabs, Button, Scroll } from '@alx-home/Utils';
import { useKeyUp } from "@alx-home/Events";

import { AirportFacility, Frequency, FrequencyTypeStr, MetarResult as MetarT, Runway, RunwaySurfaceTypeStr } from '@shared/Facilities';

import toweredImg from '@efb-images/towered.svg';
import notToweredImg from '@efb-images/nottowered.svg';
import { sha256 } from 'js-sha256';
import { useTranslation } from "@shared/i18n/I18nContext";
import { useEvent } from "react-use-event-hook";
const POPUP_RETRY_MS = 3000;
const DMS_DECIMALS = 3;
const AIRSPACE_CLASS_MIN = 1;
const AIRSPACE_CLASS_MAX = 9;
const AIRSPACE_CLASS_NONE = 0;



const Category = ({ title, children }: PropsWithChildren<{
   title: string
}>) => {
   return <div className='[&>:not(:first-child)]:ml-4 shadow-xl border-slate-700 border-1 p-5 grow'>
      <div className='text-2xl mb-3'>{title}</div>
      {children}
   </div>
};

const SubCategory = ({ children, title }: PropsWithChildren<{
   title: string
}>) => {
   return <div className='mb-3 [&>:not(:first-child)]:ml-5'>
      <div className='text-lg capitalize'>{title}</div>
      <div>
         {children}
      </div>
   </div>
}

const FrequencyField = ({ name, frequencies }: {
   name: string,
   frequencies: Frequency[]
}) => {
   const values = useMemo(() => frequencies.reduce((last, value) => last === "" ? value.value.toFixed(DMS_DECIMALS) : `${last}, ${value.value.toFixed(DMS_DECIMALS)}`, ""), [frequencies]);

   return <SubCategory title={name.length !== 4 ? name.toLowerCase() : name}>
      <div>{values}</div>
   </SubCategory>
}

const FrequencyType = ({ type, groups }: {
   type: string,
   groups: Map<string, Frequency[]>
}) => {
   const child = useMemo(() => Array.from(groups, ([name, frequencies]) =>
      <FrequencyField key={name} name={name} frequencies={frequencies} />
   ), [groups]);

   return <Category title={type}>
      {child}
   </Category>
}

const Frequencies = ({ data }: {
   data: AirportFacility
}) => {
   const frequencies = useMemo(() => FrequencyTypeStr.filter(elem => elem !== "Other").concat("Other").map(type => {
      const matchingFrequencies = data.frequencies.filter(frequency => FrequencyTypeStr[frequency.type] === type);
      const groups = new Map<string, Frequency[]>;

      if (matchingFrequencies.length === 0) {
         return undefined
      }

      for (const value of matchingFrequencies) {
         if (!groups.get(value.name)?.push(value)) {
            groups.set(value.name, [value])
         }
      }

      return { type, groups };
   }).filter(value => value !== undefined), [data.frequencies])

   return useMemo(() => frequencies.map(({ type, groups }) => <FrequencyType key={type} type={type} groups={groups} />), [frequencies]);
}

const toDms = (dd: number) => {
   const degrees = Math.floor(dd);
   const minutes = (dd - degrees) * 60;
   const seconds = (minutes - Math.floor(minutes)) * 60;

   return [
      degrees,
      Math.floor(minutes),
      seconds,
      `${degrees.toString()}° ${Math.floor(minutes)}' ${seconds.toFixed(DMS_DECIMALS)}"`
   ]
}

const RunwayField = ({ runway }: {
   runway: Runway
}) => {
   const { t } = useTranslation();
   const latitude = useMemo(() => toDms(runway.latitude), [runway.latitude]);
   const longitude = useMemo(() => toDms(runway.longitude), [runway.longitude]);

   return <SubCategory title={runway.designation} key={JSON.stringify(runway)}>
      <div>
         {t('layers.airport.size', { width: runway.width.toFixed(0), length: runway.length.toFixed(0) })}
      </div>
      <div>
         {t('layers.airport.elevation', { value: runway.elevation.toFixed(0) })}
      </div>
      <div>
         {t('layers.airport.direction', { value: runway.direction.toFixed(0) })}
      </div>
      <div>
         {t('layers.airport.latitude', { value: latitude[3] })}
      </div>
      <div>
         {t('layers.airport.longitude', { value: longitude[3].toString() })}
      </div>
   </SubCategory>
}

const Runways = ({ data }: {
   data: AirportFacility
}) => {
   const groups = useMemo(() => {
      const result = new Map<string, Runway[]>();

      for (const value of data.runways) {
         if (!result.get(RunwaySurfaceTypeStr[value.surface])?.push(value)) {
            result.set(RunwaySurfaceTypeStr[value.surface], [value])
         }
      }

      return result
   }, [data.runways])
   const child = useMemo(() => Array.from(groups).map(([type, runways]) => {
      return <Category key={type} title={type}>
         {runways.map(runway => <RunwayField key={JSON.stringify(runway)} runway={runway} />)}
      </Category>
   }), [groups]);

   return <div className='flex flex-col [&>*]:mb-4'>{child}</div>
}

const Fuels = ({ data }: {
   data: AirportFacility
}) => {
   const { t } = useTranslation();
   return useMemo(() => <Category title="">
      {data.fuel1 ?
         <Category title={t('layers.airport.fuel1')}>
            <div className='!ml-5 text-base'>
               {data.fuel1}
            </div>
         </Category> :
         <></>
      }
      {data.fuel2 ?
         <Category title={t('layers.airport.fuel2')}>
            <div className='!ml-5 text-base'>
               {data.fuel2}
            </div>
         </Category>
         :
         <></>
      }
   </Category>, [data.fuel1, data.fuel2, t]);
}

const Charts = ({ data }: {
   data: AirportFacility
}) => {
   const { t } = useTranslation();
   const getSIAPDF = useSettings(settings => settings.getSIAPDF);
   const addPdfRef = useSettings(settings => settings.addPdfRef);
   const setPopup = useSettings(settings => settings.setPopup);
   const emptyPopup = useSettings(settings => settings.emptyPopup);
   const setPage = useSettings(settings => settings.setPage);
   const [loading, setLoading] = useState(false);
   const [error, setError] = useState<boolean>(false);
   const [errorMsg, setErrorMsg] = useState<string | undefined>();
   const timeout = useRef<ReturnType<typeof setTimeout> | null>(null);

   const download = useCallback(() => {
      setLoading(true);

      getSIAPDF(data.icao).then(src => {
         addPdfRef.current?.(data.icao.toUpperCase(), { src, name: data.icao.toUpperCase(), id: sha256(src) });
         setPopup(emptyPopup);
         setPage('charts')
      }).catch(e => {
         setError(true)
         setErrorMsg(e.message);
      });
   }, [addPdfRef, data.icao, emptyPopup, getSIAPDF, setPage, setPopup])

   useEffect(() => {
      if (error) {
         if (timeout.current) {
            clearTimeout(timeout.current)
         }
         timeout.current = setTimeout(() => {
            setLoading(false);
            setError(false);

            timeout.current = null;
         }, POPUP_RETRY_MS)
      }
   }, [error])

   return <Category title={t('layers.airport.siaPdf')}>
      <div className='flex flex-col grow !ml-5 text-base transition-all'>
         <div className='flex mb-4'>
            {t('layers.airport.chartsDescription')}
         </div>
         <div className={"transition-all flex w-full pointer-events-none " + (error ? 'max-h-[2000px] opacity-100' : ' opacity-0 max-h-0')}>
            <div className="w-full flex flex-row m-auto justify-center">
               <div className={"flex flex-row grow text-sm justify-center shrink pb-2 text-rose-600"}>
                  {errorMsg}
               </div>
            </div>
         </div>
         <Button active={true} disabled={loading}
            onClick={download}>
            {t('layers.airport.download')}
         </Button>
      </div>
   </Category>
}

const Transitions = ({ data }: {
   data: AirportFacility
}) => {
   const { t } = useTranslation();

   return <>
      {
         data.transitionAlt !== 0 ?
            <Category title={t('layers.airport.altitude')}>
               <div className='!ml-5 text-base'>
                  {data.transitionAlt.toFixed(0)}
               </div>
            </Category>
            : <></>
      }
      {
         data.transitionLevel !== 0 ?
            <Category title={t('layers.airport.level')}>
               <div className='!ml-5 text-base'>
                  {data.transitionLevel.toFixed(0)}
               </div>
            </Category>
            : <></>
      }
   </>
};

const Metar = ({ data }: {
   data: AirportFacility
}) => {
   const { t } = useTranslation();
   const [metar, setMetar] = useState<MetarT | undefined>(undefined);

   const hasMetar = Boolean(metar?.metar);
   const hasTaf = Boolean(metar?.taf);
   const hasLocalMetar = Boolean(metar?.localMetar);
   const hasLocalTaf = Boolean(metar?.localTaf);
   const hasReport = hasMetar || hasTaf;
   const hasFallback = (!hasMetar && hasLocalMetar) || (!hasTaf && hasLocalTaf);

   useEffect(() => {
      const ended = {
         value: false
      };

      window.getMetar(data.icao, data.lat, data.lon).then(result => {
         if (!ended.value) {
            setMetar(result)
         }
      }).catch(() => { });

      return () => {
         ended.value = true;
      };
   }, [data.icao, data.lat, data.lon])

   return <>{
      (metar ? <>
         {hasReport ?
            <Category title={t('layers.airport.airport')}>
               {hasMetar ?
                  <SubCategory title={t('layers.airport.metar')}>
                     {metar.metar}
                  </SubCategory>
                  : <></>
               }
               {hasTaf ?
                  <SubCategory title={t('layers.airport.taf')}>
                     {metar.taf}
                  </SubCategory>
                  : <></>}
            </Category>
            : <></>
         }
         {hasFallback ?
            <Category title={t('layers.airport.nearestAirport')}>
               {(!hasMetar && hasLocalMetar) ?
                  <SubCategory title={t('layers.airport.metar')}>
                     {metar.localMetar}
                  </SubCategory>
                  : <></>
               }
               {(!hasTaf && hasLocalTaf) ?
                  <SubCategory title={t('layers.airport.taf')}>
                     {metar.localTaf}
                  </SubCategory>
                  : <></>}
            </Category>
            : <></>
         }
      </ >
         : <h2 className='text-lg'>{t('layers.airport.loading')}</h2>)
   }</>
};


// eslint-disable-next-line @typescript-eslint/no-unused-vars
const tabs = ['Frequencies', 'Transitions', 'Runways', 'Fuels', 'Metar', 'Charts'] as const;
type Tab = typeof tabs[number];

const TabElem = ({ tab, currentTab, children }: PropsWithChildren<{
   currentTab: Tab,
   tab: Tab
}>) => {
   return <div className={'flex flex-row grow min-w-0 min-h-0 overflow-hidden'
      + ((tab === currentTab) ? '' : ' hidden')
   }>
      <Scroll className={
         'flex flex-col ml-2'
      }>
         <div className='flex flex-col shrink-0 mx-5 shadow-sm'>
            <div className='flex flex-col [&>*]:mb-4'>
               {children}
            </div>
         </div>
      </Scroll>
   </div>
}

export const AirportPopup = ({ data }: {
   data: AirportFacility
}) => {
   const { t } = useTranslation();
   const setPopup = useSettings(settings => settings.setPopup);
   const emptyPopup = useSettings(settings => settings.emptyPopup);
   const key = useKeyUp();

   console.assert(data.airspaceType > AIRSPACE_CLASS_MIN && data.airspaceType < AIRSPACE_CLASS_MAX || data.airspaceType === AIRSPACE_CLASS_NONE)
   const airportClass = useMemo(() => data.airspaceType === 0 ? '' : ` (${String.fromCodePoint('A'.codePointAt(0)! + (data.airspaceType - 2))})`, [data]);

   useEffect(() => {
      if (key === 'Escape') {
         setPopup(emptyPopup);
      }
   }, [emptyPopup, key, setPopup])

   const [tab, setTab] = useState<Tab>('Metar');

   const tabNames = useMemo((): Record<Tab, string> => ({
      'Frequencies': t('layers.airport.tabFrequencies'),
      'Transitions': t('layers.airport.tabTransitions'),
      'Runways': t('layers.airport.tabRunways'),
      'Fuels': t('layers.airport.tabFuels'),
      'Metar': t('layers.airport.tabMetar'),
      'Charts': t('layers.airport.tabCharts'),
   }), [t]);

   // The available tabs are computed once; the elements are then built for the
   // effective tab, which falls back to the first one when the selected tab is gone.
   const [availableTabs, buildTabElems] = useMemo(() => {
      const entries: [React.JSXElementConstructor<{ data: AirportFacility }>, Tab][] = [];
      const tabList: Tab[] = [];

      const addTab = (Elem: React.JSXElementConstructor<{ data: AirportFacility }>, name: Tab) => {
         entries.push([Elem, name])
         tabList.push(name)
      }

      addTab(Metar, 'Metar')

      if (data.frequencies.length) {
         addTab(Frequencies, 'Frequencies')
      }

      if (data.runways.length) {
         addTab(Runways, 'Runways')
      }

      if ((data.transitionAlt !== 0 || data.transitionLevel !== 0)) {
         addTab(Transitions, 'Transitions')
      }

      if (data.fuel1 !== '' || data.fuel2 !== '') {
         addTab(Fuels, 'Fuels')
      }

      if (data.icao.startsWith('LF')) {
         addTab(Charts, 'Charts')
      }

      return [tabList, (currentTab: Tab) => entries.map(([Elem, name]) =>
         <TabElem key={name} tab={name} currentTab={currentTab}>
            <Elem data={data} />
         </TabElem>
      )] as const
   }, [data]);

   const activeTab = availableTabs.find(value => value === tab) ?? availableTabs.at(0)!;
   const tabElems = useMemo(() => buildTabElems(activeTab), [activeTab, buildTabElems]);

   const close = useEvent(() => {
      setPopup(emptyPopup);
   });

   return <div className='flex flex-col p-2 w-full min-w-0 min-h-0 max-h-full'>
      <div className='text-2xl mt-4 mb-6 [@media(max-height:600px)]:mt-0 [@media(max-height:600px)]:mb-2 flex flex-row shrink-0'>
         <div><img src={data.towered ? toweredImg : notToweredImg} alt={data.towered ? t('layers.airport.towered') : t('layers.airport.notTowered')} width={20} className='invert' /></div>
         <div className='ml-2'>{data.icao}{airportClass}</div>
      </div>
      <div className='flex flex-col grow min-w-0 min-h-0 overflow-hidden'>
         <div className='shrink-0 overflow-x-auto'>
            <Tabs tabs={Array.from(availableTabs)} names={tabNames} activeTab={activeTab} switchTab={setTab}
               className='[@media(max-height:600px)]:hidden' />
         </div>
         <div className='flex flex-col shrink min-h-0 overflow-hidden h-[60vh] [@media(max-height:600px)]:mt-1'>
            {tabElems}
         </div>
      </div>
      <div className='flex flex-row w-full min-h-0 shrink-0 pt-4 justify-end' >
         <Button active={true} className='px-2'
            onClick={close}>{t('layers.airport.close')}</Button>
      </div>
   </div >;
};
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

import { Scroll, Tabs } from "@alx-home/Utils"
import { useState, useMemo, RefObject, useEffect } from 'react';
import { Deviation } from "./Settings/Deviation/Deviation";
import { Fuel } from "./Settings/Fuel/Fuel";
import { useTranslation } from "@shared/i18n/I18nContext";


const settingsTabs = ['Deviation', 'Fuel'] as const;
export type SettingsTabs = typeof settingsTabs[number];

export const Settings = ({ currentTab: currentPage, pageRef }: {
   currentTab: string,
   pageRef: RefObject<string | undefined>
}) => {
   const { t } = useTranslation();
   const settingsTabsStr = useMemo((): Record<SettingsTabs, string> => ({
      'Deviation': t('navlog.settings.tabs.deviation'),
      'Fuel': t('navlog.settings.tabs.fuel')
   }), [t]);
   const [tab, setTab] = useState<SettingsTabs>('Deviation')
   const tabElems = useMemo(() => [
      <Deviation key="deviation" curentPage={tab} active={(currentPage === 'Settings')} />,
      <Fuel key="fuel" curentPage={tab} active={(currentPage === 'Settings')} />
   ], [currentPage, tab]);

   useEffect(() => {
      if (currentPage === 'Settings') {
         pageRef.current = tab;
      } else {
         pageRef.current = undefined;
      }
   }, [currentPage, pageRef, tab])

   return <div className={
      'flex flex-col text-sm [grid-row:1] [grid-column:1] overflow-hidden h-full'
      + (('Settings' === currentPage) ? '' : ' opacity-0 select-none pointer-events-none max-h-0')
   }>
      <div className="flex flex-row min-w-0 shrink-0 ml-8 pt-2">
         <div className="h-4 w-4 shrink-0 border-l-2 border-b-2 border-slate-700 mr-1 shadow-md"></div>
         <Scroll className="[&>div]:shrink-0 [&_button]:shrink-0 [&_button]:whitespace-nowrap">
            <Tabs className="pb-0" tabs={Array.from(settingsTabs)} activeTab={tab} names={settingsTabsStr} switchTab={setTab} />
         </Scroll>
      </div>
      <div className='relative h-full grow overflow-hidden'>
         {tabElems}
      </div>
   </div>
}
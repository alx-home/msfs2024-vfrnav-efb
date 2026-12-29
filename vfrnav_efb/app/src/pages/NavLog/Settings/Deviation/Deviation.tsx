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

import { useMemo, useCallback, SetStateAction } from 'react';
import { SettingsTabs } from "../../Settings";
import { Datasets, Graph } from "../Graph/Graph";
import { Settings } from "./Settings";
import { useMapSubSettings } from "@pages/Map/MapSettings";
import { useTranslation } from "@shared/i18n/I18nContext";
const DEG_AXIS_MAX = 360;
const DEVIATION_MIN = -10;
const DEVIATION_MAX = 10;
const DEVIATION_STEP = 5;
const ALT_STEP = 1;


export const Deviation = ({ curentPage, active: parentActive }: {
   curentPage: SettingsTabs,
   active: boolean
}) => {
   const { t } = useTranslation();
   const { deviationCurve, updateDeviationPreset: updatePreset, setDeviationCurve } = useMapSubSettings(settings => ({
      deviationCurve: settings.deviationCurve,
      updateDeviationPreset: settings.updateDeviationPreset,
      setDeviationCurve: settings.setDeviationCurve
   }));
   const bounds = useMemo(() => ([[0, DEG_AXIS_MAX], [DEVIATION_MIN, DEVIATION_MAX]] as [[number, number], [number, number]]), [])
   const step = useMemo(() => ([DEVIATION_STEP, ALT_STEP] as [number, number]), [])
   const active = useMemo(() => (curentPage === 'Deviation') && parentActive, [curentPage, parentActive])
   const valueStr = useCallback((elem: number) => elem.toFixed(0) + '\u00b0', [])

   const dataset = useMemo(() => ([
      deviationCurve.map(elem => [elem[0], elem[1], false] as [number, number, boolean])
   ]), [deviationCurve]);

   const setDataset = useCallback((value: SetStateAction<Datasets>) => {
      const newDataset = ((typeof value === 'function')
         ? value(dataset)
         : value);

      updatePreset('custom')
      setDeviationCurve(
         newDataset[0].map(elem => ([
            elem[0],
            elem[1]
         ]))
      )
   }, [dataset, setDeviationCurve, updatePreset])


   const legend = useCallback(() => t('navlog.graph.legend.deviation'), [t])

   return <div className={'absolute flex flex-col text-sm overflow-hidden h-full w-full'
      + (('Deviation' === curentPage) ? '' : ' opacity-0 select-none pointer-events-none max-h-0')
   }>
      <div className="flex w-full justify-center text-xl pb-2">{t('navlog.deviation.title')}</div>
      <Settings active={curentPage === 'Deviation'} />
      {
         (curentPage === 'Deviation')
            ? <Graph bounds={bounds} datasets={dataset} fullCoverMode={'Full'} setDatasets={setDataset}
               step={step} active={active} datasetStr={legend}
               xLegend={t('navlog.graph.legend.mh')} yLegend={t('navlog.graph.legend.deviation')} xValuesStr={valueStr} yValuesStr={valueStr} />
            : <></>
      }
   </div>
}
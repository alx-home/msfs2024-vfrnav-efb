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

import { memo } from "react"
import { useTranslation } from "@shared/i18n/I18nContext";

type LegendUnit = string | ((_value: number) => string);

const formatLegendValue = (value: number | string, unit: LegendUnit | undefined, raw: number) => {
   if (!unit) {
      return value;
   }
   return `${value} ${typeof unit === 'function' ? unit(raw) : unit}`;
};

const legendAlignmentClass = (hoverValue: [number, number], bounds: [[number, number], [number, number]], span: [number, number], visible: boolean) => {
   const x = hoverValue[0] > bounds[0][0] + span[0] * 0.5 ? ' right-2' : ' ml-2';
   const y = hoverValue[1] > bounds[1][0] + span[1] * 0.5 ? ' mt-2' : ' -translate-y-full -mt-2';
   return `${x}${y}${visible ? '' : ' opacity-0 scale-0'}`;
};

const datasetLegendValue = (
   datasetStr: ((_value: number) => string) | undefined,
   selectorDataset: number,
   datasetUnit: string | ((_value: number) => string) | undefined
) => formatLegendValue(datasetStr?.(selectorDataset) ?? selectorDataset, datasetUnit, selectorDataset);

const axisLegendValue = (
   valuesStr: ((_value: number) => string) | undefined,
   value: number,
   unit: LegendUnit | undefined
) => formatLegendValue(valuesStr?.(value) ?? value.toFixed(0), unit, value);

const legendTitle = (legend: string | undefined, fallback: string) => legend ?? fallback;

const LegendRow = ({ label, align, value }: {
   label: string,
   align: string,
   value: number | string
}) => (
   <div className='flex'>
      <div className={align}>{label}</div>
      <div className="flex justify-end grow">{value}</div>
   </div>
);

const LegendComp = ({ showLegend, datasetLegend, datasetStr, hoverValue, bounds, span,
   hoverPos, pointCount, editIndex, selectorDataset, selectorCount,
   xLegend, xValuesStr, xUnit, yLegend, yValuesStr, yUnit, datasetUnit }: {
      showLegend?: boolean,
      xValuesStr?: (_value: number) => string,
      yValuesStr?: (_value: number) => string,
      datasetStr?: (_value: number) => string,
      datasetLegend?: string,
      xLegend?: string,
      yLegend?: string,
      xUnit?: LegendUnit,
      yUnit?: LegendUnit,
      datasetUnit?: LegendUnit,
      bounds: [[number, number], [number, number]],
      span: [number, number],
      hoverPos: [number, number],
      hoverValue: [number, number],
      pointCount: number,
      editIndex: [number, number] | undefined,
      selectorDataset: number,
      selectorCount: number,
   }) => {
   const { t } = useTranslation();

   const visible = Boolean(selectorCount || pointCount || (editIndex !== undefined));
   const datasetValue = datasetLegendValue(datasetStr, selectorDataset, datasetUnit);
   const xValue = axisLegendValue(xValuesStr, hoverValue[0], xUnit);
   const yValue = axisLegendValue(yValuesStr, hoverValue[1], yUnit);

   return <div className={"absolute pointer-events-none z-30 min-w-0"
      + (hoverValue[0] > bounds[0][0] + span[0] * 0.5 ? '' : " min-w-full")
   }
      style={{
         top: hoverPos[1],
         paddingLeft: hoverPos[0],
      }}
   >
      <div className={`absolute flex flex-col bg-slate-800 m-1 py-2 px-4 border-white border-2 transition-all${legendAlignmentClass(hoverValue, bounds, span, visible)}`}>
         {
            (showLegend ?? false) ?
               <LegendRow label={legendTitle(datasetLegend, t('navlog.graph.legend.dataset'))} align="justify-start mr-4" value={datasetValue} />
               : <></>
         }
         <LegendRow label={legendTitle(xLegend, t('navlog.graph.legend.x'))} align="justify-start mr-2" value={xValue} />
         <LegendRow label={legendTitle(yLegend, t('navlog.graph.legend.y'))} align="justify-start mr-2" value={yValue} />
      </div>
   </div>
}

export const Legend = memo(LegendComp)

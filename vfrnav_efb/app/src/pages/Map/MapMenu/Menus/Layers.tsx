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

import { Draggable, Scroll } from "@alx-home/Utils";

import { GlobalSettings, LayerSettingSetter } from "@Settings/Settings";
import { useSettings } from "@Settings/SettingsStore";
import { LayerSetting } from "@shared/Settings";
import { TranslationKey, useTranslation } from "@shared/i18n/I18nContext";

import { CSSProperties, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useEvent } from "react-use-event-hook";

export interface Layer {
  src: string;
  labelKey: TranslationKey;
  order: number;
  reduced?: boolean;
  getSettings: (_settings: GlobalSettings) => LayerSetting & LayerSettingSetter;
};

const LayerComp = ({ src, labelKey, getSettings, reduced }:
  Readonly<Layer>) => {
  const { t } = useTranslation();
  const layerSettings = useSettings(getSettings);

  const [transition, setTransition] = useState(false);
  const ref = useRef<HTMLButtonElement | null>(null);

  // Transition is enabled one tick after mount so the initial width is not animated.
  useEffect(() => {
    const id = setTimeout(() => setTransition(true), 10);
    return () => clearTimeout(id);
  }, []);

  const toggle = useEvent(() => layerSettings.setActive(!layerSettings.active));
  const blur = useEvent(() => ref.current?.blur());

  return <button className={`group transition-[filter] shadow-md transition-std border-l-4 cursor-pointer${layerSettings.active ? ' border-l-msfs' : ' border-l-gray-600'
    }${layerSettings.enabled ? '' : ' hidden h-0'}`}
    ref={ref}
    onClick={toggle}
    onMouseUp={blur}>
    <img width={200} height={200} src={src} alt={t(labelKey)}
      className={`block ml-auto mr-auto group-hocus:brightness-75 group-hocus:contrast-150 ${transition ? ' transition-[width]' : ''
        }${reduced ? ' w-20' :
          ' w-full @lg:border-l-2'}`
      } />
  </button>;
};

export type OnLayerChange = (_layers: { index: number, order?: number, active?: boolean }[]) => void;

export const Layers = ({ layers, onLayerChange, className, style, reduced }: {
  layers: Layer[],
  onLayerChange: OnLayerChange,
  className: string,
  style: CSSProperties,
  reduced: boolean
}) => {
  const { t } = useTranslation();
  const childs = useMemo(() => layers.map((layer) =>
    <LayerComp order={layer.order} key={layer.labelKey} src={layer.src} labelKey={layer.labelKey}
      getSettings={layer.getSettings} reduced={reduced} />
  ), [layers, reduced]);

  const onOrdersChange = useCallback((orders: number[]) => {
    onLayerChange(orders.map((order, index) => ({ index: index, order: order })));
  }, [onLayerChange]);

  return <div className={'flex flex-col h-full overflow-hidden' + (reduced ? ' pt-24' : ' pt-8')} style={style}>
    {!reduced && (
      <div className="flex min-h-12 shrink-0 items-center justify-between ps-1 text-2xl shadow-md border-slate-700/60 border-b-2 mb-2">
        <div className='flex mx-2'>
          {t('map.layers.title')}
        </div>
      </div>
    )}
    <Scroll className={className}>
      <Draggable className={'@container flex flex-col [&>*:not(:first-child):has(>:not(.hidden))]:mt-[7px] w-full'
        + (reduced ? '' : ' p-4')}
        vertical={true}
        onOrdersChange={onOrdersChange}>
        {childs}
      </Draggable>
    </Scroll>
  </div>;
};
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

import OACIBoundaries from "./oaciBoundaries.json";
import OPENFLightsBoundaries from "./openFlightBoundaries.json";
import { MapMenu, Menu } from "@pages/Map/MapMenu/MapMenu";
import { OlOSMLayer } from "@Ol/layers/OlOSMLayer";
import { OlRouteLayer } from "@Ol/layers/OlRoute";
import { OlWMTSLayer } from "@Ol/layers/OlWMTSLayer";
import { OlMap } from "@Ol/OlMap";
import { getTopLeft, getWidth } from 'ol/extent';
import { fromLonLat, get as getProjection } from 'ol/proj';
import { Dispatch, KeyboardEvent, SetStateAction, useEffect, useMemo, useState, memo } from 'react';

import { OnLayerChange } from './MapMenu/Menus/Layers';
import { isEnterKey, isKey } from "@Utils/KeyEvents";
import { LayerSettings } from "@Settings/Settings";
import { AZBALayer } from "@Ol/layers/AZBALayer";
import { useSettings } from "@Settings/SettingsStore";
import { useShallow } from "zustand/react/shallow";
import { AirportsLayer } from "@Ol/layers/AirportsLayer";
import { PlaneLayer } from "@Ol/layers/PlaneLayer";
import { RecordsLayer } from "@Ol/layers/RecordsLayer";
// import { OpenAip } from "@Ol/layers/OpenAip";
import { ToolBar } from "./Toolbar";

import flightPlanImg from '@efb-images/flight-plan.svg';
import recordImg from '@efb-images/record.svg';
import layersImg from '@efb-images/layers.svg';
import oaciImg from '@efb-images/oaci.jpg';
import azbaImg from '@efb-images/azba.jpg';
import airportsImg from '@efb-images/airports.jpg';
import planeImg from '@efb-images/plane.jpg';
import dsfImg from '@efb-images/dsf.jpg';
import openflightmapsImg from '@efb-images/openflightmaps.jpg';
// import openAIPImg from '@efb-images/open_aip.jpg';
import openflightmapsBaseImg from '@efb-images/openflightmaps_base.jpg';
import map4freeImg from '@efb-images/map4free.jpg';
import bingImg from '@efb-images/bing.jpg';
import opentopoImg from '@efb-images/opentopo.jpg';
import ifrLowImg from '@efb-images/ifr_low.jpg';
import ifrHighImg from '@efb-images/ifr_high.jpg';
import sectionalImg from '@efb-images/sectional.jpg';
import osmImg from '@efb-images/osm.jpg';
import { Input } from "@alx-home/Utils";
import { useTranslation } from "@shared/i18n/I18nContext";
import { RecordViewpoint } from "./RecordViewPoint";
import { useMapSettings, useMapSubSettings } from "./MapSettings";
import { useEvent } from "react-use-event-hook";
import type { MouseEvent, PointerEvent } from "react";

const TILE_GRID_LEVELS = 19;
const TILE_GRID_MIN_LEVEL = 11;
const TILE_GRID_Z_OFFSET = 6;
const TILE_GRID_EPSILON = 0.0000000000001;
const CYCLE_DATE_YEAR = 2003;
const CYCLE_DAYS = 28;
const DAY_OFFSET = 23;

const projection = getProjection('EPSG:3857')!;
const projectionExtent = projection.getExtent();
const size = projectionExtent ? getWidth(projectionExtent) / 256 : 1;
const resolutions: number[] = [];
const matrixIds: string[] = [];

for (let z = 0; z < TILE_GRID_LEVELS; ++z) {
  // generate resolutions and matrixIds arrays for this WMTS
  resolutions.push(size / Math.pow(2, Math.min(TILE_GRID_MIN_LEVEL, z + TILE_GRID_Z_OFFSET)) + (TILE_GRID_MIN_LEVEL - z) * TILE_GRID_EPSILON);
  matrixIds.push(`${Math.min(TILE_GRID_MIN_LEVEL, z + TILE_GRID_Z_OFFSET)}`);
}

const OverlayItem = ({ menu, setMenu, setOpen, image, alt, currentMenu }: {
  menu: Menu,
  setMenu: Dispatch<SetStateAction<Menu>>,
  setOpen: Dispatch<SetStateAction<boolean>>,
  image: string,
  alt: string,
  currentMenu: Menu
}) => {
  const onClick = useEvent(() => {
    setOpen(open => menu !== currentMenu ? true : !open);
    setMenu(currentMenu);
  });

  const onMouseUp = useEvent((event: MouseEvent<HTMLButtonElement>) => {
    event.currentTarget.blur();
  });

  return <button className='p-2 w-full bg-overlay focus-visible:bg-highlight active:bg-highlight group-data-[touch=false]:hover:bg-highlight'
    onClick={onClick}
    onMouseUp={onMouseUp}>
    <img src={image} alt={alt} />
  </button>;
};

const Overlay = memo(function OverlayComponent({ menu, setMenu, setOpen }: {
  menu: Menu,
  setMenu: Dispatch<SetStateAction<Menu>>,
  setOpen: Dispatch<SetStateAction<boolean>>
}) {
  const { t } = useTranslation();
  const onPointerDown = useEvent((event: PointerEvent<HTMLDivElement>) => {
    if (event.pointerType === 'touch') {
      event.currentTarget.dataset.touch = 'true';
    }
  });
  const onPointerLeave = useEvent((event: PointerEvent<HTMLDivElement>) => {
    if (event.pointerType === 'mouse') {
      event.currentTarget.dataset.touch = 'false';
    }
  });

  return <div className='flex flex-col justify-end m-2 pointer-events-auto'>
    <div data-touch="false" onPointerDownCapture={onPointerDown} onPointerLeave={onPointerLeave}
      className="group flex flex-col shrink w-9 transition-all data-[touch=false]:hover:w-20 [&_*]:transition-all">
      <OverlayItem menu={menu} setMenu={setMenu} setOpen={setOpen} currentMenu={Menu.records} alt={t('map.overlay.records')} image={recordImg} />
      <OverlayItem menu={menu} setMenu={setMenu} setOpen={setOpen} currentMenu={Menu.nav} alt={t('map.overlay.flightPlan')} image={flightPlanImg} />
      <OverlayItem menu={menu} setMenu={setMenu} setOpen={setOpen} currentMenu={Menu.layers} alt={t('map.overlay.layers')} image={layersImg} />
    </div>
  </div>;
});

const SpinAnimation = memo(function SpinAnimationComponent() {
  const { t } = useTranslation();
  const { triggerFlash, flash, flashKey } = useMapSubSettings(settings => ({ triggerFlash: settings.triggerFlash, flash: settings.flash, flashKey: settings.flashKey }));
  const onAnimationEnd = useEvent(() => triggerFlash(false));

  return <div className="absolute top-0 left-0 right-0 bottom-0 flex justify-center" >
    <span key={flashKey}
      className={"animate-ping-1 m-auto inline-flex aspect-square w-2/4 rounded-full bg-sky-400 opacity-75 justify-center"
        + (flash ? '' : ' hidden')}
      onAnimationEnd={onAnimationEnd}
    >
      <h1 className="flex justify-center text-[2vw] m-auto">
        {t('map.flash.startDrawing')}
      </h1>
    </span>
  </div>;
});

const openFlightMapUrl = (() => {
  const dateVal = new Date();

  const cDate = new Date(CYCLE_DATE_YEAR, 0, DAY_OFFSET);
  let counter = 0;
  let lastCount = 0;
  let year = dateVal.getFullYear();

  while (cDate.getTime() < dateVal.getTime()) {
    if (cDate.getFullYear() === dateVal.getFullYear() - 1) {
      lastCount++;
    }
    if (cDate.getFullYear() === dateVal.getFullYear()) {
      counter++;
    }
    cDate.setDate(cDate.getDate() + CYCLE_DAYS);
  }

  if (counter === 0) {
    year -= 1;
    counter = lastCount;
  }

  const id = Number.parseFloat(year.toString().substring(2, 4)) * 100 + counter;

  return "https://nwy-tiles-api.prod.newaydata.com/tiles/{z}/{x}/{y}.png?path=" + id;
})()

export const MapPage = memo(function MapPageComponent() {
  const { t } = useTranslation();
  const map = useMapSettings(settings => settings.map);
  const layerSettings = useSettings(useShallow((settings): LayerSettings => ({
    plane: settings.plane,
    airports: settings.airports,
    azba: settings.azba,
    OACI: settings.OACI,
    germany: settings.germany,
    openaipmaps: settings.openaipmaps,
    openflightmaps: settings.openflightmaps,
    openflightmapsBase: settings.openflightmapsBase,
    USSectional: settings.USSectional,
    mapforfree: settings.mapforfree,
    googlemap: settings.googlemap,
    opentopo: settings.opentopo,
    USIFRLow: settings.USIFRLow,
    USIFRHigh: settings.USIFRHigh,
    openstreet: settings.openstreet
  })));
  const [open, setOpen] = useState(true);
  const [menu, setMenu] = useState<Menu>(Menu.layers);

  const [layers, setLayers] = useState(([
    {
      olLayer: <PlaneLayer key="plane" />,
      src: planeImg,
      labelKey: 'map.layer.plane.label',
      getSettings: (_settings: LayerSettings) => _settings.plane,
    },
    {
      olLayer: <AirportsLayer key="airports" />,
      src: airportsImg,
      labelKey: 'map.layer.airports.label',
      getSettings: (_settings: LayerSettings) => _settings.airports,
    },
    {
      olLayer: <AZBALayer key="azba" />,
      src: azbaImg,
      labelKey: 'map.layer.azba.label',
      getSettings: (_settings: LayerSettings) => _settings.azba,
    },
    {
      olLayer: <OlWMTSLayer key="wmts"
        opacity={1.0}
        url={'https://data.geopf.fr/private/wmts?apikey=ign_scan_ws'}
        layer={'GEOGRAPHICALGRIDSYSTEMS.MAPS.SCAN-OACI'}
        version={'1.0.0'}
        projection={projection}
        clipAera={OACIBoundaries}
        tileGrid={{
          resolutions,
          matrixIds,
          origin: getTopLeft(projectionExtent),
          extent: [...fromLonLat([-5.99644, 40.3893]), ...fromLonLat([11.146, 51.4441])]
        }}
      />,
      src: oaciImg,
      labelKey: 'map.layer.oaci.label',
      getSettings: (_settings: LayerSettings) => _settings.OACI,
    },
    {
      olLayer: <OlOSMLayer key="dsf" url="https://secais.dfs.de/static-maps/icao500/tiles/{z}/{x}/{y}.png" crossOrigin={null} />,
      src: dsfImg,
      labelKey: 'map.layer.dsf.label',
      getSettings: (_settings: LayerSettings) => _settings.germany
    },
    // {
    //   olLayer: <OpenAip key="openaip" url="https://api.tiles.openaip.net/api/data/openaip/{z}/{x}/{y}.pbf" crossOrigin={null} />,
    //   src: openAIPImg,
    //   alt: 'openaip layer',
    //   getSettings: (_settings: GlobalSettings) => _settings.openaipmaps
    // },
    {
      olLayer: <OlOSMLayer key="openflightmaps" url={openFlightMapUrl + '/aero/latest'} crossOrigin={null} />,
      src: openflightmapsImg,
      labelKey: 'map.layer.openflightmaps.label',
      getSettings: (_settings: LayerSettings) => _settings.openflightmaps
    },
    {
      olLayer: <OlOSMLayer key="openflightmapsBase" url={openFlightMapUrl.replace('png', 'jpg') + '/base/latest'} crossOrigin={null} clipAera={OPENFLightsBoundaries} />,
      src: openflightmapsBaseImg,
      labelKey: 'map.layer.openflightmapsBase.label',
      getSettings: (_settings: LayerSettings) => _settings.openflightmapsBase
    },
    {
      olLayer: <OlOSMLayer key="sectional" url="https://maps.iflightplanner.com/Maps/Tiles/Sectional/Z{z}/{y}/{x}.png" crossOrigin={null} />,
      src: sectionalImg,
      labelKey: 'map.layer.sectional.label',
      getSettings: (_settings: LayerSettings) => _settings.USSectional
    },
    {
      olLayer: <OlOSMLayer key="map-for-free" url="https://maps-for-free.com/layer/relief/z{z}/row{y}/{z}_{x}-{y}.jpg" crossOrigin={null} />,
      src: map4freeImg,
      labelKey: 'map.layer.mapForFree.label',
      getSettings: (_settings: LayerSettings) => _settings.mapforfree
    },
    {
      olLayer: <OlOSMLayer key="google" url="https://mt1.google.com/vt/lyrs=y&x={x}&y={y}&z={z}" crossOrigin={null} />,
      src: bingImg,
      labelKey: 'map.layer.google.label',
      getSettings: (_settings: LayerSettings) => _settings.googlemap
    },
    {
      olLayer: <OlOSMLayer key="open-topo" url="https://tile.opentopomap.org/{z}/{x}/{y}.png" crossOrigin={null} />,
      src: opentopoImg,
      labelKey: 'map.layer.openTopo.label',
      getSettings: (_settings: LayerSettings) => _settings.opentopo
    },
    {
      olLayer: <OlOSMLayer key="ifr low" url="https://maps.iflightplanner.com/Maps/Tiles/IFRLow/Z{z}/{y}/{x}.png" crossOrigin={null} />,
      src: ifrLowImg,
      labelKey: 'map.layer.ifrLow.label',
      getSettings: (_settings: LayerSettings) => _settings.USIFRLow,
    },
    {
      olLayer: <OlOSMLayer key="ifr high" url="https://maps.iflightplanner.com/Maps/Tiles/IFRHigh/Z{z}/{y}/{x}.png" crossOrigin={null} />,
      src: ifrHighImg,
      labelKey: 'map.layer.ifrHigh.label',
      getSettings: (_settings: LayerSettings) => _settings.USIFRHigh,
    },
    {
      olLayer: <OlOSMLayer key="osm" />,
      src: osmImg,
      labelKey: 'map.layer.osm.label',
      getSettings: (_settings: LayerSettings) => _settings.openstreet,
    },
    // {
    //    olLayer: <OlBingLayer key="bing" />,
    //    src: bingImg,
    //    alt: 'bing layer'
    // }
  ] as const).map((elem, index) => ({
    ...elem,
    order: index
  })));

  const [icaos, setIcaos] = useState<string[]>([]);
  const [suggestIndex, setSuggestIndex] = useState(0);

  const onLayerChange = useEvent<OnLayerChange>(values =>
    setLayers(currentLayers => {
      const newLayers = [...currentLayers];

      for (const elem of values) {
        if (elem.order !== undefined) {
          newLayers[elem.index].order = elem.order;
        }
      }

      return newLayers;
    }));

  const olLayers = useMemo(() =>
    layers.map(layer => {
      const currentSettings = layer.getSettings(layerSettings);
      return { ...layer.olLayer, props: { ...layer.olLayer.props, order: layers.length - 1 - layer.order, active: currentSettings.active, enabled: currentSettings.enabled, minZoom: currentSettings.minZoom, maxZoom: currentSettings.maxZoom } }
    }),
    [layers, layerSettings]);

  const [icao, setIcao] = useState("");
  const updateIcao = useEvent((nextIcao?: string) => {
    if (nextIcao) {
      setIcao(nextIcao);
      setSuggestIndex(0);
    }
  })
  const searchIcao = useEvent((search: string) => {
    updateIcao(search);

    window.getIcaos(search.toUpperCase()).then(result => {
      setIcaos(result.map(value => value.toUpperCase()));
    }).catch(() => { });
  });

  const filteredIcaos = useMemo(() => icaos.filter(value => value !== icao.toUpperCase()), [icao, icaos]);
  const icaoValid = useMemo(() => filteredIcaos.length !== icaos.length, [filteredIcaos, icaos]);

  const onSuggestHover = useEvent((event: MouseEvent<HTMLButtonElement>) => {
    setSuggestIndex(Number(event.currentTarget.dataset.index));
  });

  const onIcaoSearchKeyDown = useEvent((event: KeyboardEvent<HTMLInputElement>) => {
    if (isKey(event, 'ArrowDown')) {
      setSuggestIndex(index => (index + 1) % filteredIcaos.length)
    } else if (isKey(event, 'ArrowUp')) {
      setSuggestIndex(index => index === 0 ? filteredIcaos.length - 1 : (index - 1))
    } else if (isEnterKey(event) || isKey(event, 'Tab')) {
      updateIcao(filteredIcaos[suggestIndex])
    }
  });

  const onPointerDown = useEvent((event: PointerEvent<HTMLDivElement>) => {
    if (event.pointerType === 'touch') {
      event.currentTarget.querySelector('input')?.focus();
    }
  });

  const setSuggestIcao = useEvent(event => {
    setSuggestIndex(Number(event.currentTarget.dataset.index));
    updateIcao(filteredIcaos[suggestIndex]);
  });

  useEffect(() => {
    if (!icaoValid) {
      return undefined;
    }
    let ended = false;

    window.getLatLon(icao.toUpperCase()).then(result => {
      if (!ended) {
        map.getView().animate({ center: fromLonLat([result.lon, result.lat]) })
      }
    }).catch(() => { });

    return () => {
      ended = true;
    };
  }, [icao, icaoValid, map])

  return <div className={'z-0 transition transition-std relative grow h-full'} >
    <OlMap id='map' className='absolute w-full h-full top-0 left-0'>
      {olLayers}
      <OlRouteLayer
        zIndex={layers.length}
        order={layers.length} />
      <RecordsLayer key="records" order={layers.length + 1} active={true} />
    </OlMap>
    <div className="absolute z-10 pointer-events-none flex grow justify-end w-full h-full top-0 left-0">
      <div className="flex flex-col-reverse grow transition-all">
        <ToolBar menu={menu} />
        <div className="relative flex flex-row h-full grow transition-all overflow-hidden">
          <div className={"relative flex grow justify-end h-full overflow-hidden"} >
            <SpinAnimation />
            <div onPointerDown={onPointerDown} className={"absolute transition-all right-0 top-0 m-5 max-w-20 text-base pointer-events-auto"
              + " [&_*]:uppercase p-2 rounded-md opacity-40 bg-slate-800 overflow-hidden hocus-within:overflow-visible "
              + " hocus-within:max-w-80 hocus-within:opacity-100 [&:focus-within_.suggests]:max-h-[8000px] [&:focus-within_.suggests]:opacity-100 [&:hover_.hide]:opacity-100 [&:focus-within_.hide]:opacity-100"
            }>
              <div className="relative flex flex-row grow">
                <div className="flex flex-col grow shrink-0 justify-center mr-4 whitespace-nowrap">{t('map.search.icao')}</div>
                <div className="hide flex flex-col w-full opacity-0">
                  <div className="flex flex-row w-32 overflow-hidden">
                    <Input active={true} inputMode="text" onChange={searchIcao}
                      onKeyDown={onIcaoSearchKeyDown} value={icao} className={(icaoValid ? '' : ' !text-red-500')}
                    />
                  </div>
                  <div className={"flex relative w-full"
                    + (filteredIcaos.length ? '' : ' hidden')
                  }>
                    <div className="transition-all suggests flex absolute flex-col left-0 right-0 max-h-0 overflow-hidden hocus-within:overflow-visible opacity-0">
                      <div className="transition-all flex flex-col bg-gray-700 hocus:bg-gray-800 p-2 rounded-sm border-x-2 border-b-2 border-msfs ">
                        {filteredIcaos.map((suggestion, index) =>
                          <button key={suggestion} className={
                            "flex flex-row border-2 border-transparent hover:border-msfs p-2 cursor-pointer h-max"
                            + (suggestIndex === index ? ' border-msfs' : '')
                          }
                            data-index={index}
                            // eslint-disable-next-line jsx-a11y/mouse-events-have-key-events
                            onMouseOver={onSuggestHover}
                            onClick={setSuggestIcao}
                          >{suggestion}</button>)}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
            <Overlay menu={menu} setMenu={setMenu} setOpen={setOpen} />
            <RecordViewpoint menu={menu} />
          </div>
          <div className="flex flex-row pointer-events-auto">
            <MapMenu key={"map-menu"} open={open} setOpen={setOpen} menu={menu} layers={layers}
              onLayerChange={onLayerChange} />
          </div>
        </div>
      </div>
    </div>
  </div>;
});
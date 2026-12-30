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

import { OlLayer, OlLayerProp } from "./OlLayer";
import { useCallback, useEffect, useMemo, useRef, memo, useState } from 'react';
import { useSettings } from "@Settings/SettingsStore";
import { Point } from "ol/geom";
import { fromLonLat, toLonLat } from "ol/proj";
import VectorSource from "ol/source/Vector";
import { Feature } from "ol";

import Style from "ol/style/Style";
import VectorLayer from "ol/layer/Vector";


import { AirportFacility } from "@shared/Facilities";
import { Interactive, useMapSubSettings } from "@pages/Map/MapSettings";
import { AirportPopup } from "./AirportPopup";
import { Coordinate } from "ol/coordinate";

import AirportsImg from '@efb-images/airport.svg';
import SoftAirportsImg from '@efb-images/softairport.svg';
import WaterAirportsImg from '@efb-images/waterairport.svg';
import MilitaryAirportImg from '@efb-images/militaryAirport.svg';
import HelipadImg from '@efb-images/helipad.svg';
import { useEvent } from "react-use-event-hook";
import { useTranslation } from "@shared/i18n/I18nContext";

const AIRPORT_MARKER_RADIUS = 20;
const AIRPORT_HOVER_SCALE = 1.2;
const AIRPORT_CLASS_MILITARY = 5;
const AIRPORT_CLASS_WATER = 3;
const AIRPORT_CLASS_HELIPAD = 4;
const AIRPORT_CLASS_AIRPORT = 1;
const AIRPORT_PRIVATE_NONE = 1;
const AIRPORT_FULL_CIRCLE = 2 * Math.PI;

export const AirportsLayer = memo(function AirportsLayerComponent({
  opacity,
  order,
  active,
  minZoom,
  maxZoom,
  clipAera
}: OlLayerProp & {
  opacity?: number
}) {
  const { t } = useTranslation();
  const setPopup = useSettings(settings => settings.setPopup);
  const airports = useSettings(settings => settings.airports);
  const { map, registerMouseEnd, unregisterMouseEnd } = useMapSubSettings(settings => ({
    map: settings.map,
    registerMouseEnd: settings.registerMouseEnd,
    unregisterMouseEnd: settings.unregisterMouseEnd
  }));
  const [pos, setPos] = useState({ lat: 0, lon: 0 });
  const vectorSource = useMemo(() => new VectorSource<Feature<Point>>({}), []);

  const HelipadIcon = useRef<HTMLImageElement | null>(null);
  const AirportsIcon = useRef<HTMLImageElement | null>(null);
  const SoftAirportsIcon = useRef<HTMLImageElement | null>(null);
  const WaterAirportsIcon = useRef<HTMLImageElement | null>(null);
  const MilitaryAirportIcon = useRef<HTMLImageElement | null>(null);

  const elemStyle = useCallback((feature: Feature) => new Style({
    renderer(coordinates, state) {
      const [x, y] = coordinates as Coordinate;
      const ctx = state.context;
      const radius = AIRPORT_MARKER_RADIUS;

      const hover = feature.get('hover') as boolean;
      const info = feature.get('info') as AirportFacility;

      if (hover) {
        ctx.beginPath();
        ctx.arc(x, y, radius * AIRPORT_HOVER_SCALE, 0, AIRPORT_FULL_CIRCLE, true);
        ctx.fillStyle = 'rgba(0, 140, 205, 0.3)';
        ctx.fill();
      }

      if (info.airportClass === AIRPORT_CLASS_MILITARY || info.airportPrivateType !== AIRPORT_PRIVATE_NONE) {
        ctx.drawImage(MilitaryAirportIcon.current!, x - radius, y - radius, 2 * radius, 2 * radius)
      } else if (info.airportClass === AIRPORT_CLASS_HELIPAD) {
        ctx.drawImage(HelipadIcon.current!, x - radius, y - radius, 2 * radius, 2 * radius)
      } else if (info.airportClass === AIRPORT_CLASS_WATER) {
        ctx.drawImage(WaterAirportsIcon.current!, x - radius, y - radius, 2 * radius, 2 * radius)
      } else if (info.airportClass === AIRPORT_CLASS_AIRPORT) {
        ctx.drawImage(AirportsIcon.current!, x - radius, y - radius, 2 * radius, 2 * radius)
      } else {
        ctx.drawImage(SoftAirportsIcon.current!, x - radius, y - radius, 2 * radius, 2 * radius)
      }
    }
  }), []);

  const ignored = useCallback((info: AirportFacility) => {
    if (info.airportClass === AIRPORT_CLASS_MILITARY || info.airportPrivateType !== AIRPORT_PRIVATE_NONE) {
      return !airports.private;
    } else if (info.airportClass === AIRPORT_CLASS_HELIPAD) {
      return !airports.helipads;
    } else if (info.airportClass === AIRPORT_CLASS_WATER) {
      return !airports.waterRunway;
    } else if (info.airportClass === AIRPORT_CLASS_AIRPORT) {
      return !airports.hardRunway;
    } else if (!airports.softRunway) {
      return true;
    }

    return false;
  }, [airports]);


  const updateLayerEvent = useEvent((facilities: string[]) => {
    const missingFacilities = new Map(facilities.map(facility => [facility.substring(1).trim(), facility]));
    vectorSource.removeFeatures(vectorSource.getFeatures().filter(feature => {
      const info = feature.get('info') as AirportFacility;

      // If the facility is in the new list of facilities, we keep it and remove it from the list of missing facilities. 
      // We also check if it should be ignored or not, 
      // and if it should be ignored, we remove it from the layer.
      if (missingFacilities.has(info.icao)) {
        missingFacilities.delete(info.icao);

        return ignored(info);
      }

      // Otherwise, we remove it from the layer.
      return true;
    }));

    // We return the list of missing facilities, which we will need to request from the main process.
    return missingFacilities;
  });

  const addFacility = useCallback((facility: AirportFacility) => {
    if (ignored(facility)) {
      return;
    }

    const coords = fromLonLat([facility.lon, facility.lat]);
    const feature = new Feature({
      geometry: new Point(coords)
    }) as Feature<Point> & Interactive;

    feature.getGeometry()!.containsXY = (x: number, y: number): boolean => {
      const center = map.getPixelFromCoordinate(coords);
      const mouse = map.getPixelFromCoordinate([x, y]);

      const dx = center[0] - mouse[0];
      const dy = center[1] - mouse[1];

      return dx * dx + dy * dy < (AIRPORT_MARKER_RADIUS * AIRPORT_HOVER_SCALE) * (AIRPORT_MARKER_RADIUS * AIRPORT_HOVER_SCALE);
    }

    feature.set('info', facility)

    feature.setStyle(elemStyle(feature));
    feature.onHover = () => {
      feature.set('hover', true);
      return true;
    }
    feature.onBlur = () => {
      feature.set('hover', false);
      return true;
    }

    feature.onClick = () => {
      const info = feature.get('info') as AirportFacility;
      setPopup(<AirportPopup data={info} />);
      return true;
    }

    vectorSource.addFeature(feature)
  }, [elemStyle, map, setPopup, vectorSource, ignored]);

  const addFacilityEvent = useEvent(addFacility);

  // Layer displaying the clusters and individual features.
  const vectorLayer = useMemo(() => new VectorLayer({
    source: vectorSource
  }) as VectorLayer & Interactive, [vectorSource]);


  const token = useRef(0);
  const fetchFacility = useEvent((icao: string, currentToken: number, missingFacilities: Map<string, string>) =>
    window.getFacility(icao).then(data => {
      if (token.current !== currentToken) {
        return;
      }

      const facility = JSON.parse(data) as AirportFacility;
      if (missingFacilities.has(facility.icao)) {
        missingFacilities.delete(facility.icao);
        addFacilityEvent(facility);
      }
    }));

  const onGetFacilities = useEvent(async (facilities: string[]) => {
    token.current += 1;
    const currentToken = token.current;

    // The list contains the facilities that are missing and need to be requested from the main process.
    const missingFacilities = updateLayerEvent(facilities);
    const icaos = [...missingFacilities.values()].filter(Boolean);

    // We limit the number of concurrent requests to 10 to avoid overwhelming the main process.
    const batches: string[][] = [];
    for (let start = 0; start < icaos.length; start += 10) {
      batches.push(icaos.slice(start, start + 10));
    }

    await batches.reduce((chain: Promise<void>, batch) => chain.then(async () => {
      if (token.current === currentToken) {
        await Promise.all(batch.map(icao => fetchFacility(icao, currentToken, missingFacilities)));
      }
    }), Promise.resolve());
  });

  useEffect(() => {
    const onMouseEnd = (coords: Coordinate) => {
      const mousePos = toLonLat(coords)
      setPos({ lat: mousePos[1], lon: mousePos[0] });
    };

    registerMouseEnd(onMouseEnd)
    return () => unregisterMouseEnd(onMouseEnd)
  }, [registerMouseEnd, unregisterMouseEnd])


  useEffect(() => {
    // We request the facilities around the current position.
    // The main process will respond with a list of facilities, which we will then display on the map.

    window
      .getFacilities(pos.lat, pos.lon)
      .then(onGetFacilities)
      .catch(() => undefined);
  }, [pos, onGetFacilities]);

  return <>
    <OlLayer key={"airports"} source={vectorLayer} opacity={opacity} order={order} active={active} minZoom={minZoom} maxZoom={maxZoom} clipAera={clipAera} />
    <div className="hidden">
      <img ref={HelipadIcon} src={HelipadImg} alt={t('layers.airports.helipad')} />
      <img ref={AirportsIcon} src={AirportsImg} alt={t('layers.airports.airport')} />
      <img ref={SoftAirportsIcon} src={SoftAirportsImg} alt={t('layers.airports.softAirport')} />
      <img ref={WaterAirportsIcon} src={WaterAirportsImg} alt={t('layers.airports.waterAirport')} />
      <img ref={MilitaryAirportIcon} src={MilitaryAirportImg} alt={t('layers.airports.militaryAirport')} />
    </div>
  </>
});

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

const DEGREES_PER_HALF_TURN = 180;

import { OlLayer, OlLayerProp } from "./OlLayer";
import { useEffect, useMemo, useRef, useState, memo } from 'react';
import { useMapSubSettings, Interactive } from "@pages/Map/MapSettings";
import { Point } from "ol/geom";
import { fromLonLat } from "ol/proj";
import VectorSource from "ol/source/Vector";
import { Feature } from "ol";

import Style from "ol/style/Style";
import VectorLayer from "ol/layer/Vector";

import { Coordinate } from "ol/coordinate";

import { messageHandler } from "@shared/MessageHandler";
import { useSettings } from "@Settings/SettingsStore";
import { PlanePos } from '@shared/PlanPos';

import PlaneImg from '@efb-images/plane.svg';
import { useEvent } from "react-use-event-hook";
import { useTranslation } from "@shared/i18n/I18nContext";

export const PlaneLayer = memo(function PlaneLayerComponent({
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
  const { map, followMode, setFollowMode } = useMapSubSettings(settings => ({
    map: settings.map,
    followMode: settings.followMode,
    setFollowMode: settings.setFollowMode
  }));
  const cheatMode = useSettings(settings => settings.plane.enabled);
  const vectorSource = useMemo(() => new VectorSource<Feature<Point>>({}), []);
  const [pos, setPos] = useState<PlanePos>({
    __PLANE_POS__: true,

    date: 0,
    lon: 2.3941664695739746, lat: 47.48055648803711,
    heading: 45,
    altitude: 3000,
    ground: 100,
    verticalSpeed: 0,
    windDirection: 0,
    windVelocity: 0
  });

  const PlaneIcon = useRef<HTMLImageElement | null>(null);

  const elemStyle = useEvent((angle: number) => new Style({
    renderer(coordinates, state) {
      const [x, y] = coordinates as Coordinate;
      const ctx = state.context;
      const radius = 15;

      ctx.save()
      ctx.translate(x, y)
      ctx.rotate(angle * Math.PI / DEGREES_PER_HALF_TURN)
      ctx.drawImage(PlaneIcon.current!, - radius, - radius, 2 * radius, 2 * radius)
      ctx.restore();
    }
  }));

  // Layer displaying the clusters and individual features.
  const vectorLayer = useMemo(() => new VectorLayer({
    source: vectorSource
  }) as VectorLayer & Interactive, [vectorSource]);

  const onGetPlanePosition = useEvent((planePos: PlanePos) => {
    setPos(planePos);
  });


  const updateFollowMode = useEvent((coords: Coordinate, heading: number) => {
    if (map && cheatMode) {
      setFollowMode(mode => ({ ...mode, pending: true }));

      const view = map.getView();

      if (followMode.position) {
        view.setCenter(coords);
      }

      if (followMode.heading) {
        view.setRotation(-heading * Math.PI / DEGREES_PER_HALF_TURN);
      }
    }
  });

  useEffect(() => {
    if (!active) {
      return undefined;
    }
    messageHandler.subscribe("__PLANE_POS__", onGetPlanePosition)
    return () => messageHandler.unsubscribe("__PLANE_POS__", onGetPlanePosition);
  }, [onGetPlanePosition, active])

  useEffect(() => {
    vectorSource.clear();

    const coords = fromLonLat([pos.lon, pos.lat]);

    const feature = new Feature({
      geometry: new Point(coords)
    }) as Feature<Point> & Interactive;

    feature.setStyle(elemStyle(pos.heading));

    vectorSource.addFeature(feature)

    updateFollowMode(coords, pos.heading);
  }, [elemStyle, map, pos, vectorSource, updateFollowMode])


  if (!cheatMode && (followMode.position || followMode.heading)) {
    setFollowMode({ heading: false, position: false, pending: false });
  }

  return <>
    <OlLayer key={"airports"} source={vectorLayer} opacity={opacity} order={order} active={active} minZoom={minZoom} maxZoom={maxZoom} clipAera={clipAera} />
    <div className="hidden">
      <img ref={PlaneIcon} src={PlaneImg} alt={t('layers.plane.icon')} />
    </div>
  </>
});


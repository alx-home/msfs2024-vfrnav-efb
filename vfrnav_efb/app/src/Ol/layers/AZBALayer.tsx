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

import VectorLayer from "ol/layer/Vector";
import { OlLayer, OlLayerProp } from "./OlLayer";
import { useEffect, useMemo, useRef, useState, memo } from 'react';
import Style from "ol/style/Style";
import Stroke from "ol/style/Stroke";
import Fill from "ol/style/Fill";
import { useSettings } from "@Settings/SettingsStore";
import VectorSource from "ol/source/Vector";
import { Feature } from "ol";
import { Polygon } from "ol/geom";
import { fromLonLat } from "ol/proj";
import LayerGroup from "ol/layer/Group";
import { Interactive } from "@pages/Map/MapSettings";
import { AZBAPopup } from "./AZBAPopup";
import { Color } from "ol/color";

const MILLISECONDS_PER_MINUTE = 60_000;

export const AZBALayer = memo(function AZBALayerComponent({
  opacity,
  order,
  active,
  minZoom,
  maxZoom,
  clipAera
}: OlLayerProp & {
  opacity?: number
}) {
  const getSIAAZBA = useSettings(settings => settings.getSIAAZBA);
  const setPopup = useSettings(settings => settings.setPopup);
  const map = useSettings(settings => settings.map);
  const { azba } = map;

  const activeHighLayer = useMemo(() => new VectorLayer({
    style: new Style({
      stroke: new Stroke({
        color: `rgba(${azba.activeHighColor.red.toFixed(0)}, ${azba.activeHighColor.green.toFixed(0)}, ${azba.activeHighColor.blue.toFixed(0)}, ${azba.activeHighColor.alpha})`,
        width: 3,
      }),
      fill: new Fill({
        color: `rgba(${azba.activeHighColor.red.toFixed(0)}, ${azba.activeHighColor.green.toFixed(0)}, ${azba.activeHighColor.blue.toFixed(0)}, ${azba.activeHighColor.alpha})`,
      })
    })
  }), [azba.activeHighColor.alpha, azba.activeHighColor.blue, azba.activeHighColor.green, azba.activeHighColor.red]);
  const activeLowLayer = useMemo(() => new VectorLayer({
    style: new Style({
      stroke: new Stroke({
        color: `rgba(${azba.activeLowColor.red.toFixed(0)}, ${azba.activeLowColor.green.toFixed(0)}, ${azba.activeLowColor.blue.toFixed(0)}, ${azba.activeLowColor.alpha})`,
        width: 3,
      }),
      fill: new Fill({
        color: `rgba(${azba.activeLowColor.red.toFixed(0)}, ${azba.activeLowColor.green.toFixed(0)}, ${azba.activeLowColor.blue.toFixed(0)}, ${azba.activeLowColor.alpha})`,
      })
    })
  }), [azba.activeLowColor.alpha, azba.activeLowColor.blue, azba.activeLowColor.green, azba.activeLowColor.red]);
  const inactiveHighLayer = useMemo(() => new VectorLayer({
    style: new Style({
      stroke: new Stroke({
        color: `rgba(${azba.inactiveHighColor.red.toFixed(0)}, ${azba.inactiveHighColor.green.toFixed(0)}, ${azba.inactiveHighColor.blue.toFixed(0)}, ${azba.inactiveHighColor.alpha})`,
        width: 3,
      }),
      fill: new Fill({
        color: `rgba(${azba.inactiveHighColor.red.toFixed(0)}, ${azba.inactiveHighColor.green.toFixed(0)}, ${azba.inactiveHighColor.blue.toFixed(0)}, ${azba.inactiveHighColor.alpha})`,
      })
    })
  }), [azba.inactiveHighColor.alpha, azba.inactiveHighColor.blue, azba.inactiveHighColor.green, azba.inactiveHighColor.red]);
  const inactiveLowLayer = useMemo(() => new VectorLayer({
    style: new Style({
      stroke: new Stroke({
        color: `rgba(${azba.inactiveLowColor.red.toFixed(0)}, ${azba.inactiveLowColor.green.toFixed(0)}, ${azba.inactiveLowColor.blue.toFixed(0)}, ${azba.inactiveLowColor.alpha})`,
        width: 3,
      }),
      fill: new Fill({
        color: `rgba(${azba.inactiveLowColor.red.toFixed(0)}, ${azba.inactiveLowColor.green.toFixed(0)}, ${azba.inactiveLowColor.blue.toFixed(0)}, ${azba.inactiveLowColor.alpha})`,
      })
    })
  }), [azba.inactiveLowColor.alpha, azba.inactiveLowColor.blue, azba.inactiveLowColor.green, azba.inactiveLowColor.red]);

  const groupLayer = useMemo(() => new LayerGroup({
    layers: [
      activeHighLayer,
      activeLowLayer,
      inactiveHighLayer,
      inactiveLowLayer
    ]
  }), [activeHighLayer, activeLowLayer, inactiveHighLayer, inactiveLowLayer])

  const [refresh, setRefresh] = useState(0);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);


  useEffect(() => {
    getSIAAZBA().then(data => {

      const activeHight = new VectorSource();
      const activeLow = new VectorSource();
      const inactiveHight = new VectorSource();
      const inactiveLow = new VectorSource();

      let nextRefresh: Date | null = null;
      const now = new Date();

      const updateRefresh = (start: Date, end: Date): void => {
        let candidateRefresh: Date | null = null;

        if (start > now) {
          candidateRefresh = start;
        } else if (end > now) {
          candidateRefresh = end;
        }

        if (candidateRefresh && (!nextRefresh || candidateRefresh < nextRefresh)) {
          nextRefresh = candidateRefresh;
        }
      };

      const isActiveSlot = (slot: { startTime: string, endTime: Date }): boolean => {
        const start = new Date(slot.startTime);
        const end = slot.endTime;
        start.setTime(start.getTime() - azba.range * MILLISECONDS_PER_MINUTE);
        updateRefresh(start, end);

        return (now <= end) && (now >= start);
      };

      for (const elem of data) {
        const feature = new Feature(new Polygon([elem.coordinates.map(coord =>
          fromLonLat([coord.longitude, coord.latitude])
        )])) as (Feature<Polygon> & Interactive);

        let layer: VectorLayer | null = null;
        if (elem.timeslots.some(isActiveSlot)) {
          if (elem.lower === 0) {
            layer = activeLowLayer;
            activeLow.addFeature(feature);
          } else {
            layer = activeHighLayer;
            activeHight.addFeature(feature);
          }
        } else if (elem.lower === 0) {
          layer = inactiveLowLayer;
          inactiveLow.addFeature(feature);
        } else {
          layer = inactiveHighLayer;
          inactiveHight.addFeature(feature);
        }

        const color = ((layer!.getStyle()! as Style).getFill()!.getColor()! as Color).toString();
        feature.onHover = () => {
          feature.setStyle(new Style({
            stroke: (layer!.getStyle()! as Style).getStroke() ?? undefined,
            fill: new Fill({
              color: color.replace(/rgba *\( *(\d+) *, *(\d+) *, *(\d+) *, *([\d|.]+) *\)/g, (_, r, g, b, a) =>
                `rgba(${r}, ${g}, ${b}, ${Math.min(1, a * 2)})`
              )
            })
          }))

          return true;
        }
        feature.onBlur = () => {
          feature.setStyle();
          return false;
        }

        feature.onClick = () => {
          setPopup(<AZBAPopup data={elem} />);
          return true;
        }
      }

      if (timer.current) {
        clearTimeout(timer.current)
      }

      timer.current = setTimeout(() => {
        setRefresh(val => val + 1)
      }, nextRefresh ? (nextRefresh as Date).getTime() - now.getTime() : 10000);

      activeHighLayer.setSource(activeHight);
      activeLowLayer.setSource(activeLow);
      inactiveHighLayer.setSource(inactiveHight);
      inactiveLowLayer.setSource(inactiveLow);
    });
  }, [activeHighLayer, activeLowLayer, inactiveHighLayer, inactiveLowLayer, refresh, getSIAAZBA, azba.range, setPopup]);

  return <OlLayer key={"active high"} source={groupLayer} opacity={opacity} order={order} active={active} minZoom={minZoom} maxZoom={maxZoom} clipAera={clipAera} />
});

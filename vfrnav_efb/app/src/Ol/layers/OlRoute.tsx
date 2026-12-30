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

import { OlLayerProp } from "./OlLayer";
import VectorSource from "ol/source/Vector";
import { Feature, Map as olMap } from "ol";
import { Geometry, MultiLineString, SimpleGeometry } from "ol/geom";
import VectorLayer from "ol/layer/Vector";
import Draw from "ol/interaction/Draw";
import Modify from "ol/interaction/Modify";
import Snap from "ol/interaction/Snap";
import { doubleClick } from 'ol/events/condition';
import { FeatureLike } from "ol/Feature";
import Style from "ol/style/Style";
import { Coordinate, rotate } from "ol/coordinate";
import { useEffect, useMemo, useRef, useState, memo } from 'react';
import { messageHandler } from "@shared/MessageHandler";
import { useSettings } from "@Settings/SettingsStore";

import greenMarker from '@efb-images/marker-icon-green.svg';
import redMarker from '@efb-images/marker-icon-red.svg';
import blueMarker from '@efb-images/marker-icon-blue.svg';
import { ExportNav, Properties, PropertiesRecord } from "@shared/NavData";
import { usableSpeed } from "@shared/Settings";
import { NavData } from "@pages/Map/MapMenu/Menus/Nav";
import { useEvent } from "react-use-event-hook";
import { MapSettings, useMapSubSettings } from "@pages/Map/MapSettings";
import { GlobalSettings } from "@Settings/Settings";
import { translate, useTranslation } from "@shared/i18n/I18nContext";
import { State } from "ol/render";


const DEGREES_PER_HALF_TURN = 180;
const DEGREES_PER_QUARTER_TURN = 90;
const DEGREES_PER_FULL_TURN = 360;
const NEGATIVE_QUARTER_TURN = -90;
const NEGATIVE_HALF_TURN = -180;
const MARKER_OFFSET_RATIO = 0.25;
const LABEL_OFFSET_RATIO = 1.5;
const LABEL_VERTICAL_PADDING = 5;

type RouteRenderContext = {
   map: olMap,
   mapSettings: GlobalSettings['map'],
   mapRotation: number,
   mapSize: number[],
   context: CanvasRenderingContext2D,
   updateProps: MapSettings['updateNavProps'],
   toCanvas: (_coord: Coordinate) => Coordinate,
   fromCanvas: (_coord: Coordinate) => Coordinate,
   getCoordinateFromPixel: (_coord: Coordinate) => Coordinate
};

const getIntersection = (a: Coordinate, b: Coordinate, c: Coordinate, d: Coordinate): Coordinate | undefined => {
   const ratio = ((a[0] - c[0]) * (c[1] - d[1]) - (a[1] - c[1]) * (c[0] - d[0]))
      / ((a[0] - b[0]) * (c[1] - d[1]) - (a[1] - b[1]) * (c[0] - d[0]));

   if (ratio >= 1 || ratio <= 0) {
      return undefined;
   }

   return [a[0] + ratio * (b[0] - a[0]), a[1] + ratio * (b[1] - a[1])];
};

const clipRouteSegment = (
   coord: Coordinate, nextCoord: Coordinate, mapSize: number[],
   toCanvas: (_coord: Coordinate) => Coordinate, fromCanvas: (_coord: Coordinate) => Coordinate
): [Coordinate, Coordinate] => {
   let result: [Coordinate, Coordinate] = [coord, nextCoord];
   const topLeft = toCanvas([0, 0]);
   const topRight = toCanvas([mapSize[0], 0]);
   const bottomRight = toCanvas([mapSize[0], mapSize[1]]);
   const bottomLeft = toCanvas([0, mapSize[1]]);

   const clipAgainst = (c: Coordinate, d: Coordinate, replacesStart: (_start: Coordinate) => boolean) => {
      const intersection = getIntersection(result[0], result[1], c, d);
      if (!intersection) {
         return;
      }

      result = replacesStart(fromCanvas(result[0])) ? [intersection, result[1]] : [result[0], intersection];
   };

   clipAgainst(topLeft, topRight, start => fromCanvas(start)[1] <= 0);
   clipAgainst(topRight, bottomRight, start => fromCanvas(start)[0] >= mapSize[0]);
   clipAgainst(bottomLeft, bottomRight, start => fromCanvas(start)[1] >= mapSize[1]);
   clipAgainst(topLeft, bottomLeft, start => fromCanvas(start)[0] <= 0);

   return result;
};

type RouteTextRender = RouteRenderContext & {
   angle: number,
   offset: number,
   center: Coordinate,
   distance: number,
   maxSize: number
};

const drawSingleRouteText = (
   context: CanvasRenderingContext2D,
   textString: string,
   background: boolean,
   bottom: boolean,
   textIndex: number,
   render: RouteTextRender
): boolean => {
   const { mapSettings, maxSize, center, angle, offset, distance } = render;
   const textSize = Math.min(maxSize, maxSize * (distance - mapSettings.markerSize * LABEL_OFFSET_RATIO) / context.measureText(textString).width);
   context.font = `900 ${textSize.toFixed(0)}px Inter-bold, sans-serif`;

   if (textSize < mapSettings.text.minSize) {
      return false;
   }

   context.textAlign = "center";
   context.translate(center[0], center[1]);
   context.rotate(angle * Math.PI / DEGREES_PER_HALF_TURN);
   const verticalOffset = bottom
      ? textSize + mapSettings.text.borderSize * 0.25 + textIndex * maxSize
      : -mapSettings.text.borderSize * MARKER_OFFSET_RATIO - LABEL_VERTICAL_PADDING - textIndex * maxSize;
   context.translate(offset, verticalOffset);

   if (background) {
      context.strokeText(textString, 0, 0);
   } else {
      context.fillStyle = `rgba(${mapSettings.text.color.red.toFixed(0)}, ${mapSettings.text.color.green.toFixed(0)}, ${mapSettings.text.color.blue.toFixed(0)}, ${mapSettings.text.color.alpha})`;
      context.fillText(textString, 0, 0);
   }

   return true;
};

const drawSplitRouteText = (
   context: CanvasRenderingContext2D,
   text: string[],
   background: boolean,
   bottom: boolean,
   render: RouteTextRender,
   lineIndex: number
): boolean => {
   console.assert(lineIndex === 0);
   let subIndex = 0;
   let drawn = false;

   for (const subtext of text) {
      if (drawRouteText(context, [subtext], background, bottom, subIndex, render, lineIndex)) {
         ++subIndex;
         drawn = true;
      }
   }

   return drawn;
};

const drawRouteText = (
   context: CanvasRenderingContext2D,
   text: string[],
   background: boolean,
   bottom: boolean,
   textIndex: number,
   render: RouteTextRender,
   lineIndex: number
): boolean => {
   const { mapSettings, distance } = render;

   context.save();
   context.lineJoin = 'round';
   context.strokeStyle = `rgba(${mapSettings.text.borderColor.red.toFixed(0)}, ${mapSettings.text.borderColor.green.toFixed(0)}, ${mapSettings.text.borderColor.blue.toFixed(0)}, ${mapSettings.text.borderColor.alpha})`;
   context.lineWidth = Math.floor(mapSettings.text.borderSize);
   context.font = `900 ${render.maxSize.toFixed(0)}px Inter-bold, sans-serif`;

   const textString = text.join(' ');
   const textWidth = context.measureText(textString).width;
   let drawn = false;

   if (text.length === 1) {
      drawn = drawSingleRouteText(context, textString, background, bottom, textIndex, render);
   } else if (textWidth < (distance - mapSettings.markerSize * LABEL_OFFSET_RATIO)) {
      drawn = drawRouteText(context, [text.join("  ")], background, bottom, 0, render, lineIndex);
   } else {
      drawn = drawSplitRouteText(context, text, background, bottom, render, lineIndex);
   }

   context.restore();
   return drawn;
};

const formatRouteDuration = (days: number, hours: number, minutes: number, seconds: number): string => {
   const hoursString = `${days && hours < 10 ? '0' : ''}${hours}`;
   const minutesString = `${minutes < 10 ? '0' : ''}${minutes}`;
   const secondsString = `${seconds < 10 ? '0' : ''}${seconds}`;
   const hasHours = Boolean(days || hours);
   const hasMinutes = Boolean(hasHours || minutes);
   const dayString = days ? `${days}d ` : '';
   const hoursPart = hasHours ? `${hoursString}:` : '';
   const minutesPart = hasMinutes ? `${minutesString}:` : '';

   return `${dayString}${hoursPart}${minutesPart}${secondsString}`;
};

const getRouteLabelAngle = (TC: number, mapAngle: number) => {
   let angle = (TC - DEGREES_PER_QUARTER_TURN + mapAngle) % DEGREES_PER_FULL_TURN;

   if (angle < NEGATIVE_HALF_TURN) {
      angle += DEGREES_PER_FULL_TURN;
   } else if (angle > DEGREES_PER_HALF_TURN) {
      angle -= DEGREES_PER_FULL_TURN;
   }

   return angle;
};

const getRouteLabelOffset = (angle: number, markerSize: number): number => {
   const offset = markerSize * MARKER_OFFSET_RATIO;
   const isBelowHorizontal = angle < 0 && angle < NEGATIVE_QUARTER_TURN;
   const isNearHorizontal = angle > 0 && angle < DEGREES_PER_QUARTER_TURN;

   return isBelowHorizontal || isNearHorizontal ? -offset : offset;
};

const getRouteLabelPlacement = (TC: number, mapAngle: number, markerSize: number) => {
   let angle = getRouteLabelAngle(TC, mapAngle);
   const offset = getRouteLabelOffset(angle, markerSize);

   if (angle < NEGATIVE_QUARTER_TURN || angle > DEGREES_PER_QUARTER_TURN) {
      angle -= DEGREES_PER_HALF_TURN;
   }

   angle -= mapAngle;

   return { angle, offset };
};

const getRouteLabelGeometry = (
   coord: Coordinate,
   nextCoord: Coordinate,
   render: RouteRenderContext
) => {
   const clipped = clipRouteSegment(coord, nextCoord, render.mapSize, render.toCanvas, render.fromCanvas);
   const vector = [clipped[1][0] - clipped[0][0], clipped[1][1] - clipped[0][1]];
   const center: Coordinate = [(clipped[0][0] + clipped[1][0]) >> 1, (clipped[0][1] + clipped[1][1]) >> 1];
   const distance = Math.hypot(vector[0], vector[1]);

   return { center, distance };
};

const formatRouteDelta = (cDelta: number): string => {
   if (cDelta === 0) {
      return '';
   }

   return `${cDelta > 0 ? ' +' : ' '}${cDelta.toFixed()}`;
};

const formatRouteAltitude = (altitude: number): string =>
   altitude < 10000 ? String(altitude) : "FL" + (altitude / 100).toFixed(0);

const buildRouteLabelTexts = (data: NavData, index: number) => {
   const waypoint = data.waypoints[index];
   const nextWaypoint = data.waypoints[index + 1];
   const from = waypoint + (waypoint.length && !nextWaypoint.length ? " →" : "");
   const to = (nextWaypoint.length ? "→ " : "") + nextWaypoint;

   return { from, to };
};

const drawRouteLabel = (
   data: NavData, index: number, fullCoords: Coordinate[], render: RouteRenderContext
) => {
   const coord = fullCoords[index];
   const nextCoord = fullCoords[index + 1];
   const props = render.updateProps(index < data.properties.length ? data.properties[index] : PropertiesRecord.defaultValues,
      render.getCoordinateFromPixel(coord), render.getCoordinateFromPixel(nextCoord), false);
   const { CH, TC, MH, dist, altitude, dur, remark } = props;
   const { days, hours, minutes, seconds } = dur;
   const mapAngle = render.mapRotation * DEGREES_PER_HALF_TURN / Math.PI;
   const { angle, offset } = getRouteLabelPlacement(TC, mapAngle, render.mapSettings.markerSize);
   const { center, distance } = getRouteLabelGeometry(coord, nextCoord, render);
   const maxSize = render.mapSettings.text.maxSize;
   const textRender: RouteTextRender = { ...render, angle, offset, center, distance, maxSize };
   const ch = Math.round(CH);
   const cDelta = Math.round(MH - CH);
   const { from, to } = buildRouteLabelTexts(data, index);
   const durationText = formatRouteDuration(days, hours, minutes, seconds);

   for (const background of [true, false]) {
      const deltaString = formatRouteDelta(cDelta);
      drawRouteText(render.context, [`${ch.toString() + deltaString}\u00b0 ${Math.round(dist).toString()} nm`, durationText],
         background, false, 0, textRender, index);
      const altitudeText = "↑" + formatRouteAltitude(altitude);
      drawRouteText(render.context, [
         altitudeText,
         ...(from.length ? [from] : []),
         ...(to.length ? [to] : []),
         ...(remark.length ? ["@" + remark] : [])
      ], background, true, 0, textRender, index);
   }
};

const drawRouteLines = (context: CanvasRenderingContext2D, fullCoords: Coordinate[], firstActive: number) => {
   context.lineWidth = 5;
   context.strokeStyle = "rgb(255, 255, 255)";
   context.beginPath();
   context.moveTo(fullCoords[0][0], fullCoords[0][1]);

   for (const [index, coord] of fullCoords.entries()) {
      if (index > 0) {
         context.lineTo(coord[0], coord[1]);
      }
   }

   context.stroke();

   context.lineWidth = 4;
   context.strokeStyle = firstActive ? "rgb(0, 200, 120)" : "rgb(31, 41, 55)";
   context.beginPath();
   context.moveTo(fullCoords[0][0], fullCoords[0][1]);
   for (const [index, coord] of fullCoords.entries()) {
      if (index > 0) {
         context.lineTo(coord[0], coord[1]);

         if (index === firstActive) {
            context.stroke();
            context.strokeStyle = "rgb(31, 41, 55)";
            context.beginPath();
            context.moveTo(coord[0], coord[1]);
         }
      }
   }

   context.stroke();
};

const drawRouteMarkers = (
   context: CanvasRenderingContext2D, fullCoords: Coordinate[], map: olMap, size: number,
   markers: { green: HTMLImageElement | null, red: HTMLImageElement | null, blue: HTMLImageElement | null }
) => {
   for (const [index, coord] of fullCoords.entries()) {
      context.save();
      context.translate(coord[0], coord[1]);
      context.rotate(-map.getView().getRotation());

      if (index === 0) {
         context.drawImage(markers.green!, -size / 2, -size, size, size);
      } else if (index === fullCoords.length - 1) {
         context.drawImage(markers.red!, -size / 2, -size, size, size);
      } else {
         context.drawImage(markers.blue!, -size / 2, -size, size, size);
      }

      context.restore();
   }
};

const findChangedCoordinateIndex = (oldCoords: number[][], newCoords: number[][]): number => {
   for (const [i, coord] of oldCoords.entries()) {
      if (i >= newCoords.length || coord[0] !== newCoords[i][0] || coord[1] !== newCoords[i][1]) {
         return i;
      }
   }

   return newCoords.length > oldCoords.length ? oldCoords.length : -1;
};

type CoordinateUpdater = (_props: Properties, _prevCoords: Coordinate, _coords: Coordinate) => Properties;

const applyFeatureChange = (
   data: NavData, newCoords: number[][],
   updateProps: CoordinateUpdater
): boolean => {
   const oldCoords = data.coords;
   console.assert(Math.abs(oldCoords.length - newCoords.length) <= 1);

   const index = findChangedCoordinateIndex(oldCoords, newCoords);
   if (index === -1) {
      return false;
   }

   console.assert(index >= 0);
   console.assert(index <= oldCoords.length);

   data.coords = newCoords.map(coords => [...coords]);
   data.properties = data.properties.map(props => ({ ...props }));
   data.waypoints = [...data.waypoints];

   console.assert(data.properties.length === data.waypoints.length - 1);

   if (oldCoords.length !== newCoords.length) {
      if (oldCoords.length < newCoords.length) {
         const prevIndex = Math.max(index - 1, 0);
         const prevProps = data.properties[prevIndex];

         data.properties.splice(prevIndex, 0, { ...prevProps, wind: { ...prevProps.wind }, vor: { ...prevProps.vor } });
         data.waypoints.splice(index, 0, "");

         data.properties[index].active = index + 1 === data.properties.length
            ? true
            : data.properties[index + 1].active;
      } else {
         data.properties.splice(Math.max(index - 1, 0), 1);
         data.waypoints.splice(index, 1);
      }
   }

   if (index < data.properties.length) {
      console.assert(index < newCoords.length - 1);
      data.properties[index] = updateProps(data.properties[index], newCoords[index], newCoords[index + 1]);
   }

   if ((index > 0) && (index < newCoords.length)) {
      data.properties[index - 1] = updateProps(data.properties[index - 1], newCoords[index - 1], newCoords[index]);
   }

   return true;
};

const applyFeatureSnapshots = (
   oldData: NavData[],
   snapshots: { id: number | string | undefined, newCoords: number[][] }[],
   updateProps: CoordinateUpdater
): NavData[] => {
   const newNavData = oldData.map(data => ({ ...data }));
   let hasChanges = false;

   for (const feature of snapshots) {
      const data = newNavData.find(elem => elem.id === feature.id)!;
      if (applyFeatureChange(data, feature.newCoords, updateProps)) {
         hasChanges = true;
      }
   }

   return hasChanges ? newNavData : oldData;
};

const setupRouteLayer = (
   map: olMap, source: VectorSource<Feature<Geometry>>,
   modifyFeatures: (_features: Feature<MultiLineString>[]) => void,
   setLayer: (_layer: VectorLayer) => void,
   setModify: (_modify: Modify) => void,
   setSnap: (_snap: Snap) => void
) => {
   const routeLayer = new VectorLayer({ source });
   routeLayer.setRenderOrder((a, b) => (a.get('order') ?? 0) - (b.get('order') ?? 0));
   map.addLayer(routeLayer);
   setLayer(routeLayer);

   const modifyInteraction = new Modify({ source, deleteCondition: doubleClick });
   modifyInteraction.on('modifystart', e => {
      for (const feature of e.features.getArray() as Feature<MultiLineString>[]) {
         const listener = () => {
            modifyFeatures([feature]);
            feature.un('change', listener);
         };
         feature.on('change', listener);
      }
   });

   modifyInteraction.on('modifyend', e => {
      modifyFeatures(e.features.getArray() as Feature<MultiLineString>[]);
   });

   map.addInteraction(modifyInteraction);
   setModify(modifyInteraction);
   const snapInteraction = new Snap({ source });
   map.addInteraction(snapInteraction);
   setSnap(snapInteraction);

   return () => {
      map.removeInteraction(modifyInteraction);
      map.removeInteraction(snapInteraction);
      map.removeLayer(routeLayer);
   };
};

const createRouteFeature = (data: NavData, source: VectorSource<Feature<Geometry>>) => {
   const newFeature = new Feature<MultiLineString>(new MultiLineString([data.coords]));
   newFeature.setId(data.id);
   newFeature.set('order', data.order);

   if (data.active) {
      source.addFeature(newFeature);
   }

   return newFeature;
};

const setPendingRef = (pending: { current: boolean }, value: boolean) => {
   pending.current = value;
};

const syncRouteFeatures = (
   navData: NavData[], features: Map<number, Feature<MultiLineString>>,
   source: VectorSource<Feature<Geometry>>,
   setLastNavData: (_data: NavData[]) => void,
   setFeatures: (_features: Map<number, Feature<MultiLineString>>) => void,
   pending: { current: boolean }
) => {
   const newData = navData.filter(data => !features.has(data.id));
   const oldData = navData.filter(data => features.has(data.id));

   setPendingRef(pending, true);

   for (const [id, feature] of features.entries()) {
      if (!navData.some(data => data.id === id)) {
         source.removeFeature(feature);
      }
   }

   const newFeatures = new Map<number, Feature<MultiLineString>>();
   for (const data of newData) {
      newFeatures.set(data.id, createRouteFeature(data, source));
   }

   for (const data of oldData) {
      const feature = source.getFeatureById(data.id) as Feature<MultiLineString> | undefined;
      if (!feature) {
         newFeatures.set(data.id, createRouteFeature(data, source));
      } else {
         feature.set('order', data.order);
         if (!data.active) {
            source.removeFeature(feature);
         }

         newFeatures.set(data.id, feature);
      }
   }

   setLastNavData([...navData.map(data => ({ ...data }))]);
   setFeatures(newFeatures);
   console.assert(navData.length === newFeatures.size, 'Mismatch between navData and newFeatures');
   setPendingRef(pending, false);
};

const useMap = () => {
   const defaultSpeed = useSettings(settings => settings.defaultSpeed);
   // A cleared speed is stored as such so the field can stay empty: the route is flown at the
   // default, since 0 kn would leave every leg without a true airspeed.
   const cruiseSpeed = usableSpeed(defaultSpeed);
   const [map, navData, setNavData, counterRef, updateNavProps] = useMapSubSettings(settings => ([
      settings.map,
      settings.navData,
      settings.setNavData,
      settings.counterRef,
      settings.updateNavProps
   ]));
   const [modify, setModify] = useState<Modify>();
   const [snap, setSnap] = useState<Snap>();
   const [layer, setLayer] = useState<VectorLayer>();

   const [features, setFeatures] = useState<Map<number, Feature<MultiLineString>>>(new Map())
   const [lastNavData, setLastNavData] = useState<NavData[]>([]);
   const pending = useRef<boolean>(false);

   const addFeature = useEvent((feature: Feature<MultiLineString>) => {
      if (pending.current) {
         return;
      }

      const newData: NavData[] = [];

      const coords = feature.getGeometry()!.getCoordinates()[0].map(coord => ([...coord]));
      const date = new Date();
      counterRef.current += 1;
      const id = counterRef.current;
      feature.setId(id);
      feature.set('order', newData.length);

      const props = coords.filter((_, index) => index).map((value, index) => {
         const defaultProps = { ...PropertiesRecord.defaultValues, ias: cruiseSpeed, ata: -1 };
         return updateNavProps(defaultProps, coords[index], value)
      });

      newData.push({
         id,
         coords,
         order: newData.length,
         active: true,
         name: translate('layers.route.newNav', { id }),
         shortName: `${id}`,
         layer: layer!,
         waypoints: coords.map(() => ""),
         loadedFuel: 300,
         departureTime: date.getHours() * 60 + date.getMinutes(),
         taxiTime: 15,
         taxiConso: 30,
         link: 'None',
         properties: props
      })

      setNavData(items => ([...items, ...newData.map((value, index) => ({
         ...value,
         order: items.length + index
      }))]));
      setFeatures(items => new Map(items).set(feature.getId() as number, feature));
   });


   const removeFeature = useEvent((feature: Feature<MultiLineString>) => {
      if (pending.current) {
         return;
      }

      const id = feature.getId() as number;

      setNavData(old => old.toSpliced(old.findIndex(item => item.id === id), 1));
      setFeatures(items => {
         const newFeatures = new Map(items);
         newFeatures.delete(feature.getId() as number);
         return newFeatures;
      });
   });

   const modifyFeatures = useEvent((changedFeatures: Feature<MultiLineString>[]) => {
      if (pending.current) {
         return;
      }

      // Snapshot the mutable OL geometries synchronously BEFORE setNavData!
      const snapshots = changedFeatures.map(feature => ({
         id: feature.getId(),
         newCoords: (feature.getGeometry() as MultiLineString).getCoordinates()[0].map(c => [...c])
      }));

      setNavData(oldData => applyFeatureSnapshots(oldData, snapshots, (props, prevCoords, coords) => updateNavProps(props, prevCoords, coords)));
   });

   const source = useMemo(() => {
      const result = new VectorSource<Feature<Geometry>>({
         features: []
      });
      result.on('addfeature', e => addFeature(e.feature as Feature<MultiLineString>));
      result.on('removefeature', e => removeFeature(e.feature as Feature<MultiLineString>));

      return result
   }, [addFeature, removeFeature]);

   useEffect(() => setupRouteLayer(map, source, modifyFeatures, setLayer, setModify, setSnap),
      [source, map, modifyFeatures]);

   if ((navData.length !== lastNavData.length)
      || navData.some((data, index) =>
         (data.id !== lastNavData[index]?.id)
         || (data.order !== lastNavData[index]?.order)
         || (data.active !== lastNavData[index]?.active))) {

      // The OpenLayers feature updates must run synchronously in this pass, and they
      // re-enter through the listeners installed above: the flag suppresses that.
      // eslint-disable-next-line react-hooks/refs
      syncRouteFeatures(navData, features, source, setLastNavData, setFeatures, pending);
   }


   return {
      source,
      modify,
      snap,
      layer,
   };
};

const useDraw = (source?: VectorSource<Feature>) => {
   const { map, setAddNav, triggerFlash } = useMapSubSettings(settings => ({
      map: settings.map,
      setAddNav: settings.setAddNav,
      triggerFlash: settings.triggerFlash
   }));
   const [draw, setDraw] = useState<Draw>();

   const updateDraw = useEvent((nextDraw: Draw | undefined) => {
      setDraw(oldDraw => {
         if (oldDraw) {
            map.removeInteraction(oldDraw);
         }

         if (nextDraw) {
            map.addInteraction(nextDraw);
         }

         return nextDraw;
      });
   });

   useEffect(() => {
      setAddNav(() => () => {
         const createdDraw = new Draw({
            type: 'MultiLineString',
            source
         });
         updateDraw(createdDraw);
         triggerFlash();

         createdDraw.on('drawend', () => {
            updateDraw(undefined);
         });
      });
   }, [setAddNav, triggerFlash, updateDraw, source]);

   useEffect(() => () => {
      updateDraw(undefined);
   }, [updateDraw]);

   return { draw };
}

export const OlRouteLayer = memo(function OlRouteLayerComponent({
   order,
   zIndex
}: {
   zIndex: number
} & OlLayerProp) {
   const { t } = useTranslation();
   const [setNavData, map, setCancel, navData, updateNavProps, setFuelCurve, updateFuelPreset,
      setFuelUnit, setDeviationCurve, updateDeviationPreset, importNavRef, counterRef] = useMapSubSettings(settings => ([
         settings.setNavData,
         settings.map,
         settings.setCancel,
         settings.navData,
         settings.updateNavProps,
         settings.setFuelCurve,
         settings.updateFuelPreset,
         settings.setFuelUnit,
         settings.setDeviationCurve,
         settings.updateDeviationPreset,
         settings.importNavRef,
         settings.counterRef
      ]));
   const mapSettings = useSettings(settings => settings.map);

   const { source, layer } = useMap();
   const { draw } = useDraw(source);

   const greenMarkerImg = useRef<HTMLImageElement | null>(null);
   const redMarkerImg = useRef<HTMLImageElement | null>(null);
   const blueMarkerImg = useRef<HTMLImageElement | null>(null);

   const navRenderer = useEvent((coords: Coordinate[][], state: State, geom: MultiLineString) => {
      const context = state.context;
      const data = navData.find(item => item.id === state.feature.getId());
      if (!data) {
         return;
      }

      const geometry = state.geometry.clone() as SimpleGeometry;
      geometry.setCoordinates(coords);
      if (geometry.getType() !== 'MultiLineString') {
         return;
      }

      context.save();
      context.scale(state.pixelRatio, state.pixelRatio);

      const mapRotation = state.rotation;
      const mapSize = map.getSize()!;
      const mapCenter = [mapSize[0] * 0.5, mapSize[1] * 0.5];
      const mapCenter2 = ((coord: Coordinate) => {
         const mrCos = Math.abs(Math.cos(mapRotation));
         const mrSin = Math.abs(Math.sin(mapRotation));
         return [coord[0] * mrCos + coord[1] * mrSin, coord[0] * mrSin + coord[1] * mrCos];
      })(mapCenter);
      const toCanvas = (coord: Coordinate) =>
         rotate([coord[0] - mapCenter[0], coord[1] - mapCenter[1]], -mapRotation)
            .map((elem, index) => mapCenter2[index] + elem);
      const fromCanvas = (coord: Coordinate) =>
         rotate([coord[0] - mapCenter2[0], coord[1] - mapCenter2[1]], mapRotation)
            .map((elem, index) => mapCenter[index] + elem);
      const getCoordinateFromPixel = (coord: Coordinate) => map.getCoordinateFromPixel(fromCanvas(coord));
      const getPixelFromCoordinate = (coord: Coordinate) => toCanvas(map.getPixelFromCoordinate(coord));
      const fullCoords = geom.getCoordinates()[0].map(coord => getPixelFromCoordinate(coord));

      const renderContext: RouteRenderContext = {
         updateProps: (props, prevCoords, nextCoords) => updateNavProps(props, prevCoords, nextCoords, undefined),
         map,
         mapSettings,
         mapRotation,
         mapSize,
         context,
         toCanvas,
         fromCanvas,
         getCoordinateFromPixel
      };
      for (let index = 0; index < Math.min(fullCoords.length, data.waypoints.length) - 1; index++) {
         drawRouteLabel(data, index, fullCoords, renderContext);
      }

      drawRouteLines(context, fullCoords, data.properties.findIndex(value => value.active));
      drawRouteMarkers(context, fullCoords, map, mapSettings.markerSize, {
         green: greenMarkerImg.current,
         red: redMarkerImg.current,
         blue: blueMarkerImg.current
      });
      context.restore();
   });

   const onExportNav = useEvent((data: {
      id: number,
      name: string;
      shortName: string;
      order: number;
      active?: boolean,
      coords: number[][];
      properties: Properties[];
      waypoints: string[];
      loadedFuel: number;
      departureTime: number;
      taxiTime: number;
      taxiConso: number;
      link: string
   }[]) => {
      const idMap = new Map<number, number>();

      const newNavData = data
         .toSorted((left, right) => left.order - right.order)
         .map((entry): NavData => {
            counterRef.current += 1;
            const id = counterRef.current;

            const result: NavData = {
               id,
               order: entry.order,
               active: entry.active ?? true,
               name: entry.name,
               shortName: entry.shortName,
               coords: entry.coords.map(coords => ([...coords])),
               layer: layer!,
               departureTime: entry.departureTime,
               taxiTime: entry.taxiTime,
               taxiConso: entry.taxiConso,
               link: entry.link,
               loadedFuel: entry.loadedFuel,
               waypoints: entry.waypoints,
               properties: entry.properties,
            }

            idMap.set(entry.id, result.id);
            return result;
         })
         .map(elem => elem.link === 'None' ? elem : {
            ...elem,
            link: idMap.get(+elem.link)!.toString()
         })

      setNavData(newNavData);
   })

   useEffect(() => {
      importNavRef.current = onExportNav
   }, [importNavRef, onExportNav])

   useEffect(() => {
      layer?.setZIndex(zIndex);
   }, [zIndex, layer]);

   // The labels of a leg are painted by the layer renderer, which reads the legs through a
   // stable handler. OpenLayers only repaints a layer when its geometry or a feature changes,
   // so a leg recalculated without moving (a cruise speed change, for instance) would keep the
   // previous headings, distances and times on the map until the next hover forced a repaint.
   useEffect(() => {
      layer?.changed();
   }, [navData, layer]);

   useEffect(() => {
      layer?.setStyle((feature: FeatureLike) => {
         const geom = feature.getGeometry();

         if (geom?.getType() === 'MultiLineString') {
            return [new Style({
               renderer: (coords, state) => navRenderer(coords as Coordinate[][], state, geom as MultiLineString)
            })]
         }

         return [];
      });
   }, [navRenderer, layer]);

   useEffect(() => {
      setCancel(() => () => {
         if (draw) {
            map.removeInteraction(draw);
         }
      });
   }, [map, setCancel, draw]);


   useEffect(() => {
      if (order === undefined) {
         return;
      }
      layer?.setZIndex(order);
   }, [order, layer]);

   useEffect(() => {
      if (__MSFS_EMBEDED__) {
         const callback = (message: ExportNav) => {
            onExportNav(message.data)
            setFuelUnit(message.fuelUnit)

            if (message.fuelCurve.length) {
               console.assert(message.fuelPreset === 'custom')
               setFuelCurve(message.fuelCurve.map(elem => [elem.thrust, elem.curves.map(value => [value.alt, value.values])]))
               updateFuelPreset('custom')
            } else {
               console.assert(message.fuelPreset !== 'custom')
               updateFuelPreset(message.fuelPreset)
            }

            if (message.deviationCurve.length) {
               console.assert(message.deviationPreset === 'custom')
               setDeviationCurve(message.deviationCurve)
               updateDeviationPreset('custom')
            } else {
               console.assert(message.deviationPreset !== 'custom')
               updateDeviationPreset(message.deviationPreset)
            }
         }
         messageHandler.subscribe("__EXPORT_NAV__", callback)
         return () => messageHandler.unsubscribe("__EXPORT_NAV__", callback);
      }

      return undefined;
   }, [onExportNav, setDeviationCurve, setFuelCurve, setFuelUnit, updateDeviationPreset, updateFuelPreset])

   return <div className="hidden">
      <img ref={greenMarkerImg} src={greenMarker} alt={t('layers.route.startMarker')} />
      <img ref={redMarkerImg} src={redMarker} alt={t('layers.route.destinationMarker')} />
      <img ref={blueMarkerImg} src={blueMarker} alt={t('layers.route.intermediateMarker')} />
   </div>;
});
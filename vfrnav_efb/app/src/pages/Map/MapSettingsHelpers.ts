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

import { Map as olMap, MapBrowserEvent, getUid, MapEvent } from 'ol';
import BaseLayer from "ol/layer/Base";
import VectorLayer from "ol/layer/Vector";
import Layer from "ol/layer/Layer";
import LayerGroup from "ol/layer/Group";
import { Coordinate } from "ol/coordinate";
import Feature, { FeatureLike } from "ol/Feature";
import { LineString, SimpleGeometry } from "ol/geom";
import VectorSource from "ol/source/Vector";
import { Cluster } from "ol/source";
import { Deviation, getFuelConsumption, FuelPoint, Properties } from '@shared/NavData';
import { DeviationCurve } from '@shared/Settings';
import { getLength } from 'ol/sphere';
import { Interactive } from './MapSettingsTypes';

const containsCoordinate = (feature: FeatureLike, coords: Coordinate): boolean => {
  const geometry = feature instanceof Feature ? feature.getGeometry() : undefined;
  return geometry instanceof SimpleGeometry && geometry.containsXY(coords[0], coords[1]);
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const getFeaturesAtPixel = (map: olMap, layer: Layer, coords: Coordinate, event: MapBrowserEvent<any>): FeatureLike[] => {
  if (!layer.isVisible?.()) {
    return [];
  }

  if (layer instanceof LayerGroup) {
    let result: FeatureLike[] = [];

    for (const child of layer.getLayers().getArray()) {
      result = [...result, ...getFeaturesAtPixel(map, child as Layer, coords, event)];
    }

    return result;
  } else if (layer instanceof VectorLayer) {
    const source = layer.getSource();
    if (source instanceof VectorSource || source instanceof Cluster) {
      return source.getFeatures().filter(feature => containsCoordinate(feature, coords));
    }
  }

  return [];
}

/**
 * @brief Value to compute with, falling back when the one at hand cannot be.
 *
 * A route leg carries the altitude, the temperature, the wind and the true airspeed it is
 * flown at. A missing or corrupted one of them would otherwise turn every value derived from
 * it into `NaN`, and a single bad field would leave the whole leg blank: the fallback keeps the
 * leg usable and limits the damage to the field that was lost.
 *
 * @param value Value read from the leg.
 * @param fallback Value to use when it is not a finite number.
 *
 * @returns A usable number.
 */
const finite = (value: number, fallback: number) =>
  Number.isFinite(value) ? value : fallback;

const SECONDS_PER_HOUR = 3600;
const DEGREES_PER_CIRCLE = 360;
const DEGREES_PER_HALF_CIRCLE = 180;
const DEGREES_PER_QUARTER_CIRCLE = 90;
const METERS_TO_NAUTICAL_MILES = 0.0005399568;
const ISA_SEA_LEVEL_TEMP_KELVIN = 273.15;
const ISA_TEMP_LAPSE_ALTITUDE = 4.635453591185e-5;
const ISA_TEMP_RATIO = 0.945085118;
const DEFAULT_OAT = 15;
export const SECONDS_PER_DAY = 86400;
export const FUEL_SETTINGS_DEFAULT_OAT = 20;
export const FUEL_PRESET_MAX_ALTITUDE = 25000;
export const FUEL_PRESET_MIN_ALTITUDE = 0;
export const MILLISECONDS_PER_MINUTE = 60;

const updateFuel = (fuelCurve: [number, FuelPoint[]][], props: Properties): Properties => {
  const fuelConsumption = getFuelConsumption({ fuelCurve, oat: props.oat, altitude: props.altitude })

  return {
    ...props, vor: { ...props.vor }, wind: { ...props.wind },
    dur: { ...props.dur },
    conso: finite(fuelConsumption, 0) / SECONDS_PER_HOUR * finite(props.dur.full, 0),
  }
}

/** @brief Preset names that are not saved charts: the unsaved one, and a flat compass. */
export const CUSTOM_PRESET = 'custom';
export const NONE_PRESET = 'none';

/** @brief Chart of a compass without deviation, which is the one `none` selects. */
export const flatDeviationCurve = (): DeviationCurve => [[0, 0], [DEGREES_PER_CIRCLE, 0]];

/**
 * @brief Deviation a chart gives at one heading.
 *
 * A saved chart only covers the headings it was measured on, so a heading below or above it
 * takes the nearest end of the curve: that is what makes a chart that does not span the whole
 * compass usable instead of leaving the leg without a deviation. A chart holding fewer than two
 * points cannot be interpolated and yields its only value, or none at all.
 *
 * @param curve Deviation chart, sorted by heading.
 * @param value Heading to look up, in degrees.
 *
 * @returns The deviation to apply, in degrees.
 */
const deviationAt = (curve: Deviation[], value: number): number => {
  const index = curve.findIndex(elem => elem[0] > value);

  if (curve.length < 2) {
    return curve.length ? curve[0][1] : 0;
  }

  if (index === -1) {
    // Above the last heading of the chart.
    return curve.at(-1)![1];
  }

  if (index === 0) {
    // Below the first heading of the chart.
    return curve[0][1];
  }

  const [min, max] = [curve[index - 1], curve[index]];

  return min[1] + (max[1] - min[1]) * (value - min[0]) / (max[0] - min[0]);
};

export const updateNavProps = (deviationCurve: Deviation[], props: Properties, prevCoords: Coordinate, coords: Coordinate, fuelCurve?: [number, FuelPoint[]][]): Properties => {
  const { wind, magVar } = props;
  const windVel = finite(wind.speed, 0);
  const windDir = finite(wind.direction, 0) > DEGREES_PER_HALF_CIRCLE ? finite(wind.direction, 0) - DEGREES_PER_HALF_CIRCLE : finite(wind.direction, 0) + DEGREES_PER_HALF_CIRCLE;

  const vector = [coords[0] - prevCoords[0], coords[1] - prevCoords[1]];
  const angle = Math.atan2(vector[1], vector[0]) * DEGREES_PER_HALF_CIRCLE / Math.PI;
  let TC = DEGREES_PER_QUARTER_CIRCLE - angle;

  if (TC < 0) {
    TC += DEGREES_PER_CIRCLE;
  }

  const dist = getLength(new LineString([prevCoords, coords])) * METERS_TO_NAUTICAL_MILES;

  const tas = finite(props.ias, 0) * Math.sqrt(ISA_TEMP_RATIO + finite(props.altitude, 0) * ISA_TEMP_LAPSE_ALTITUDE + finite(props.oat, DEFAULT_OAT) / ISA_SEA_LEVEL_TEMP_KELVIN)

  // Without an airspeed there is no wind correction angle to speak of: dividing by it would
  // turn every heading of the leg into `NaN`.
  const WCA = (tas > 0)
    ? Math.asin(Math.max(-1, Math.min(1, windVel * Math.sin((TC - windDir) * (Math.PI / DEGREES_PER_HALF_CIRCLE)) / tas))) * (DEGREES_PER_HALF_CIRCLE / Math.PI)
    : 0;
  const MH = (TC + finite(magVar, 0)) % DEGREES_PER_CIRCLE;
  const [CH, dev] = (() => {
    const heading = (() => {
      const normalized = (MH + WCA) % DEGREES_PER_CIRCLE
      if (normalized < 0) {
        return normalized + DEGREES_PER_CIRCLE;
      }

      return normalized;
    })();
    const deviation = deviationAt(deviationCurve, heading);

    return [(heading + deviation) % DEGREES_PER_CIRCLE, deviation];
  })()

  const GS = tas * Math.cos(WCA * (Math.PI / DEGREES_PER_HALF_CIRCLE)) + windVel * Math.cos((TC - windDir) * (Math.PI / DEGREES_PER_HALF_CIRCLE));

  // A leg flown at no ground speed has no duration: reporting `Infinity` would reach the
  // table and the map labels as a value nobody can use.
  const dur = (GS > 0) ? dist * SECONDS_PER_HOUR / GS : 0;

  const fdays = dur / SECONDS_PER_DAY;
  const days = Math.floor(fdays);
  const fhours = (fdays - days) * 24;
  const hours = Math.floor(fhours);
  const fminutes = (fhours - hours) * 60;
  const minutes = Math.floor(fminutes);
  const fseconds = (fminutes - minutes) * 60;
  const seconds = Math.floor(fseconds);

  const result = {
    ...props, TC, CH, dev, MH, dur: {
      days,
      hours,
      minutes,
      seconds,
      full: dur
    }, tas, GS, dist
  };
  return fuelCurve ? updateFuel(fuelCurve, result) : result
}

type MapEventType = MapBrowserEvent<KeyboardEvent | WheelEvent | PointerEvent>;

const focusElement = (
  mapInstance: olMap, event: MapEventType, iElem: Interactive,
  features: FeatureLike[], focused: { feature: Interactive | null, args: FeatureLike[] }
) => {
  if (!iElem.onHover) {
    return false;
  }

  mapInstance.getTargetElement().style.cursor = 'pointer';
  if (focused.feature === iElem) {
    return true;
  }

  if (!iElem.onHover(event, features)) {
    return false;
  }

  focused.feature?.onBlur?.(event, focused.args);
  focused.feature = iElem;
  focused.args = features;
  return true;
};

export const handleMapPointerMove = (
  mapInstance: olMap, event: MapBrowserEvent<KeyboardEvent | WheelEvent | PointerEvent>,
  focused: { feature: Interactive | null, args: FeatureLike[] }
) => {
  const coords = event.coordinate;
  mapInstance.getTargetElement().style.cursor = '';

  const handled = mapInstance.getAllLayers()
    .toSorted((left, right) => (right.getZIndex() ?? 0) - (left.getZIndex() ?? 0))
    .some(layer => {
      const iLayer = (layer as unknown as Interactive);
      const features = getFeaturesAtPixel(mapInstance, layer, coords, event);

      if (!features.length) {
        return false;
      }

      if (iLayer.onHover || iLayer.onClick || iLayer.onBlur) {
        return focusElement(mapInstance, event, iLayer, features, focused);
      }

      return features
        .toSorted((left, right) => +getUid(right) - +getUid(left))
        .some(feature => focusElement(mapInstance, event, feature as unknown as Interactive, features, focused));
    });

  if (!handled) {
    focused.feature?.onBlur?.(event, focused.args);
    focused.feature = null;
    focused.args = [];
  }
};

export const handleMapClick = (
  mapInstance: olMap, event: MapBrowserEvent<KeyboardEvent | WheelEvent | PointerEvent>
) => {
  const coords = event.coordinate;
  mapInstance.getAllLayers()
    .toSorted((left, right) => (right.getZIndex() ?? 0) - (left.getZIndex() ?? 0))
    .find(layer => {
      const iLayer = (layer as unknown as Interactive);
      const features = getFeaturesAtPixel(mapInstance, layer, coords, event);

      if (!features.length) {
        return false;
      }

      if (iLayer.onClick) {
        return iLayer.onClick(event, features);
      }

      return features
        .toSorted((left, right) => +getUid(right) - +getUid(left))
        .some(feature => (feature as unknown as Interactive).onClick?.(event, features) ?? false);
    });
};

const getDraggableLayer = (layer: BaseLayer): { layer: VectorLayer; source: VectorSource | Cluster } | undefined => {
  if (!(layer instanceof VectorLayer) || !layer.isVisible()) {
    return undefined;
  }

  const source = layer.getSource();
  if (!(source instanceof VectorSource || source instanceof Cluster)) {
    return undefined;
  }

  return { layer, source };
};

export const handleMapDrag = (mapInstance: olMap, event: MapEventType | MapEvent) => {
  for (const layer of mapInstance.getAllLayers()) {
    const draggable = getDraggableLayer(layer);
    if (draggable) {
      const { layer: vectorLayer, source } = draggable;
      const features = source.getFeatures();
      (vectorLayer as unknown as Interactive).onDrag?.(event, features);

      for (const feature of features) {
        (feature as unknown as Interactive).onDrag?.(event, features);
      }
    }
  }
};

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

import { Collection, Map as olMap, MapBrowserEvent, getUid, MapEvent } from 'ol';
import { Dispatch, JSXElementConstructor, PropsWithChildren, ReactElement, RefObject, SetStateAction, useEffect, useMemo, useRef, useState, useLayoutEffect } from 'react';
import { NavData } from './MapMenu/Menus/Nav';
import BaseLayer from "ol/layer/Base";
import { defaults } from "ol/interaction/defaults";
import VectorLayer from "ol/layer/Vector";
import Layer from "ol/layer/Layer";
import LayerGroup from "ol/layer/Group";
import { Coordinate } from "ol/coordinate";
import Feature, { FeatureLike } from "ol/Feature";
import { LineString, SimpleGeometry } from "ol/geom";
import VectorSource from "ol/source/Vector";
import { Cluster } from "ol/source";
import { PlanePosContent, PlaneRecord, PlaneRecords } from '@shared/PlanPos';
import { useSettings } from '@Settings/SettingsStore';
import { Deviation, ExportNavRecord, FuelUnit, getFuelConsumption, FuelPoint, Properties } from '@shared/NavData';
import type { SharedSettings } from '@shared/Settings';
import { DeviationCurve, DeviationPreset, FuelCurve, FuelPreset, usableSpeed } from '@shared/Settings';
import { getLength } from 'ol/sphere';
import { PresetPopup } from '@pages/NavLog/Settings/Fuel/PresetPopup';
import { useEvent } from 'react-use-event-hook';
import { createStore, StoreApi, useStore } from 'zustand';
import { useShallow } from 'zustand/shallow';
import { translate } from '@shared/i18n/I18nContext';
import { messageHandler } from '@shared/MessageHandler';

const DEFAULT_PROFILE_RULE_1 = 1000;
const DEFAULT_PROFILE_RULE_2 = 1500;

export type Interactive = {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  onClick?: (_pixel: MapBrowserEvent<any>, _features: FeatureLike[]) => boolean
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  onHover?: (_pixel: MapBrowserEvent<any>, _features: FeatureLike[]) => boolean
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  onBlur?: (_pixel: MapBrowserEvent<any>, _features: FeatureLike[]) => boolean
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  onMoveEnd?: (_pixel: MapBrowserEvent<any>, _features: FeatureLike[]) => boolean
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  onDrag?: (_pixel: MapBrowserEvent<any> | MapEvent, _features: FeatureLike[]) => boolean
}

export interface FollowMode {
  position: boolean,
  heading: boolean,
  pending: boolean
};

export interface MapSettings {
  map: olMap,
  navData: NavData[],
  records: PlaneRecord[],

  setProfileScale: (_value: number) => void,
  profileScale: number,
  setProfileOffset: (_value: number) => void,
  profileOffset: number,

  setRecordsCenter: (_value: { x: number, y: number }) => void,
  recordsCenter: { x: number, y: number },
  profileRange: { min: number, max: number },
  setProfileRange: (_value: { min: number, max: number }) => void,
  setProfileRule1: (_value: number) => void,
  profileRule1: number,
  setProfileRule2: (_value: number) => void,
  profileRule2: number,
  setProfileSlope1: (_value: number) => void,
  profileSlope1: number,
  setProfileSlope2: (_value: number) => void,
  profileSlope2: number,
  setProfileSlopeOffset1: (_value: number) => void,
  profileSlopeOffset1: number,
  setProfileSlopeOffset2: (_value: number) => void,
  profileSlopeOffset2: number,
  resetProfileOffset: () => void,

  followMode: FollowMode,
  setFollowMode: Dispatch<SetStateAction<FollowMode>>,

  currentRecord: PlanePosContent[][],
  setCurrentRecord: Dispatch<SetStateAction<PlanePosContent[][]>>,

  withTouchdown: boolean,
  enableTouchdown: (_value: boolean) => void,
  withGround: boolean,
  enableGround: (_value: boolean) => void,
  counterRef: RefObject<number>
  flash: boolean,
  flashKey: number,
  setNavData: Dispatch<SetStateAction<NavData[]>>,
  setFlash: Dispatch<SetStateAction<boolean>>,
  registerMouseEnd: (_callback: (_coords: Coordinate) => void) => void
  unregisterMouseEnd: (_callback: (_coords: Coordinate) => void) => void
  addNav?: () => void,
  cancel?: () => void,
  setAddNav: Dispatch<SetStateAction<(() => void) | undefined>>,
  setCancel: Dispatch<SetStateAction<(() => void) | undefined>>,
  triggerFlash: (_value?: boolean) => void,
  removeNav: (_id: number) => void,
  activeNav: (_id: number, _active: boolean) => void,
  editNav: (_id: number, _newName: string) => void,
  setLoadedFuel: (_id: number, _value: number) => void,
  setDepartureTime: (_id: number, _value: number) => void,
  setTaxiTime: (_id: number, _value: number) => void,
  setTaxiConso: (_id: number, _value: number) => void,
  setLink: (_id: number, _value: string) => void,
  editNavProperties: (_id: number, _properties: ((Properties[]) | ((_props: Properties[]) => (Properties[])))) => void,
  updateWaypoints: (_id: number, _names: string[]) => void,
  removeRecord: (_id: number) => void,
  activeRecord: (_id: number, _active: boolean) => void,
  editRecord: (_id: number, _newName: string) => void,
  reorderNav: (_orders: number[]) => void,

  updateNavProps: (_props: Properties, _prevCoords: Coordinate, _coords: Coordinate, _withFuel?: boolean) => Properties

  fuelUnit: FuelUnit,
  setFuelUnit: Dispatch<SetStateAction<FuelUnit>>,

  savedFuelCurves: FuelPreset[]
  setSavedFuelCurves: Dispatch<SetStateAction<FuelPreset[]>>,
  fuelSettingsOat: number,
  setFuelSettingsOat: Dispatch<SetStateAction<number>>,

  fuelCurve: FuelCurve
  setFuelCurve: Dispatch<SetStateAction<FuelCurve>>,
  updateFuelPreset: (_name: string) => void,
  fuelPreset: string,

  savedDeviationCurves: DeviationPreset[]
  setSavedDeviationCurves: Dispatch<SetStateAction<DeviationPreset[]>>,

  deviationCurve: DeviationCurve
  setDeviationCurve: Dispatch<SetStateAction<DeviationCurve>>,
  updateDeviationPreset: (_name: string) => void,
  deviationPreset: string,

  importNavRef: RefObject<((_data: {
    id: number,
    name: string;
    shortName: string;
    active?: boolean
    order: number;
    coords: number[][];
    properties: Properties[];
    waypoints: string[];
    loadedFuel: number;
    departureTime: number;
    taxiTime: number;
    taxiConso: number;
    link: string;
  }[]) => void) | undefined>

  importNav: (_data: {
    id: number,
    name: string
    shortName: string
    active?: boolean
    order: number
    coords: number[][]
    properties: Properties[]
    waypoints: string[]
    loadedFuel: number
    departureTime: number
    taxiTime: number;
    taxiConso: number;
    link: string;
  }[]) => void

};

let mapSettingsStore: StoreApi<MapSettings> | undefined;
export const useMapSettings = <T,>(selector: (_settings: MapSettings) => T): T => {
  if (!mapSettingsStore) {
    throw new Error(translate('map.error.storeNotInitialized'));
  }

  return useStore(mapSettingsStore, selector);
};

export const useMapSubSettings = <T,>(selector: (_settings: MapSettings) => T): T => useMapSettings(useShallow(selector));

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
const SECONDS_PER_DAY = 86400;
const FUEL_SETTINGS_DEFAULT_OAT = 20;
const FUEL_PRESET_MAX_ALTITUDE = 25000;
const FUEL_PRESET_MIN_ALTITUDE = 0;
const MILLISECONDS_PER_MINUTE = 60;

const updateFuel = (fuelCurve: [number, FuelPoint[]][], props: Properties): Properties => {
  const fuelConsumption = getFuelConsumption({ fuelCurve, oat: props.oat, altitude: props.altitude })

  return {
    ...props, vor: { ...props.vor }, wind: { ...props.wind },
    dur: { ...props.dur },
    conso: finite(fuelConsumption, 0) / SECONDS_PER_HOUR * finite(props.dur.full, 0),
  }
}

/** @brief Preset names that are not saved charts: the unsaved one, and a flat compass. */
const CUSTOM_PRESET = 'custom';
const NONE_PRESET = 'none';

/** @brief Chart of a compass without deviation, which is the one `none` selects. */
const flatDeviationCurve = (): DeviationCurve => [[0, 0], [DEGREES_PER_CIRCLE, 0]];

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

const updateNavProps = (deviationCurve: Deviation[], props: Properties, prevCoords: Coordinate, coords: Coordinate, fuelCurve?: [number, FuelPoint[]][]): Properties => {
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

const handleMapPointerMove = (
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

const handleMapClick = (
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

const handleMapDrag = (mapInstance: olMap, event: MapEventType | MapEvent) => {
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

const useDeviationPresetSync = ({
  nextDeviationPreset,
  savedDeviationCurves,
  setNextDeviationPreset,
  setDeviationCurve,
  setDeviationPreset
}: {
  nextDeviationPreset: string | undefined,
  savedDeviationCurves: DeviationPreset[],
  setNextDeviationPreset: Dispatch<SetStateAction<string | undefined>>,
  setDeviationCurve: (_value: SetStateAction<DeviationCurve>) => void,
  setDeviationPreset: (_value: string) => void
}) => {
  useEffect(() => {
    if (!nextDeviationPreset) {
      return;
    }

    const value = nextDeviationPreset;

    if (value === CUSTOM_PRESET) {
      // An unsaved chart keeps the points being edited: only the name changes.
      setNextDeviationPreset(undefined);
      setDeviationPreset(CUSTOM_PRESET);
      return;
    }

    if (value === NONE_PRESET) {
      setNextDeviationPreset(undefined);
      setDeviationCurve(flatDeviationCurve());
      setDeviationPreset(NONE_PRESET);
      return;
    }

    const curve = savedDeviationCurves.find(e => e.name === value);

    // See the fuel preset: the list may arrive after the selected preset.
    if (!curve) {
      return;
    }

    setNextDeviationPreset(undefined);

    if (curve.curve.length) {
      setDeviationCurve(curve.curve);
      setDeviationPreset(value);
    }
  }, [nextDeviationPreset, savedDeviationCurves, setNextDeviationPreset, setDeviationCurve, setDeviationPreset]);
};

const useFuelPresetSync = ({
  nextFuelPreset,
  savedFuelCurves,
  setNextFuelPreset,
  setFuelCurve,
  setFuelPreset,
  setPopup,
  createFuelPreset
}: {
  nextFuelPreset: string | undefined,
  savedFuelCurves: FuelPreset[],
  setNextFuelPreset: Dispatch<SetStateAction<string | undefined>>,
  setFuelCurve: (_value: SetStateAction<FuelCurve>) => void,
  setFuelPreset: (_value: string) => void,
  setPopup: Dispatch<SetStateAction<ReactElement<unknown, string | JSXElementConstructor<unknown>>>>,
  createFuelPreset: (_fuel: number) => void
}) => {
  useEffect(() => {
    if (!nextFuelPreset) {
      return;
    }

    const value = nextFuelPreset;

    if (value === CUSTOM_PRESET) {
      // An unsaved chart keeps the points being edited: only the name changes.
      setNextFuelPreset(undefined);
      setFuelPreset(CUSTOM_PRESET);
      return;
    }

    if (value === 'simple') {
      setNextFuelPreset(undefined);
      setPopup(<PresetPopup validate={createFuelPreset} />);
      return;
    }

    const curve = savedFuelCurves.find(e => e.name === value);

    // The preset list may arrive after the selected preset: wait for it instead of
    // dropping the selection, the effect re-runs when the list changes.
    if (!curve) {
      return;
    }

    setNextFuelPreset(undefined);

    if (curve.curve.length) {
      setFuelCurve(curve.curve);
      setFuelPreset(value);
    }
  }, [createFuelPreset, nextFuelPreset, savedFuelCurves, setNextFuelPreset, setFuelCurve, setFuelPreset, setPopup]);
};

const useNavDataRecalculation = (
  deviationCurve: DeviationCurve,
  fuelCurve: FuelCurve,
  setNavData: Dispatch<SetStateAction<NavData[]>>
) => {
  useEffect(() => {
    setNavData(currentNavData => currentNavData.map(elem => ({
      ...elem,
      properties: elem.properties.map((props, index) =>
        updateNavProps(deviationCurve, props, elem.coords[index], elem.coords[index + 1], fuelCurve))
    })));
  }, [deviationCurve, fuelCurve, setNavData]);
};

const usePlaneRecordsSubscription = (
  activeRecords: Map<number, boolean>,
  setActiveRecords: Dispatch<SetStateAction<Map<number, boolean>>>,
  setRecords: Dispatch<SetStateAction<PlaneRecord[]>>
) => {
  useEffect(() => {
    const onPlaneRecords = (recordsPayload: PlaneRecords) => {
      const newActiveRecords = new Map<number, boolean>();
      const newRecords = recordsPayload.result.map(value => {
        const active = activeRecords.get(value.id) ?? false;

        newActiveRecords.set(value.id, active);
        return { ...value, active };
      });
      setActiveRecords(newActiveRecords);
      setRecords(newRecords);
    };

    messageHandler.subscribe("__RECORDS__", onPlaneRecords);
    return () => messageHandler.unsubscribe("__RECORDS__", onPlaneRecords);
  }, [activeRecords, setActiveRecords, setRecords]);
};

/* eslint-disable @typescript-eslint/no-explicit-any */
type MapSettingsProviderContext = {
  map: any,
  setAddNav: any,
  setCancel: any,
  navData: any,
  setNavData: any,
  records: any,
  counterRef: any,
  flash: any,
  setFlash: any,
  flashKey: any,
  profileOffset: any,
  profileScale: any,
  recordsCenter: any,
  profileRange: any,
  profileRule1: any,
  profileRule2: any,
  followMode: any,
  profileSlope1: any,
  profileSlope2: any,
  profileSlopeOffset1: any,
  profileSlopeOffset2: any,
  withTouchdown: any,
  withGround: any,
  fuelUnit: any,
  savedFuelCurves: any,
  fuelPreset: any,
  fuelSettingsOat: any,
  fuelCurve: any,
  savedDeviationCurves: any,
  deviationCurve: any,
  deviationPreset: any,
  importNavRef: any,
  addNav: any,
  cancel: any,
  registerMouseEnd: any,
  unregisterMouseEnd: any,
  triggerFlash: any,
  removeNav: any,
  activeNav: any,
  editNav: any,
  setLoadedFuel: any,
  setDepartureTime: any,
  setTaxiTime: any,
  setTaxiConso: any,
  setLink: any,
  editNavProperties: any,
  updateWaypoints: any,
  reorderNav: any,
  removeRecord: any,
  activeRecord: any,
  editRecord: any,
  currentRecord: any,
  setCurrentRecord: any,
  resetProfileOffset: any,
  setProfileOffset: any,
  setProfileScale: any,
  setRecordsCenter: any,
  setProfileRange: any,
  setProfileRule1: any,
  setProfileRule2: any,
  setFollowMode: any,
  setProfileSlope1: any,
  setProfileSlope2: any,
  setProfileSlopeOffset1: any,
  setProfileSlopeOffset2: any,
  enableTouchdown: any,
  enableGround: any,
  updateNavProps: any,
  setFuelUnit: any,
  setSavedFuelCurves: any,
  updateFuelPreset: any,
  setFuelSettingsOat: any,
  setFuelCurve: any,
  setSavedDeviationCurves: any,
  setDeviationCurve: any,
  updateDeviationPreset: any,
  importNav: any,
};
/* eslint-enable @typescript-eslint/no-explicit-any */

const useMapSettingsProvider = (context: MapSettingsProviderContext): MapSettings => {
  const dependencies = Object.values(context);
  // Every context entry is a selector input; depend on each value rather than the fresh object.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const provider = useMemo((): MapSettings => context, dependencies);

  mapSettingsStore ??= createStore(() => provider);
  const store = mapSettingsStore;

  useLayoutEffect(() => {
    store.setState(provider, true);
  }, [provider, store]);

  return provider;
};

const useNavActionHandlers = ({
  setNavData,
  activeRecords,
  setActiveRecords,
  setRecords,
  setFlash,
  setFlashKey,
  updateNavPropsCB
}: {
  setNavData: Dispatch<SetStateAction<NavData[]>>,
  activeRecords: Map<number, boolean>,
  setActiveRecords: Dispatch<SetStateAction<Map<number, boolean>>>,
  setRecords: Dispatch<SetStateAction<PlaneRecord[]>>,
  setFlash: Dispatch<SetStateAction<boolean>>,
  setFlashKey: Dispatch<SetStateAction<number>>,
  updateNavPropsCB: (_props: Properties, _prevCoords: Coordinate, _coords: Coordinate) => Properties
}) => {
  const triggerFlash = useEvent((value = true) => {
    if (value) {
      setFlashKey(key => key + 1);
    }
    setFlash(value);
  });

  const removeNav = useEvent((id: number) => {
    setNavData(items => {
      const newItems = [...items];
      const deleteIndex = newItems.findIndex(item => item.id === id);
      const deleteOrder = newItems[deleteIndex].order;
      newItems.splice(deleteIndex, 1);
      return newItems.map(elem => {
        if (elem.order > deleteOrder) {
          return { ...elem, order: (elem.order - 1) };
        }
        return elem;
      });
    });
  });

  const activeNav = useEvent((id: number, active: boolean) => {
    setNavData(items => {
      const index = items.findIndex(item => item.id === id);
      if (index === -1) {
        return items;
      }

      return items.toSpliced(index, 1, { ...items[index], active })
    });
  });

  const editNav = useEvent((id: number, newName: string) => {
    setNavData(items => {
      const index = items.findIndex(item => item.id === id);
      if (index === -1) {
        return items;
      }

      return items.toSpliced(index, 1, { ...items[index], name: newName })
    })
  });

  const setLoadedFuel = useEvent((id: number, value: number) => {
    setNavData(items => {
      const index = items.findIndex(item => item.id === id);
      if (index === -1) {
        return items;
      }

      return items.toSpliced(index, 1, { ...items[index], loadedFuel: value })
    })
  });

  const setDepartureTime = useEvent((id: number, value: number) => {
    setNavData(items => {
      const index = items.findIndex(item => item.id === id);
      if (index === -1) {
        return items;
      }

      // TypeScript modulo is a remainder, not a true modulo, so we need to do some extra work to get a positive result
      const mod = (input: number, modulus: number) => ((input % modulus) + modulus) % modulus;
      return items.toSpliced(index, 1, { ...items[index], departureTime: mod(value, SECONDS_PER_DAY) })
    })
  });

  const setTaxiTime = useEvent((id: number, value: number) => {
    setNavData(items => {
      const index = items.findIndex(item => item.id === id);
      if (index === -1) {
        return items;
      }

      return items.toSpliced(index, 1, { ...items[index], taxiTime: value })
    })
  });

  const setTaxiConso = useEvent((id: number, value: number) => {
    setNavData(items => {
      const index = items.findIndex(item => item.id === id);
      if (index === -1) {
        return items;
      }

      return items.toSpliced(index, 1, { ...items[index], taxiConso: value })
    })
  });

  const setLink = useEvent((id: number, value: string) => {
    setNavData(items => {
      const index = items.findIndex(item => item.id === id);
      if (index === -1) {
        return items;
      }

      return items.toSpliced(index, 1, { ...items[index], link: value })
    })
  });

  const editNavProperties = useEvent((id: number, properties: ((Properties[]) | ((_props: Properties[]) => (Properties[])))) => {
    setNavData(items => {
      const newItems = items.map(candidate => ({ ...candidate }));
      const item = newItems.find(candidate => candidate.id === id);
      if (item) {
        const { coords } = item;
        if (typeof properties === 'function') {
          item.properties = properties(item.properties).map((props, index) => updateNavPropsCB(props, coords[index], coords[index + 1]));
        } else {
          item.properties = properties.map((props, index) => updateNavPropsCB(props, coords[index], coords[index + 1]));
        }
      }

      return newItems;
    })
  });

  const updateWaypoints = useEvent((id: number, names: string[]) => {
    setNavData(items => {
      const index = items.findIndex(item => item.id === id);
      if (index === -1) {
        return items;
      }

      return items.toSpliced(index, 1, { ...items[index], waypoints: [...names] })
    })
  });

  const reorderNav = useEvent((orders: number[]) => {
    setNavData(data => orders.map((order, index) => ({ ...data[index], order })));
  });

  const removeRecord = useEvent((id: number) => window.removeRecord(id));

  const activeRecord = useEvent((id: number, active: boolean) => {
    const newActiveRecords = new Map(activeRecords);
    newActiveRecords.set(id, active);

    setActiveRecords(newActiveRecords);
    setRecords(currentRecords => currentRecords.map(value => ({ ...value, active: newActiveRecords.get(value.id) ?? false })));
  });

  return {
    triggerFlash, removeNav, activeNav, editNav, setLoadedFuel, setDepartureTime,
    setTaxiTime, setTaxiConso, setLink, editNavProperties, updateWaypoints,
    reorderNav, removeRecord, activeRecord
  };
};

/* eslint-disable react-hooks/refs */
const useMapInstance = () => {
  const dragging = useRef(false);
  const mouseEndCallbacks = useRef<((_coords: Coordinate) => void)[]>([]);
  const [followMode, setFollowMode] = useState<FollowMode>({ position: false, heading: false, pending: false });

  const disableFollow = useEvent(() => {
    setFollowMode({
      position: false,
      heading: false,
      pending: false
    });
  });
  const map = useMemo<olMap>(() => {
    const layers = new Collection<BaseLayer>();
    const focused: {
      feature: Interactive | null,
      args: FeatureLike[]
    } = {
      feature: null,
      args: []
    };

    const mapInstance = new olMap({
      layers,
      interactions: defaults({ doubleClickZoom: false })
    });

    mapInstance.on('pointerdrag', disableFollow);

    mapInstance.on('movestart', () => {
      dragging.current = true;
    })

    mapInstance.on('moveend', event => {
      dragging.current = true;

      handleMapDrag(mapInstance, event)
      dragging.current = false;

      const coord = event.map.getView().getCenter()!;
      for (const callback of mouseEndCallbacks.current) {
        callback(coord);
      }
    });

    mapInstance.on('pointermove', event => handleMapPointerMove(mapInstance, event, focused));
    mapInstance.on('click', event => handleMapClick(mapInstance, event));

    return mapInstance;
  }, [disableFollow]);
  return { map, followMode, setFollowMode, mouseEndCallbacks };
};
/* eslint-enable react-hooks/refs */

const useLinkedNavData = (
  navData: NavData[],
  setNavData: Dispatch<SetStateAction<NavData[]>>
) => {
  useEffect(() => {
    setNavData(oldNavData => {
      let change = false;

      const computedData = oldNavData.map(elem => ({
        conso: elem.taxiConso + elem.properties.reduce((total, leg) => total + leg.conso, 0),
        dur: elem.taxiTime * MILLISECONDS_PER_MINUTE + elem.properties.reduce((total, leg) => total + leg.dur.full, 0)
      }));

      const updatedNavData = oldNavData.map(elem => {
        if (elem.link === 'None') {
          return elem;
        }

        if (oldNavData.some(elem1 => elem1.id === +elem.link)) {
          return elem;
        }

        change = true;
        return { ...elem, link: 'None' };
      })

      const getData = (id: number): {
        fuel: number,
        dur: number
      } => {
        const index = updatedNavData.findIndex(candidate => candidate.id === id);

        console.assert(index !== -1)
        const elem = updatedNavData[index];

        if (elem.link === 'None') {
          return {
            fuel: elem.loadedFuel - computedData[index].conso,
            dur: elem.departureTime * MILLISECONDS_PER_MINUTE + computedData[index].dur
          }
        } else {
          const parent = getData(+elem.link);
          return {
            fuel: parent.fuel - computedData[index].conso,
            dur: parent.dur + computedData[index].dur
          }
        }
      }

      const newNavData = navData.map(elem => {
        if (elem.link !== 'None') {
          const linkedData = getData(+elem.link)

          return {
            ...elem,
            departureTime: linkedData.dur / MILLISECONDS_PER_MINUTE,
            loadedFuel: linkedData.fuel
          }
        }

        return elem;
      })

      if (change || newNavData.some((elem, index) => (elem.departureTime !== navData[index].departureTime) || (elem.loadedFuel !== navData[index].loadedFuel))) {
        return newNavData;
      } else {
        return oldNavData;
      }
    })
  }, [navData, setNavData])
};

const useMapSettingsActions = (
  setSharedSettings: Dispatch<SetStateAction<SharedSettings>>
) => {
  const setSavedFuelCurves = useEvent((value: SetStateAction<FuelPreset[]>) => {
    setSharedSettings(settings => ({
      ...settings,
      fuelPresets: (typeof value === 'function') ? value(settings.fuelPresets) : value
    }));
  });

  const setSavedDeviationCurves = useEvent((value: SetStateAction<DeviationPreset[]>) => {
    setSharedSettings(settings => ({
      ...settings,
      deviationPresets: (typeof value === 'function') ? value(settings.deviationPresets) : value
    }));
  });

  const setFuelCurve = useEvent((value: SetStateAction<FuelCurve>) => {
    setSharedSettings(settings => ({
      ...settings,
      fuelCurve: (typeof value === 'function') ? value(settings.fuelCurve) : value
    }));
  });

  const setDeviationCurve = useEvent((value: SetStateAction<DeviationCurve>) => {
    setSharedSettings(settings => ({
      ...settings,
      deviationCurve: (typeof value === 'function') ? value(settings.deviationCurve) : value
    }));
  });

  const setFuelPreset = useEvent((value: string) => {
    setSharedSettings(settings => ({ ...settings, fuelPreset: value }));
  });

  const setDeviationPreset = useEvent((value: string) => {
    setSharedSettings(settings => ({ ...settings, deviationPreset: value }));
  });

  // A selection is queued and applied by the effects below, which wait for the preset list
  // when it has not arrived yet.
  const [nextFuelPreset, setNextFuelPreset] = useState<string | undefined>(undefined)
  const updateFuelPreset = useEvent((value: string) => {
    setNextFuelPreset(value)
  })

  const [fuelSettingsOat, setFuelSettingsOat] = useState(FUEL_SETTINGS_DEFAULT_OAT)

  const [nextDeviationPreset, setNextDeviationPreset] = useState<string | undefined>(undefined)
  const updateDeviationPreset = useEvent((value: string) => {
    setNextDeviationPreset(value);
  })


  const importNavRef = useRef<(_data: {
    id: number,
    name: string;
    shortName: string;
    active?: boolean
    order: number;
    coords: number[][];
    properties: Properties[];
    waypoints: string[];
    loadedFuel: number;
    departureTime: number;
    taxiTime: number;
    taxiConso: number;
    link: string;
  }[]) => void>(undefined);

  const importNav = useEvent((data: {
    id: number,
    name: string;
    shortName: string;
    active?: boolean
    order: number;
    coords: number[][];
    properties: Properties[];
    waypoints: string[];
    loadedFuel: number;
    departureTime: number;
    taxiTime: number;
    taxiConso: number;
    link: string;
  }[]) => {
    importNavRef.current?.(data)
  })


  const createFuelPreset = useEvent((fuel: number) => {
    setFuelCurve([
      [100, [
        [FUEL_PRESET_MIN_ALTITUDE, [[FUEL_SETTINGS_DEFAULT_OAT, fuel]]],
        [FUEL_PRESET_MAX_ALTITUDE, [[FUEL_SETTINGS_DEFAULT_OAT, fuel]]]
      ]],
    ]);
    setFuelSettingsOat(FUEL_SETTINGS_DEFAULT_OAT);
    setFuelPreset('custom');
  });

  return {
    setSavedFuelCurves, setSavedDeviationCurves, setFuelCurve, setDeviationCurve,
    setFuelPreset, setDeviationPreset, nextFuelPreset, setNextFuelPreset,
    updateFuelPreset, fuelSettingsOat, setFuelSettingsOat,
    nextDeviationPreset, setNextDeviationPreset, updateDeviationPreset,
    importNavRef, importNav, createFuelPreset
  };
};

const useCruiseSpeedRefresh = (
  cruiseSpeed: number,
  setNavData: Dispatch<SetStateAction<NavData[]>>,
  updateNavPropsCB: (_props: Properties, _prevCoords: Coordinate, _coords: Coordinate) => Properties
) => {
  const previousSpeed = useRef(cruiseSpeed);
  useEffect(() => {
    const previous = previousSpeed.current;
    previousSpeed.current = cruiseSpeed;

    if (previous === cruiseSpeed) {
      return;
    }

    setNavData(currentNavData => currentNavData.map(elem => ({
      ...elem,
      properties: elem.properties.map((props, index) => updateNavPropsCB(
        // A hand-set speed is left alone, only the default is replaced.
        (props.ias === previous) ? { ...props, ias: cruiseSpeed } : props,
        elem.coords[index], elem.coords[index + 1]
      ))
    })));
  }, [cruiseSpeed, setNavData, updateNavPropsCB]);
};

const useProfilePanelState = (records: PlaneRecord[]) => {
  const [currentRecord, setCurrentRecord] = useState<PlanePosContent[][]>(records.map(() => []));

  const [profileScale, setProfileScale] = useState(1);
  const [profileOffset, setProfileOffset] = useState(0);
  const [profileRule1, setProfileRule1] = useState(DEFAULT_PROFILE_RULE_1);
  const [profileRule2, setProfileRule2] = useState(DEFAULT_PROFILE_RULE_2);
  const [profileRange, setProfileRange] = useState({ min: 0, max: 1 });
  const [profileSlope1, setProfileSlope1] = useState(0);
  const [profileSlope2, setProfileSlope2] = useState(0);
  const [profileSlopeOffset1, setProfileSlopeOffset1] = useState(0);
  const [profileSlopeOffset2, setProfileSlopeOffset2] = useState(0);
  const [recordsCenter, setRecordsCenter] = useState({ x: 0.65, y: 0.65 });
  const [touchdown, setTouchdown] = useState(false);
  const [ground, setGround] = useState(true);

  const resetProfileOffset = useEvent(() => {
    const minGround = currentRecord.reduce((outerMin, record) => {
      return record.reduce((innerMin, point) => {
        if (point.ground < innerMin) {
          return point.ground;
        }
        return innerMin;
      }, outerMin);
    }, Infinity);
    setProfileOffset(minGround);
  });

  return {
    currentRecord, setCurrentRecord, profileScale, setProfileScale, profileOffset,
    setProfileOffset, profileRule1, setProfileRule1, profileRule2, setProfileRule2,
    profileRange, setProfileRange, profileSlope1, setProfileSlope1, profileSlope2,
    setProfileSlope2, profileSlopeOffset1, setProfileSlopeOffset1, profileSlopeOffset2,
    setProfileSlopeOffset2, recordsCenter, setRecordsCenter, touchdown, setTouchdown,
    ground, setGround, resetProfileOffset
  };
};

const useAddCancelRequests = ({
  cancelRequest,
  setCancelRequest,
  cancel,
  addNavRequest,
  setAddNavRequest,
  addNav
}: {
  cancelRequest: boolean,
  setCancelRequest: Dispatch<SetStateAction<boolean>>,
  cancel: (() => void) | undefined,
  addNavRequest: boolean,
  setAddNavRequest: Dispatch<SetStateAction<boolean>>,
  addNav: (() => void) | undefined
}) => {
  useEffect(() => {
    if (cancelRequest) {
      setCancelRequest(false);
      cancel?.();
    }
  }, [cancelRequest, cancel, setCancelRequest]);

  useEffect(() => {
    if (addNavRequest) {
      setAddNavRequest(false);
      addNav?.();
    }
  }, [addNavRequest, addNav, setAddNavRequest]);

};

const usePanelCallbacks = (
  mouseEndCallbacks: RefObject<((_coords: Coordinate) => void)[]>,
  setCancelRequest: Dispatch<SetStateAction<boolean>>,
  setAddNavRequest: Dispatch<SetStateAction<boolean>>,
  navContext: {
    setNavData: Dispatch<SetStateAction<NavData[]>>,
    activeRecords: Map<number, boolean>,
    setActiveRecords: Dispatch<SetStateAction<Map<number, boolean>>>,
    setRecords: Dispatch<SetStateAction<PlaneRecord[]>>,
    setFlash: Dispatch<SetStateAction<boolean>>,
    setFlashKey: Dispatch<SetStateAction<number>>,
    updateNavPropsCB: (_props: Properties, _prevCoords: Coordinate, _coords: Coordinate) => Properties
  }
) => {
  const { setNavData, activeRecords, setActiveRecords, setRecords, setFlash, setFlashKey, updateNavPropsCB } = navContext;
  const editRecord = useEvent((id: number, newName: string) => {
    void window.editRecord(id, newName).catch(() => undefined);
  });
  const registerMouseEnd = useEvent((callback: (_coords: Coordinate) => void) => {
    mouseEndCallbacks.current.push(callback)
  });

  const unregisterMouseEnd = useEvent((callback: (_coords: Coordinate) => void) => {
    mouseEndCallbacks.current.splice(mouseEndCallbacks.current.indexOf(callback), 1)
  });

  const cancelCB = useEvent(() => {
    setCancelRequest(true)
  });

  const addNavCB = useEvent(() => {
    setAddNavRequest(true);
  });


  const {
    triggerFlash, removeNav, activeNav, editNav, setLoadedFuel, setDepartureTime,
    setTaxiTime, setTaxiConso, setLink, editNavProperties, updateWaypoints,
    reorderNav, removeRecord, activeRecord
  } = useNavActionHandlers({
    setNavData, activeRecords, setActiveRecords, setRecords, setFlash, setFlashKey, updateNavPropsCB
  });

  return {
    editRecord, registerMouseEnd, unregisterMouseEnd, cancelCB, addNavCB,
    triggerFlash, removeNav, activeNav, editNav, setLoadedFuel, setDepartureTime,
    setTaxiTime, setTaxiConso, setLink, editNavProperties, updateWaypoints,
    reorderNav, removeRecord, activeRecord
  };
};

const MapSettingsInitializer = ({ children }: PropsWithChildren) => {
  const setPopup = useSettings(settings => settings.setPopup);
  const { map, followMode, setFollowMode, mouseEndCallbacks } = useMapInstance();
  const [records, setRecords] = useState<PlaneRecord[]>([]);
  const [activeRecords, setActiveRecords] = useState(new Map<number, boolean>());
  const [addNav, setAddNav] = useState<() => void>();
  const [cancel, setCancel] = useState<() => void>();
  const [navData, setNavData] = useState<NavData[]>([]);
  const counterRef = useRef(0);
  const [flash, setFlash] = useState(false);
  const [flashKey, setFlashKey] = useState(0);

  const [cancelRequest, setCancelRequest] = useState(false);
  const [addNavRequest, setAddNavRequest] = useState(false);

  const {
    currentRecord, setCurrentRecord, profileScale, setProfileScale, profileOffset,
    setProfileOffset, profileRule1, setProfileRule1, profileRule2, setProfileRule2,
    profileRange, setProfileRange, profileSlope1, setProfileSlope1, profileSlope2,
    setProfileSlope2, profileSlopeOffset1, setProfileSlopeOffset1, profileSlopeOffset2,
    setProfileSlopeOffset2, recordsCenter, setRecordsCenter, touchdown, setTouchdown,
    ground, setGround, resetProfileOffset
  } = useProfilePanelState(records);

  const [fuelUnit, setFuelUnit] = useState<FuelUnit>(ExportNavRecord.defaultValues.fuelUnit)

  // The charts are settings: the presets, the chart in use and the preset selected all follow
  // the other clients, so the graph of one window is the graph of every window.
  const savedFuelCurves = useSettings(settings => settings.fuelPresets);
  const fuelPreset = useSettings(settings => settings.fuelPreset);
  const fuelCurve = useSettings(settings => settings.fuelCurve);
  const savedDeviationCurves = useSettings(settings => settings.deviationPresets);
  const deviationPreset = useSettings(settings => settings.deviationPreset);
  const deviationCurve = useSettings(settings => settings.deviationCurve);
  const setSharedSettings = useSettings(settings => settings.setSharedSettings);
  const {
    setSavedFuelCurves, setSavedDeviationCurves, setFuelCurve, setDeviationCurve,
    setFuelPreset, setDeviationPreset, nextFuelPreset, setNextFuelPreset,
    updateFuelPreset, fuelSettingsOat, setFuelSettingsOat,
    nextDeviationPreset, setNextDeviationPreset, updateDeviationPreset,
    importNavRef, importNav, createFuelPreset
  } = useMapSettingsActions(setSharedSettings);

  // Cruise speed of a new leg. Every leg that was never given a speed of its own is flown at
  // it, so changing the setting re-flies the route instead of leaving the nav log behind.
  const cruiseSpeed = usableSpeed(useSettings(settings => settings.defaultSpeed));
  const updateNavPropsCB = useEvent((props: Properties, prevCoords: Coordinate, coords: Coordinate) =>
    updateNavProps(deviationCurve, props, prevCoords, coords, fuelCurve)
  );

  useCruiseSpeedRefresh(cruiseSpeed, setNavData, updateNavPropsCB);

  useDeviationPresetSync({
    nextDeviationPreset,
    savedDeviationCurves,
    setNextDeviationPreset,
    setDeviationCurve,
    setDeviationPreset
  });

  useFuelPresetSync({
    nextFuelPreset,
    savedFuelCurves,
    setNextFuelPreset,
    setFuelCurve,
    setFuelPreset,
    setPopup,
    createFuelPreset
  });

  useNavDataRecalculation(deviationCurve, fuelCurve, setNavData);

  useAddCancelRequests({
    cancelRequest, setCancelRequest, cancel,
    addNavRequest, setAddNavRequest, addNav
  });

  usePlaneRecordsSubscription(activeRecords, setActiveRecords, setRecords);

  useLinkedNavData(navData, setNavData);

  useEffect(() => {
    void window.getRecords().catch(() => undefined);
  }, []);

  const {
    editRecord, registerMouseEnd, unregisterMouseEnd, cancelCB, addNavCB,
    triggerFlash, removeNav, activeNav, editNav, setLoadedFuel, setDepartureTime,
    setTaxiTime, setTaxiConso, setLink, editNavProperties, updateWaypoints,
    reorderNav, removeRecord, activeRecord
  } = usePanelCallbacks(mouseEndCallbacks, setCancelRequest, setAddNavRequest, {
    setNavData, activeRecords, setActiveRecords, setRecords, setFlash, setFlashKey, updateNavPropsCB
  });

  useMapSettingsProvider({
    map,
    setAddNav,
    setCancel,
    navData,
    setNavData,
    records,
    counterRef,
    flash,
    setFlash,
    flashKey,
    profileOffset,
    profileScale,
    recordsCenter,
    profileRange,
    profileRule1,
    profileRule2,
    followMode,
    profileSlope1,
    profileSlope2,
    profileSlopeOffset1,
    profileSlopeOffset2,
    fuelUnit,
    savedFuelCurves,
    fuelPreset,
    fuelSettingsOat,
    fuelCurve,
    savedDeviationCurves,
    deviationCurve,
    deviationPreset,
    importNavRef,
    registerMouseEnd,
    unregisterMouseEnd,
    triggerFlash,
    removeNav,
    activeNav,
    editNav,
    setLoadedFuel,
    setDepartureTime,
    setTaxiTime,
    setTaxiConso,
    setLink,
    editNavProperties,
    updateWaypoints,
    reorderNav,
    removeRecord,
    activeRecord,
    editRecord,
    currentRecord,
    setCurrentRecord,
    resetProfileOffset,
    setProfileOffset,
    setProfileScale,
    setRecordsCenter,
    setProfileRange,
    setProfileRule1,
    setProfileRule2,
    setFollowMode,
    setProfileSlope1,
    setProfileSlope2,
    setProfileSlopeOffset1,
    setProfileSlopeOffset2,
    setFuelUnit,
    setSavedFuelCurves,
    updateFuelPreset,
    setFuelSettingsOat,
    setFuelCurve,
    setSavedDeviationCurves,
    setDeviationCurve,
    updateDeviationPreset,
    importNav,
    withTouchdown: touchdown,
    withGround: ground,
    addNav: addNavCB,
    cancel: cancelCB,
    enableTouchdown: setTouchdown,
    enableGround: setGround,
    updateNavProps: updateNavPropsCB,
  });


  useEffect(() => {
    if (profileOffset === 0 && currentRecord.length) {
      resetProfileOffset();
    }
  }, [currentRecord, profileOffset, resetProfileOffset])

  return children;
};

export default MapSettingsInitializer;
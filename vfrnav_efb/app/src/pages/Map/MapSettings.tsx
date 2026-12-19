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
import { Dispatch, PropsWithChildren, RefObject, SetStateAction, useEffect, useMemo, useRef, useState, useLayoutEffect } from 'react';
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
import { DeviationCurve, DeviationPreset, FuelCurve, FuelPreset, usableSpeed } from '@shared/Settings';
import { getLength } from 'ol/sphere';
import { PresetPopup } from '@pages/NavLog/Settings/Fuel/PresetPopup';
import { useEvent } from 'react-use-event-hook';
import { createStore, StoreApi, useStore } from 'zustand';
import { useShallow } from 'zustand/shallow';
import { translate } from '@shared/i18n/I18nContext';
import { messageHandler } from '@shared/MessageHandler';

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

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const getFeaturesAtPixel = (map: olMap, layer: Layer, coords: Coordinate, event: MapBrowserEvent<any>): FeatureLike[] => {
  if (!layer.isVisible?.()) {
    return [];
  }

  if (layer instanceof LayerGroup) {
    let result: FeatureLike[] = [];

    layer.getLayers().forEach(layer => result = [...result, ...getFeaturesAtPixel(map, layer as Layer, coords, event)]);

    return result;
  } else if (layer instanceof VectorLayer) {
    const source = layer.getSource();
    if (source instanceof VectorSource || source instanceof Cluster) {
      return source.getFeatures().filter(feature => {
        if (feature instanceof Feature) {
          const geom = feature.getGeometry();

          if (geom instanceof SimpleGeometry) {
            return geom.containsXY(coords[0], coords[1]);
          }
        }
      })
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

const updateFuel = (fuelCurve: [number, FuelPoint[]][], props: Properties): Properties => {
  const fuelConsumption = getFuelConsumption({ fuelCurve, oat: props.oat, altitude: props.altitude })

  return {
    ...props, vor: { ...props.vor }, wind: { ...props.wind },
    dur: { ...props.dur },
    conso: finite(fuelConsumption, 0) / 3600 * finite(props.dur.full, 0),
  }
}

/** @brief Preset names that are not saved charts: the unsaved one, and a flat compass. */
const CUSTOM_PRESET = 'custom';
const NONE_PRESET = 'none';

/** @brief Chart of a compass without deviation, which is the one `none` selects. */
const flatDeviationCurve = (): DeviationCurve => [[0, 0], [360, 0]];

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
  const windDir = finite(wind.direction, 0) > 180 ? finite(wind.direction, 0) - 180 : finite(wind.direction, 0) + 180;

  const vector = [coords[0] - prevCoords[0], coords[1] - prevCoords[1]];
  const angle = Math.atan2(vector[1], vector[0]) * 180 / Math.PI;
  let TC = 90 - angle;

  if (TC < 0) {
    TC += 360;
  }

  const dist = getLength(new LineString([prevCoords, coords])) * 0.0005399568;

  const tas = finite(props.ias, 0) * Math.sqrt(0.945085118 + finite(props.altitude, 0) * 4.635453591185e-5 + finite(props.oat, 15) / 273.15)

  // Without an airspeed there is no wind correction angle to speak of: dividing by it would
  // turn every heading of the leg into `NaN`.
  const WCA = (tas > 0)
    ? Math.asin(Math.max(-1, Math.min(1, windVel * Math.sin((TC - windDir) * (Math.PI / 180)) / tas))) * (180 / Math.PI)
    : 0;
  const MH = (TC + finite(magVar, 0)) % 360;
  const [CH, dev] = (() => {
    const value = (() => {
      const value = (MH + WCA) % 360
      if (value < 0) {
        return value + 360;
      }

      return value;
    })();
    const deviation = deviationAt(deviationCurve, value);

    return [(value + deviation) % 360, deviation];
  })()

  const GS = tas * Math.cos(WCA * (Math.PI / 180)) + windVel * Math.cos((TC - windDir) * (Math.PI / 180));

  // A leg flown at no ground speed has no duration: reporting `Infinity` would reach the
  // table and the map labels as a value nobody can use.
  const dur = (GS > 0) ? dist * 3600 / GS : 0;

  const fdays = dur / 86400;
  const days = Math.floor(fdays);
  const fhours = (fdays - days) * 24;
  const hours = Math.floor(fhours);
  const fminutes = (fhours - hours) * 60;
  const minutes = Math.floor(fminutes);
  const fseconds = (fminutes - minutes) * 60;
  const seconds = Math.floor(fseconds);

  const result = {
    ...props, TC: TC, CH: CH, dev: dev, MH: MH, dur: {
      days: days,
      hours: hours,
      minutes: minutes,
      seconds: seconds,
      full: dur
    }, tas: tas, GS: GS, dist: dist
  };
  return fuelCurve ? updateFuel(fuelCurve, result) : result
}

const MapSettingsInitializer = ({ children }: PropsWithChildren) => {
  const setPopup = useSettings(settings => settings.setPopup);
  const mouseEndCallbacks = useRef<((_coords: Coordinate) => void)[]>([])
  const dragging = useRef(false);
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
      feature: Interactive | undefined,
      args: FeatureLike[]
    } = {
      feature: undefined,
      args: []
    };

    const map = new olMap({
      layers: layers,
      interactions: defaults({ doubleClickZoom: false })
    });

    const handleDrag = (event: MapBrowserEvent<KeyboardEvent | WheelEvent | PointerEvent> | MapEvent) => {
      map.getAllLayers().forEach(async (layer) => {
        if (!layer.isVisible?.()) {
          return false;
        }

        if (layer instanceof VectorLayer) {
          const source = layer.getSource();
          if (source instanceof VectorSource || source instanceof Cluster) {
            const features = source.getFeatures()


            const iLayer = (layer as unknown as Interactive);

            if (iLayer.onDrag) {
              iLayer.onDrag(event, features)
            }

            features.forEach(feature => {
              const iFeature = (feature as unknown as Interactive);
              iFeature.onDrag?.(event, features)
            })
          }
        }
      })
    }

    map.on('pointerdrag', disableFollow);

    map.on('movestart', () => {
      dragging.current = true;
    })

    map.on('moveend', (event) => {
      dragging.current = true;

      handleDrag(event)
      dragging.current = false;

      const coord = event.map.getView().getCenter()!;
      mouseEndCallbacks.current.forEach(callback => callback(coord));
    });

    map.on('pointermove', (event) => {
      const coords = event.coordinate;

      map.getTargetElement().style.cursor = '';

      const setFocused = (iElem: Interactive | undefined, features: FeatureLike[]) => {
        focused.feature?.onBlur?.(event, focused.args);

        focused.feature = iElem;
        focused.args = features
      }

      const focuseElem = (iElem: Interactive, features: FeatureLike[]) => {
        if (iElem.onHover) {
          map.getTargetElement().style.cursor = 'pointer';

          if (focused.feature === iElem) {
            return true;
          } else if (iElem.onHover?.(event, features)) {
            setFocused(iElem, features);
            return true;
          }
        }
        return false;
      };

      if (!map.getAllLayers()
        .toSorted((left, right) => (right.getZIndex() ?? 0) - (left.getZIndex() ?? 0))
        .find(layer => {
          const iLayer = (layer as unknown as Interactive);

          const features = getFeaturesAtPixel(map, layer, coords, event);
          if (features.length) {
            if (iLayer.onHover || iLayer.onClick || iLayer.onBlur) {
              return focuseElem(iLayer, features)
            } else {
              for (const feature of features.toSorted((left, right) => +getUid(right) - +getUid(left))) {
                const iFeature = (feature as unknown as Interactive);
                if (focuseElem(iFeature, features)) {
                  return true
                }
              }
            }
          }

          return false;
        })) {
        setFocused(undefined, []);
      }
    })

    map.on('click', (event) => {
      const coords = event.coordinate;
      map.getAllLayers()
        .toSorted((left, right) => (right.getZIndex() ?? 0) - (left.getZIndex() ?? 0))
        .find(layer => {
          const iLayer = (layer as unknown as Interactive);

          const features = getFeaturesAtPixel(map, layer, coords, event);
          if (features.length) {
            if (iLayer.onClick) {
              return iLayer.onClick?.(event, features);
            } else {
              for (const feature of features.toSorted((left, right) => +getUid(right) - +getUid(left))) {
                const iFeature = (feature as unknown as Interactive);
                if (iFeature.onClick?.(event, features)) {
                  return true;
                }
              }
            }
          }

          return false;
        })
    })

    return map;
  }, [disableFollow]);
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

  const [currentRecord, setCurrentRecord] = useState<PlanePosContent[][]>(records.map(() => []));

  const [profileScale, setProfileScale] = useState(1);
  const [profileOffset, setProfileOffset] = useState(0);
  const [profileRule1, setProfileRule1] = useState(1000);
  const [profileRule2, setProfileRule2] = useState(1500);
  const [profileRange, setProfileRange] = useState({ min: 0, max: 1 });
  const [profileSlope1, setProfileSlope1] = useState(0);
  const [profileSlope2, setProfileSlope2] = useState(0);
  const [profileSlopeOffset1, setProfileSlopeOffset1] = useState(0);
  const [profileSlopeOffset2, setProfileSlopeOffset2] = useState(0);
  const [recordsCenter, setRecordsCenter] = useState({ x: 0.65, y: 0.65 });
  const [touchdown, setTouchdown] = useState(false);
  const [ground, setGround] = useState(true);

  const resetProfileOffset = useEvent(() => {
    const minGround = currentRecord.reduce((acc, curr) => {
      return curr.reduce((acc, curr) => {
        if (curr.ground < acc) {
          return curr.ground;
        }
        return acc;
      }, acc);
    }, Infinity);
    setProfileOffset(minGround);
  });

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

  // Cruise speed of a new leg. Every leg that was never given a speed of its own is flown at
  // it, so changing the setting re-flies the route instead of leaving the nav log behind.
  const cruiseSpeed = usableSpeed(useSettings(settings => settings.defaultSpeed));
  const previousSpeed = useRef(cruiseSpeed);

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

  const [fuelSettingsOat, setFuelSettingsOat] = useState(20)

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


  const updateNavPropsCB = useEvent((props: Properties, prevCoords: Coordinate, coords: Coordinate) =>
    updateNavProps(deviationCurve, props, prevCoords, coords, fuelCurve)
  )

  /**
   * @brief Re-fly the legs that were never given a speed of their own.
   *
   * A leg carries the speed it is flown at, so that one leg can fly faster than the rest. Until
   * it is changed by hand it holds the cruise speed it was created with, and it follows that
   * setting: the nav log, the map labels and the fuel of the route are recomputed instead of
   * keeping the speed the route was created at.
   */
  useEffect(() => {
    const previous = previousSpeed.current;
    previousSpeed.current = cruiseSpeed;

    if (previous === cruiseSpeed) {
      return;
    }

    setNavData(navData => navData.map(elem => ({
      ...elem,
      properties: elem.properties.map((props, index) => updateNavPropsCB(
        // A hand-set speed is left alone, only the default is replaced.
        (props.ias === previous) ? { ...props, ias: cruiseSpeed } : props,
        elem.coords[index], elem.coords[index + 1]
      ))
    })));
  }, [cruiseSpeed, setNavData, updateNavPropsCB]);

  useEffect(() => {
    if (nextDeviationPreset) {
      const value = nextDeviationPreset;

      if (value === CUSTOM_PRESET) {
        // An unsaved chart keeps the points being edited: only the name changes.
        setNextDeviationPreset(undefined);
        setDeviationPreset(CUSTOM_PRESET)
      } else if (value === NONE_PRESET) {
        setNextDeviationPreset(undefined);
        setDeviationCurve(flatDeviationCurve())
        setDeviationPreset(NONE_PRESET)
      } else {
        const curve = savedDeviationCurves.find(e => e.name === value);

        // See the fuel preset: the list may arrive after the selected preset.
        if (!curve) {
          return;
        }

        setNextDeviationPreset(undefined);

        if (curve.curve.length) {
          setDeviationCurve(curve.curve)
          setDeviationPreset(value)
        }
      }
    }
  }, [nextDeviationPreset, savedDeviationCurves, setDeviationCurve, setDeviationPreset])

  // Stable handler for the "simple" fuel preset popup.
  const createFuelPreset = useEvent((fuel: number) => {
    setFuelCurve([
      [100, [
        [0, [[20, fuel]]],
        [25000, [[20, fuel]]]
      ]],
    ])
    setFuelSettingsOat(20)
    setFuelPreset('custom')
  });

  useEffect(() => {
    if (nextFuelPreset) {
      const value = nextFuelPreset

      if (value === CUSTOM_PRESET) {
        // An unsaved chart keeps the points being edited: only the name changes.
        setNextFuelPreset(undefined);
        setFuelPreset(CUSTOM_PRESET)
      } else if (value === 'simple') {
        setNextFuelPreset(undefined);
        setPopup(<PresetPopup validate={createFuelPreset} />)
      } else {
        const curve = savedFuelCurves.find(e => e.name === value);

        // The preset list may arrive after the selected preset: wait for it instead of
        // dropping the selection, the effect re-runs when the list changes.
        if (!curve) {
          return;
        }

        setNextFuelPreset(undefined);

        if (curve.curve.length) {
          setFuelCurve(curve.curve)
          setFuelPreset(value)
        }
      }
    }
  }, [createFuelPreset, nextFuelPreset, savedFuelCurves, setFuelCurve, setFuelPreset, setPopup])

  useEffect(() => {
    setNavData(navData => navData.map(elem => ({
      ...elem,
      properties: elem.properties.map((props, index) =>
        updateNavProps(deviationCurve, props, elem.coords[index], elem.coords[index + 1], fuelCurve))
    })))
  }, [deviationCurve, fuelCurve])

  useEffect(() => {
    if (cancelRequest) {
      setCancelRequest(false);
      cancel?.();
    }
  }, [cancelRequest, cancel]);

  useEffect(() => {
    if (addNavRequest) {
      setAddNavRequest(false);
      addNav?.();
    }
  }, [addNavRequest, addNav]);

  useEffect(() => {
    const onPlaneRecords = (records: PlaneRecords) => {
      const newActiveRecords = new Map<number, boolean>();
      const newRecords = records.result.map(value => {
        const active = activeRecords.get(value.id) ?? false;

        newActiveRecords.set(value.id, active);
        return { ...value, active: active };
      });
      setActiveRecords(newActiveRecords);
      setRecords(newRecords);
    };

    messageHandler.subscribe("__RECORDS__", onPlaneRecords)
    return () => messageHandler.unsubscribe("__RECORDS__", onPlaneRecords);
  }, [activeRecords])

  useEffect(() => {
    setNavData(oldNavData => {
      let change = false;

      const data = oldNavData.map(elem => ({
        conso: elem.taxiConso + elem.properties.reduce((result, elem) => result + elem.conso, 0),
        dur: elem.taxiTime * 60 + elem.properties.reduce((result, elem) => result + elem.dur.full, 0)
      }));

      const navData = oldNavData.map(elem => {
        if (elem.link === 'None') {
          return elem;
        }

        if (oldNavData.find(elem1 => elem1.id === +elem.link)) {
          return elem;
        }

        change = true;
        return { ...elem, link: 'None' };
      })

      const getData = (id: number): {
        fuel: number,
        dur: number
      } => {
        const index = navData.findIndex(elem => elem.id === id);

        console.assert(index !== -1)
        const elem = navData[index];

        if (elem.link === 'None') {
          return {
            fuel: elem.loadedFuel - data[index].conso,
            dur: elem.departureTime * 60 + data[index].dur
          }
        } else {
          const parent = getData(+elem.link);
          return {
            fuel: parent.fuel - data[index].conso,
            dur: parent.dur + data[index].dur
          }
        }
      }

      const newNavData = navData.map(elem => {
        if (elem.link !== 'None') {
          const data = getData(+elem.link)

          return {
            ...elem,
            departureTime: data.dur / 60,
            loadedFuel: data.fuel
          }
        }

        return elem;
      })

      if (change || newNavData.find((elem, index) => (elem.departureTime !== navData[index].departureTime) || (elem.loadedFuel !== navData[index].loadedFuel))) {
        return newNavData;
      } else {
        return oldNavData;
      }
    })
  }, [navData])

  useEffect(() => {
    window.getRecords();
  }, []);

  const triggerFlash = useEvent((value?: boolean) => {
    if (value ?? true) {
      setFlashKey(key => key + 1);
    }
    setFlash(value ?? true);
  });

  const removeNav = useEvent((id: number) => {
    setNavData(items => {
      const newItems = [...items];
      const deleteIndex = newItems.findIndex((item) => item.id === id);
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
      const index = items.findIndex((item) => item.id === id);
      if (index === -1) {
        return items;
      }

      return items.toSpliced(index, 1, { ...items[index], active: active })
    });
  });

  const editNav = useEvent((id: number, newName: string) => {
    setNavData(items => {
      const index = items.findIndex((item) => item.id === id);
      if (index === -1) {
        return items;
      }

      return items.toSpliced(index, 1, { ...items[index], name: newName })
    })
  });

  const setLoadedFuel = useEvent((id: number, value: number) => {
    setNavData(items => {
      const index = items.findIndex((item) => item.id === id);
      if (index === -1) {
        return items;
      }

      return items.toSpliced(index, 1, { ...items[index], loadedFuel: value })
    })
  });

  const setDepartureTime = useEvent((id: number, value: number) => {
    setNavData(items => {
      const index = items.findIndex((item) => item.id === id);
      if (index === -1) {
        return items;
      }

      // TypeScript modulo is a remainder, not a true modulo, so we need to do some extra work to get a positive result
      const mod = (value: number, modulus: number) => ((value % modulus) + modulus) % modulus;
      return items.toSpliced(index, 1, { ...items[index], departureTime: mod(value, 86_400) })
    })
  });

  const setTaxiTime = useEvent((id: number, value: number) => {
    setNavData(items => {
      const index = items.findIndex((item) => item.id === id);
      if (index === -1) {
        return items;
      }

      return items.toSpliced(index, 1, { ...items[index], taxiTime: value })
    })
  });

  const setTaxiConso = useEvent((id: number, value: number) => {
    setNavData(items => {
      const index = items.findIndex((item) => item.id === id);
      if (index === -1) {
        return items;
      }

      return items.toSpliced(index, 1, { ...items[index], taxiConso: value })
    })
  });

  const setLink = useEvent((id: number, value: string) => {
    setNavData(items => {
      const index = items.findIndex((item) => item.id === id);
      if (index === -1) {
        return items;
      }

      return items.toSpliced(index, 1, { ...items[index], link: value })
    })
  });

  const editNavProperties = useEvent((id: number, properties: ((Properties[]) | ((_props: Properties[]) => (Properties[])))) => {
    setNavData(items => {
      const newItems = items.map(item => ({ ...item }));
      const item = newItems.find((item) => item.id === id);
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
      const index = items.findIndex((item) => item.id === id);
      if (index === -1) {
        return items;
      }

      return items.toSpliced(index, 1, { ...items[index], waypoints: [...names] })
    })
  });

  const reorderNav = useEvent((orders: number[]) => {
    setNavData(data => {
      return orders.map((order, index) => ({ ...data[index], order: order }))
    });
  });

  const removeRecord = useEvent((id: number) => window.removeRecord(id));

  const activeRecord = useEvent((id: number, active: boolean) => {
    const newActiveRecords = new Map(activeRecords);
    newActiveRecords.set(id, active);

    setActiveRecords(newActiveRecords);
    setRecords(records => records.map(value => ({ ...value, active: newActiveRecords.get(value.id) ?? false })));
  });

  const editRecord = useEvent((id: number, newName: string) => {
    window.editRecord(id, newName)
  });
  const registerMouseEnd = useEvent((callback: (_coords: Coordinate) => void) => {
    mouseEndCallbacks.current.push(callback)
  });

  const unregisterMouseEnd = useEvent((callback: (_coords: Coordinate) => void) => {
    mouseEndCallbacks.current.splice(mouseEndCallbacks.current.findIndex(value => value === callback), 1)
  });

  const cancelCB = useEvent(() => {
    setCancelRequest(true)
  });

  const addNavCB = useEvent(() => {
    setAddNavRequest(true);
  });


  const provider = useMemo(() => ({
    map,
    addNav: addNavCB,
    setAddNav,
    cancel: cancelCB,
    registerMouseEnd,
    unregisterMouseEnd,
    setCancel,
    navData,
    setNavData,
    records,
    counterRef,
    flash,
    setFlash,
    flashKey,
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
    profileOffset,
    setProfileScale,
    profileScale,
    recordsCenter,
    setRecordsCenter,
    setProfileRange,
    profileRange,
    setProfileRule1,
    profileRule1,
    setProfileRule2,
    profileRule2,
    followMode,
    setFollowMode,

    setProfileSlope1,
    profileSlope1,
    setProfileSlope2,
    profileSlope2,

    setProfileSlopeOffset1,
    profileSlopeOffset1,
    setProfileSlopeOffset2,
    profileSlopeOffset2,

    enableTouchdown: setTouchdown,
    withTouchdown: touchdown,
    enableGround: setGround,
    withGround: ground,

    updateNavProps: updateNavPropsCB,

    fuelUnit,
    setFuelUnit,

    setSavedFuelCurves,
    savedFuelCurves,
    updateFuelPreset,
    fuelPreset,
    fuelSettingsOat,
    setFuelSettingsOat,

    fuelCurve,
    setFuelCurve,

    setSavedDeviationCurves,
    savedDeviationCurves,

    deviationCurve,
    setDeviationCurve,
    updateDeviationPreset,
    deviationPreset,

    importNavRef,
    importNav
  }), [map,
    addNavCB,
    setAddNav,
    cancelCB,
    registerMouseEnd,
    unregisterMouseEnd,
    setCancel,
    navData,
    setNavData,
    records,
    counterRef,
    flash,
    setFlash,
    flashKey,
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
    profileOffset,
    setProfileScale,
    profileScale,
    recordsCenter,
    setRecordsCenter,
    setProfileRange,
    profileRange,
    setProfileRule1,
    profileRule1,
    setProfileRule2,
    profileRule2,
    followMode,
    setFollowMode,

    setProfileSlope1,
    profileSlope1,
    setProfileSlope2,
    profileSlope2,

    setProfileSlopeOffset1,
    profileSlopeOffset1,
    setProfileSlopeOffset2,
    profileSlopeOffset2,

    setTouchdown,
    touchdown,
    setGround,
    ground,

    updateNavPropsCB,

    fuelUnit,
    setFuelUnit,

    setSavedFuelCurves,
    savedFuelCurves,
    updateFuelPreset,
    fuelPreset,
    fuelSettingsOat,
    setFuelSettingsOat,

    fuelCurve,
    setFuelCurve,

    setSavedDeviationCurves,
    savedDeviationCurves,

    deviationCurve,
    setDeviationCurve,
    updateDeviationPreset,
    deviationPreset,

    importNavRef,
    importNav
  ]);

  mapSettingsStore ??= createStore(() => provider);
  const store = mapSettingsStore;

  useLayoutEffect(() => {
    store.setState(provider, true);
  }, [provider, store]);

  useEffect(() => {
    if (profileOffset === 0 && currentRecord.length) {
      resetProfileOffset();
    }
  }, [currentRecord, profileOffset, resetProfileOffset])

  return children;
};

export default MapSettingsInitializer;
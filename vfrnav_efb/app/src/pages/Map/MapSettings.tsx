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
import { Deviation, ExportNavRecord, FuelUnit, getFuelConsumption, h125Curve, FuelPoint, Properties, Alt } from '@shared/NavData';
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

  savedFuelCurves: [string, number, [number, FuelPoint[]][]][]
  setSavedFuelCurves: Dispatch<SetStateAction<[string, number, [number, FuelPoint[]][]][]>>,
  fuelSettingsOat: number,
  setFuelSettingsOat: Dispatch<SetStateAction<number>>,

  fuelCurve: [number, FuelPoint[]][]
  setFuelCurve: Dispatch<SetStateAction<[number, FuelPoint[]][]>>,
  updateFuelPreset: (_name: string, _user?: boolean) => void,
  fuelPreset: string,

  savedDeviationCurves: [string, number, [Alt, number][]][]
  setSavedDeviationCurves: Dispatch<SetStateAction<[string, number, [Alt, number][]][]>>,

  deviationCurve: [Alt, number][]
  setDeviationCurve: Dispatch<SetStateAction<[Alt, number][]>>,
  updateDeviationPreset: (_name: string, _user?: boolean) => void,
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

const updateFuel = (fuelCurve: [number, FuelPoint[]][], props: Properties): Properties => {
  const fuelConsumption = getFuelConsumption({ fuelCurve, oat: props.oat, altitude: props.altitude })

  return {
    ...props, vor: { ...props.vor }, wind: { ...props.wind },
    dur: { ...props.dur },
    conso: fuelConsumption / 3600 * props.dur.full,
  }
}

const updateNavProps = (deviationCurve: Deviation[], props: Properties, prevCoords: Coordinate, coords: Coordinate, fuelCurve?: [number, FuelPoint[]][]): Properties => {
  const { ias, oat, altitude, wind, magVar } = props;
  const { direction, speed: windVel } = wind;
  const windDir = direction > 180 ? direction - 180 : direction + 180;

  const vector = [coords[0] - prevCoords[0], coords[1] - prevCoords[1]];
  const angle = Math.atan2(vector[1], vector[0]) * 180 / Math.PI;
  let TC = 90 - angle;

  if (TC < 0) {
    TC += 360;
  }

  const dist = getLength(new LineString([prevCoords, coords])) * 0.0005399568;

  const tas = ias * Math.sqrt(0.945085118 + altitude * 4.635453591185e-5 + oat / 273.15)

  const WCA = Math.asin(Math.max(-1, Math.min(1, windVel * Math.sin((TC - windDir) * (Math.PI / 180)) / tas))) * (180 / Math.PI)
  const MH = (TC + magVar) % 360;
  const [CH, dev] = (() => {
    const value = (() => {
      const value = (MH + WCA) % 360
      if (value < 0) {
        return value + 360;
      }

      return value;
    })();
    const devIndex = deviationCurve.findIndex(elem => elem[0] > value)

    if (devIndex === -1) {
      if (value === deviationCurve[0][0]) {
        return [(value + deviationCurve[0][1]) % 360, deviationCurve[0][1]];
      } else {
        console.assert(value === deviationCurve[deviationCurve.length - 1][0])
        return [(value + deviationCurve[deviationCurve.length - 1][1]) % 360, deviationCurve[deviationCurve.length - 1][1]];
      }
    } else {
      const index = devIndex - 1;
      console.assert(index >= 0);

      const x = value - deviationCurve[index][0]
      const slope = (deviationCurve[index + 1][1] - deviationCurve[index][1]) / (deviationCurve[index + 1][0] - deviationCurve[index][0])
      const dev = slope * x + deviationCurve[index][1];
      return [(value + dev) % 360, dev];
    }
  })()

  const GS = tas * Math.cos(WCA * (Math.PI / 180)) + windVel * Math.cos((TC - windDir) * (Math.PI / 180));
  const dur = dist * 3600 / GS;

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

  const [savedFuelCurves, setSavedFuelCurves] = useState<[string, number, [number, FuelPoint[]][]][]>([
    ['real h125', 0, h125Curve]
  ])
  const [fuelCurve, setFuelCurve] = useState<[number, FuelPoint[]][]>(
    savedFuelCurves.length
      ? savedFuelCurves[0][2]
      : [[100, [
        [0, [[20, 145]]],
        [25000, [[20, 145]]]
      ]]])

  const [fuelPreset, setFuelPreset] = useState(savedFuelCurves.length ? savedFuelCurves[0][0] : 'custom')
  const [nextFuelPreset, setNextFuelPreset] = useState<{
    value: string,
    user?: boolean
  } | undefined>(undefined)
  const updateFuelPreset = useEvent((value: string, user?: boolean) => {
    setNextFuelPreset({ value, user })
  })

  const [fuelSettingsOat, setFuelSettingsOat] = useState(20)

  const [savedDeviationCurves, setSavedDeviationCurves] = useState<[string, number, [number, number][]][]>([])
  const [deviationCurve, setDeviationCurve] = useState<[number, number][]>(
    savedDeviationCurves.length
      ? savedDeviationCurves[0][2]
      : [
        [0, 0],
        [360, 0]
      ])
  const [deviationPreset, setDeviationPreset] = useState(savedDeviationCurves.length ? savedDeviationCurves[0][0] : 'none')
  const [nextDeviationPreset, setNextDeviationPreset] = useState<{
    value: string,
    user?: boolean
  } | undefined>(undefined)
  const updateDeviationPreset = useEvent((value: string, user?: boolean) => {
    setNextDeviationPreset({ value, user });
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

  useEffect(() => {
    if (nextDeviationPreset) {
      const { value, user } = nextDeviationPreset;

      if (value === 'custom') {
        setNextDeviationPreset(undefined);
        setDeviationPreset('custom')
      } else if (value === 'none') {
        setNextDeviationPreset(undefined);
        setDeviationCurve([[0, 0], [360, 0]])
        setDeviationPreset('none')

        if ((user ?? true)) {
          window.setDefaultDeviationPreset(value, (new Date()).getTime())
        }
      } else {
        const curve = savedDeviationCurves.find(e => e[0] === value);

        // See the fuel preset: the list may arrive after the selected preset.
        if (!curve) {
          return;
        }

        setNextDeviationPreset(undefined);

        if (curve[2].length) {
          setDeviationCurve(curve[2])
          setDeviationPreset(value)

          if ((user ?? true)) {
            window.setDefaultDeviationPreset(value, (new Date()).getTime())
          }
        }
      }
    }
  }, [nextDeviationPreset, savedDeviationCurves])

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
      const { value, user } = nextFuelPreset

      if (value === 'custom') {
        setNextFuelPreset(undefined);
        setFuelPreset('custom')
      } else if (value === 'simple') {
        setNextFuelPreset(undefined);
        setPopup(<PresetPopup validate={createFuelPreset} />)
      } else {
        const curve = savedFuelCurves.find(e => e[0] === value);

        // The preset list may arrive after the selected preset: wait for it instead of
        // dropping the selection, the effect re-runs when the list changes.
        if (!curve) {
          return;
        }

        setNextFuelPreset(undefined);

        if (curve[2].length) {
          setFuelCurve(curve[2])
          setFuelPreset(value)

          if ((user ?? true)) {
            window.setDefaultFuelPreset(value, (new Date()).getTime())
          }
        }
      }
    }
  }, [createFuelPreset, nextFuelPreset, savedFuelCurves, setPopup])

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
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

import { Collection, Map as olMap } from 'ol';
import { Dispatch, JSXElementConstructor, PropsWithChildren, ReactElement, RefObject, SetStateAction, useCallback, useEffect, useMemo, useRef, useState, useLayoutEffect } from 'react';
import { NavData } from './MapMenu/Menus/Nav';
import BaseLayer from "ol/layer/Base";
import { defaults } from "ol/interaction/defaults";
import { Coordinate } from "ol/coordinate";
import { FeatureLike } from "ol/Feature";
import { PlanePosContent, PlaneRecord, PlaneRecords } from '@shared/PlanPos';
import { useSettings } from '@Settings/SettingsStore';
import { ExportNavRecord, FuelUnit, Properties } from '@shared/NavData';
import type { SharedSettings } from '@shared/Settings';
import { DeviationCurve, DeviationPreset, FuelCurve, FuelPreset, usableSpeed } from '@shared/Settings';
import { PresetPopup } from '@pages/NavLog/Settings/Fuel/PresetPopup';
import { useEvent } from 'react-use-event-hook';
import { createStore, StoreApi, useStore } from 'zustand';
import { useShallow } from 'zustand/shallow';
import { translate } from '@shared/i18n/I18nContext';
import { messageHandler } from '@shared/MessageHandler';
import {
  CUSTOM_PRESET,
  FUEL_PRESET_MAX_ALTITUDE,
  FUEL_PRESET_MIN_ALTITUDE,
  FUEL_SETTINGS_DEFAULT_OAT,
  MILLISECONDS_PER_MINUTE,
  NONE_PRESET,
  SECONDS_PER_DAY,
  flatDeviationCurve,
  handleMapClick,
  handleMapDrag,
  handleMapPointerMove,
  updateNavProps,
} from './MapSettingsHelpers';
import type { FollowMode, Interactive, MapSettings } from './MapSettingsTypes';
export type { FollowMode, Interactive, MapSettings } from './MapSettingsTypes';

const DEFAULT_PROFILE_RULE_1 = 1000;
const DEFAULT_PROFILE_RULE_2 = 1500;

let mapSettingsStore: StoreApi<MapSettings> | undefined;
export const useMapSettings = <T,>(selector: (_settings: MapSettings) => T): T => {
  if (!mapSettingsStore) {
    throw new Error(translate('map.error.storeNotInitialized'));
  }

  return useStore(mapSettingsStore, selector);
};

export const useMapSubSettings = <T,>(selector: (_settings: MapSettings) => T): T => useMapSettings(useShallow(selector));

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
  const updateFuelPreset = useCallback((value: string) => {
    setNextFuelPreset(value)
  }, [])

  const [fuelSettingsOat, setFuelSettingsOat] = useState(FUEL_SETTINGS_DEFAULT_OAT)

  const [nextDeviationPreset, setNextDeviationPreset] = useState<string | undefined>(undefined)
  const updateDeviationPreset = useCallback((value: string) => {
    setNextDeviationPreset(value);
  }, [])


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
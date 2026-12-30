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

import { Map as olMap, MapBrowserEvent, MapEvent } from 'ol';
import { Dispatch, RefObject, SetStateAction } from 'react';
import { NavData } from './MapMenu/Menus/Nav';
import { Coordinate } from 'ol/coordinate';
import { FeatureLike } from 'ol/Feature';
import { PlanePosContent, PlaneRecord } from '@shared/PlanPos';
import { FuelUnit, Properties } from '@shared/NavData';
import { DeviationCurve, DeviationPreset, FuelCurve, FuelPreset } from '@shared/Settings';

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

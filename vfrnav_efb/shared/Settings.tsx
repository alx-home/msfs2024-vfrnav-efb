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

import { Alt, FuelPoint, h125Curve } from "./NavData";
import { GenRecord } from "./Types";
const FULL_TURN_DEGREES = 360;

/**
 * @brief Consumption of an aircraft at one thrust level.
 *
 * Each entry is the thrust percentage and its table, giving the consumption for an altitude
 * and a temperature.
 */
export type FuelCurve = [number, FuelPoint[]][];

/** @brief Magnetic deviation against the indicated heading, in degrees. */
export type DeviationCurve = [Alt, number][];

/** @brief Saved consumption chart, kept under a name the user chooses. */
export interface FuelPreset {
  name: string,
  curve: FuelCurve
}

/** @brief Saved deviation chart, kept under a name the user chooses. */
export interface DeviationPreset {
  name: string,
  curve: DeviationCurve
}

export interface LayerSetting {
  active: boolean,
  enabled: boolean,
  minZoom?: number,
  maxZoom?: number
}

export interface AirportLayerOptions {
  hardRunway: boolean
  softRunway: boolean
  waterRunway: boolean
  private: boolean
  helipads: boolean
}

export interface Color {
  red: number
  green: number
  blue: number
  alpha: number
};

export interface SyncChoice {
  /** @brief Setting or leaf path this choice applies to, such as `azba` or `azba.minZoom`.
   *
   * A path covers the leaves below it, so `azba` drives `azba.enabled` unless a row declares
   * that leaf itself, see `azba.minZoom` and the visibility rows. */
  name: string,

  /** @brief Exchange this setting with the other clients through the server. */
  global: boolean,

  /** @brief Share this setting with the other instances of the same client type. */
  local: boolean
}

export interface SyncedSettings {
  defaultSpeed: number,
  SIAAuth: string,
  SIAAddr: string,
  SIAAZBAAddr: string,
  SIAAZBADateAddr: string,

  azba: LayerSetting,
  plane: LayerSetting,
  airports: LayerSetting & AirportLayerOptions,
  OACI: LayerSetting,
  germany: LayerSetting,
  openaipmaps: LayerSetting,
  openflightmaps: LayerSetting,
  openflightmapsBase: LayerSetting,
  USSectional: LayerSetting,
  USIFRHigh: LayerSetting,
  USIFRLow: LayerSetting,
  opentopo: LayerSetting,
  mapforfree: LayerSetting,
  googlemap: LayerSetting,
  openstreet: LayerSetting,

  /* The charts of the aircraft travel like the other settings: the presets themselves, so a
   * client installed later finds the ones the others saved, the chart in use — saved preset or
   * not — and the preset selected, which is restored on start-up. */
  fuelPresets: FuelPreset[],
  fuelPreset: string,
  fuelCurve: FuelCurve,
  deviationPresets: DeviationPreset[],
  deviationPreset: string,
  deviationCurve: DeviationCurve,

  /* How each row travels, by setting or leaf path. Always exchanged, so that every client
   * agrees on what is shared, including these choices themselves. An entry is only written
   * for a row the user touched, the others falling back to `defaultChoiceOf`. */
  sync: SyncChoice[],
};

export interface SharedSettings extends SyncedSettings {
  map: {
    text: {
      maxSize: number,
      minSize: number,
      borderSize: number,
      color: Color,
      borderColor: Color,
    },
    azba: {
      inactiveHighColor: Color,
      inactiveLowColor: Color,
      activeHighColor: Color,
      activeLowColor: Color,
      range: number
    },
    markerSize: number
  },
};

export interface SetEfbMode {
  __SET_EFB_MODE__: true,
  mode2D: boolean
};

export const SetEfbModeRecord = GenRecord<SetEfbMode>({
  __SET_EFB_MODE__: true,
  mode2D: true
}, {});

export interface SetPanelSize {
  __SET_PANEL_SIZE__: true,

  enabled: boolean,
  x: number,
  y: number,
  width: number,
  height: number,
  borderScale: number,
  dpiScale: number,
  menuDpiScale: number,
  captionBar: boolean
};

export const SetPanelSizeRecord = GenRecord<SetPanelSize>({
  __SET_PANEL_SIZE__: true,

  enabled: false,
  x: 0,
  y: 0,
  width: 1,
  height: 1,
  borderScale: 1,
  dpiScale: 1,
  menuDpiScale: 1,
  captionBar: true
}, {});

export interface GetPanelSize {
  __GET_PANEL_SIZE__: true,
};

export const GetPanelSizeRecord = GenRecord<GetPanelSize>({
  __GET_PANEL_SIZE__: true,
}, {});

/** @brief Request or return the simulator's shared cockpit-tablet keyboard shortcut. */
export interface TabletShortcutMessage {
  __TABLET_SHORTCUT__: true,

  action: "get" | "set" | "response",
  shortcut: string,
  error: string
};

export const TabletShortcutMessageRecord = GenRecord<TabletShortcutMessage>({
  __TABLET_SHORTCUT__: true,

  action: "get",
  shortcut: "",
  error: ""
}, {});

/** @brief Operations accepted by the EFB joystick binding request. */
export type TabletJoystickAction = "get" | "capture" | "cancel" | "clear";

/** @brief Request joystick binding operations and correlate responses by request ID. */
export interface TabletJoystickMessage {
  __TABLET_JOYSTICK__: true,

  action: TabletJoystickAction | "response",
  requestId: number,
  binding: string,
  error: string
};

export const TabletJoystickMessageRecord = GenRecord<TabletJoystickMessage>({
  __TABLET_JOYSTICK__: true,

  action: "get",
  requestId: 0,
  binding: "",
  error: ""
}, {});

export interface CleanPlaneRecords {
  __CLEAN_PLANE_RECORDS__: true
};

export const CleanPlaneRecordsRecord = GenRecord<CleanPlaneRecords>({
  __CLEAN_PLANE_RECORDS__: true
}, {});

const LayerRecord = GenRecord<LayerSetting>({
  active: true,
  enabled: true
}, {
  maxZoom: { optional: true, record: 'number' },
  minZoom: { optional: true, record: 'number' },
})

const SyncChoiceRecord = GenRecord<SyncChoice>({
  name: '',
  global: true,
  local: true
}, {})

/**
 * @brief Record of a saved chart.
 *
 * The curve itself is a table of pairs whose inner layout the record never rebuilds: it is
 * carried as it is, only the boundaries of the arrays are described. That is enough for the
 * transport (`reduce`) and for the synchronisation, which treats the whole list as one leaf.
 */
const FuelPresetRecord = GenRecord<FuelPreset>({
  name: '',
  curve: []
}, {
  curve: { array: true, record: { array: true, record: 'number' } }
})

const DeviationPresetRecord = GenRecord<DeviationPreset>({
  name: '',
  curve: []
}, {
  curve: { array: true, record: { array: true, record: 'number' } }
})

export const SharedSettingsRecord = GenRecord<SharedSettings>({
  defaultSpeed: 95,
  SIAAuth: __SIA_AUTH__,
  SIAAddr: __SIA_ADDR__,
  SIAAZBAAddr: __SIA_AZBA_ADDR__,
  SIAAZBADateAddr: __SIA_AZBA_DATE_ADDR__,

  airports: {
    helipads: false,
    waterRunway: true,
    hardRunway: true,
    softRunway: true,
    private: false,
    enabled: true,
    active: true,
    minZoom: 8
  },
  azba: {
    enabled: true,
    active: true,
    minZoom: 0,
    maxZoom: 12
  },
  plane: {
    enabled: false,
    active: false,
  },
  OACI: {
    enabled: true,
    active: true,
    minZoom: 0,
    maxZoom: 12
  },
  germany: {
    enabled: true,
    active: false,
  },
  openaipmaps: {
    enabled: false,
    active: false,
  },
  openflightmaps: {
    enabled: true,
    active: false,
  },
  openflightmapsBase: {
    enabled: true,
    active: false,
  },
  USSectional: {
    enabled: true,
    active: false
  },
  USIFRHigh: {
    enabled: false,
    active: false
  },
  USIFRLow: {
    enabled: false,
    active: false
  },
  opentopo: {
    enabled: true,
    active: false
  },
  mapforfree: {
    enabled: true,
    active: false
  },
  googlemap: {
    enabled: true,
    active: true
  },
  openstreet: {
    enabled: true,
    active: false
  },

  fuelPresets: [
    {
      name: 'real h125',
      curve: h125Curve
    }
  ],
  fuelPreset: 'real h125',
  fuelCurve: h125Curve,
  deviationPresets: [],
  deviationPreset: 'none',
  deviationCurve: [[0, 0], [FULL_TURN_DEGREES, 0]],

  map: {
    azba: {
      inactiveHighColor: {
        red: 0,
        green: 180,
        blue: 255,
        alpha: 0.1
      },
      inactiveLowColor: {
        red: 0,
        green: 180,
        blue: 255,
        alpha: 0.2
      },
      activeHighColor: {
        red: 255,
        green: 0,
        blue: 0,
        alpha: 0.1
      },
      activeLowColor: {
        red: 255,
        green: 0,
        blue: 0,
        alpha: 0.2
      },
      range: 20
    },
    text: {
      maxSize: 22,
      minSize: 10,
      borderSize: 10,
      color: {
        red: 31,
        green: 41,
        blue: 55,
        alpha: 0.8
      },
      borderColor: {
        red: 255,
        green: 255,
        blue: 255,
        alpha: 0.8
      },
    },
    markerSize: 50
  },

  sync: []
}, {
  azba: LayerRecord,
  plane: LayerRecord,
  airports: LayerRecord,
  OACI: LayerRecord,
  germany: LayerRecord,
  openaipmaps: LayerRecord,
  openflightmaps: LayerRecord,
  openflightmapsBase: LayerRecord,
  USSectional: LayerRecord,
  USIFRHigh: LayerRecord,
  USIFRLow: LayerRecord,
  opentopo: LayerRecord,
  mapforfree: LayerRecord,
  googlemap: LayerRecord,
  openstreet: LayerRecord,

  fuelPresets: { array: true, record: FuelPresetRecord },
  deviationPresets: { array: true, record: DeviationPresetRecord },

  // A chart is carried whole, as one leaf: its points are never merged one by one.
  fuelCurve: { array: true, record: { array: true, record: 'number' } },
  deviationCurve: { array: true, record: { array: true, record: 'number' } },

  sync: { array: true, record: SyncChoiceRecord }
})

/**
 * @brief Cruise speed a route is flown at, from the speed setting.
 *
 * An unset speed — a cleared field, or a `0` written by an older release — means "the default
 * of a new route": a route flown at 0 kn would have no true airspeed, no wind correction and no
 * nav log at all. The setting itself keeps what the user typed, so the field can stay empty and
 * show its placeholder.
 *
 * @param value Speed held by the settings.
 *
 * @returns The speed to fly a route at.
 */
export const usableSpeed = (value: number) =>
  (Number.isFinite(value) && (value > 0))
    ? value
    : SharedSettingsRecord.defaultValues.defaultSpeed;

/**
 * @brief A fresh copy of the default settings.
 *
 * Copied down to the arrays, so the defaults themselves can never be modified by whoever
 * writes the returned object: the settings are edited in place by reference.
 *
 * @returns The default value of every setting.
 */
export const defaultSharedSettings = (): SharedSettings =>
  structuredClone(SharedSettingsRecord.defaultValues) as SharedSettings;

export interface Settings {
  __SETTINGS__: true,

  id: number,
  result: SharedSettings
};

export const SettingsRecord = GenRecord<Settings>({
  __SETTINGS__: true,

  id: -1,
  result: SharedSettingsRecord.defaultValues
}, {
  result: SharedSettingsRecord
})

export interface SetSettings {
  __SET_SETTINGS__: true,

  value: SharedSettings
};

export const SetSettingsRecord = GenRecord<SetSettings>({
  __SET_SETTINGS__: true,

  value: SharedSettingsRecord.defaultValues
}, {
  value: SharedSettingsRecord
})

export interface GetSettings {
  __GET_SETTINGS__: true,

  id: number
};

export const GetSettingsRecord = GenRecord<GetSettings>({
  __GET_SETTINGS__: true,

  id: -1
}, {})
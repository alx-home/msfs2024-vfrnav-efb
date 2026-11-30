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

import { GenRecord } from "./Types";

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

export interface SyncedSettings {
  defaultSpeed: number,
  SIAAuth: string,
  SIAAddr: string,
  SIAAZBAAddr: string,
  SIAAZBADateAddr: string,
};

export interface SharedSettings extends SyncedSettings {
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

/** @brief Request joystick binding operations and correlate responses by request ID. */
export interface TabletJoystickMessage {
  __TABLET_JOYSTICK__: true,

  action: "get" | "capture" | "cancel" | "clear" | "response",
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
  }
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
})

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
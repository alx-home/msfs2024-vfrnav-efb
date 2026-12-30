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

import { Dispatch, JSXElementConstructor, PropsWithChildren, ReactElement, RefObject, SetStateAction, useCallback, useEffect, useLayoutEffect, useMemo, useState, useRef } from 'react';
import { createStore, StoreApi } from 'zustand';
import { useStore } from 'zustand/react';
import { useEvent } from 'react-use-event-hook';
import { GlobalSettings, Settings } from "./Settings";
import { useSIAZBA } from "./SIAAZBA";
import { useSIAPDF } from "./SiaPDF";

import { AirportLayerOptions, Color, LayerSetting, SharedSettings, SharedSettingsRecord, SyncChoice } from "@shared/Settings";
import {
  SyncedSettingsMessage, SyncedSnapshot, choiceOf, encodeSynced, isSharedPath, isSyncedPath, knownSyncedPaths,
  knownSyncedDate, mergeLocalSynced, mergeSynced, overlaySynced, parseSyncedSnapshot, seedSyncedSnapshot,
  serializeSyncedSnapshot, stampSyncedSettings
} from "@shared/SyncedSettings";
import { loadSyncedSnapshot, saveSyncedSnapshot, syncedSettingsChannel } from "./SyncedSettingsStorage";
import { syncChoices } from "./SyncChoices";
import { deepEquals } from "@shared/Types";
import { Src } from '@pages/Charts/ChartsPage';

let settingsStore: StoreApi<GlobalSettings> | undefined;

export const useSettings = <T,>(selector: (_settings: GlobalSettings) => T): T => {
  if (!settingsStore) {
    throw new Error('Settings store has not been initialized');
  }

  return useStore(settingsStore, selector);
};

const useLayer = (layer: keyof SharedSettings, sharedSettings: SharedSettings, setSharedSettings: Dispatch<SetStateAction<SharedSettings>>) => {
  const setActive = useCallback((value: boolean) => setSharedSettings(settings => ({ ...settings, [layer]: { ...(settings[layer] as object), active: value } })), [layer, setSharedSettings]);
  const setEnabled = useCallback((value: boolean) => setSharedSettings(settings => ({ ...settings, [layer]: { ...(settings[layer] as object), enabled: value, active: value } })), [layer, setSharedSettings]);
  const setMaxZoom = useCallback((value: number) => setSharedSettings(settings => ({ ...settings, [layer]: { ...(settings[layer] as object), maxZoom: value } })), [layer, setSharedSettings]);
  const setMinZoom = useCallback((value: number) => setSharedSettings(settings => ({ ...settings, [layer]: { ...(settings[layer] as object), minZoom: value } })), [layer, setSharedSettings]);

  const layerSettings = sharedSettings[layer] as LayerSetting;
  return useMemo(() => ({
    ...layerSettings,
    setActive,
    setEnabled,
    setMaxZoom,
    setMinZoom,
  }), [setActive, setEnabled, setMaxZoom, setMinZoom, layerSettings]);
};


const useAirportLayer = (sharedSettings: SharedSettings, setSharedSettings: Dispatch<SetStateAction<SharedSettings>>) => {
  const layer = useLayer('airports', sharedSettings, setSharedSettings);

  const enableHardRunway = useCallback((value: boolean) => setSharedSettings(settings => ({ ...settings, airports: { ...settings['airports'], hardRunway: value } })), [setSharedSettings]);
  const enableSoftRunway = useCallback((value: boolean) => setSharedSettings(settings => ({ ...settings, airports: { ...settings['airports'], softRunway: value } })), [setSharedSettings]);
  const enableWaterRunway = useCallback((value: boolean) => setSharedSettings(settings => ({ ...settings, airports: { ...settings['airports'], waterRunway: value } })), [setSharedSettings]);
  const enablePrivate = useCallback((value: boolean) => setSharedSettings(settings => ({ ...settings, airports: { ...settings['airports'], private: value } })), [setSharedSettings]);
  const enableHelipads = useCallback((value: boolean) => setSharedSettings(settings => ({ ...settings, airports: { ...settings['airports'], helipads: value } })), [setSharedSettings]);

  const airports = sharedSettings.airports as AirportLayerOptions;
  return useMemo(() => ({
    ...airports,
    ...layer,

    enableHardRunway,
    enableSoftRunway,
    enableWaterRunway,
    enablePrivate,
    enableHelipads,
  }), [enableHardRunway, enableHelipads, enablePrivate, enableSoftRunway, enableWaterRunway, layer, airports]);
};

const SMALL_PANEL_HEIGHT = 700;

const useSyncedStoreState = (
  sharedSettings: SharedSettings,
  setSharedSettings: Dispatch<SetStateAction<SharedSettings>>
) => {
  const [initialSynced] = useState(loadSyncedSnapshot);
  const syncedStamps = useRef<SyncedSnapshot>(initialSynced);
  /** @brief Highest date the server acknowledged, per leaf path. */
  const syncedAcked = useRef<Record<string, number>>({});
  /** @brief Whether the stored settings arrived, before which nothing may be published. */
  const settingsLoaded = useRef(false);
  /** @brief Latest settings, the reference every change is computed from. */
  const latestSettings = useRef<SharedSettings>(sharedSettings);
  /** @brief Last change written to the server's settings file. */
  const lastSent = useRef<SharedSettings>(sharedSettings);
  /** @brief Choices of the previous publication, to tell what was just switched on. */
  const lastChoices = useRef<readonly SyncChoice[]>([]);

  /**
   * @brief Publish the leaves that changed locally, and only those.
   *
   * The whole settings are stamped and persisted locally, but only the exchanged leaves go
   * to the other clients: the others are owned by this client and never leave it. Every
   * leaf carries its own timestamp, so the peers merge the settings field by field, however
   * deep, and a leaf the server already acknowledged is not sent again — unless its setting
   * was just switched on, in which case its values were never received by anyone and are
   * sent again whatever the server already acknowledged.
   *
   * @param settings Current settings of this client.
   */
  const publishSynced = useEvent((settings: SharedSettings) => {
    const stamps = syncedStamps.current;
    const changed = stampSyncedSettings(stamps, settings);

    if (changed.length) {
      saveSyncedSnapshot(stamps, settings);
    }

    // Only the settings switched to global go to the other clients; the local copy above
    // still follows everything this client does. The choices themselves are exchanged, so
    // every client ends up with the same ones.
    const choices = syncChoices(settings);
    const previous = lastChoices.current;
    lastChoices.current = choices;

    const entries = encodeSynced(stamps)
      .filter(entry => isSharedPath(entry.name, choices))
      .filter(entry => !choiceOf(previous, entry.name).global
        || ((syncedAcked.current[entry.name] ?? 0) < entry.date));

    if (entries.length) {
      void window.syncSettings?.(entries, knownSyncedDate(stamps)).catch(() => undefined);
    }
  });

  /**
   * @brief Ask the server for the leaves this client does not know yet.
   *
   * The request carries the date of the last sync, so the server only answers with what is
   * newer: a client that already converged transfers nothing at all, which matters because the
   * request is repeated on every reconnection. A full request (`since` of 0) is only needed by
   * a client that has nothing to compare against, and it is answered with the whole snapshot.
   *
   * @param full Ask for the whole snapshot instead of the leaves changed since the last sync.
   */
  const requestSynced = useEvent((full = false) => {
    void window.syncSettings?.([], full ? 0 : knownSyncedDate(syncedStamps.current));
  });

  /**
   * @brief Apply a settings change and publish the leaves it touched.
   *
   * The change is computed from `latestSettings` and mirrored there before the state update,
   * so several changes in the same tick compose. Having the publication here, instead of an
   * effect watching the state, avoids a needless render pass after every change.
   */
  const applySettings = useEvent((action: SetStateAction<SharedSettings>) => {
    const next = (typeof action === 'function') ? action(latestSettings.current) : action;

    latestSettings.current = next;
    setSharedSettings(next);

    if (settingsLoaded.current) {
      publishSynced(next);
    }

    if (!deepEquals(next, lastSent.current)) {
      lastSent.current = next;
      void window.setSettings?.(next);
    }
  });
  return {
    syncedStamps, syncedAcked, settingsLoaded, latestSettings, lastSent, lastChoices,
    publishSynced, requestSynced, applySettings
  };
};

const useSettingsActions = (
  sharedSettings: SharedSettings,
  applySettings: (_action: SetStateAction<SharedSettings>) => void
) => {
  const setDefaultSpeed = useEvent((value: number) => applySettings(settings => ({ ...settings, defaultSpeed: value })));
  const setAdjustHeading = useEvent((value: boolean) => applySettings(settings => ({ ...settings, adjustHeading: value })));
  const setAdjustTime = useEvent((value: boolean) => applySettings(settings => ({ ...settings, adjustTime: value })));
  const setMarkerSize = useEvent((value: number) => applySettings(settings => ({ ...settings, map: { ...settings.map, markerSize: value } })));

  const setTextMaxSize = useEvent((value: number) => applySettings(settings => ({ ...settings, map: { ...settings.map, text: { ...settings.map.text, maxSize: value } } })));
  const setTextMinSize = useEvent((value: number) => applySettings(settings => ({ ...settings, map: { ...settings.map, text: { ...settings.map.text, minSize: value } } })));
  const setTextBorderSize = useEvent((value: number) => applySettings(settings => ({ ...settings, map: { ...settings.map, text: { ...settings.map.text, borderSize: value } } })));
  const setTextColor = useEvent((value: SetStateAction<Color>) => {
    if (typeof value === 'function') {
      applySettings(settings => ({ ...settings, map: { ...settings.map, text: { ...settings.map.text, color: value(settings.map.text.color) } } }))
    } else {
      applySettings(settings => ({ ...settings, map: { ...settings.map, text: { ...settings.map.text, color: value } } }))
    }
  });
  const setTextBorderColor = useEvent((value: SetStateAction<Color>) => {
    if (typeof value === 'function') {
      applySettings(settings => ({ ...settings, map: { ...settings.map, text: { ...settings.map.text, borderColor: value(settings.map.text.borderColor) } } }))
    } else {
      applySettings(settings => ({ ...settings, map: { ...settings.map, text: { ...settings.map.text, borderColor: value } } }))
    }
  });
  const setAZBAActiveHighColor = useEvent((value: SetStateAction<Color>) => {
    if (typeof value === 'function') {
      applySettings(settings => ({ ...settings, map: { ...settings.map, azba: { ...settings.map.azba, activeHighColor: value(settings.map.azba.activeHighColor) } } }))
    } else {
      applySettings(settings => ({ ...settings, map: { ...settings.map, azba: { ...settings.map.azba, activeHighColor: value } } }))
    }
  });
  const setAZBAActiveLowColor = useEvent((value: SetStateAction<Color>) => {
    if (typeof value === 'function') {
      applySettings(settings => ({ ...settings, map: { ...settings.map, azba: { ...settings.map.azba, activeLowColor: value(settings.map.azba.activeLowColor) } } }))
    } else {
      applySettings(settings => ({ ...settings, map: { ...settings.map, azba: { ...settings.map.azba, activeLowColor: value } } }))
    }
  });
  const setAZBAInactiveHighColor = useEvent((value: SetStateAction<Color>) => {
    if (typeof value === 'function') {
      applySettings(settings => ({ ...settings, map: { ...settings.map, azba: { ...settings.map.azba, inactiveHighColor: value(settings.map.azba.inactiveHighColor) } } }))
    } else {
      applySettings(settings => ({ ...settings, map: { ...settings.map, azba: { ...settings.map.azba, inactiveHighColor: value } } }))
    }
  });
  const setAZBAInactiveLowColor = useEvent((value: SetStateAction<Color>) => {
    if (typeof value === 'function') {
      applySettings(settings => ({ ...settings, map: { ...settings.map, azba: { ...settings.map.azba, inactiveLowColor: value(settings.map.azba.inactiveLowColor) } } }))
    } else {
      applySettings(settings => ({ ...settings, map: { ...settings.map, azba: { ...settings.map.azba, inactiveLowColor: value } } }))
    }
  });

  const setAZBARange = useEvent((value: number) => applySettings(settings => ({ ...settings, map: { ...settings.map, azba: { ...settings.map.azba, range: value } } })));

  const airportsSetting = useAirportLayer(sharedSettings, applySettings);
  const azbaSetting = useLayer('azba', sharedSettings, applySettings);
  const planeSetting = useLayer('plane', sharedSettings, applySettings);
  const OACISetting = useLayer('OACI', sharedSettings, applySettings);
  const germanySetting = useLayer('germany', sharedSettings, applySettings);
  const openaipmapsSettings = useLayer('openaipmaps', sharedSettings, applySettings);
  const openflightmapsSettings = useLayer('openflightmaps', sharedSettings, applySettings);
  const openflightmapsBaseSettings = useLayer('openflightmapsBase', sharedSettings, applySettings);
  const USSectionalSetting = useLayer('USSectional', sharedSettings, applySettings);
  const USIFRHighSetting = useLayer('USIFRHigh', sharedSettings, applySettings);
  const USIFRLowSetting = useLayer('USIFRLow', sharedSettings, applySettings);
  const opentopoSetting = useLayer('opentopo', sharedSettings, applySettings);
  const mapforfreeSetting = useLayer('mapforfree', sharedSettings, applySettings);
  const googlemapSetting = useLayer('googlemap', sharedSettings, applySettings);
  const openstreetSetting = useLayer('openstreet', sharedSettings, applySettings);
  const addPdf = useRef<((_name: string, _pdf: Src) => void) | undefined>(undefined);

  return {
    setDefaultSpeed, setAdjustHeading, setAdjustTime, setMarkerSize,
    setTextMaxSize, setTextMinSize, setTextBorderSize, setTextColor, setTextBorderColor,
    setAZBAActiveHighColor, setAZBAActiveLowColor, setAZBAInactiveHighColor,
    setAZBAInactiveLowColor, setAZBARange, airportsSetting, azbaSetting, planeSetting,
    OACISetting, germanySetting, openaipmapsSettings, openflightmapsSettings,
    openflightmapsBaseSettings, USSectionalSetting, USIFRHighSetting, USIFRLowSetting,
    opentopoSetting, mapforfreeSetting, googlemapSetting, openstreetSetting, addPdf
  };
};

/* eslint-disable react-hooks/immutability */
const useSyncedSettingsHandlers = ({
  syncedStamps, syncedAcked, settingsLoaded, latestSettings,
  publishSynced, requestSynced, applySettings
}: {
  syncedStamps: RefObject<SyncedSnapshot>,
  syncedAcked: RefObject<Record<string, number>>,
  settingsLoaded: RefObject<boolean>,
  latestSettings: RefObject<SharedSettings>,
  publishSynced: (_settings: SharedSettings) => void,
  requestSynced: (_full?: boolean) => void,
  applySettings: (_action: SetStateAction<SharedSettings>) => void
}) => {
  const applyStored = useEvent((settings: SharedSettings) => {
    seedSyncedSnapshot(syncedStamps.current, settings);

    const adopted = overlaySynced(settings, syncedStamps.current, knownSyncedPaths(syncedStamps.current));

    applySettings(adopted);
  });

  /**
   * @brief Apply the leaves the server accepted, and acknowledge the others.
   *
   * @param entries Leaves relayed by the server.
   */
  const onSyncedSettings = useEvent(({ entries: received }: SyncedSettingsMessage) => {
    // The choices travel with the values and decide which of them this client takes, so they
    // are resolved first: a setting just switched on would otherwise be filtered out by the
    // copy of the choices this client still holds, and its values lost.
    const decided = mergeSynced(
      syncedStamps.current, received.filter(entry => entry.name === 'sync')
    );
    const choices = syncChoices(
      overlaySynced(latestSettings.current, decided.merged, ['sync'])
    );

    // A setting switched off globally is left to this client, whatever the others send.
    const entries = received.filter(entry => isSharedPath(entry.name, choices));

    for (const entry of entries) {
      if (isSyncedPath(entry.name)) {
        syncedAcked.current[entry.name] = Math.max(syncedAcked.current[entry.name] ?? 0, entry.date);
      }
    }

    const { merged, adopted } = mergeSynced(syncedStamps.current, entries);

    const choicesChanged = !deepEquals(choices, syncChoices(latestSettings.current));

    if (!adopted.length && !choicesChanged) {
      return;
    }

    syncedStamps.current = merged;
    saveSyncedSnapshot(merged, latestSettings.current);

    applySettings(settings => overlaySynced(settings, merged, adopted.map(entry => entry.name)));

    if (choicesChanged) {
      // A setting was just switched back on, here or by another client: the value edited while
      // it was off has never been shared, so it is published now and the most recent one wins
      // everywhere. See `onPeerSyncedSettings`.
      saveSyncedSnapshot(merged, latestSettings.current, true);
      publishSynced(latestSettings.current);
    }
  });

  /**
   * @brief Apply a payload announced by another tab of the same origin.
   *
   * The browsers keep each other up to date without the desktop application. The entries
   * already carry the peer timestamp, so they are relayed to the server as they are when it
   * is reachable, and stored without being announced again.
   *
   * @param payload Versioned document announced by the peer.
   */
  const onPeerSyncedSettings = useEvent((payload: string) => {
    const incoming = encodeSynced(parseSyncedSnapshot(payload));

    // The choices come with the values: they are resolved first, otherwise a setting the peer
    // just switched back on would still be dropped by the copy this client holds, and the
    // values it holds would never reach the other instances.
    const decided = mergeLocalSynced(
      syncedStamps.current, incoming.filter(entry => entry.name === 'sync')
    );
    const choices = syncChoices(
      overlaySynced(latestSettings.current, decided.merged, ['sync'])
    );

    const { merged, adopted } = mergeLocalSynced(
      syncedStamps.current,
      incoming.filter(entry => choiceOf(choices, entry.name).local),
    );

    const choicesChanged = !deepEquals(choices, syncChoices(latestSettings.current));

    if (!adopted.length && !choicesChanged) {
      return;
    }

    syncedStamps.current = merged;
    saveSyncedSnapshot(merged, latestSettings.current, false);

    applySettings(settings => overlaySynced(settings, merged, adopted.map(entry => entry.name)));

    if (choicesChanged) {
      // The peer switched a setting back on. The value this instance edited while it was off
      // was never announced to anyone, and it may well be the more recent one: announcing the
      // local snapshot now lets the peer adopt it, whichever side wins. Without it, only the
      // side that switched the sharing on would ever see the other's change.
      saveSyncedSnapshot(merged, latestSettings.current, true);
      return;
    }

    // Only the exchanged leaves travel to the server; the ones this client owns stop here.
    const shared = adopted.filter(entry => isSharedPath(entry.name, choices));

    if (shared.length) {
      void window.syncSettings?.(shared, knownSyncedDate(merged));
    }
  });

  /**
   * @brief Called once the server answers again: forget what was acknowledged and re-publish.
   *
   * A client that started while the server was down also completes its initial load here,
   * which is what pushes the settings it kept locally to the other clients.
   */
  const onServerConnected = useEvent(() => {
    syncedAcked.current = {};
    requestSynced();

    if (settingsLoaded.current) {
      publishSynced(latestSettings.current);
    } else {
      void window.getSettings().then(applyStored).catch(() => {
        // Still unreachable: the local copy stays until the next attempt.
      });
    }
  });

  return { applyStored, onSyncedSettings, onPeerSyncedSettings, onServerConnected };
};

const useSyncedPolling = ({
  syncedStamps,
  onPeerSyncedSettings,
  onServerConnected
}: {
  syncedStamps: RefObject<SyncedSnapshot>,
  onPeerSyncedSettings: (_payload: string) => void,
  onServerConnected: () => void
}) => {
  /**
   * @brief Follow the server connection through the long polls of this context.
   *
   * `watchServerState` serves the desktop window and `severStateChanged` the browser and the
   * simulator.
   *
   * @param stopped Set once the caller unregistered: the polls then stop for good.
   */
  const watchServerConnection = useEvent(async (stopped: { value: boolean }) => {
    if (window.watchServerState) {
      const pollServerState = async (): Promise<void> => {
        if (stopped.value) {
          return;
        }

        if (await window.watchServerState!() === 'running') {
          onServerConnected();
        }

        await pollServerState();
      };

      await pollServerState();
      return;
    }

    if (window.severStateChanged) {
      const pollServerState = async (running: boolean): Promise<void> => {
        if (stopped.value) {
          return;
        }

        const next = await window.severStateChanged(running);
        if (next) {
          onServerConnected();
        }

        await pollServerState(next);
      };

      await pollServerState(false);
    }
  });

  /**
   * @brief Follow the payloads announced by the other tabs of the same origin.
   *
   * Each leaf is filtered by the choice made for its setting, so the poll always runs.
   *
   * @param stopped Set once the caller unregistered: the poll then stops for good.
   */
  const watchSyncedPeers = useEvent(async (stopped: { value: boolean }) => {
    const pollPeers = async (previous: string): Promise<void> => {
      if (stopped.value) {
        return;
      }

      const next = await window.watchSyncedSettingsPeers!(previous);
      if (stopped.value) {
        return;
      }

      onPeerSyncedSettings(next);
      await pollPeers(next);
    };

    await pollPeers(serializeSyncedSnapshot(syncedStamps.current));
  });
  return { watchServerConnection, watchSyncedPeers };
};
/* eslint-enable react-hooks/immutability */

const useEmbeddedPanelLayout = () => {
  useEffect(() => {
    if (__MSFS_EMBEDED__) {
      document.documentElement.style.setProperty('--dpi-scale', '1');

      const obj = parent.document.body.lastChild as HTMLElement;
      const observer = new ResizeObserver(() => {
        const parentBody = window.getComputedStyle(obj);
        const [width, height, baseWidth, baseHeight, viewportWidth, orientation] = [
          parentBody.getPropertyValue('--panel-width'),
          parentBody.getPropertyValue('--panel-height'),
          parentBody.getPropertyValue('--base-width'),
          parentBody.getPropertyValue('--base-height'),
          parentBody.getPropertyValue('--viewportWidth'),
          parentBody.getPropertyValue('--orientation'),
        ];

        document.documentElement.style.setProperty('--panel-width', width)
        document.documentElement.style.setProperty('--panel-height', height)
        document.documentElement.style.setProperty('--base-width', baseWidth)
        document.documentElement.style.setProperty('--base-height', baseHeight)
        document.documentElement.style.setProperty('--viewportWidth', viewportWidth)

        if (+height < SMALL_PANEL_HEIGHT) {
          document.documentElement.style.setProperty('--menu-padding', '35px')
        } else {
          document.documentElement.style.setProperty('--menu-padding', 'calc(35px*var(--panel-height)/var(--base-height))')
        }

        if (orientation === 'vertical') {
          document.documentElement.style.setProperty('--button-height', 'calc(1.75em * var(--base-ratio))')
        } else {
          document.documentElement.style.setProperty('--button-height', 'calc(1.5em * var(--base-ratio))')
        }
      });

      observer.observe(obj);
      return () => observer?.unobserve(obj);
    }
    return undefined;
  }, []);
};

const SettingsStoreInitializer = ({ children, setPopup, emptyPopup, setPage }: PropsWithChildren<{
  setPopup: Dispatch<SetStateAction<ReactElement<unknown, string | JSXElementConstructor<unknown>>>>,
  emptyPopup: ReactElement,
  setPage: Dispatch<SetStateAction<string>>
}>) => {
  const [sharedSettings, setSharedSettings] = useState(SharedSettingsRecord.defaultValues);

  const {
    syncedStamps, syncedAcked, settingsLoaded, latestSettings,
    publishSynced, requestSynced, applySettings
  } = useSyncedStoreState(sharedSettings, setSharedSettings);


  const getSIAPDF = useSIAPDF(sharedSettings.SIAAddr, sharedSettings.SIAAuth)
  const getSIAAZBA = useSIAZBA(sharedSettings.SIAAZBAAddr, sharedSettings.SIAAZBADateAddr, sharedSettings.SIAAuth);

  const globalSettings = useMemo((): Settings => ({
    emptyPopup
  }), [emptyPopup]);

  const {
    setDefaultSpeed, setAdjustHeading, setAdjustTime, setMarkerSize,
    setTextMaxSize, setTextMinSize, setTextBorderSize, setTextColor, setTextBorderColor,
    setAZBAActiveHighColor, setAZBAActiveLowColor, setAZBAInactiveHighColor,
    setAZBAInactiveLowColor, setAZBARange, airportsSetting, azbaSetting, planeSetting,
    OACISetting, germanySetting, openaipmapsSettings, openflightmapsSettings,
    openflightmapsBaseSettings, USSectionalSetting, USIFRHighSetting, USIFRLowSetting,
    opentopoSetting, mapforfreeSetting, googlemapSetting, openstreetSetting, addPdf
  } = useSettingsActions(sharedSettings, applySettings);

  const mapSetting = useMemo((): GlobalSettings['map'] => ({
    ...sharedSettings.map,
    text: {
      ...sharedSettings.map.text,
      setMaxSize: setTextMaxSize,
      setMinSize: setTextMinSize,
      setBorderSize: setTextBorderSize,
      setColor: setTextColor,
      setBorderColor: setTextBorderColor
    },
    azba: {
      ...sharedSettings.map.azba,
      setActiveHighColor: setAZBAActiveHighColor,
      setActiveLowColor: setAZBAActiveLowColor,
      setInactiveHighColor: setAZBAInactiveHighColor,
      setInactiveLowColor: setAZBAInactiveLowColor,
      setRange: setAZBARange
    },
    setMarkerSize
  }), [
    setAZBAActiveHighColor, setAZBAActiveLowColor, setAZBAInactiveHighColor, setAZBAInactiveLowColor,
    setAZBARange, setMarkerSize, setTextBorderColor, setTextBorderSize, setTextColor, setTextMaxSize,
    setTextMinSize, sharedSettings.map
  ]);

  const provider = useMemo((): GlobalSettings => ({
    ...globalSettings,
    ...sharedSettings,

    airports: { ...airportsSetting },
    azba: { ...azbaSetting },
    plane: { ...planeSetting },
    OACI: { ...OACISetting },
    germany: { ...germanySetting },
    openaipmaps: { ...openaipmapsSettings },
    openflightmaps: { ...openflightmapsSettings },
    openflightmapsBase: { ...openflightmapsBaseSettings },
    USSectional: { ...USSectionalSetting },
    USIFRHigh: { ...USIFRHighSetting },
    USIFRLow: { ...USIFRLowSetting },
    opentopo: { ...opentopoSetting },
    mapforfree: { ...mapforfreeSetting },
    googlemap: { ...googlemapSetting },
    openstreet: { ...openstreetSetting },

    getSIAPDF,
    getSIAAZBA,

    setDefaultSpeed,
    setAdjustHeading,
    setAdjustTime,
    setSharedSettings: applySettings,
    setPopup,
    addPdfRef: addPdf,
    setPage,

    map: mapSetting
  }), [
    airportsSetting, googlemapSetting, mapforfreeSetting, openstreetSetting, opentopoSetting, OACISetting,
    USIFRHighSetting, USIFRLowSetting, USSectionalSetting, azbaSetting, germanySetting, openflightmapsSettings,
    openaipmapsSettings, openflightmapsBaseSettings, planeSetting,
    applySettings,
    getSIAAZBA, getSIAPDF, setPage,
    setAdjustHeading, setAdjustTime, setPopup, setDefaultSpeed,
    globalSettings,
    addPdf,
    mapSetting,
    sharedSettings
  ]);

  settingsStore ??= createStore(() => provider);
  const store = settingsStore;

  useLayoutEffect(() => {
    store.setState(provider, true);
  }, [provider, store]);

  /**
   * @brief Merge the settings handed by the server with the local copy and publish it.
   *
   * The local copy is timestamped while the store is not: it wins for the leaves this client
   * already knows about, the store only seeds the others.
   *
   * @param settings Settings returned by the server.
   */
  const { applyStored, onSyncedSettings, onPeerSyncedSettings, onServerConnected } =
    useSyncedSettingsHandlers({
      syncedStamps, syncedAcked, settingsLoaded, latestSettings,
      publishSynced, requestSynced, applySettings
    });
  const { watchServerConnection, watchSyncedPeers } = useSyncedPolling({
    syncedStamps, onPeerSyncedSettings, onServerConnected
  });


  /**
   * @brief Wire the store to its sources, once.
   *
   * The subscription and the long polls are registered when the store mounts and are all
   * released by the cleanup, so nothing keeps running after the component is removed. Every
   * handler involved is a `useEvent`, so the effect has no dependency to watch: it runs once
   * for the lifetime of the store, whatever the settings do.
   *
   * Nothing waits on the server here: a client that starts while it is unreachable still
   * persists and publishes what it changes, and the stored copy it kept is applied first so
   * an off-line edit is neither lost nor restamped as a default.
   */
  useEffect(() => {
    const stopped = { value: false };

    // Replayable state: a panel mounted after the server answered still gets the others' values.
    const unwatchSynced = window.watchSyncedSettings(onSyncedSettings);

    // Every leaf gets its current value at date 0, so publishing starts right away without
    // mistaking the defaults for a user change.
    seedSyncedSnapshot(syncedStamps.current, latestSettings.current);
    settingsLoaded.current = true;

    const restored = overlaySynced(
      latestSettings.current, syncedStamps.current, knownSyncedPaths(syncedStamps.current)
    );

    if (!deepEquals(restored, latestSettings.current)) {
      applySettings(restored);
    }

    // Pull the leaves the other clients already agreed on: the server holds them, so this
    // does not depend on the simulator being connected. A client that just started has no
    // watermark it could trust, so it asks for the whole snapshot once.
    requestSynced(true);

    // The stored settings complete the leaves this client has no opinion on yet. They are an
    // extra source, never a prerequisite: the request may stay unanswered when the simulator
    // is not running.
    window.getSettings!().then(settings => {
      if (!stopped.value) {
        applyStored(settings);
      }
    }).catch(() => {
      // Unreachable: what this client kept is already applied.
    });

    void watchServerConnection(stopped);

    if (syncedSettingsChannel() === 'local') {
      void watchSyncedPeers(stopped);
    }

    return () => {
      stopped.value = true;
      unwatchSynced();
    };
    // Mount-only: the handlers above are stable `useEvent` references, so there is nothing to
    // watch here; re-running would restart the polls and the subscription for nothing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEmbeddedPanelLayout();


  return children;
};

export default SettingsStoreInitializer;
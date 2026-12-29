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

import { Button, SelectOption, useBatch } from "@alx-home/Utils";

import { useCallback, useEffect, useState } from 'react';
import { useEvent } from "react-use-event-hook";

import { SetPanelSize, defaultSharedSettings } from "@shared/Settings";

import { messageHandler } from "@shared/MessageHandler";
import { useSettings } from "@Settings/SettingsStore";

import { List } from "./List";
import { Group } from "./Group";
import { SliderItem } from "./SliderItem";
import { CheckItem } from "./CheckItem";
import { Items } from "./Items";
import { ZoomItem } from "./ZoomItem";
import { Legend } from "./Legend";
import { TabletBindingsSettings } from "./TabletBindingsSettings";
import { Item } from "./Item";
import { AirportOptionSetting } from "./AirportOptionSetting";
import { AzbaColorSetting } from "./AzbaColorSetting";
import { BorderSizeSetting } from "./BorderSizeSetting";
import { LayerActivationSetting } from "./LayerActivationSetting";
import { MarkerSizeSetting } from "./MarkerSizeSetting";
import { NavigationSettings } from "./NavigationSettings";
import { TextColorSetting } from "./TextColorSetting";
import { TextSizeSetting } from "./TextSizeSetting";
import { GlobalSyncBadges } from "./SyncBadges";
import { SettingSearch } from "./Search";
import { LANGUAGES, useTranslation } from "@shared/i18n/I18nContext";
import { OptionsItem } from "./OptionsItem";

import undoImg from "@alx-home/images/undo.svg";


export const WarnPopup = ({ resolve }: {
   resolve: () => void
}) => {
   const { t } = useTranslation();
   const setPopup = useSettings(settings => settings.setPopup);
   const emptyPopup = useSettings(settings => settings.emptyPopup);
   const close = useCallback(() => {
      setPopup(emptyPopup);
      resolve();
   }, [setPopup, emptyPopup, resolve]);

   return <div className='flex flex-col grow'>
      <div className='text-2xl text-yellow-500'>{t('settings.warnings.title')}</div>
      <div className='text-sm overflow-hidden my-5'>
         <div className="flex flex-col m-auto">
            <div>{t('settings.warnings.resizeHint1')}</div>
            <div>
               {t('settings.warnings.resizeHint2')}
            </div>
         </div>
      </div>
      <div className='flex flex-row grow'>
         <Button active={true} onClick={close}>{t('settings.warnings.ok')}</Button>
      </div>
   </div >
};

export const CleanupRecordsPopup = ({ resolve }: {
   resolve: () => void
}) => {
   const { t } = useTranslation();
   const setPopup = useSettings(settings => settings.setPopup);
   const emptyPopup = useSettings(settings => settings.emptyPopup);
   const close = useEvent(() => {
      setPopup(emptyPopup);
      resolve();
   });

   const cleanRecords = useEvent(() => {
      window.cleanPlaneRecords();
   });

   return <div className='flex flex-col grow'>
      <div className='text-2xl text-yellow-500'>{t('settings.warnings.title')}</div>
      <div className='text-sm overflow-hidden my-5 mb-8'>
         <div className="flex flex-col m-auto">
            <div className="mb-1">{t('settings.warnings.recordsLost1')}</div>
            <div>{t('settings.warnings.recordsLost2')}</div>
         </div>
      </div>
      <div className='flex flex-row grow'>
         <Button active={true} onClick={cleanRecords}>{t('settings.warnings.confirm')}</Button>
         <div className='ml-1 flex flex-row grow [&>*]:bg-red-800 [&>*]:hover:bg-red-500 [&>*]:hover:border-white'>
            <Button className='px-4' active={true} onClick={close}>{t('settings.warnings.cancel')}</Button>
         </div>
      </div>
   </div >
};


/**
 * @brief Ask before every setting of the page goes back to its default value.
 *
 * The values are reset, not the way they are shared: sharing is a preference with its own row
 * below, and losing it by accident would silently change what the other clients receive.
 *
 * @param resolve Called once the user answered, whatever the answer.
 */
export const ResetSettingsPopup = ({ resolve }: {
   resolve: () => void
}) => {
   const { t } = useTranslation();
   const setPopup = useSettings(settings => settings.setPopup);
   const emptyPopup = useSettings(settings => settings.emptyPopup);
   const setSharedSettings = useSettings(settings => settings.setSharedSettings);

   const close = useEvent(() => {
      setPopup(emptyPopup);
      resolve();
   });

   const reset = useEvent(() => {
      setSharedSettings(settings => ({
         ...defaultSharedSettings(),
         sync: settings.sync
      }));
      close();
   });

   return <div className='flex flex-col grow'>
      <div className='text-2xl text-yellow-500'>{t('settings.warnings.title')}</div>
      <div className='text-sm overflow-hidden my-5 mb-8'>
         <div className="flex flex-col m-auto">
            <div>{t('settings.general.resetAllDescription')}</div>
         </div>
      </div>
      <div className='flex flex-row grow'>
         <Button active={true} onClick={reset}>{t('settings.warnings.confirm')}</Button>
         <div className='ml-1 flex flex-row grow [&>*]:bg-red-800 [&>*]:hover:bg-red-500 [&>*]:hover:border-white'>
            <Button className='px-4' active={true} onClick={close}>{t('settings.warnings.cancel')}</Button>
         </div>
      </div>
   </div >;
};

export const SettingsPage = () => {
   const setPopup = useSettings(settings => settings.setPopup);
   const [enabled, setEnabled] = useState(false);
   const [panelWidth, setPanelWidth] = useState(1);
   const [panelHeight, setPanelHeight] = useState(1);
   const [panelOffsetX, setPanelOffsetX] = useState(0);
   const [panelOffsetY, setPanelOffsetY] = useState(0);
   const [dpiScale, setDpiScale] = useState(1);
   const [menuDpi, setMenuDpi] = useState(1);
   const [borderScale, setBorderScale] = useState(1);
   const [showEFBCaption, setShowEFBCaption] = useState(true);
   const [initialized, setInitialized] = useState(false);
   const [warned, setWarned] = useState(false);
   const { t, lang, setLang, system } = useTranslation();

   const warn = useCallback(async () => {
      if (!warned) {
         const promise = new Promise<void>(resolve => {
            setPopup(<WarnPopup resolve={resolve} />);
         });

         await promise;
         setWarned(true);
         return false;
      }

      return true;
   }, [setPopup, warned]);

   const sendEfbSize = useBatch(() => {
      if (__MSFS_EMBEDED__) {
         if (initialized) {
            messageHandler.send({
               __SET_PANEL_SIZE__: true,

               enabled,
               x: panelOffsetX,
               y: panelOffsetY,
               width: panelWidth,
               height: panelHeight,
               borderScale,
               dpiScale,
               menuDpiScale: menuDpi,
               captionBar: showEFBCaption
            });
         }
      }
   });

   const setPanelWidthCallback = useEvent(async (value: number) => {
      if (await warn()) {
         setPanelWidth(value);
         sendEfbSize();
      }
   });
   const setPanelHeightCallback = useEvent(async (value: number) => {
      if (await warn()) {
         setPanelHeight(value);
         sendEfbSize();
      }
   });
   const setPanelOffsetYCallback = useEvent(async (value: number) => {
      setPanelOffsetY(value);
      sendEfbSize();
   });
   const setPanelOffsetXCallback = useEvent(async (value: number) => {
      setPanelOffsetX(value);
      sendEfbSize();
   });
   const setShowEFBCaptionCallback = useEvent(async (value: boolean) => {
      setShowEFBCaption(value);
      sendEfbSize();
   });
   const setDpiScaleCallback = useEvent(async (value: number) => {
      if (await warn()) {
         setDpiScale(value);
         sendEfbSize();
      }
   });
   const setMenuDpiCallback = useEvent(async (value: number) => {
      if (await warn()) {
         setMenuDpi(value);
         sendEfbSize();
      }
   });
   const setBorderScaleCallback = useEvent(async (value: number) => {
      setBorderScale(value);
      sendEfbSize();
   });

   const setEnabledCallback = useEvent(async (value: boolean) => {
      setEnabled(value);
      sendEfbSize();
   });

   const cleanupPlaneRecords = useEvent(async () => {
      const promise = new Promise<void>(resolve => {
         setPopup(<CleanupRecordsPopup resolve={resolve} />);
      });

      await promise;
   });

   // Sync choices are stored per row, so clearing them hands every row back its default.
   const setSharedSettings = useSettings(settings => settings.setSharedSettings);
   const resetSyncSettings = useEvent(() =>
      setSharedSettings(settings => ({ ...settings, sync: [] })));

   // Every value goes back to its default, the sharing choices are kept.
   const resetAllSettings = useEvent(() => {
      void new Promise<void>(resolve => {
         setPopup(<ResetSettingsPopup resolve={resolve} />);
      });
   });


   useEffect(() => {
      const callback = (msg: SetPanelSize) => {
         setEnabled(msg.enabled);
         setShowEFBCaption(msg.captionBar);
         setPanelOffsetX(msg.x);
         setPanelOffsetY(msg.y);
         setPanelWidth(msg.width);
         setPanelHeight(msg.height);
         setBorderScale(msg.borderScale);
         setDpiScale(msg.dpiScale);
         setMenuDpi(msg.menuDpiScale);
         setInitialized(true);
      }
      messageHandler.subscribe("__SET_PANEL_SIZE__", callback);

      messageHandler.send({
         __GET_PANEL_SIZE__: true
      }, false);

      return () => messageHandler.unsubscribe("__SET_PANEL_SIZE__", callback);
   }, [setInitialized, setPanelOffsetX, setPanelOffsetY, setPanelWidth, setPanelHeight, setBorderScale, setDpiScale, setMenuDpi, setEnabled]);

   return <div className="flex grow min-w-0 min-h-0 max-h-full overflow-hidden justify-center m-2 p-1 sm:p-4">
      <div className={"transition transition-std p-2 sm:p-4 min-w-0 min-h-0 overflow-hidden max-w-[1280px] h-full m-auto flex text-left flex-col "
         + " hocus:border-msfs"
      }>
         <div className="flex flex-row shrink-0 min-w-0 items-center gap-4 pl-4 pb-[32px]">
            <div className="flex flex-row grow min-w-0 min-h-12 items-center justify-between gap-4 p-4 text-2xl border-b-2 border-gray-700 mb-4">
               <div className="shrink-0">{t('settings.title')}</div>
               {/* Reaches any row of the page by name, the page being far too long to scroll. */}
               <SettingSearch className="grow basis-0 max-w-md" />
               {/* Every row at once: switching these writes the choice covering every path, so
                   each row of the page follows and shows the state it now has. */}
               <div className="flex flex-row shrink-0 grow-0 items-center">
                  <GlobalSyncBadges />
                  {/* Every value at once. The confirmation is there because it also reaches the
                      other clients: the reset is published like any other change. */}
                  <div className="flex w-8 shrink-0 grow-0 items-center justify-center">
                     <button className="flex items-center justify-center p-1 bg-transparent" tabIndex={-1}
                        onClick={resetAllSettings} title={t('settings.general.resetAll')}>
                        <img className="block w-6 h-6 shrink-0 invert hover:filter-msfs cursor-pointer"
                           src={undoImg} alt={t('settings.general.resetAll')} />
                     </button>
                  </div>
               </div>
            </div>
         </div>
         <List>
            <NavigationSettings />
            <Group name={t('settings.groups.general')}>
               <OptionsItem category={t('settings.categories.general')} name={t('settings.general.language')} value={lang} defaultValue={system} onChange={setLang}>
                  {LANGUAGES.map(lang => <SelectOption id={lang.id} key={lang.id}>{lang.label}</SelectOption>)}
               </OptionsItem>
               {/* The choices are stored per row: clearing them hands every row back its
                   default, which is what this button does. */}
               <Item category={t('settings.categories.sync')} name={t('settings.general.syncReset')}
                  onReset={resetSyncSettings} sync={[]}>
                  <div>
                     {t('settings.general.syncResetDescription')}
                  </div>
                  <div className="flex flex-row">
                     <Button active={true} onClick={resetSyncSettings}>
                        {t('settings.general.syncResetButton')}
                     </Button>
                  </div>
               </Item>
            </Group>
            {
               __MSFS_EMBEDED__ &&
               <Group name={t('settings.groups.efb')}>
                  <TabletBindingsSettings />
                  <CheckItem category={t('settings.categories.panel')} name={t('settings.efb.enabled')} value={enabled} onChange={setEnabledCallback} defaultValue={true} >
                     {t('settings.efb.enabledDescription')}
                  </CheckItem>
                  {enabled && <>
                     <CheckItem category={t('settings.categories.panel')} name={t('settings.efb.captionBar')} value={showEFBCaption} onChange={setShowEFBCaptionCallback} defaultValue={true} >
                        {t('settings.efb.captionBarDescription')}
                     </CheckItem>
                     <SliderItem category={t('settings.categories.panel')} name={t('settings.efb.xOffset')}
                        range={{ min: 0, max: 1 }}
                        defaultValue={0}
                        value={panelOffsetX}
                        onChange={setPanelOffsetXCallback}>
                        {t('settings.efb.xOffsetDescription')}
                     </SliderItem>
                     <SliderItem category={t('settings.categories.panel')} name={t('settings.efb.yOffset')}
                        range={{ min: 0, max: 1 }}
                        defaultValue={0}
                        value={panelOffsetY}
                        onChange={setPanelOffsetYCallback}>
                        {t('settings.efb.yOffsetDescription')}
                     </SliderItem>
                     <SliderItem category={t('settings.categories.panel')} name={t('settings.efb.width')}
                        range={{ min: 0.05, max: 1 }}
                        defaultValue={1}
                        oneShot={true}
                        value={panelWidth}
                        onChange={setPanelWidthCallback}>
                        {t('settings.efb.widthDescription')}
                     </SliderItem>
                     <SliderItem category={t('settings.categories.panel')} name={t('settings.efb.height')}
                        range={{ min: 0.05, max: 1 }}
                        defaultValue={1}
                        value={panelHeight}
                        onChange={setPanelHeightCallback}>
                        {t('settings.efb.heightDescription')}
                     </SliderItem>
                     <SliderItem category={t('settings.categories.panel')} name={t('settings.efb.dpiScale')}
                        range={{ min: 0.1, max: 2 }}
                        defaultValue={1}
                        oneShot={true}
                        value={dpiScale}
                        onChange={setDpiScaleCallback}>
                        {t('settings.efb.dpiScaleDescription')}
                     </SliderItem>
                     <SliderItem category={t('settings.categories.panel')} name={t('settings.efb.menuDpiScale')}
                        range={{ min: 0.1, max: 1 }}
                        defaultValue={1}
                        oneShot={true}
                        value={menuDpi}
                        onChange={setMenuDpiCallback}>
                        {t('settings.efb.menuDpiScaleDescription')}
                     </SliderItem>
                     <SliderItem category={t('settings.categories.panel')} name={t('settings.efb.border')}
                        range={{ min: 0.1, max: 1 }}
                        defaultValue={1}
                        oneShot={true}
                        value={borderScale}
                        onChange={setBorderScaleCallback}>
                        {t('settings.efb.borderDescription')}
                     </SliderItem>
                  </>
                  }
               </Group>
            }
            <Group name={t('settings.groups.map')}>
               <Items name={t('settings.map.sections.airports')} category={t('settings.categories.layers')}>
                  <LayerActivationSetting settingKey="airports">
                     {t('settings.map.layers.airports')}
                  </LayerActivationSetting>
                  <AirportOptionSetting settingKey='hardRunway'>
                     {t('settings.map.layers.hardRunway')}
                  </AirportOptionSetting>
                  <AirportOptionSetting settingKey='softRunway'>
                     {t('settings.map.layers.softRunway')}
                  </AirportOptionSetting>
                  <AirportOptionSetting settingKey='private'>
                     {t('settings.map.layers.private')}
                  </AirportOptionSetting>
                  <AirportOptionSetting settingKey='helipads'>
                     {t('settings.map.layers.helipads')}
                  </AirportOptionSetting>
                  <AirportOptionSetting settingKey='waterRunway'>
                     {t('settings.map.layers.waterRunway')}
                  </AirportOptionSetting>
               </Items>
               <Items name={t('settings.map.sections.vfr')} category={t('settings.categories.layers')}>
                  <LayerActivationSetting settingKey="azba">
                     {t('settings.map.layers.azba')}
                  </LayerActivationSetting>
                  <LayerActivationSetting settingKey="OACI">
                     {t('settings.map.layers.oaci')}
                  </LayerActivationSetting>
                  <LayerActivationSetting settingKey="germany">
                     {t('settings.map.layers.germany')}
                  </LayerActivationSetting>
                  <LayerActivationSetting settingKey="openaipmaps" disable={true}>
                     <div className="opacity-30">
                        {t('settings.map.layers.openAip')}
                     </div>
                  </LayerActivationSetting>
                  <LayerActivationSetting settingKey="openflightmaps">
                     {t('settings.map.layers.openFlight')}
                  </LayerActivationSetting>
                  <LayerActivationSetting settingKey="openflightmapsBase">
                     {t('settings.map.layers.openFlightBase')}
                  </LayerActivationSetting>
                  <LayerActivationSetting settingKey="USSectional">
                     {t('settings.map.layers.usSectional')}
                  </LayerActivationSetting>
               </Items>
               <Items name={t('settings.map.sections.ifr')} category={t('settings.categories.layers')}>
                  <LayerActivationSetting settingKey="USIFRHigh">
                     {t('settings.map.layers.usIfrHigh')}
                  </LayerActivationSetting>
                  <LayerActivationSetting settingKey="USIFRLow">
                     {t('settings.map.layers.usIfrLow')}
                  </LayerActivationSetting>
               </Items>
               <Items name={t('settings.map.sections.topographic')} category={t('settings.categories.layers')}>
                  <LayerActivationSetting settingKey="opentopo">
                     {t('settings.map.layers.openTopo')}
                  </LayerActivationSetting>
                  <LayerActivationSetting settingKey="mapforfree">
                     {t('settings.map.layers.mapForFree')}
                  </LayerActivationSetting>
               </Items>
               <Items name={t('settings.map.sections.world')} category={t('settings.categories.layers')}>
                  <LayerActivationSetting settingKey="googlemap">
                     {t('settings.map.layers.google')}
                  </LayerActivationSetting>
                  <LayerActivationSetting settingKey="openstreet">
                     {t('settings.map.layers.openStreet')}
                  </LayerActivationSetting>
               </Items>
               <Items name={t('settings.map.sections.cheat')} category={t('settings.categories.layers')}>
                  <LayerActivationSetting settingKey="plane">
                     {t('settings.map.layers.plane')}
                  </LayerActivationSetting>
               </Items>
               <Items name={t('settings.map.sections.visibility')} category={t('settings.categories.layers')}>
                  <Legend>
                     <div className="pb-2">
                        {t('settings.map.visibilityHint')}
                     </div>
                  </Legend>
                  <ZoomItem name={t('settings.map.zoom.airports')} settingKey="airports" />
                  <ZoomItem name={t('settings.map.zoom.azba')} settingKey="azba" />
                  <ZoomItem name={t('settings.map.zoom.oaci')} settingKey="OACI" />
                  <ZoomItem name={t('settings.map.zoom.germany')} settingKey="germany" />
                  <ZoomItem name={t('settings.map.zoom.usSectional')} settingKey="USSectional" />
                  <ZoomItem name={t('settings.map.zoom.usIfrHigh')} settingKey="USIFRHigh" />
                  <ZoomItem name={t('settings.map.zoom.usIfrLow')} settingKey="USIFRLow" />
                  <ZoomItem name={t('settings.map.zoom.openAip')} settingKey="openaipmaps" />
                  <ZoomItem name={t('settings.map.zoom.openFlight')} settingKey="openflightmaps" />
                  <ZoomItem name={t('settings.map.zoom.openFlightBase')} settingKey="openflightmapsBase" />
                  <ZoomItem name={t('settings.map.zoom.openTopo')} settingKey="opentopo" />
                  <ZoomItem name={t('settings.map.zoom.openStreet')} settingKey="openstreet" />
                  <ZoomItem name={t('settings.map.zoom.mapForFree')} settingKey="mapforfree" />
                  <ZoomItem name={t('settings.map.zoom.google')} settingKey="googlemap" />
                  <ZoomItem name={t('settings.map.zoom.plane')} settingKey="plane" />
               </Items>
            </Group>
            <Group name={t('settings.groups.mapDisplay')}>
               <AzbaColorSetting name={t('settings.mapDisplay.activeHighColor')} colorKey="activeHighColor" setterKey="setActiveHighColor">
                  <div className="flex flex-col justify-center">{t('settings.mapDisplay.activeHighColorDescription')}</div>
               </AzbaColorSetting>
               <AzbaColorSetting name={t('settings.mapDisplay.activeLowColor')} colorKey="activeLowColor" setterKey="setActiveLowColor">
                  <div className="flex flex-col justify-center">{t('settings.mapDisplay.activeLowColorDescription')}</div>
               </AzbaColorSetting>
               <AzbaColorSetting name={t('settings.mapDisplay.inactiveHighColor')} colorKey="inactiveHighColor" setterKey="setInactiveHighColor">
                  <div className="flex flex-col justify-center">{t('settings.mapDisplay.inactiveHighColorDescription')}</div>
               </AzbaColorSetting>
               <AzbaColorSetting name={t('settings.mapDisplay.inactiveLowColor')} colorKey="inactiveLowColor" setterKey="setInactiveLowColor">
                  <div className="flex flex-col justify-center">{t('settings.mapDisplay.inactiveLowColorDescription')}</div>
               </AzbaColorSetting>
               <TextSizeSetting />
               <BorderSizeSetting />
               <TextColorSetting />
               <TextColorSetting border />
               <MarkerSizeSetting />
            </Group>
            {__MSFS_EMBEDED__ && <Group name={t('settings.groups.data')}>
               <Item name={t('settings.data.cleanup')} category={t('settings.categories.record')} onReset={cleanupPlaneRecords} sync={[]} >
                  <div>
                     {t('settings.data.cleanupDescription')}
                  </div>
                  <div className="flex flex-row grow translate-y-4">
                     <Button active={true} onClick={cleanupPlaneRecords}>
                        {t('settings.data.cleanupButton')}
                     </Button>
                  </div>
               </Item>
            </Group>}
            {/* <Group name="Expert">
               <CheckItem category="Settings" name="Advanced" value={advanced} onChange={setAdvanced} defaultValue={false} >
                  Display advanced settings.
               </CheckItem>
            </Group> */}
         </List>
      </div>
   </div>;
}
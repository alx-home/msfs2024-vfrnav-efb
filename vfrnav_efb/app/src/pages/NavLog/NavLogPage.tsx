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

import { Button, CheckBox, Input, Scroll, Tabs } from "@alx-home/Utils";
import { Dispatch, ReactElement, SetStateAction, useEffect, useMemo, useState, useRef, memo } from 'react';

import { NavData } from "@pages/Map/MapMenu/Menus/Nav";

import { Settings } from "./Settings";
import { messageHandler } from "@shared/MessageHandler";
import { useSettings } from "@Settings/SettingsStore";
import { useEFBServer } from "@Utils/useServer";
import { Navlog } from "./NavLog";
import { useKeyUp } from "@alx-home/Events";
import { FuelPoint, Properties } from "@shared/NavData";
import { Coordinate } from "ol/coordinate";
import { useATCId } from "@Utils/ATCId";
import { useSimDate } from "@Utils/SimDate";
import { useEvent } from 'react-use-event-hook';
import { useMapSubSettings } from "@pages/Map/MapSettings";
import { useTranslation } from "@shared/i18n/I18nContext";

const ExportNavRow = memo(function ExportNavRowComponent({ index, selected, name, setExportNav, setExportNavName, validate }: {
  index: number,
  selected: boolean,
  name: string,
  setExportNav: Dispatch<SetStateAction<boolean[]>>,
  setExportNavName: Dispatch<SetStateAction<string[]>>,
  validate: () => void
}) {
  const onSelect = useEvent((value: boolean) =>
    setExportNav(data => data.toSpliced(index, 1, value)));
  const onName = useEvent((value: string) =>
    setExportNavName(names => names.toSpliced(index, 1, value)));

  return <div className="flex flex-row">
    <CheckBox value={selected} onChange={onSelect} />
    <div className="flex ml-2 m-auto mr-4 w-36">{name}</div>
    <Input active={selected} placeholder={name} onValidate={validate} onChange={onName} />
  </div>;
});

const ExportPopup = ({ navData, settingPage, deviationCurve, fuelCurve }: {
  navData: NavData[],
  settingPage?: string | null,
  deviationCurve: [number, number][],
  fuelCurve: [number, FuelPoint[]][]
}) => {
  const { t } = useTranslation();
  const setPopup = useSettings(settings => settings.setPopup);
  const emptyPopup = useSettings(settings => settings.emptyPopup);
  const key = useKeyUp();
  const [exportDev, setExportDev] = useState(settingPage === "Deviation")
  const [exportDevName, setExportDevName] = useState("")
  const [exportFuel, setExportFuel] = useState(settingPage === "Fuel")
  const [exportFuelName, setExportFuelName] = useState("")
  const [exportNav, setExportNav] = useState(navData.map(() => !settingPage))
  const [exportNavName, setExportNavName] = useState(navData.map(() => ""))
  const [devValid, setDevValid] = useState(false);
  const [fuelValid, setFuelValid] = useState(false);

  const ok = useMemo((): boolean => {
    const devSelectionValid = !exportDev || devValid;
    const fuelSelectionValid = !exportFuel || fuelValid;
    const hasSelection = exportDev || exportFuel || exportNav.some(Boolean);
    return devSelectionValid && fuelSelectionValid && hasSelection;
  }, [devValid, exportDev, exportFuel, exportNav, fuelValid])

  // Stable validators for the two name fields: they only report validity.
  const validateDevName = useEvent((value: string) => {
    const result = (value !== 'none') && (value !== 'custom');
    setDevValid(result && value.length !== 0);
    return Promise.resolve(result);
  });

  const validateFuelName = useEvent((value: string) => {
    const result = (value !== 'simple') && (value !== 'custom');
    setFuelValid(result && value.length !== 0);
    return Promise.resolve(result);
  });

  const validate = useEvent(() => {
    if (ok) {
      const navs = exportNav.map((elem, index) => {
        if (elem) {
          return {
            name: exportNavName[index].length ? exportNavName[index] : navData[index].name,
            data: {
              id: navData[index].id,
              order: navData[index].order,
              active: navData[index].active,
              shortName: navData[index].shortName,
              coords: navData[index].coords,
              properties: navData[index].properties,
              waypoints: navData[index].waypoints,
              loadedFuel: navData[index].loadedFuel,
              departureTime: navData[index].departureTime,
              taxiTime: navData[index].taxiTime,
              taxiConso: navData[index].taxiConso,
              link: navData[index].link,
            }
          }
        } else {
          return undefined
        }
      }).filter(elem => elem !== undefined);


      (async () => {

        const exportPayload = {
          ...(navs.length ? { navs } : {}),
          ...(exportDev ? {
            dev: {
              name: exportDevName,
              data: deviationCurve
            }
          } : {}),
          ...(exportFuel ? {
            fuel: {
              name: exportFuelName,
              data: fuelCurve
            }
          } : {})
        }

        const navNames = navs.map(elem => elem.name).join("-");
        const devPart = exportDev ? `${navs.length ? "+" : ""}${exportDevName}` : '';
        const fuelPrefix = (navs.length || exportDev) ? "+" : "";
        const fuelPart = exportFuel ? `${fuelPrefix}${exportFuelName}` : '';
        const exportName = `${navNames}${devPart}${fuelPart}.json`;
        const blob = new Blob([JSON.stringify(exportPayload, undefined, "   ")], { type: "application/json" });
        if (window.showSaveFilePicker) {
          const handle = await window.showSaveFilePicker({
            suggestedName: exportName,
            types: [{
              description: t('navlog.export.fileType'),
              accept: { 'application/json': ['.json'] },
            }],
          });

          const writableStream = await handle.createWritable();
          await writableStream.write(blob);
          await writableStream.close();
        } else {
          const a = document.createElement("a")
          const url = URL.createObjectURL(blob);
          a.href = url;
          a.download = "navlog.json";
          document.body.appendChild(a);
          a.click();
          setTimeout(function () {
            a.remove();
            window.URL.revokeObjectURL(url);
          }, 0);
        }
      })().catch(() => undefined)

      setPopup(emptyPopup);
    }
  })

  const cancel = useEvent(() => {
    setPopup(emptyPopup);
  });

  const exportNavElems = useMemo(() => navData.map((elem, index) =>
    <ExportNavRow key={elem.id} index={index} selected={exportNav[index]} name={elem.name}
      setExportNav={setExportNav} setExportNavName={setExportNavName} validate={validate} />
  ), [exportNav, navData, validate])


  useEffect(() => {
    if (key === 'Escape') {
      cancel();
    }
  }, [cancel, key])


  return <div className='flex flex-col p-2 w-full max-h-full'>
    <div className='text-2xl mt-4 mb-6 flex flex-row'>
      {t('navlog.export.title')}
    </div>
    <div className="flex flex-row w-full justify-center [&_.invalid]:text-red-500">
      <div className="flex flex-col text-base w-full px-10">
        <div className="flex flex-col [&>*]:mb-1">
          {exportNavElems}
          <div className="flex flex-row mt-2">
            <CheckBox value={exportDev} onChange={setExportDev} />
            <div className="flex ml-2 m-auto mr-4 w-36">{t('navlog.export.deviation')}</div>
            <Input active={exportDev} onChange={setExportDevName}
              onValidate={validate}
              validate={validateDevName}
              placeholder={t('navlog.export.namePlaceholder')} />
          </div>
          <div className="flex flex-row">
            <CheckBox value={exportFuel} onChange={setExportFuel} />
            <div className="flex ml-2 m-auto mr-4 w-36">{t('navlog.export.fuelConsumption')}</div>
            <Input active={exportFuel} onChange={setExportFuelName}
              validate={validateFuelName}
              onValidate={validate}
              placeholder={t('navlog.export.namePlaceholder')} />
          </div>
        </div>
      </div>
    </div>
    <div className='flex flex-row w-full min-h-0 shrink-0 pt-8 justify-end [&>*]:mx-1' >
      <Button active={true} className='px-2'
        onClick={cancel}>{t('navlog.actions.cancel')}</Button>
      <Button active={ok} disabled={!ok} className='px-2'
        onClick={validate}>{t('navlog.actions.export')}</Button>
    </div>
  </div >;
}

export const NavLogPage = memo(function NavLogPageComponent() {
  const { t } = useTranslation();
  const {
    navData, deviationCurve, fuelUnit, fuelCurve, importNav,
    setSavedDeviationCurves, setSavedFuelCurves, deviationPreset, fuelPreset,
    updateDeviationPreset, updateFuelPreset
  } = useMapSubSettings(settings => ({
    navData: settings.navData,
    deviationCurve: settings.deviationCurve,
    fuelUnit: settings.fuelUnit,
    fuelCurve: settings.fuelCurve,
    importNav: settings.importNav,
    setSavedDeviationCurves: settings.setSavedDeviationCurves,
    setSavedFuelCurves: settings.setSavedFuelCurves,
    deviationPreset: settings.deviationPreset,
    fuelPreset: settings.fuelPreset,
    updateDeviationPreset: settings.updateDeviationPreset,
    updateFuelPreset: settings.updateFuelPreset
  }));
  const setPopup = useSettings(settings => settings.setPopup);
  const emptyPopup = useSettings(settings => settings.emptyPopup);
  const closePopup = useEvent(() => setPopup(emptyPopup));

  const [uploading, setUploading] = useState(false);

  const getAtcId = useATCId();
  const getSimDate = useSimDate();

  const [atcId, setAtcId] = useState("");
  const [simDate, setSimDate] = useState(new Date());

  const [tab, setTab] = useState<string>('Settings');
  const [edit, setEdit] = useState<boolean>(false);
  // Whether the log is empty follows from the data, and editing is only possible
  // while there is something to edit: both are derived instead of synchronised
  // from inside the render pass.
  const empty = navData.length === 0;
  const editMode = !empty && edit;
  const settingPage = useRef<string | null>(null)
  const exportCb = useEvent(() => {
    setPopup(<ExportPopup navData={navData} deviationCurve={deviationCurve} fuelCurve={fuelCurve} settingPage={settingPage.current} />)
  })
  const importCb = useEvent(() => {
    const input = document.createElement('input');
    input.accept = 'application/json'
    input.multiple = false
    input.type = 'file';

    input.onchange = e => {
      input.remove();

      const target = e.target as HTMLInputElement | null

      const diplayError = () => setPopup(<div className='flex flex-col p-2 w-full max-h-full'>
        <div className='text-2xl mt-4 mb-6 flex flex-row text-red-600'>
          {t('navlog.import.error.title')}
        </div>
        <div className="flex ml-8 text-base">
          {t('navlog.import.error.message')}
        </div>
        <div className='flex flex-row w-full min-h-0 shrink-0 pt-8 justify-end [&>*]:mx-1' >
          <Button active={true} className='px-2'
            onClick={closePopup}>{t('navlog.actions.ok')}</Button>
        </div>
      </div>)

      if (target?.files?.length) {
        const file = target.files[0];

        const reader = new FileReader();
        reader.readAsText(file);

        if (reader) {
          reader.onload = loadEvent => {
            if (loadEvent.target?.result) {
              const result = JSON.parse(loadEvent.target.result as string);

              if (result['navs'] !== undefined) {
                importNav((result['navs'] as {
                  id?: number,
                  name: string,
                  data: {
                    order: number,
                    active?: boolean,
                    shortName: string,
                    coords: Coordinate[],
                    properties: Properties[],
                    waypoints: string[],
                    loadedFuel: number,
                    departureTime: number,
                    link?: string,
                    taxiTime?: number,
                    taxiConso?: number,
                  }
                }[]).map(elem => ({
                  name: elem.name,
                  // Retro-compatibility
                  id: elem.id ?? 0,
                  taxiTime: 15,
                  taxiConso: 30,
                  link: 'None',
                  ...elem.data,
                })))
              }

              if (result['dev'] !== undefined) {
                const dev = result['dev'] as {
                  name: string,
                  data: [number, number][]
                };

                setSavedDeviationCurves(saved => {
                  const index = saved.findIndex(value => value.name === dev.name)
                  const preset = { name: dev.name, curve: dev.data };

                  return (index === -1)
                    ? [...saved, preset]
                    : saved.toSpliced(index, 1, preset)
                })

                setTimeout(() => updateDeviationPreset(dev.name), 100);
              }

              if (result['fuel'] !== undefined) {
                const fuel = result['fuel'] as {
                  name: string,
                  data: [number, FuelPoint[]][]
                };

                setSavedFuelCurves(saved => {
                  const index = saved.findIndex(value => value.name === fuel.name)
                  const preset = { name: fuel.name, curve: fuel.data };

                  return (index === -1)
                    ? [...saved, preset]
                    : saved.toSpliced(index, 1, preset)
                })

                setTimeout(() => updateFuelPreset(fuel.name), 100);
              }

            } else {
              diplayError()
            }
          }
        } else {
          diplayError()
        }
      } else {
        diplayError()
      }
    };

    input.oncancel = () => {
      input.remove();
    }

    document.body.appendChild(input);
    input.click();
  })

  // The tab list is computed first; the elements are then built for the effective tab,
  // which falls back to the first one when the selected tab no longer exists.
  const [availableTabs, buildTabElems, namesByTab] = useMemo(() => {
    const tabIds: string[] = [];
    const entries: NavData[] = [];
    const names: Record<string, string> = {};

    const addTab = (data: NavData) => {
      const id = data.id.toFixed(0)

      entries.push(data)
      tabIds.push(id)
      names[id] = data.name
    }

    for (const data of navData.toSorted((a, b) => a.order - b.order)) {
      addTab(data);
    }

    if (navData.length) {
      tabIds.push('Settings')
      names['Settings'] = t('navlog.tabs.settings')
    }

    return [tabIds, (currentTab: string) => {
      const elems: ReactElement[] = entries.map(data => {
        const id = data.id.toFixed(0)
        return <Navlog edit={editMode} key={id} tab={id} currentTab={currentTab} coords={data.coords} navData={data} />
      })

      if (navData.length === 0) {
        elems.push(<div key="empty" className="flex text-sm overflow-hidden h-full">
          <div className="flex w-full">
            <div className="flex flex-col justify-center m-auto text-center">
              <div className="flex m-auto">
                {t('navlog.empty.title')}
              </div>
              <div className="flex m-auto">
                {t('navlog.empty.description')}
              </div>
            </div>
          </div>
        </div>)
      } else {
        elems.push(<div key="aircraft" className={"flex flex-col text-sm overflow-hidden h-full"
          + (currentTab === 'Settings' ? "" : " opacity-0 select-none pointer-events-none max-h-0")}>
          <Settings currentTab={currentTab} pageRef={settingPage} />
        </div>)
      }

      return elems
    }, names] as const
  }, [editMode, navData, t]);

  const activeTab = availableTabs.find(value => value === tab) ?? availableTabs.at(0)!;
  const tabElems = useMemo(() => buildTabElems(activeTab), [activeTab, buildTabElems]);
  const tabsArray = useMemo(() => Array.from(availableTabs), [availableTabs]);

  const switchEdit = useEvent(() => {
    setEdit(currentEdit => !currentEdit)
  })

  const efbConnected = useEFBServer();
  const exportNav = useEvent(() => {
    setUploading(true);
    messageHandler.send({
      __EXPORT_NAV__: true,

      data: navData.map(data => ({
        id: data.id,
        name: data.name,
        order: data.order,
        active: data.active,
        shortName: data.shortName,
        coords: data.coords,
        properties: data.properties,
        waypoints: data.waypoints,
        loadedFuel: data.loadedFuel,
        departureTime: data.departureTime,
        taxiTime: data.taxiTime,
        taxiConso: data.taxiConso,
        link: data.link
      })),
      deviationPreset,
      fuelUnit,
      fuelPreset,
      deviationCurve: deviationPreset === 'custom' ? deviationCurve : [],
      fuelCurve: fuelPreset === 'custom' ? fuelCurve.map(elem => ({
        thrust: elem[0],
        curves: elem[1].map(curve => ({
          alt: curve[0],
          values: curve[1]
        }))
      })) : []
    })

    setTimeout(() => setUploading(false), 1000);
  });


  useEffect(() => {
    const interval = setInterval(() => {
      getAtcId().then(identifier => {
        setAtcId(identifier);
      }).catch(() => setAtcId(""));
    }, 10_000);

    return () => clearInterval(interval);
  }, [getAtcId]);

  useEffect(() => {
    const interval = setInterval(() => {
      getSimDate().then(date => {
        setSimDate(date);
      }).catch(() => setSimDate(new Date()));
    }, 1_000);

    return () => clearInterval(interval);
  }, [getSimDate]);

  return <div className="flex grow justify-center overflow-hidden h-full">
    <div className="flex flex-row w-full h-full justify-center">
      <div className={"flex flex-col shrink transition transition-std py-1 h-full text-left"
        + " justify-start overflow-hidden bg-menu rounded-sm shadow-md"
        + " hocus:border-msfs"
        + " max-w-full w-[77rem]"
      }>
        <div className={"relative flex flex-col grow overflow-hidden h-full"}>
          <div className="flex flex-row text-2xl pt-6 px-8 pb-4 shadow-md border-slate-700/60 border-b-2">
            <div className="flex flex-row grow">
              <div>{t('navlog.title')}</div>
              <div className="ml-3">{atcId.length ? ` [${atcId}]` : ''}</div>
            </div>
            <div className="">{simDate.toLocaleTimeString("en-US", { timeZone: "UTC" })}</div>
          </div>
          <div className='flex flex-col overflow-hidden grow m-4 mt-5 mb-0 h-full'>
            <div className="pl-4 min-w-0 shrink-0">
              <Scroll className="[&>div]:shrink-0 [&_button]:shrink-0 [&_button]:whitespace-nowrap">
                <Tabs tabs={tabsArray} activeTab={activeTab} names={namesByTab} switchTab={setTab} className="hidden" />
              </Scroll>
            </div>
            <div className='relative grow overflow-hidden h-full hi'>
              {tabElems}
            </div>
          </div>
        </div>
        <div className="flex flex-row shrink-0 min-h-0 px-4">
          {
            __MSFS_EMBEDED__ ? <></> :
              <div className="flex flex-row mr-2 grow [&>*:not(:first-child)]:ml-1">
                <Button active={!empty} disabled={empty || !efbConnected || __MSFS_EMBEDED__ || uploading} onClick={exportNav}>
                  {t('navlog.actions.upload')}
                </Button>
                <Button active={!empty} disabled={empty}
                  onClick={exportCb}>
                  {t('navlog.actions.export')}
                </Button>
                <Button active={true}
                  onClick={importCb}>
                  {t('navlog.actions.import')}
                </Button>
              </div>
          }
          {
            activeTab === 'Settings'
              ? <></>
              : <Button active={!empty} disabled={empty}
                onClick={switchEdit}>
                {editMode ? t('navlog.actions.done') : t('navlog.actions.edit')}
              </Button>
          }
        </div>
      </div>
    </div>
  </div >;
});
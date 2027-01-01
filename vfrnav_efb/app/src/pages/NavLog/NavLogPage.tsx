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
import { useEFBServer, useServer } from "@Utils/useServer";
import { Navlog } from "./NavLog";
import { useKeyUp } from "@alx-home/Events";
import { FuelPoint, Properties } from "@shared/NavData";
import { DeviationPreset, FuelPreset } from "@shared/Settings";
import { Coordinate } from "ol/coordinate";
import { useATCId } from "@Utils/ATCId";
import { useSimDate } from "@Utils/SimDate";
import { useEvent } from 'react-use-event-hook';
import { useMapSubSettings } from "@pages/Map/MapSettings";
import { translate, useTranslation } from "@shared/i18n/I18nContext";
import { buildExportNavPayload } from "./NavExport";

const UTF8_LEAD_ONE_BYTE_MAX = 0x7F;
const UTF8_TWO_BYTE_PREFIX = 0xC0;
const UTF8_TWO_BYTE_MASK = 0x1F;
const UTF8_THREE_BYTE_PREFIX = 0xE0;
const UTF8_THREE_BYTE_MASK = 0x0F;
const UTF8_FOUR_BYTE_PREFIX = 0xF0;
const UTF8_FOUR_BYTE_MASK = 0x07;
const UTF8_CONTINUATION_MASK = 0x3F;
const UTF8_FOUR_BIT_MASK = 0xF0;
const UTF8_THREE_BIT_MASK = 0xE0;
const UTF8_FIVE_BIT_MASK = 0xF8;
const UNICODE_REPLACEMENT = 0xFFFD;
const TWO_BYTE_EXTRA_BYTES = 1;
const THREE_BYTE_EXTRA_BYTES = 2;
const FOUR_BYTE_EXTRA_BYTES = 3;

const utf8Decode = (bytes: Uint8Array): string => {
  let result = "";
  for (let index = 0; index < bytes.length; ++index) {
    const byte = bytes[index];
    let codePoint = UNICODE_REPLACEMENT;

    if (byte <= UTF8_LEAD_ONE_BYTE_MAX) {
      codePoint = byte;
    } else if ((byte & UTF8_FOUR_BIT_MASK) === UTF8_THREE_BYTE_PREFIX) {
      const b1 = bytes[index + 1];
      const b2 = bytes[index + 2];
      index += THREE_BYTE_EXTRA_BYTES;
      codePoint = ((byte & UTF8_THREE_BYTE_MASK) << 12)
        | ((b1 & UTF8_CONTINUATION_MASK) << 6)
        | (b2 & UTF8_CONTINUATION_MASK);
    } else if ((byte & UTF8_THREE_BIT_MASK) === UTF8_TWO_BYTE_PREFIX) {
      const b1 = bytes[index + 1];
      index += TWO_BYTE_EXTRA_BYTES;
      codePoint = ((byte & UTF8_TWO_BYTE_MASK) << 6)
        | (b1 & UTF8_CONTINUATION_MASK);
    } else if ((byte & UTF8_FIVE_BIT_MASK) === UTF8_FOUR_BYTE_PREFIX) {
      const b1 = bytes[index + 1];
      const b2 = bytes[index + 2];
      const b3 = bytes[index + FOUR_BYTE_EXTRA_BYTES];
      index += FOUR_BYTE_EXTRA_BYTES;
      codePoint = ((byte & UTF8_FOUR_BYTE_MASK) << 18)
        | ((b1 & UTF8_CONTINUATION_MASK) << 12)
        | ((b2 & UTF8_CONTINUATION_MASK) << 6)
        | (b3 & UTF8_CONTINUATION_MASK);
    }

    result += String.fromCodePoint(codePoint);
  }

  return result;
};

const decodeBase64Utf8 = (data: string): string =>
  utf8Decode(Uint8Array.from(atob(data), char => char.codePointAt(0)!));

const saveExportFile = async (content: string, exportName: string, description: string): Promise<void> => {
  if (__MSFS_EMBEDED__) {
    await window.saveFile(exportName, [{
      name: description,
      value: ["*.json"]
    }], content);
    return;
  }

  const blob = new Blob([content], { type: "application/json" });

  if (window.showSaveFilePicker) {
    const handle = await window.showSaveFilePicker({
      suggestedName: exportName,
      types: [{
        description,
        accept: { 'application/json': ['.json'] },
      }],
    });

    const writableStream = await handle.createWritable();
    await writableStream.write(blob);
    await writableStream.close();
    return;
  }

  const a = document.createElement("a");
  const url = URL.createObjectURL(blob);
  a.href = url;
  a.download = "navlog.json";
  document.body.appendChild(a);
  a.click();
  setTimeout(function () {
    a.remove();
    window.URL.revokeObjectURL(url);
  }, 0);
};

const showImportError = (
  t: ReturnType<typeof useTranslation>['t'],
  setPopup: (_popup: ReactElement) => void,
  closePopup: () => void
) => () => setPopup(<div className='flex flex-col p-2 w-full max-h-full'>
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
</div>);

type FileDialogCancelKey = 'app.error.fileNotFound' | 'app.error.fileNotSaved';

const FILE_DIALOG_CANCEL_KEYS: readonly FileDialogCancelKey[] = [
  'app.error.fileNotFound',
  'app.error.fileNotSaved'
];

const isImportCancel = (error: unknown, t: ReturnType<typeof useTranslation>['t']): boolean => {
  if (!(error instanceof Error)) {
    return false;
  }

  if (error.cause === 'server not connected') {
    return true;
  }

  return FILE_DIALOG_CANCEL_KEYS.some(key =>
    error.message === translate(key) || error.message === t(key));
};

const readServerFile = async (
  t: ReturnType<typeof useTranslation>['t']
): Promise<string> => {
  const path = await window.openFile('', [{
    name: t('navlog.export.fileType'),
    value: ['*.json']
  }]);
  return window.getFile(path);
};

const importFromServer = async (
  t: ReturnType<typeof useTranslation>['t'],
  importText: (_text: string) => void,
  displayError: () => void
): Promise<void> => {
  try {
    const data = await readServerFile(t);
    importText(decodeBase64Utf8(data));
  } catch (error) {
    if (!isImportCancel(error, t)) {
      displayError();
    }
  }
};

const importFromInput = (
  importText: (_text: string) => void,
  displayError: () => void
): void => {
  const input = document.createElement('input');
  input.accept = 'application/json'
  input.multiple = false
  input.type = 'file';

  input.onchange = e => {
    input.remove();
    const target = e.target as HTMLInputElement | null;
    if (target?.files?.length) {
      void target.files[0].text().then(importText).catch(displayError);
    } else {
      displayError();
    }
  };

  input.oncancel = () => {
    input.remove();
  }

  document.body.appendChild(input);
  input.click();
};

const upsertPreset = <T extends { name: string }>(saved: T[], preset: T): T[] => {
  const index = saved.findIndex(value => value.name === preset.name);
  return (index === -1) ? [...saved, preset] : saved.toSpliced(index, 1, preset);
};

const importDeviationPreset = (
  result: Record<string, unknown>,
  setSavedDeviationCurves: Dispatch<SetStateAction<DeviationPreset[]>>,
  updateDeviationPreset: (_name: string) => void
): void => {
  const dev = result['dev'] as { name: string, data: [number, number][] } | undefined;
  if (dev === undefined) {
    return;
  }

  setSavedDeviationCurves(saved => upsertPreset(saved, { name: dev.name, curve: dev.data }));
  setTimeout(() => updateDeviationPreset(dev.name), 100);
};

const importFuelPreset = (
  result: Record<string, unknown>,
  setSavedFuelCurves: Dispatch<SetStateAction<FuelPreset[]>>,
  updateFuelPreset: (_name: string) => void
): void => {
  const fuel = result['fuel'] as { name: string, data: [number, FuelPoint[]][] } | undefined;
  if (fuel === undefined) {
    return;
  }

  setSavedFuelCurves(saved => upsertPreset(saved, { name: fuel.name, curve: fuel.data }));
  setTimeout(() => updateFuelPreset(fuel.name), 100);
};

type ImportedNav = {
  id: number,
  name: string,
  shortName: string,
  active: boolean,
  order: number,
  coords: Coordinate[],
  properties: Properties[],
  waypoints: string[],
  loadedFuel: number,
  departureTime: number,
  taxiTime: number,
  taxiConso: number,
  link: string
};

const importNavs = (
  result: Record<string, unknown>, importNav: (data: ImportedNav[]) => void
): void => {
  const navs = result['navs'] as {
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
  }[] | undefined;
  if (navs === undefined) {
    return;
  }

  importNav(navs.map(elem => ({
    name: elem.name,
    id: elem.id ?? 0,
    taxiTime: 15,
    taxiConso: 30,
    link: 'None',
    active: elem.data.active ?? true,
    ...elem.data,
  })));
};

const readImportedNavlog = (
  text: string,
  importNav: (data: ImportedNav[]) => void,
  setSavedDeviationCurves: Dispatch<SetStateAction<DeviationPreset[]>>,
  updateDeviationPreset: (_name: string) => void,
  setSavedFuelCurves: Dispatch<SetStateAction<FuelPreset[]>>,
  updateFuelPreset: (_name: string) => void,
  displayError: () => void
): void => {
  if (!text) {
    displayError();
    return;
  }

  const result = JSON.parse(text) as Record<string, unknown>;
  importNavs(result, importNav);
  importDeviationPreset(result, setSavedDeviationCurves, updateDeviationPreset);
  importFuelPreset(result, setSavedFuelCurves, updateFuelPreset);
};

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

  const buildExport = () => {
    const navs = exportNav.flatMap((selected, index) => selected ? [{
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
    }] : []);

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
    };

    return { navs, exportPayload };
  };

  const buildExportName = (navs: { name: string }[]) => {
    const navNames = navs.map(elem => elem.name).join("-");
    let devPart = '';
    if (exportDev) {
      devPart = `${navs.length ? "+" : ""}${exportDevName}`;
    }
    const fuelPrefix = (navs.length || exportDev) ? "+" : "";
    let fuelPart = '';
    if (exportFuel) {
      fuelPart = `${fuelPrefix}${exportFuelName}`;
    }
    return `${navNames}${devPart}${fuelPart}.json`;
  };

  const validate = useEvent(async () => {
    if (ok) {
      const { navs, exportPayload } = buildExport();
      const exportName = buildExportName(navs);
      const content = JSON.stringify(exportPayload, undefined, "   ");
      await saveExportFile(content, exportName, t('navlog.export.fileType')).catch(() => undefined);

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

const NavLogActionBar = ({
  empty, editMode, uploading, activeTab, exportNav, exportCb, importCb, switchEdit, t
}: {
  empty: boolean,
  editMode: boolean,
  uploading: boolean,
  activeTab: string,
  exportNav: () => void,
  exportCb: () => void,
  importCb: () => void,
  switchEdit: () => void,
  t: ReturnType<typeof useTranslation>['t']
}) => {
  const efbConnected = useEFBServer();
  const serverConnected = useServer();
  const fileActionsDisabled = __MSFS_EMBEDED__ && !serverConnected;

  return <div className="flex flex-row shrink-0 min-h-0 px-4">
    <div className="flex flex-row mr-2 grow [&>*:not(:first-child)]:ml-1">
      {
        !__MSFS_EMBEDED__ &&
        <Button active={!empty} disabled={empty || !efbConnected || uploading} onClick={exportNav}>
          {t('navlog.actions.upload')}
        </Button>
      }
      <Button active={!empty} disabled={empty || fileActionsDisabled}
        onClick={exportCb}>
        {t('navlog.actions.export')}
      </Button>
      <Button active={true} disabled={fileActionsDisabled}
        onClick={importCb}>
        {t('navlog.actions.import')}
      </Button>
    </div>
    {
      activeTab !== 'Settings' &&
      <Button active={!empty} disabled={empty}
        onClick={switchEdit}>
        {editMode ? t('navlog.actions.done') : t('navlog.actions.edit')}
      </Button>
    }
  </div>;
};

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
    const displayImportError = showImportError(t, setPopup, closePopup);
    const importText = (text: string) => readImportedNavlog(
      text, importNav, setSavedDeviationCurves, updateDeviationPreset,
      setSavedFuelCurves, updateFuelPreset, displayImportError
    );

    if (__MSFS_EMBEDED__) {
      void importFromServer(t, importText, displayImportError);
      return;
    }

    importFromInput(importText, displayImportError);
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

  const exportNav = useEvent(() => {
    setUploading(true);
    messageHandler.send(buildExportNavPayload({
      navData, deviationPreset, fuelUnit, fuelPreset, deviationCurve, fuelCurve
    }))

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
        <NavLogActionBar empty={empty} editMode={editMode} uploading={uploading}
          activeTab={activeTab} exportNav={exportNav} exportCb={exportCb}
          importCb={importCb} switchEdit={switchEdit} t={t} />
      </div>
    </div>
  </div >;
});
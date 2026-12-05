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

import {
  ChangeEvent, Children, CSSProperties, Dispatch, FocusEvent, isValidElement,
  KeyboardEvent, MouseEventHandler, PropsWithChildren, SetStateAction, useEffect,
  useMemo, useRef, useState
} from 'react';

import VectorLayer from 'ol/layer/Vector';

import { Draggable, Scroll, Button } from '@alx-home/Utils';

import newFileImg from '@alx-home/images/new-file.svg';
import importImg from '@alx-home/images/import.svg';
import exportImg from '@alx-home/images/export.svg';
import editImg from "@alx-home/images/edit.svg";
import deleteImg from "@alx-home/images/delete.svg";
import { useEFBServer } from '@Utils/useServer';
import { messageHandler } from '@shared/MessageHandler';
import { Properties } from '@shared/NavData';
import { Coordinate } from 'ol/coordinate';
import { useEvent } from 'react-use-event-hook';
import { useMapSettings, useMapSubSettings } from '@pages/Map/MapSettings';
import { useTranslation } from '@shared/i18n/I18nContext';

export interface NavData {
  id: number,
  order: number,
  name: string,
  active: boolean,
  shortName: string,
  coords: Coordinate[],
  loadedFuel: number,
  departureTime: number,
  taxiTime: number,
  taxiConso: number,
  link: string,
  properties: Properties[],
  waypoints: string[],
  layer: VectorLayer
};

const Label = ({ name, shortName, editMode, reduced }: {
  name: string,
  shortName: string,
  editMode: boolean,
  reduced: boolean
}) => {
  return <div
    className='flex flex-row pt-1 grow'
    style={editMode ? { display: 'none' } : {}}>
    {/*
      <div className="text-nowrap hidden @[85px]/label:flex">{name}</div>
      <div className="text-nowrap hidden @[55px]/label:flex @[85px]/label:hidden">nav: {shortName}</div>
      <div className="text-nowrap flex @[55px]/label:hidden">{shortName}</div>
       */}
    {!reduced && <div className="text-nowrap overflow-hidden h-[20px] flex group-hocus:hidden">{name}</div>}
    <div className={"text-nowrap overflow-hidden h-[20px] " + (reduced ? 'flex' : "hidden group-hocus:flex")}>{shortName}</div>
  </div>;
};

const Edit = ({ onClick, image, alt, background }: {
  onClick: MouseEventHandler<HTMLButtonElement>,
  image: string,
  alt: string,
  background: string
}) => {
  return <button className={'flex w-8 h-8 hover:brightness-125 focus:border-2 focus:border-with ' + ' ' + background}
    onClick={onClick}>
    <img className='w-6 h-6 min-w-6 min-h-6 grow mt-auto mb-auto justify-center cursor-pointer' src={image} alt={alt} />
  </button>;
};

const Input = ({ editMode, setEditMode, name, id }: {
  editMode: boolean,
  setEditMode: Dispatch<SetStateAction<boolean>>,
  name: string,
  id: number
}) => {
  const editNav = useMapSettings(settings => settings.editNav);
  const textArea = useRef<HTMLInputElement | null>(null);
  const [value, setValue] = useState(name);
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (editMode) {
      textArea.current?.focus()
    }
  }, [editMode]);

  useEffect(() => {
    if (textArea.current && !focused) {
      textArea.current.value = value;
    }
  });

  const onBlur = useEvent((e: FocusEvent<HTMLInputElement>) => {
    setFocused(false);
    editNav(id, e.currentTarget.value)
    setEditMode(false);
  })

  const onFocus = useEvent(() => {
    setFocused(true);
  })

  const onChange = useEvent((e: ChangeEvent<HTMLInputElement>) => {
    setValue(e.target.value)
  })

  const onKeyUp = useEvent((e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape' || e.key === 'Enter') {
      editNav(id, e.currentTarget.value);
      setEditMode(false);
    }
  })

  return <input className={'bg-transparent h-6 pt-[2px] pointer-events-auto'} placeholder={name} ref={textArea} type="text" style={editMode ? {} : { display: 'none' }}
    onBlur={onBlur}
    onFocus={onFocus}
    onChange={onChange}
    onKeyUp={onKeyUp}
  />;
};

const NavItem = ({ name, shortName, active, id, reduced, setDraggable }: {
  active: boolean,
  id: number,
  name: string,
  shortName: string,
  reduced: boolean,
  setDraggable?: Dispatch<SetStateAction<boolean>>
}) => {
  const { t } = useTranslation();
  const [setNavData, removeNav] = useMapSubSettings(settings => [
    settings.setNavData,
    settings.removeNav
  ]);
  const [editMode, setEditMode] = useState(false);

  useEffect(() => {
    return () => setDraggable?.(true);
  }, [setDraggable])

  useEffect(() => {
    if (editMode) {
      setDraggable?.(false);
    } else {
      setDraggable?.(true);
    }
  }, [editMode, setDraggable])

  const onClick = useEvent(() => setNavData(navData => {
    const newData = [...navData];
    const elem = newData.find(e => e.id === id);
    if (elem) {
      elem.active = !active;
    }
    return newData;
  }));
  const onEdit = useEvent(() => setEditMode(true));
  const onRemove = useEvent(() => removeNav(id));

  return <div className={'group flex flex-row max-w-full grow [&>*:not(:first-child)]:hover:ml-[5px]' + (active ? ' border-l-2 border-msfs' : '')}>
    <Button className={'flex flex-row grow max-w-full mx-[5px] @container/label'}
      active={!editMode}
      onClick={onClick}>
      <Label name={name} shortName={shortName} editMode={editMode} reduced={reduced} />
      {!reduced && <Input editMode={editMode} setEditMode={setEditMode} id={id} name={name} />}
    </Button>
    {!reduced && (<div className={'transition duration-std flex flex-row [&>*:not(:first-child)]:ml-[5px] overflow-hidden max-w-[4.4rem] h-8 mt-auto mb-auto w-0 group-hocus:w-full'}
      style={{ display: (editMode ? 'none' : ''), transitionProperty: 'width' }}
    >
      <Edit onClick={onEdit} image={editImg} alt={t('map.nav.item.edit')} background='bg-msfs' />
      <Edit onClick={onRemove} image={deleteImg} alt={t('map.nav.item.delete')} background='bg-red-600' />
    </div>)}
  </div>;
};

const Add = ({ name, image, onClick, disabled, active, reduced }: PropsWithChildren<{
  name: string,
  image: string,
  onClick: MouseEventHandler<HTMLButtonElement>,
  disabled?: boolean,
  active?: boolean,
  reduced?: boolean
}>) => {
  const isActive = useMemo(() => active ?? true, [active]);
  const isDisabled = useMemo(() => disabled ?? false, [disabled]);
  return <Button onClick={onClick} active={isActive} disabled={isDisabled} title={name}
    className={'flex flex-row grow @container' + (reduced ? ' min-h-6 items-center justify-center' : ' px-2 min-h-4 pt-[0.1rem]')}>
    <div className='hidden @[47px]:flex justify-center w-full'>{name}</div>
    <div className={'flex justify-center @[47px]:hidden w-5 h-5' + (reduced ? ' mx-auto min-w-5 min-h-5' : ' grow')}>
      <img src={image} alt={name} width={'100%'} height={'100%'} className='invert w-full h-full' />
    </div>
  </Button>;
};

const Item = ({ children, className, setDraggable }: PropsWithChildren<{
  order: number,
  className: string,
  setDraggable: Dispatch<SetStateAction<boolean>>
}>) => {
  const child = useMemo(() => {
    const child = Children.only(children);
    if (isValidElement<object>(child)) {
      return {
        ...child, props: {
          ...child.props,
          setDraggable: setDraggable
        }
      };
    }
    return undefined;
  }, [children, setDraggable]);

  return <div className={className}>{child}</div>;
};

export const Nav = ({ closeMenu, className, style, reduced }: {
  closeMenu: () => void,
  className: string,
  style: CSSProperties,
  reduced: boolean
}) => {
  const { t } = useTranslation();
  const efbConnected = useEFBServer();

  const { addNav, navData, deviationCurve, deviationPreset, fuelUnit,
    fuelCurve, fuelPreset, reorderNav } = useMapSubSettings(settings => ({
      addNav: settings.addNav,
      navData: settings.navData,
      deviationCurve: settings.deviationCurve,
      deviationPreset: settings.deviationPreset,
      fuelUnit: settings.fuelUnit,
      fuelCurve: settings.fuelCurve,
      fuelPreset: settings.fuelPreset,
      reorderNav: settings.reorderNav
    }));
  const key = useMemo(() => navData.reduce((prev, elem) => { return prev + ";" + elem.name; }, ""), [navData]);
  const [draggable, setDraggable] = useState(true);
  const [uploading, setUploading] = useState(false);
  const childs = useMemo(() => navData.map((item, index) => {
    return <Item key={navData[index].id} order={navData[index].order} className='flex' setDraggable={setDraggable}>
      <NavItem key={item.id} active={item.active} id={item.id} name={item.name} shortName={item.shortName} reduced={reduced} />
    </Item>
  })
    , [navData, reduced]);

  const onAdd = useEvent(() => {
    addNav?.()
    closeMenu()
  });

  const importNav = useEvent(() => { });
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
      deviationCurve: deviationPreset === 'custom' ? deviationCurve : [],
      deviationPreset: deviationPreset,
      fuelUnit: fuelUnit,
      fuelCurve: fuelPreset === 'custom' ? fuelCurve.map(elem => ({
        thrust: elem[0],
        curves: elem[1].map(curve => ({
          alt: curve[0],
          values: curve[1]
        }))
      })) : [],
      fuelPreset: fuelPreset
    })

    setTimeout(() => setUploading(false), 1000);
  });

  const onOrdersChange = useEvent((orders: number[]) => {
    reorderNav(orders);
  });

  return <div className={'flex flex-col h-full overflow-hidden' + (reduced ? ' pt-24' : ' pt-8')} style={style}>
    {!reduced && (<div className="flex min-h-12 shrink-0 items-center justify-between ps-1 text-2xl shadow-md border-slate-700/60 border-b-2 mb-2">
      <div className='flex mx-2'>
        {t('map.nav.title')}
      </div>
    </div>)}
    <Scroll className={className}>
      <div className={"flex flex-col [&>*:not(:first-child)]:mt-[5px]" + (reduced ? '' : ' px-2')}>
        <Draggable key={key} className={'@container flex flex-col w-full overflow-hidden [&>*:not(:first-child)]:mt-[4px] [&>*:last-child]:mb-[4px]'}
          vertical={true}
          active={draggable}
          onOrdersChange={onOrdersChange}
        >
          {childs}
        </Draggable>
      </div>
    </Scroll>
      <div className={'flex flex-col mt-auto' + (reduced ? ' mb-2 gap-1 [&_button]:p-0' : ' p-2')}>
        <div className={'flex' + (reduced ? '' : ' pt-4')}>
          <Add name={t('map.nav.create')} image={newFileImg} onClick={onAdd} reduced={reduced} />
        </div>
        <div className={'flex' + (reduced ? ' flex-col gap-1' : '')}>
          <Add name={t('map.nav.import')} image={importImg} disabled={true} onClick={importNav} reduced={reduced} />
          <Add name={t('map.nav.export')} image={exportImg} disabled={!efbConnected || __MSFS_EMBEDED__ || uploading} onClick={exportNav} reduced={reduced} />
        </div>
      </div>
  </div >
};
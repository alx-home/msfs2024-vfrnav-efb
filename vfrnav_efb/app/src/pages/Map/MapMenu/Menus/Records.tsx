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
  ChangeEvent, CSSProperties, Dispatch, FocusEvent, KeyboardEvent, MouseEventHandler,
  SetStateAction, useCallback, useEffect, useMemo, useRef, useState, PropsWithChildren
} from 'react';
import { useMapSettings, useMapSubSettings } from '@pages/Map/MapSettings';

import { Feature } from 'ol';
import VectorLayer from 'ol/layer/Vector';

import { Slider, Button, CheckBox, Scroll, DualSlider } from '@alx-home/Utils';

import editImg from "@alx-home/images/edit.svg";
import deleteImg from "@alx-home/images/delete.svg";
import undoImg from '@alx-home/images/undo.svg';
import { useEvent } from 'react-use-event-hook';
import { useTranslation } from '@shared/i18n/I18nContext';

export class RecordData {
  constructor(public id: number, public name: string, public active: boolean, public shortName: string, public feature: Feature, public layer: VectorLayer) { }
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
  return <button className={`flex w-8 h-8 hover:brightness-125 focus:border-2 focus:border-with  ${background}`}
    onClick={onClick}>
    <img className='w-6 h-6 min-h-6 max-h-6 grow mt-auto mb-auto justify-center cursor-pointer' src={image} alt={alt} />
  </button>;
};

const Input = ({ editMode, setEditMode, name, id }: {
  editMode: boolean,
  setEditMode: Dispatch<SetStateAction<boolean>>,
  name: string,
  id: number
}) => {
  const editRecord = useMapSettings(settings => settings.editRecord);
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

  const onBlur = useCallback((e: FocusEvent<HTMLInputElement>) => {
    setFocused(false);
    editRecord(id, e.currentTarget.value)
    setEditMode(false);
  }, [editRecord, id, setEditMode])

  const onFocus = useCallback(() => {
    setFocused(true);
  }, [])

  const onChange = useCallback((e: ChangeEvent<HTMLInputElement>) => {
    setValue(e.target.value)
  }, [])

  const onKeyUp = useCallback((e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape' || e.key === 'Enter') {
      editRecord(id, e.currentTarget.value);
      setEditMode(false);
    }
  }, [editRecord, id, setEditMode])

  return <input className={'bg-transparent h-6 pt-[2px] pointer-events-auto'} placeholder={name} ref={textArea} type="text" style={editMode ? {} : { display: 'none' }}
    onBlur={onBlur}
    onFocus={onFocus}
    onChange={onChange}
    onKeyUp={onKeyUp}
  />;
};

const RecordItem = ({ name, shortName, active, id, reduced }: {
  active: boolean,
  name: string,
  id: number,
  shortName: string,
  reduced: boolean
}) => {
  const { t } = useTranslation();
  const { activeRecord, removeRecord } = useMapSubSettings(settings => ({
    activeRecord: settings.activeRecord,
    removeRecord: settings.removeRecord
  }));
  const [editMode, setEditMode] = useState(false);

  const onClick = useCallback(() => activeRecord(id, !active), [active, activeRecord, id]);
  const onEdit = useCallback(() => setEditMode(true), [setEditMode]);
  const onRemove = useCallback(() => removeRecord(id), [removeRecord, id]);

  return <div className={'group flex flex-row max-w-full grow [&>*:not(:first-child)]:hover:ml-[5px]' + (active ? ' border-l-2 border-msfs' : '')}>
    <Button className={'flex flex-row grow max-w-full mx-[5px] @container/label'}
      active={!editMode}
      onClick={onClick}>
      <Label name={name} shortName={shortName} editMode={editMode} reduced={reduced} />
      {!reduced && <Input editMode={editMode} setEditMode={setEditMode} name={name} id={id} />}
    </Button>
    {!reduced && <div className={'transition duration-std flex flex-row [&>*:not(:first-child)]:ml-[5px] overflow-hidden max-w-[4.5rem] h-8 mt-auto mb-auto w-0 group-hocus:w-full'}
      style={{ display: (editMode ? 'none' : ''), transitionProperty: 'width' }}
    >
      <Edit onClick={onEdit} image={editImg} alt={t('map.records.item.edit')} background='bg-msfs' />
      <Edit onClick={onRemove} image={deleteImg} alt={t('map.records.item.delete')} background='bg-red-600' />
    </div>}
  </div>;
};


const DEFAULT_PROFILE_RULE2 = 1500;

export const Records = ({ className, style, reduced }: {
  className: string,
  style: CSSProperties,
  reduced: boolean
}) => {
  const { t } = useTranslation();
  const records = useMapSettings(settings => settings.records);
  const childs = useMemo(() => records.map(record => {
    return <div key={record.id} className='flex min-h-max'>
      <RecordItem reduced={reduced} key={record.id} active={record.active} name={record.name} shortName={record.id.toFixed(0)} id={record.id} />
    </div>
  }), [records, reduced]);

  return <div className={'flex flex-col h-full overflow-hidden pt-8' + (reduced ? ' pt-24' : ' pt-8')} style={style}>
    {!reduced && (<div className="flex min-h-12 shrink-0 items-center justify-between ps-1 text-2xl shadow-md border-slate-700/60 border-b-2 mb-2">
      <div className='flex mx-2'>
        {t('map.records.title')}
      </div>
    </div>)}
    <div className='flex flex-col grow overflow-hidden'>
      <Scroll className={className}>
        <menu className={"flex flex-col [&>*:not(:first-child)]:mt-[5px]" + (reduced ? '' : ' px-2')}>
          {childs}
        </menu>
      </Scroll>
    </div>
  </div>
};

const SliderItem = ({ children, title }: PropsWithChildren<{
  title: string
}>) => {
  return <div className='flex flex-col grow mb-1 mt-1'>
    <div className='flex flex-row grow'>
      <div className='flex flex-row text-base ml-4 mr-4 min-w-40'>{title}</div>
      {children}
    </div>
  </div>
}

const CheckboxItem = ({ children, title }: PropsWithChildren<{
  title: string
}>) => {
  return <div className='flex flex-row ml-4'>
    <div className='flex flex-row mr-4'>
      {children}
    </div>
    <div className='text-left text-base grow'>{title}</div>
  </div>
}

const Reset = ({ onReset, children, className }: PropsWithChildren<{
  className?: string,
  onReset?: () => void
}>) => {
  const { t } = useTranslation();
  const reset = useEvent(() => { onReset?.() });

  return <div className={'relative flex flex-row grow mr-6 ' + className}>
    {children}
    <div className="absolute right-0 top-0 -mt-3 -mr-6 w-7">
      <button className="p-1 bg-transparent" tabIndex={-1}
        onClick={reset} >
        <img className="invert hover:filter-msfs cursor-pointer" src={undoImg} alt={t('map.records.reset')} />
      </button>
    </div>
  </div>
}

export const RecordsToolbar = () => {
  const { t } = useTranslation();
  const { profileOffset, setProfileOffset, profileScale, setProfileScale, profileRange, setProfileRange,
    profileRule1, profileRule2, setProfileRule1, setProfileRule2,
    profileSlope1, profileSlope2, setProfileSlope1, setProfileSlope2,
    profileSlopeOffset1, profileSlopeOffset2, setProfileSlopeOffset1, setProfileSlopeOffset2,
    enableTouchdown, withTouchdown, enableGround, withGround, resetProfileOffset } = useMapSubSettings(settings => ({
      profileOffset: settings.profileOffset,
      setProfileOffset: settings.setProfileOffset,
      profileScale: settings.profileScale,
      setProfileScale: settings.setProfileScale,
      profileRange: settings.profileRange,
      setProfileRange: settings.setProfileRange,
      profileRule1: settings.profileRule1,
      profileRule2: settings.profileRule2,
      setProfileRule1: settings.setProfileRule1,
      setProfileRule2: settings.setProfileRule2,
      profileSlope1: settings.profileSlope1,
      profileSlope2: settings.profileSlope2,
      setProfileSlope1: settings.setProfileSlope1,
      setProfileSlope2: settings.setProfileSlope2,
      profileSlopeOffset1: settings.profileSlopeOffset1,
      profileSlopeOffset2: settings.profileSlopeOffset2,
      setProfileSlopeOffset1: settings.setProfileSlopeOffset1,
      setProfileSlopeOffset2: settings.setProfileSlopeOffset2,
      enableTouchdown: settings.enableTouchdown,
      withTouchdown: settings.withTouchdown,
      enableGround: settings.enableGround,
      withGround: settings.withGround,
      resetProfileOffset: settings.resetProfileOffset
    }));

  const setProfileRanges = useCallback((min: number, max: number) => {
    setProfileRange({ min, max })
  }, [setProfileRange]);

  const rule1 = useMemo(() => profileRule1, [profileRule1]);
  const rule2 = useMemo(() => profileRule2, [profileRule2]);

  const resetProfileScale = useEvent(() => {
    setProfileScale(1);
  });

  const resetProfileRange = useEvent(() => {
    setProfileRanges(0, 1);
  });

  const resetProfileRule1 = useEvent(() => {
    setProfileRule1(1000);
  });

  const resetProfileRule2 = useEvent(() => {
    setProfileRule2(DEFAULT_PROFILE_RULE2);
  });

  const resetProfileSlope1 = useEvent(() => {
    setProfileSlopeOffset1(0);
    setProfileSlope1(0);
  });

  const resetProfileSlope2 = useEvent(() => {
    setProfileSlopeOffset2(0);
    setProfileSlope2(0);
  });


  return <div className='flex flex-col grow'>
    <div className='flex flex-col'>
      <SliderItem title={t('map.records.toolbar.scale', { scale: profileScale.toFixed(3) })}>
        <Reset onReset={resetProfileScale}>
          <Slider className="flex flex-row grow justify-end" value={profileScale} range={{ min: 0.1, max: 2 }} onChange={setProfileScale} />
        </Reset>
      </SliderItem>
      <SliderItem title={t('map.records.toolbar.range', {
        min: (profileRange.min * 100).toFixed(0),
        max: (profileRange.max * 100).toFixed(0)
      })}>
        <Reset onReset={resetProfileRange}>
          <DualSlider className="flex flex-row grow justify-end" value={profileRange} range={{ min: 0, max: 1 }} onChange={setProfileRanges} />
        </Reset>
      </SliderItem>
      <SliderItem title={t('map.records.toolbar.offset', {
        value: profileOffset >= 10000 ? "FL" + (profileOffset / 100).toFixed(0) : profileOffset.toFixed(0)
      })}>
        <Reset onReset={resetProfileOffset}>
          <Slider className="flex flex-row grow justify-end" value={profileOffset} range={{ min: 0, max: 10000 }} onChange={setProfileOffset} />
        </Reset>
      </SliderItem>
      <SliderItem title={t('map.records.toolbar.rules', {
        rule1: rule1 >= 10000 ? "FL" + (rule1 / 100).toFixed(0) : rule1.toFixed(0),
        rule2: rule2 >= 10000 ? "FL" + (rule2 / 100).toFixed(0) : rule2.toFixed(0)
      })}>
        <Reset onReset={resetProfileRule1}>
          <Slider className="flex flex-row grow" value={profileRule1} range={{ min: 0, max: 40000 }} onChange={setProfileRule1} />
        </Reset>
        <Reset onReset={resetProfileRule2}>
          <Slider className="flex flex-row grow" value={profileRule2} range={{ min: 0, max: 40000 }} onChange={setProfileRule2} />
        </Reset>
      </SliderItem>
      <SliderItem title={t('map.records.toolbar.slopes', {
        slope1: profileSlope1.toFixed(0),
        slope2: profileSlope2.toFixed(0)
      })}>
        <Reset onReset={resetProfileSlope1}>
          <Slider className="flex flex-row grow" value={profileSlopeOffset1} range={{ min: 0, max: 100 }} onChange={setProfileSlopeOffset1} />
          <Slider className="flex flex-row grow" value={profileSlope1} range={{ min: -45, max: 45 }} onChange={setProfileSlope1} />
        </Reset>
        <Reset onReset={resetProfileSlope2}>
          <Slider className="flex flex-row grow" value={profileSlopeOffset2} range={{ min: 0, max: 100 }} onChange={setProfileSlopeOffset2} />
          <Slider className="flex flex-row grow" value={profileSlope2} range={{ min: -45, max: 45 }} onChange={setProfileSlope2} />
        </Reset>
      </SliderItem>
      <div className="flex flex-row shrink mt-2">
        <CheckboxItem title={t('map.records.toolbar.touchdown')}>
          <CheckBox value={withTouchdown} onChange={enableTouchdown} />
        </CheckboxItem>
        <CheckboxItem title={t('map.records.toolbar.groundLayer')}>
          <CheckBox value={withGround} onChange={enableGround} />
        </CheckboxItem>
      </div>
    </div>
  </div>
}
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

import { PropsWithChildren, useCallback, useEffect, useMemo, memo } from 'react';
import { useEvent } from 'react-use-event-hook';

import { Azba } from '@Settings/SIAAZBA';
import { Button, Scroll } from '@alx-home/Utils';
import { useKeyUp } from "@alx-home/Events";

import { useSettings } from "@Settings/SettingsStore";
import { useTranslation } from "@shared/i18n/I18nContext";



const Category = ({ title, children }: PropsWithChildren<{
  title: string
}>) => {
  return <div className='[&>:not(:first-child)]:ml-4 shadow-xl border-slate-700 border-1 p-6 grow'>
    <div className='text-2xl mb-3'>{title}</div>
    {children}
  </div>
};

const SubCategory = ({ children, title }: PropsWithChildren<{
  title: string
}>) => {
  return <div className='mb-3 [&>:not(:first-child)]:ml-4'>
    <div className='text-xl mb-3 capitalize'>{title}</div>
    <div>
      {children}
    </div>
  </div>
}

export const AZBAPopup = memo(function AZBAPopupComponent({ data }: {
  data: Azba
}) {
  const { t } = useTranslation();
  const setPopup = useSettings(settings => settings.setPopup);
  const emptyPopup = useSettings(settings => settings.emptyPopup);
  const key = useKeyUp();

  const close = useEvent(() => setPopup(emptyPopup));

  useEffect(() => {
    if (key === 'Escape') {
      close();
    }
  }, [close, key])

  const slots = useMemo(() => {
    const activeSlots = data.timeslots.filter(slot => slot.endTime > new Date());
    const result = new Map<string, string[][]>();

    for (const slot of activeSlots) {
      const startTime = `${slot.startTime.getHours().toString().padStart(2, '0')}:${slot.startTime.getMinutes().toString().padStart(2, '0')}`;
      const endTime = `${slot.endTime.getHours().toString().padStart(2, '0')}:${slot.endTime.getMinutes().toString().padStart(2, '0')}`;
      const startDate = slot.startTime.toLocaleDateString("en-US", { month: 'long', year: 'numeric', day: 'numeric' });
      const endDate = slot.endTime.toLocaleDateString("en-US", { month: 'long', year: 'numeric', day: 'numeric' });

      if (!result.has(startDate)) {
        result.set(startDate, []);
      }

      if (endDate === startDate) {
        result.get(startDate)!.push([startTime, endTime]);
      } else {
        result.get(startDate)!.push([startTime, '-']);

        if (!result.has(endDate)) {
          result.set(endDate, []);
        }

        result.get(endDate)!.push(['-', endTime]);
      }
    }

    return result;
  }, [data.timeslots]);

  const Activation = useMemo(() => slots.size ?

    <Category title={t('layers.azba.activity')}>
      {[...slots.keys().map(date =>
        <SubCategory key={date} title={date} >
          <div className="grid [grid-template-columns:repeat(3,minmax(max-content,1fr))]">
            {slots.get(date)!.map(time =>
              <>
                <div className='m-auto'>
                  {time[0]}
                </div>
                <div className='flex flex-row shrink justify-center'>-</div>
                <div className='m-auto'>
                  {time[1]}
                </div>
              </>
            )}
          </div>
        </SubCategory>
      )]}
    </Category>
    :
    <></>, [slots, t]);

  // Pure formatter, used while rendering the titles below: it must not be a
  // useEvent, which cannot be invoked before the component has mounted.
  const parseAlt = useCallback((value: number) => {
    if (Math.floor(value / 100) * 100 !== value) {
      return `FL${value}`;
    }
    return value >= 10000 ? `FL${value / 1000}` : value;
  }, []);

  return <div className='relative flex flex-col p-2 w-full max-h-full overflow-hidden'>
    <div className='text-2xl mt-4 mb-6'>
      {data.name}
    </div>
    <div className='flex flex-col grow overflow-hidden'>
      <Scroll className='flex flex-row justify-center'>
        <div className='flex flex-col mx-5 shadow-sm w-full'>
          <div className='flex flex-col [&>*]:mb-4'>
            {Activation}
            <Category title={t('layers.azba.altitude')}>
              <SubCategory title={t('layers.azba.upper', { value: parseAlt(data.upper) })}>
              </SubCategory>
              <SubCategory title={t('layers.azba.lower', { value: parseAlt(data.lower) })}>
              </SubCategory>
            </Category>
            <Category title={t('layers.azba.info')}>
              <div className='!ml-6'>
                <div className='flex flex-row justify-start' dangerouslySetInnerHTML={{ __html: data.remark.replaceAll('#', '<br />') }}>
                </div>
              </div>
            </Category>
          </div>
        </div>
      </Scroll>
    </div>
    <div className='flex flex-row grow shrink-0 w-full min-h-0 pt-4 justify-end' >
      <Button active={true} className='px-2'
        onClick={close}>{t('layers.azba.close')}</Button>
    </div>
  </div >;
});
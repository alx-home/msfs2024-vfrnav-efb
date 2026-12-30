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

const DST_MARCH_MONTH = 3;
const DST_OCTOBER_MONTH = 10;
const WEEKDAY_COUNT_BEFORE_SUNDAY = 6;

import { useCallback } from "react";
import { getSIAAuth } from "./SIA";

export type Azba = {
  id: string,
  remark: string,
  name: string,
  upper: number,
  lower: number,
  coordinates:
  {
    latitude: number,
    longitude: number,
  }[],
  timeslots:
  {
    startTime: Date,
    endTime: Date
  }[]
};

let SIAAZBACache: Promise<Azba[]> | null = null;

const SECONDS_PER_MINUTE = 60;
const SECONDS_PER_HOUR = 3600;
const DMS_MINUTE_END_OFFSET = 5;
const DMS_SECOND_END_OFFSET = 3;
const DMS_DEGREE_FRACTION_OFFSET = 4;
const DMS_FLOAT_OFFSET = 3;
const DMS_SIGN_LENGTH = 1;
const DMS_FLOAT_LENGTH = 9;
const DMS_LAST_SECOND = 1;
const DMS_LAST_DAY_OF_MONTH = 31;

const dmsToDD = (value: string) => {
  const float = value.slice(-DMS_DEGREE_FRACTION_OFFSET, -DMS_SECOND_END_OFFSET) === '.';
  const pos = float ? DMS_FLOAT_OFFSET : 0;

  const direction = value.slice(-DMS_SIGN_LENGTH)
  const degrees = +value.slice(0, value.length - (DMS_MINUTE_END_OFFSET + pos))
  const minutes = +value.slice(-(DMS_MINUTE_END_OFFSET + pos), -(DMS_SECOND_END_OFFSET + pos))
  const seconds = +value.slice(-(DMS_SECOND_END_OFFSET + pos), -DMS_LAST_SECOND)

  return ((direction === 'S' || direction === 'W') ? -1 : 1) * (degrees + minutes / SECONDS_PER_MINUTE + seconds / SECONDS_PER_HOUR)
}

type RawAzba = {
  codeId: string,
  txtRmk: string,
  name: string,
  initialCodeType: string,
  valDistVerUpper: number,
  valDistVerLower: number,
  coordinates: {
    longitude: string,
    latitude: string
  }[],
  timeSlots: {
    startTime: string,
    endTime: string,
  }[]
};

const buildAzbaDate = (year: string, month: string, day: string, hour: string, minutes: string, summer: boolean): Date =>
  new Date(`${year}-${month}-${day}T${hour}:${minutes}:00${summer ? '+02:00' : '+01:00'}`);

const isSummerDateForMarch = (year: string, day: number, hour: number): boolean => {
  const lastDay = new Date(year + '-03-31T00:00:00+00:00').getUTCDay();
  const lastSunday = DMS_LAST_DAY_OF_MONTH + lastDay - WEEKDAY_COUNT_BEFORE_SUNDAY;

  if (day === lastSunday) {
    console.assert(hour !== 2);
    return hour > 2;
  }

  return day > lastSunday;
};

const isSummerDateForOctober = (year: string, day: number, hour: number): boolean => {
  const lastDay = new Date(year + '-10-31T00:00:00+00:00').getUTCDay();
  const lastSunday = DMS_LAST_DAY_OF_MONTH + lastDay - WEEKDAY_COUNT_BEFORE_SUNDAY;

  if (day === lastSunday) {
    return hour <= 2;
  }

  return day < lastSunday;
};

const toAzbaDate = (rawDate: string): Date => {
  const [date, time] = rawDate.substring(0, rawDate.length - DMS_FLOAT_LENGTH).split('T');
  const [year, month, day] = date.split('-');
  const [hour, minutes] = time.split(':');

  const monthNumber = +month;
  const dayNumber = +day;
  const hourNumber = +hour;

  if (monthNumber > DST_MARCH_MONTH && monthNumber < DST_OCTOBER_MONTH) {
    return buildAzbaDate(year, month, day, hour, minutes, true);
  }

  if (monthNumber === DST_MARCH_MONTH) {
    return buildAzbaDate(year, month, day, hour, minutes, isSummerDateForMarch(year, dayNumber, hourNumber));
  }

  if (monthNumber === DST_OCTOBER_MONTH) {
    return buildAzbaDate(year, month, day, hour, minutes, isSummerDateForOctober(year, dayNumber, hourNumber));
  }

  return buildAzbaDate(year, month, day, hour, minutes, false);
};

const parseAzba = (elem: RawAzba): Azba => ({
  id: elem.codeId,
  remark: elem.txtRmk,
  name: `${elem.initialCodeType} ${elem.name}`,
  upper: elem.valDistVerUpper,
  lower: elem.valDistVerLower,
  coordinates: elem.coordinates.map(coord => ({
    longitude: dmsToDD(coord.longitude),
    latitude: dmsToDD(coord.latitude)
  })),
  timeslots: elem.timeSlots.map(slot => ({
    startTime: toAzbaDate(slot.startTime),
    endTime: toAzbaDate(slot.endTime),
  }))
});

const fetchAzba = async (addr: string, SIAAuth: string): Promise<Azba[]> => {
  const response = await fetch(addr, {
    method: 'GET',
    headers: {
      'Auth': getSIAAuth(SIAAuth, addr)
    }
  });

  if (!response.ok) {
    throw new Error('SIA AZBA fetch error: ' + response.statusText);
  }

  const azbaJson = await response.json() as { 'hydra:member': RawAzba[] };
  return azbaJson['hydra:member'].map(parseAzba);
};

export const useSIAZBA = (SIAAZBAAddr: string, SIAAZBADateAddr: string, SIAAuth: string) => {

  return useCallback(async (): Promise<Azba[]> => {
    if (SIAAZBACache) {
      return SIAAZBACache;
    }

    const response = await fetch(SIAAZBADateAddr, {
      method: 'GET',
      headers: {
        'Auth': getSIAAuth(SIAAuth, SIAAZBADateAddr)
      }
    });

    if (!response.ok) {
      throw new Error('SIA AZBA date fetch error: ' + response.statusText);
    }

    const json = await response.json() as {
      rtba: string,
      startDate: string,
      endDate: string
    };

    const addr = SIAAZBAAddr
      .replace('{date}', json.rtba)
      .replace('{start_date}', json.endDate.replaceAll(':', '%3A').replace('+', '%2B'))
      .replace('{end_date}', json.startDate.replaceAll(':', '%3A').replace('+', '%2B'));

    SIAAZBACache = fetchAzba(addr, SIAAuth);
    return SIAAZBACache;
  }, [SIAAZBAAddr, SIAAZBADateAddr, SIAAuth]);
}
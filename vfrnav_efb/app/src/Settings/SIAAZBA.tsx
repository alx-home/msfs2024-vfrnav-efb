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

export const useSIAZBA = (SIAAZBAAddr: string, SIAAZBADateAddr: string, SIAAuth: string) => {

  return useCallback(async (): Promise<Azba[]> => {
    if (SIAAZBACache) {
      return SIAAZBACache;
    }

    return fetch(SIAAZBADateAddr, {
      method: 'GET',
      headers: {
        'Auth': getSIAAuth(SIAAuth, SIAAZBADateAddr)
      }
    }).then(async (response): Promise<Azba[]> => {
      if (response.ok) {
        return response.json().then(json => {
          const addr = SIAAZBAAddr
            .replace('{date}', json.rtba)
            .replace('{start_date}', (json.endDate as string).replaceAll(':', '%3A').replace('+', '%2B'))
            .replace('{end_date}', (json.startDate as string).replaceAll(':', '%3A').replace('+', '%2B'));


          SIAAZBACache = fetch(addr, {
            method: 'GET',
            headers: {
              'Auth': getSIAAuth(SIAAuth, addr)
            }
          }).then(async azbaResponse => {
            if (azbaResponse.ok) {
              return azbaResponse.json().then(azbaJson => {
                const result: Azba[] = [];

                for (const elem of (azbaJson["hydra:member"] as {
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
                }[])) {
                  const toDate = (rawDate: string) => {
                    const [date, time] = rawDate.substring(0, rawDate.length - DMS_FLOAT_LENGTH).split('T');

                    const [year, month, day] = date.split('-');
                    const [hour, minutes] = time.split(':');

                    if (+month > DST_MARCH_MONTH && +month < DST_OCTOBER_MONTH) {
                      // Summer
                      return new Date(`${year}-${month}-${day}T${hour}:${minutes}:00+02:00`);
                    } else if (+month === DST_MARCH_MONTH) {
                      const lastDay = new Date(year + '-03-31T00:00:00+00:00').getUTCDay();
                      const lastSunday = DMS_LAST_DAY_OF_MONTH + lastDay - WEEKDAY_COUNT_BEFORE_SUNDAY;

                      if (+day === lastSunday) {
                        if (+hour > 2) {
                          //Summer
                          return new Date(`${year}-${month}-${day}T${hour}:${minutes}:00+02:00`);
                        } else {
                          console.assert(+hour < 2);
                          // Winter
                          return new Date(`${year}-${month}-${day}T${hour}:${minutes}:00+01:00`);
                        }
                      } else if (+day > lastSunday) {
                        //Summer
                        return new Date(`${year}-${month}-${day}T${hour}:${minutes}:00+02:00`);
                      } else {
                        //Winter
                        return new Date(`${year}-${month}-${day}T${hour}:${minutes}:00+01:00`);
                      }
                    } else if (+month === 10) {
                      const lastDay = new Date(year + '-10-31T00:00:00+00:00').getUTCDay();
                      const lastSunday = DMS_LAST_DAY_OF_MONTH + lastDay - WEEKDAY_COUNT_BEFORE_SUNDAY;


                      if (+day === lastSunday) {
                        if (+hour > 2) {
                          //Winter
                          return new Date(`${year}-${month}-${day}T${hour}:${minutes}:00+01:00`);
                        } else {
                          // Summer
                          return new Date(`${year}-${month}-${day}T${hour}:${minutes}:00+02:00`);
                        }
                      } else if (+day < lastSunday) {
                        //Summer
                        return new Date(`${year}-${month}-${day}T${hour}:${minutes}:00+02:00`);
                      } else {
                        //Winter
                        return new Date(`${year}-${month}-${day}T${hour}:${minutes}:00+01:00`);
                      }
                    }

                    // Winter
                    return new Date(`${year}-${month}-${day}T${hour}:${minutes}:00+01:00`);
                  }
                  result.push({
                    id: elem.codeId,
                    remark: elem.txtRmk,
                    name: `${elem.initialCodeType} ${elem.name}`,
                    upper: elem.valDistVerUpper,
                    lower: elem.valDistVerLower,
                    coordinates: elem.coordinates.map(coord => {
                      return {
                        longitude: dmsToDD(coord.longitude),
                        latitude: dmsToDD(coord.latitude)
                      }
                    }),
                    timeslots: elem.timeSlots.map(slot => ({
                      startTime: toDate(slot.startTime),
                      endTime: toDate(slot.endTime),
                    }))
                  });
                }

                return result;
              });
            } else {
              throw new Error('SIA AZBA fetch error: ' + response.statusText);
            }
          });

          return SIAAZBACache ?? Promise.reject(new Error('SIA AZBA cache was not initialized'));
        });
      } else {
        throw new Error('SIA AZBA date fetch error: ' + response.statusText);
      }
    });

  }, [SIAAZBAAddr, SIAAZBADateAddr, SIAAuth]);
}
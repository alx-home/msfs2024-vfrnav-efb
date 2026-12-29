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

import { GenRecord } from './Types';


export interface PlanePosContent {
  date: number,
  lat: number,
  lon: number,
  altitude: number,
  ground: number,
  heading: number,
  verticalSpeed: number,
  windVelocity: number,
  windDirection: number,
  indicatedAirSpeed?: number,
  trueAirSpeed?: number,
  groundVelocity?: number,
}

export interface PlanePos extends PlanePosContent {
  __PLANE_POS__: true,
};

export interface PlaneBlobResult {
  blob: number,
  version?: number,
  value: string // encoded PlanePosContent[]
};

export interface PlaneBlob {
  __PLANE_BLOB__: true,

  id: number,
  result: PlaneBlobResult
};

const POSES_PER_ENTRY_V1 = 9;
const POSES_PER_ENTRY_V2 = 3;
const POSE_TIMESTAMP_OFFSET = 0;
const POSE_LAT_OFFSET = 1;
const POSE_LON_OFFSET = 2;
const POSE_ALTITUDE_OFFSET = 3;
const POSE_GROUND_OFFSET = 4;
const POSE_HEADING_OFFSET = 5;
const POSE_VERTICAL_SPEED_OFFSET = 6;
const POSE_WIND_VELOCITY_OFFSET = 7;
const POSE_WIND_DIRECTION_OFFSET = 8;
const POSE_INDICATED_AIRSPEED_OFFSET = 9;
const POSE_TRUE_AIRSPEED_OFFSET = 10;
const POSE_GROUND_VELOCITY_OFFSET = 11;

export const decodePlaneBlob = (blob: string, version: number): PlanePosContent[] => {
  const data = atob(blob);
  if (!data) {
    return [];
  }

  const values: PlanePosContent[] = [];

  const bytes = Uint8Array.from(data, c => c.codePointAt(0)!);
  const poses = Array.from(new Float32Array(bytes.buffer));

  let date = 0;
  for (let index = 0; index < poses.length; index += (POSES_PER_ENTRY_V1 + ((version >= 2) ? POSES_PER_ENTRY_V2 : 0))) {
    if (index === 0) {
      date = poses[0];
    } else {
      date += poses[index];
    }

    values.push({
      date,
      lat: poses[index + POSE_LAT_OFFSET],
      lon: poses[index + POSE_LON_OFFSET],
      altitude: poses[index + POSE_ALTITUDE_OFFSET],
      ground: poses[index + POSE_GROUND_OFFSET],
      heading: poses[index + POSE_HEADING_OFFSET],
      verticalSpeed: poses[index + POSE_VERTICAL_SPEED_OFFSET],
      windVelocity: poses[index + POSE_WIND_VELOCITY_OFFSET],
      windDirection: poses[index + POSE_WIND_DIRECTION_OFFSET],
      indicatedAirSpeed: version >= 2 ? poses[index + POSE_INDICATED_AIRSPEED_OFFSET] : undefined,
      trueAirSpeed: version >= 2 ? poses[index + POSE_TRUE_AIRSPEED_OFFSET] : undefined,
      groundVelocity: version >= 2 ? poses[index + POSE_GROUND_VELOCITY_OFFSET] : undefined
    });
  }

  return values;
}

export const encodePlaneBlob = (data: PlanePosContent[]): string => {
  let lastDate = 0;

  const buffer = new Float32Array(data
    .flatMap(pos => {
      const result = [
        (pos.date - lastDate),
        pos.lat,
        pos.lon,
        pos.altitude,
        pos.ground,
        pos.heading,
        pos.verticalSpeed,
        pos.windVelocity,
        pos.windDirection,
        pos.indicatedAirSpeed ?? -1,
        pos.trueAirSpeed ?? -1,
        pos.groundVelocity ?? -1
      ];

      lastDate = pos.date;
      return result;
    }));

  const bytes = new Uint8Array(buffer.buffer);
  let binary = "";
  for (const element of bytes) {
    binary += String.fromCodePoint(element);
  }

  return btoa(binary);
}

export const PlanePosRecord = GenRecord<PlanePos>({
  __PLANE_POS__: true,

  date: -1,
  lat: -1,
  lon: -1,
  altitude: -1,
  ground: -1,
  heading: -1,
  verticalSpeed: -1,
  windVelocity: -1,
  windDirection: -1
}, {
  indicatedAirSpeed: { optional: true, record: 'number' },
  trueAirSpeed: { optional: true, record: 'number' },
  groundVelocity: { optional: true, record: 'number' }
});


export const PlanePosContentRecord = GenRecord<PlanePosContent>({
  date: -1,
  lat: -1,
  lon: -1,
  altitude: -1,
  ground: -1,
  heading: -1,
  verticalSpeed: -1,
  windVelocity: -1,
  windDirection: -1,
}, {
  indicatedAirSpeed: { optional: true, record: 'number' },
  trueAirSpeed: { optional: true, record: 'number' },
  groundVelocity: { optional: true, record: 'number' }
});


export const PlaneBlobRecord = GenRecord<PlaneBlob>({
  __PLANE_BLOB__: true,

  id: -1,
  result: {
    blob: -1,
    value: ""
  }
}, {
  result: {
    version: { optional: true, record: 'number' }
  }
});

export interface PlaneRecord {
  name: string,
  id: number,
  active: boolean,
  touchdown: number,
  blobs: number[],
  size: number
}

export const PlaneRecordRecord = GenRecord<PlaneRecord>({
  name: 'undef',
  id: -1,
  active: false,
  touchdown: -1,
  size: 0,
  blobs: []
}, {
  blobs: { array: true, record: 'number' }
});

export interface PlaneRecords {
  __RECORDS__: true,

  result: PlaneRecord[]
};

export interface GetRecords {
  __GET_RECORDS__: true
};

export const GetRecordsRecord = GenRecord<GetRecords>({
  __GET_RECORDS__: true
}, {});


export const PlaneRecordsRecord = GenRecord<PlaneRecords>({
  __RECORDS__: true,

  result: []
}, {
  result: { array: true, record: PlaneRecordRecord }
});


export interface RemoveRecord {
  __REMOVE_RECORD__: true

  id: number
}

export interface GetPlaneBlob {
  __GET_PLANE_BLOB__: true

  id: number
  blob: number
}

export interface EditRecord {
  __EDIT_RECORD__: true

  id: number
  name: string
}

export const GetPlaneBlobRecord = GenRecord<GetPlaneBlob>({
  __GET_PLANE_BLOB__: true,

  id: -1,
  blob: -1
}, {});


export const RemoveRecordRecord = GenRecord<RemoveRecord>({
  __REMOVE_RECORD__: true,

  id: -1
}, {})

export const EditRecordRecord = GenRecord<EditRecord>({
  __EDIT_RECORD__: true,

  id: -1,
  name: "undef"
}, {})
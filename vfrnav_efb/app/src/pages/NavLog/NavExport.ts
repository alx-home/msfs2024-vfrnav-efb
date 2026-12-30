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

import { ExportNav, FuelUnit } from "@shared/NavData";
import { DeviationCurve, FuelCurve } from "@shared/Settings";

type ExportableNavData = {
  id: number,
  name: string,
  order: number,
  active: boolean,
  shortName: string,
  coords: number[][],
  properties: ExportNav['data'][number]['properties'],
  waypoints: string[],
  loadedFuel: number,
  departureTime: number,
  taxiTime: number,
  taxiConso: number,
  link: string
};

export const buildExportNavPayload = ({
  navData, deviationPreset, fuelUnit, fuelPreset, deviationCurve, fuelCurve
}: {
  navData: ExportableNavData[],
  deviationPreset: string,
  fuelUnit: FuelUnit,
  fuelPreset: string,
  deviationCurve: DeviationCurve,
  fuelCurve: FuelCurve
}): ExportNav => ({
  deviationPreset,
  fuelUnit,
  fuelPreset,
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
  fuelCurve: fuelPreset === 'custom' ? fuelCurve.map(elem => ({
    thrust: elem[0],
    curves: elem[1].map(curve => ({
      alt: curve[0],
      values: curve[1]
    }))
  })) : []
});

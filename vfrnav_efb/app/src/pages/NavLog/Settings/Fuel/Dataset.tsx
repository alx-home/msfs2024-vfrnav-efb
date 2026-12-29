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

import { getDatasets } from "@shared/NavData";
import { useMemo, useCallback } from 'react';
import { Datasets } from "../Graph/Graph";
import { useMapSubSettings } from "@pages/Map/MapSettings";

export const useDataset = ({ oat }: {
   oat: number
}): [Datasets, (_newDatasets: Datasets, _weak: boolean) => void, number[]] => {
   const { setFuelCurve, fuelCurve } = useMapSubSettings(settings => ({
      setFuelCurve: settings.setFuelCurve,
      fuelCurve: settings.fuelCurve
   }));

   const speeds = useMemo(() => fuelCurve.map(curve => curve[0]), [fuelCurve])
   const datasets = useMemo((): Datasets => getDatasets({ fuelCurve, oat }), [fuelCurve, oat])

   const updateDataset = useCallback((newDatasets: Datasets, weak: boolean) => {
      setFuelCurve(curves => newDatasets.map((dataset, index) => {
         const [speed, oldcurve] = curves[index]
         const oldDataset = datasets[index];
         console.assert(oldDataset.length === oldcurve.length);

         return [speed, (() => {
            if (dataset.length > oldcurve.length) {
               // Added point

               const changedIndex = oldDataset.findIndex((elem, pointIndex) => elem !== dataset[pointIndex])
               console.assert(changedIndex !== -1);
               console.assert(changedIndex > 0)
               console.assert(changedIndex < oldDataset.length)

               const pos = [dataset[changedIndex][0], dataset[changedIndex][1]]


               return oldcurve.toSpliced(changedIndex, 0, [pos[0], [[oat, pos[1]]]])
            } else if (dataset.length < oldcurve.length) {
               // Removed point

               const removedIndex = dataset.findIndex((elem, pointIndex) => elem !== oldDataset[pointIndex])
               console.assert(removedIndex !== -1);

               if (removedIndex === 0 || removedIndex === oldcurve.length - 1) {
                  // Bounding point keeps at least one value
                  if (oldcurve[removedIndex][1].length !== 1) {
                     const rindex = oldcurve[removedIndex][1].findIndex(elem => elem[0] === oat)

                     if (rindex !== -1) {
                        return oldcurve.toSpliced(removedIndex, 1, [oldcurve[removedIndex][0], oldcurve[removedIndex][1].toSpliced(rindex, 1)]);
                     }
                  }

                  return oldcurve;
               } else {
                  if (oldcurve[removedIndex][1].length > 1) {
                     const endIndex = oldcurve[removedIndex][1].findIndex(elem => elem[0] >= oat)

                     if (oldcurve[removedIndex][1][endIndex][0] === oat) {
                        // Set point => remove only curent value

                        return oldcurve.toSpliced(removedIndex, 1, [oldcurve[removedIndex][0], oldcurve[removedIndex][1].toSpliced(endIndex, 1)]);
                     }
                  }
                  // Interpolated point or single value => remove all sequence
                  return weak ? oldcurve : oldcurve.toSpliced(removedIndex, 1);
               }
            }

            const modifiedIndex = dataset.findIndex((elem, pointIndex) => elem !== oldDataset[pointIndex])

            if (modifiedIndex !== -1) {
               // Modified point
               const old = oldDataset[modifiedIndex]
               const point = dataset[modifiedIndex];

               if (old[2]) {
                  // The point was interpolated ==> New Value
                  const oindex = oldcurve[modifiedIndex][1].findIndex(elem => elem[0] > oat)

                  if (oindex === -1) {
                     return oldcurve.toSpliced(modifiedIndex, 1, [point[0], [...oldcurve[modifiedIndex][1], [oat, point[1]]]])
                  } else {
                     return oldcurve.toSpliced(modifiedIndex, 1, [point[0], oldcurve[modifiedIndex][1].toSpliced(oindex, 0, [oat, point[1]])]);
                  }
               } else {
                  // Modified Point
                  const oindex = oldcurve[modifiedIndex][1].findIndex(elem => elem[0] === oat)
                  console.assert(oindex !== -1);

                  return oldcurve.toSpliced(modifiedIndex, 1, [point[0], oldcurve[modifiedIndex][1].toSpliced(oindex, 1, [oat, point[1]])]
                  );
               }
            }

            return oldcurve
         })()]
      }))
   }, [datasets, oat, setFuelCurve])

   return [datasets, updateDataset, speeds]
}
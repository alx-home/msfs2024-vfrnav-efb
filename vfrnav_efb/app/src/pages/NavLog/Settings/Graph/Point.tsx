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

import { Dispatch, RefObject, SetStateAction, useRef, memo } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import { listenPointerGesture } from '@alx-home/Events';
import { useEvent } from 'react-use-event-hook';

const pointStyleClass = (editIndex: [number, number] | undefined, datasetIndex: number, index: number, interpolated: boolean) => {
   if ((editIndex?.[1] === index) && (editIndex?.[0] === datasetIndex)) {
      return ' bg-white border-msfs opacity-100';
   }
   if (interpolated) {
      return ' border-slate-700 group-hover:border-white bg-slate-800 opacity-80';
   }
   return ' border-white bg-msfs opacity-60';
};

const DOUBLE_TAP_INTERVAL_MS = 300;

const PointComp = ({ pos, index, editIndex, editPoint, removePoint, interpolated, dataset_index, setPointCount, setSelector, parentRef }: {
   dataset_index: number
   pos: [number, number],
   index: number,
   editIndex: [number, number] | undefined,
   editPoint: (_dataset_index: number, _index: number, _mouse_pos: [number, number]) => void,
   removePoint: (_dataset_index: number, _index: number, _mouse_pos: [number, number]) => void,
   setPointCount: Dispatch<SetStateAction<number>>
   interpolated: boolean
   setSelector: (_value: { dataset: number, pos: [number, number] }) => void,
   parentRef: RefObject<HTMLDivElement | null>,
}) => {
   const lastTap = useRef<{ time: number, x: number, y: number } | undefined>(undefined);
   const press = useRef<{ id: number, x: number, y: number, moved: boolean } | undefined>(undefined);
   const unsubscribe = useRef<(() => void) | undefined>(undefined);

   const stopTracking = useEvent(() => {
      unsubscribe.current?.();
      unsubscribe.current = undefined;
      press.current = undefined;
   });

   const onPointerMove = useEvent((event: PointerEvent) => {
      const start = press.current;
      if (start?.id === event.pointerId && Math.hypot(event.clientX - start.x, event.clientY - start.y) > 8) {
         start.moved = true;
      }
   });

   const onPointerEnd = useEvent((event: PointerEvent) => {
      const start = press.current;
      if (start?.id !== event.pointerId) {
         return;
      }

      if (event.type === 'pointerup' && !start.moved && Math.hypot(event.clientX - start.x, event.clientY - start.y) <= 8) {
         lastTap.current = { time: Date.now(), x: event.clientX, y: event.clientY };
      }

      stopTracking();
   });

   const onPointerDown = useEvent((event: ReactPointerEvent<HTMLDivElement>) => {
      if (!event.isPrimary) {
         return;
      }

      stopTracking();

      const previous = lastTap.current;
      lastTap.current = undefined;

      const doubleTap = previous && Date.now() - previous.time < DOUBLE_TAP_INTERVAL_MS
         && Math.hypot(event.clientX - previous.x, event.clientY - previous.y) <= 8;

      if (doubleTap || event.button === 1 || event.button === 2) {
         setPointCount(0);
         removePoint(dataset_index, index, [event.clientX, event.clientY]);
      } else if (event.button === 0) {
         press.current = { id: event.pointerId, x: event.clientX, y: event.clientY, moved: false };
         unsubscribe.current = listenPointerGesture(onPointerMove, onPointerEnd);

         editPoint(dataset_index, index, [event.clientX, event.clientY]);
      }
   });

   const onPointerEnter = useEvent(() => {
      const bounds = parentRef.current!.getBoundingClientRect();
      setPointCount(1);
      setSelector({ dataset: dataset_index, pos: [pos[0] * bounds.width * 0.01, (1 - pos[1] * 0.01) * bounds.height] });
   });

   const onPointerLeave = useEvent(() => setPointCount(0));

   const onRef = useEvent((element: HTMLDivElement | null) => {
      if (!element) {
         stopTracking();
      }
   });

   return <div ref={onRef} className="absolute -translate-x-1/2 translate-y-1/2 z-10"
      style={{
         bottom: pos[1] + '%',
         left: pos[0] + '%'
      }}
   >
      <div className="group flex w-5 h-5 rounded-xl cursor-pointer"
         style={{ touchAction: 'none' }}
         onPointerEnter={onPointerEnter}
         onPointerLeave={onPointerLeave}
         onPointerDownCapture={onPointerDown}
      >
         <div className={`group-hover:opacity-100 transition-all border-2 rounded-xl m-auto w-3 h-3 group-hover:w-4 group-hover:h-4${pointStyleClass(editIndex, dataset_index, index, interpolated)}`} />
      </div>
   </div>
}

export const Point = memo(PointComp)
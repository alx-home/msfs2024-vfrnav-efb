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

import StreetView from '@efb-images/street-view.svg?react';
import { Menu } from './MapMenu/MapMenu';
import { useRef, memo } from 'react';
import { useEvent } from 'react-use-event-hook';
import { listenPointerGesture } from '@alx-home/Events';
import { useMapSubSettings } from './MapSettings';

export const RecordViewpoint = memo(function RecordViewpoint({ menu }: {
   menu: Menu
}) {
   const { recordsCenter, setRecordsCenter } = useMapSubSettings(settings => ({
      recordsCenter: settings.recordsCenter,
      setRecordsCenter: settings.setRecordsCenter
   }));
   const drag = useRef<{ x: number, y: number, id: number, button: HTMLButtonElement } | undefined>(undefined);
   const unsubscribe = useRef<(() => void) | undefined>(undefined);

   const stopDrag = useEvent(() => {
      drag.current = undefined;
      unsubscribe.current?.();
      unsubscribe.current = undefined;
   });

   const onMove = useEvent((event: PointerEvent) => {
      const current = drag.current;
      if (event.pointerId !== current?.id) {
         return;
      }

      if (menu !== Menu.records) {
         stopDrag();
         return;
      }

      const button = current.button;
      const bounding = button.getBoundingClientRect();
      const parentBounding = button.parentElement!.getBoundingClientRect();

      if (!parentBounding.width || !parentBounding.height) {
         return;
      }

      const posX = Math.min(parentBounding.right - bounding.width, Math.max(parentBounding.left, event.clientX + current.x));
      const posY = Math.min(parentBounding.bottom - bounding.height, Math.max(parentBounding.top, event.clientY + current.y));
      setRecordsCenter({
         x: Math.max(0, Math.min(1, (posX - parentBounding.left) / parentBounding.width)),
         y: Math.max(0, Math.min(1, (posY - parentBounding.top) / parentBounding.height))
      });
   });

   const onRelease = useEvent((event: PointerEvent) => {
      if (event.pointerId !== drag.current?.id) {
         return;
      }

      if (event.type !== 'pointercancel') {
         onMove(event);
      }

      stopDrag();
   });

   const onRef = useEvent((element: HTMLButtonElement | null) => {
      if (!element) {
         stopDrag();
      }
   });

   return <div className={"absolute w-full h-full" + (menu === Menu.records ? '' : ' hidden')}>
      <button ref={onRef} className="absolute pointer-events-auto" style={{
         top: `${recordsCenter.y * 100}%`,
         left: `${recordsCenter.x * 100}%`,
         touchAction: 'none'
      }}
         draggable={false}
         onPointerDown={event => {
            if (!event.isPrimary || event.button !== 0) { return; }
            event.preventDefault();
            stopDrag();
            const bounding = event.currentTarget.getBoundingClientRect();
            drag.current = { x: bounding.x - event.clientX, y: bounding.y - event.clientY, id: event.pointerId, button: event.currentTarget };
            unsubscribe.current = listenPointerGesture(onMove, onRelease);
         }}>
         <StreetView className="w-8 h-8 transition-all filter-icon opacity-50 hocus:opacity-100 pointer-events-auto cursor-move" />
      </button>
   </div>
});

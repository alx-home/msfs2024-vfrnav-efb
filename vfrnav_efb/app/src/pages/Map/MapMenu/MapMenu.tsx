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

import { listenPointerGesture, MouseContext } from '@alx-home/Events';

import { Dispatch, KeyboardEvent, PointerEvent, SetStateAction, useContext, useMemo, useRef, useState, memo } from 'react';

import { Layer, Layers, OnLayerChange } from './Menus/Layers';
import { Nav } from './Menus/Nav';

import { Records } from './Menus/Records';
import { useEvent } from 'react-use-event-hook';
import { isKey } from '@Utils/KeyEvents';

export enum Menu { layers, nav, records };

export const MapMenu = memo(function MapMenuComponent({ open, setOpen, menu, layers, onLayerChange }: {
  open: boolean,
  setOpen: Dispatch<SetStateAction<boolean>>,
  menu: Menu,
  layers: Layer[],
  onLayerChange: OnLayerChange,
}) {
  const closeWidth = 10;
  const reduceWidth = 35;
  const minWidth = 120;
  const maxWidth = 250;

  const [defaultWidth, setDefaultWidth] = useState(reduceWidth);
  // Width chosen by the user; the effective width follows the open state so it never
  // has to be synchronised in an effect.
  const [userWidth, setUserWidth] = useState(reduceWidth);
  const width = open ? (userWidth || defaultWidth) : 0;
  const reduced = useMemo(() => width === reduceWidth, [width]);

  const handleRef = useRef<HTMLDivElement>(null);
  const widthRef = useRef(reduceWidth);
  const resize = useRef<{ pointerId: number, initialDelta: number } | null>(null);
  const unsubscribe = useRef<(() => void) | null>(null);
  const { cursorChangeHandler } = useContext(MouseContext);

  const stopResize = useEvent(() => {
    const active = resize.current !== undefined;

    unsubscribe.current?.();
    unsubscribe.current = null;
    resize.current = null;

    handleRef.current?.blur();

    if (active) {
      cursorChangeHandler("");
    }
  });

  const updateWidth = useEvent((nextWidth: number) => {
    if (nextWidth < closeWidth) {
      nextWidth = 0;
    } else if (nextWidth <= reduceWidth) {
      nextWidth = reduceWidth;
    } else if (nextWidth < minWidth) {
      nextWidth = minWidth;
    } else if (nextWidth > maxWidth) {
      nextWidth = maxWidth;
    }

    setOpen(nextWidth > 0);
    // Kept in sync immediately so pointer handlers never read a stale width.
    widthRef.current = nextWidth;
    setUserWidth(nextWidth);
  });

  const onPointerMove = useEvent((event: globalThis.PointerEvent) => {
    if (resize.current?.pointerId === event.pointerId) {
      updateWidth(resize.current.initialDelta - event.clientX);
    }
  });

  const onPointerEnd = useEvent((event: globalThis.PointerEvent) => {
    if (resize.current?.pointerId !== event.pointerId) { return; }

    if (event.type !== 'pointercancel') {
      onPointerMove(event);
    }

    if (widthRef.current > 0) {
      setDefaultWidth(widthRef.current);
    }

    stopResize();
  });

  const onHandleRef = useEvent((element: HTMLDivElement | null) => {
    if (!element) {
      stopResize();
    }

    handleRef.current = element;
  });

  const handleKey = useEvent((e: KeyboardEvent<HTMLDivElement>) => {
    if (isKey(e, "ArrowLeft")) {
      updateWidth(width + 10);
    } else if (isKey(e, "ArrowRight")) {
      updateWidth(width - 10);
    }
  });

  const closeMenu = useEvent(() => {
    setOpen(false);
  });

  const onPointerDown = useEvent((event: PointerEvent<HTMLDivElement>) => {
    if (!event.isPrimary || event.button !== 0 || resize.current) {
      return;
    }

    event.preventDefault();

    resize.current = { pointerId: event.pointerId, initialDelta: width + event.clientX };
    cursorChangeHandler("ew-resize");

    unsubscribe.current = listenPointerGesture(onPointerMove, onPointerEnd);
  });

  const className = useMemo(() => {
    let extra = "";
    if (width > reduceWidth) {
      extra = " pt-3";
    } else if (width <= 0) {
      extra = " hidden";
    }
    return `overflow-hidden shrink-0 flex flex-col${extra}`;
  }, [width]);

  const layer = useMemo(() => {
    switch (menu) {
      case Menu.layers:
        return <Layers layers={layers} onLayerChange={onLayerChange} className={className} style={{ width, maxWidth: width }} reduced={reduced} />
      case Menu.nav:
        return <Nav closeMenu={closeMenu} className={className} style={{ width, maxWidth: width }} reduced={reduced} />
      case Menu.records:
        return <Records className={className} style={{ width, maxWidth: width }} reduced={reduced} />
    }
  }, [className, closeMenu, layers, menu, onLayerChange, reduced, width]);

  return <>
    {/* eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex, jsx-a11y/no-static-element-interactions */}
    <div ref={onHandleRef} aria-orientation="vertical" tabIndex={0}
      onPointerDown={onPointerDown}
      onKeyDown={handleKey}
      style={{ touchAction: 'none' }}
      className='relative shrink-0 select-none transition-all w-2 bg-slate-900 hocus:bg-msfs shadow-smd cursor-ew-resize'>
      {/* Keep the expanded hit area behind nearby map controls. */}
      <div className='absolute -z-10 inset-y-0 right-0 w-[44px] pointer-events-auto' />
    </div>

    <div className={`overflow-hidden shrink-0 border-l border-gray-700 pointer-events-auto flex flex-col bg-gray-800 text-center text-white${width > 0 ? '' : ' hidden'}`}>
      {layer}
    </div>
  </>
});
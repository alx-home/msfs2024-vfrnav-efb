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

import { MouseEvent, useMemo, useState, memo } from 'react';
import { useEvent } from 'react-use-event-hook';

import Arrow from '@alx-home/images/arrow.svg?react';
import { Menu } from "./MapMenu/MapMenu";
import { RecordsToolbar } from "./MapMenu/Menus/Records";

export const ToolBar = memo(function ToolBarComponent({ menu }: {
   menu: Menu
}) {
   // Open state is tied to the menu it belongs to: switching menus collapses the
   // panel during render instead of resetting it from an effect.
   const [state, setState] = useState({ menu, open: false });
   const open = state.menu === menu ? state.open : false;
   const content = useMemo(() => {
      switch (menu) {
         case Menu.records:
            return <RecordsToolbar />

         default:
            return undefined;
      }
   }, [menu]);

   const toggle = useEvent((event: MouseEvent<HTMLButtonElement>) => {
      setState(current => ({ menu, open: current.menu === menu ? !current.open : true }))
      event.currentTarget.blur()
   });

   return <div className={"flex flex-col pointer-events-auto transition-all min-h-max overflow-hidden" + (content ? '' : ' hidden')}>
      <button className="flex bg-slate-900 h-4 hocus:bg-msfs shadow-smd select-none transition-all cursor-pointer justify-center text-center"
         onClick={toggle}
      >
         <Arrow width={20} height={15} className={'transition-all m-auto' + (open ? ' -rotate-90' : ' rotate-90')} />
      </button>
      <div className={"flex transition-all shrink border-t border-gray-700 bg-gray-800 overflow-hidden" + (open ? ' max-h-[2000px]' : ' max-h-0')}>
         <div className="flex grow p-4 h-full">{content}</div>
      </div>
   </div>
});
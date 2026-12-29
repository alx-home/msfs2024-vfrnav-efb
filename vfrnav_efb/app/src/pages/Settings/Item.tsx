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

import { PropsWithChildren, useContext, useRef } from "react";
import { useEvent } from "react-use-event-hook";

import undoImg from '@alx-home/images/undo.svg';
import { SyncBadges } from "./SyncBadges";
import { BAR_HEIGHTS, SettingTitle, TitleStack } from "./Title";
import { useTranslation } from "@shared/i18n/I18nContext";

export const Item = ({ children, name, category, className, onReset, sync, disabled, sticky }: PropsWithChildren<{
   name: string,
   category?: string,
   className?: string,
   onReset?: () => void,
   /** @brief Settings the two sync toggles control: one path for a row, every path its rows
    * declare for a section.
    *
    * Mandatory on purpose: a row without sync toggles would silently hide the option, so every
    * row must state which setting it edits. An empty list is only for a row that edits none
    * (a data action such as a cleanup, the panel geometry), never a forgotten one. */
   sync: readonly string[],
   /** @brief Dim the whole row and make it inert, its toggles and undo included.
    *
    * Handled here so every row behaves the same: a disabled row shows the values it holds,
    * but none of its controls can be operated. */
   disabled?: boolean,
   /** @brief Whether this row is the title of a section, gathering other rows.
    *
    * A section gets the larger spacing and the higher level, so it pins above the rows it
    * gathers instead of sliding under them. */
   sticky?: boolean
}>) => {
   const { t } = useTranslation();
   const requestReset = useEvent(() => onReset?.());
   const inert = disabled ?? false;
   const rowRef = useRef<HTMLDivElement | null>(null);
   // What the levels above already cover, and what this row adds for the rows it contains: a
   // row nested in a section therefore pins below the section title, not on top of it.
   const stack = useContext(TitleStack);
   const childrenStack = stack + (sticky ? BAR_HEIGHTS.section : 0);

   return <div ref={rowRef} className={`group flex flex-col py-1 pl-6 pr-4 hover:bg-menu ${sticky ? 'mt-4 ' : ''
      }${inert ? 'opacity-30 pointer-events-none' : ''}`}>
      <SettingTitle level={sticky ? 'section' : 'item'} name={name} category={category}
         containerRef={rowRef}>
         {/* A row that cannot be reset offers nothing to reset, so it carries neither the undo
             arrow nor the sync toggles: the section above it drives its setting. */}
         <div className="flex flex-row h-8 shrink-0 grow-0 items-center">
            {onReset
               ? <>
                  {sync.length ? <SyncBadges paths={sync} /> : <></>}
                  <div className="flex w-8 shrink-0 grow-0 items-center justify-center">
                     <button className="flex items-center justify-center p-1 bg-transparent" tabIndex={-1}
                        onClick={requestReset} >
                        <img className="block w-6 h-6 shrink-0 invert hover:filter-msfs cursor-pointer"
                           src={undoImg} alt={t('settings.item.undo')} />
                     </button>
                  </div>
               </>
               : <></>}
         </div>
      </SettingTitle>
      <TitleStack.Provider value={childrenStack}>
         <div className={"flex flex-col my-auto [&>*:not(:first-child,.no-margin)]:mt-1 mt-1 pt-0.5 pl-0 text-sm text-slate-500 mb-1 pb-0.5 "
            + (className ?? '')
         }>
            {children}
         </div>
      </TitleStack.Provider>
   </div>;
}

/*
 * SPDX-License-Identifier: (GNU General Public License v3.0 only)
 * Copyright © 2026 Alexandre GARCIN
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

import { createContext, PropsWithChildren, RefObject, useContext, useRef } from "react";
import { useEvent } from "react-use-event-hook";
import { useSearchTarget } from "./Search";
import { scrollToSection } from "./scrollToSection";

/**
 * @brief Where a title sits, which decides how it pins when the list scrolls.
 *
 * A group pins at the very top, the title of a section right under it, and the title of a row
 * under both, so each one covers what scrolls beneath it and never hides the one above.
 */
export type TitleLevel = 'group' | 'section' | 'item';

/**
 * @brief How much of the top of the list the pinned titles of the levels above take.
 *
 * Provided by every title to the rows it contains, so a row nested in a section pins below the
 * section title instead of on top of it: two titles resting at the same offset would hide one
 * another, and a row scrolled there would be covered by the section it belongs to.
 */
export const TitleStack = createContext(0);

/** @brief Height a pinned bar takes, in pixels, for the level it belongs to. */
export const BAR_HEIGHTS = { group: 48, section: 32, item: 32 } as const;

/**
 * @brief How each level looks.
 *
 * The heights are fixed — `h-12` for a group, `h-8` for the levels below — so the rows can
 * stack on them without measuring anything at run time.
 */
const LEVELS = {
   group: 'h-12 p-2 pl-6 text-2xl border-1 border-white/80 text-slate-400'
      + ' hover:bg-white hover:text-slate-700',
   section: 'min-h-8 -mt-1 -ml-6 -mr-4 pl-6 pr-4 pt-1 text-base group-hover:bg-menu',
   item: 'min-h-8 -mt-1 -ml-6 -mr-4 pl-6 pr-4 pt-1 text-base group-hover:bg-menu',
} as const satisfies Record<TitleLevel, string>;

/**
 * @brief Distance from the top of the list a title rests at, for its level and its stack.
 *
 * The level below always gets a lower `z`, so a title scrolling past slides under the one above
 * instead of mixing with it.
 */
const restingAt = (level: TitleLevel, stack: number) => {
   if (level === 'group') {
      return 'top-0 z-40';
   }

   if (level === 'section') {
      return 'top-12 z-30';
   }

   return (stack >= BAR_HEIGHTS.section) ? 'top-20 z-20' : 'top-12 z-20';
};

/**
 * @brief The title of a group, of a section or of a row, with the actions of a row.
 *
 * Every title of the settings page is rendered here, so all of them behave the same: pinned
 * with the page background and a shadow, hiding what scrolls under them, and scrolling back the
 * content they title when clicked. Clicking a row title is harmless — the row is already
 * entirely in view — while the same gesture brings a section or a group back to the top.
 *
 * @param props Level of the title, its label, the actions of the row, and the element the
 * title belongs to, which is brought back when the title is clicked.
 */
export const SettingTitle = ({ level, name, category, sticky = true, containerRef, children }: PropsWithChildren<{
   level: TitleLevel,
   name: string,
   category?: string,
   sticky?: boolean,
   containerRef: RefObject<HTMLElement | null>
}>) => {
   const barRef = useRef<HTMLDivElement | null>(null);
   // The levels above this one, so a row nested in a section pins below its title.
   const stack = useContext(TitleStack);

   // Every title is reachable from the search field of the header, whatever its level. The
   // registration rides on the ref of the bar, so it costs no effect and no extra render.
   const register = useSearchTarget({ barRef, containerRef });

   /**
    * @brief Scroll the content this title belongs to back under it.
    *
    * The offset is the distance the title sticks to, so what is brought back lands exactly
    * where the title rests, never under the one above.
    */
   const jumpToTop = useEvent(() => scrollToSection(containerRef.current, barRef.current));

   return <div ref={register}
      className={`flex flex-row items-start [&>*:not(:first-child)]:ml-[22px] ${LEVELS[level]} ${sticky
         ? ` sticky ${restingAt(level, stack)} bg-[var(--background)]`
         + ` shadow-[0_10px_10px_-10px_rgba(0,0,0,0.95)] `
         : ' relative '}`}>
      {/* A real button rather than a click handler on the bar: the actions next to it stay
          buttons of their own, and the title answers to the keyboard for free. */}
      <button type="button" tabIndex={-1} onClick={sticky ? jumpToTop : undefined}
         className={'flex flex-col grow basis-0 min-w-0 text-left ' + (sticky ? 'cursor-pointer' : '')}>
         <div className="flex flex-wrap">
            {(category ? <div className="flex text-slate-500">{category}:&nbsp;</div> : <></>)}
            {name}
         </div>
      </button>
      {children}
   </div>;
};

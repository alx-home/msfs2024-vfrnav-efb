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

/**
 * @brief Nearest ancestor that really scrolls the page vertically.
 *
 * The settings list scrolls on its own element, not on the document, and the rows are wrapped
 * in boxes that do not scroll at all: the first one able to scroll is the one to move.
 *
 * @param element Element to start from.
 *
 * @returns The scrolling ancestor, undefined when the page does not scroll.
 */
const scrollContainerOf = (element: HTMLElement | null) => {
   let container = element?.parentElement ?? null;

   while (container
      && !((/auto|scroll/).test(getComputedStyle(container).overflowY)
         && (container.scrollHeight > container.clientHeight))) {
      container = container.parentElement;
   }

   return container ?? undefined;
};

/**
 * @brief Distance between the top of the list and the top of a row of it, in pixels.
 *
 * @param container List the row is in.
 * @param section Row to locate.
 *
 * @returns The offset the list has to take for the row to sit at its very top.
 */
const offsetOf = (container: HTMLElement, section: HTMLElement) => section.getBoundingClientRect().top
   - container.getBoundingClientRect().top + container.scrollTop;

/**
 * @brief Scroll the list so a section starts right under the bar it is titled with.
 *
 * A section partly scrolled out of view has its pinned bar resting somewhere in the middle of
 * the page: scrolling it back under the bar it belongs to (the closest pinned ancestor, or the
 * top of the list for a group) makes that whole section reachable at once.
 *
 * @param section Row or group to bring back, its bar being inside it.
 * @param bar Pinned bar of that row, giving the offset it rests at.
 */
export const scrollToSection = (section: HTMLElement | null, bar: HTMLElement | null) => {
   const container = scrollContainerOf(section);

   if (!section || !container) {
      return;
   }

   // The bar rests under the pinned bar above it, at the distance it sticks to.
   const inset = bar ? (Number.parseFloat(getComputedStyle(bar).top) || 0) : 0;

   if (__MSFS_EMBEDED__) {
      // Only what every engine has: `scrollTo` given an options object, and the rectangles of
      // the elements, are not read the same way by the engine the simulator runs, which sends
      // the list back to its top instead of the row asked for. `scrollIntoView` aligns the row
      // on the top of the list by itself, the inset then moving it back under its bar.
      section.scrollIntoView(true);
      container.scrollTop -= inset;
      return;
   }

   container.scrollTo({ top: offsetOf(container, section) - inset, behavior: 'smooth' });
};

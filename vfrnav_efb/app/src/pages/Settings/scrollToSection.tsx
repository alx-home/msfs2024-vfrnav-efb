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
 * @brief Distance between the top of the list and the bar of a row, when that bar is pinned.
 *
 * Only a sticky bar overlaps the list: on a static bar `getComputedStyle(bar).top` reports the
 * bar's static position instead of a pinning offset. The simulator engine drops the `sticky`
 * declaration entirely, so its bars are static and report their position as `top`; subtracting
 * that from the row offset would scroll to the top of the list. The position is therefore read
 * to tell the two cases apart.
 *
 * @param bar Title bar of a row, if any.
 *
 * @returns The distance the bar sticks at, zero when it does not pin.
 */
const stickyInsetOf = (bar: HTMLElement | null) => {
   if (!bar) {
      return 0;
   }

   const position = getComputedStyle(bar).position;

   return (position === 'sticky' || position === '-webkit-sticky')
      ? Number.parseFloat(getComputedStyle(bar).top) || 0
      : 0;
};

/**
 * @brief Scroll the list so a section starts right under the bar it is titled with.
 *
 * A section partly scrolled out of view has its pinned bar resting somewhere in the middle of
 * the page: scrolling it back under the bar it belongs to (the closest pinned ancestor, or the
 * top of the list for a group) makes that whole section reachable at once.
 *
 * @param section Row or group to bring back, its bar being inside it.
 * @param bar Title bar of that row, giving the offset it rests at when pinned.
 */
export const scrollToSection = (section: HTMLElement | null, bar: HTMLElement | null) => {
   const container = scrollContainerOf(section);

   if (!section || !container) {
      return;
   }

   const top = offsetOf(container, section) - stickyInsetOf(bar);

   if (__MSFS_EMBEDED__) {
      // The simulator's engine ignores `scrollTo` given an options object (the list goes back to
      // its top), and its `scrollIntoView` behaves unreliably on this page. Writing `scrollTop`
      // directly is the one scroll primitive it honours, as the custom scrollbar already relies on.
      container.scrollTop = top;
      return;
   }

   container.scrollTo({ top, behavior: 'smooth' });
};

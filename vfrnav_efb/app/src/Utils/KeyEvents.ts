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
 * @brief Legacy `keyCode` values of the keys the app reacts to.
 *
 * The simulator's Coherent GT engine is an old WebKit/Blink build: its keyboard events carry
 * `keyCode` but no `key`, while React falls back to `translateToKey[keyCode]` for modern key
 * names like "Enter" or "ArrowDown". Handlers comparing `event.key` directly see undefined
 * for every key inside the EFB, so they go through the helpers below instead.
 */
const LEGACY_KEY_CODES: Record<string, number> = {
   Enter: 13,
   Tab: 9,
   Escape: 27,
   ArrowLeft: 37,
   ArrowUp: 38,
   ArrowRight: 39,
   ArrowDown: 40
};

/** @brief Keyboard properties available on modern engines and legacy Coherent events. */
export type KeyLikeEvent = Pick<KeyboardEvent, "key"> & {
   readonly keyCode?: number;
   readonly which?: number;
};

/**
 * @brief Tell whether a keyboard event is a given key, legacy events included.
 *
 * @param event Keyboard event to inspect.
 * @param key Logical key name, such as "Enter" or "ArrowDown".
 *
 * @returns Whether the event represents that key.
 */
export const isKey = (event: KeyLikeEvent, key: string): boolean => {
   if (event.key === key) {
      return true;
   }

   if (event.key) {
      return false;
   }

   const code = event.keyCode || event.which;

   return code !== undefined && code === LEGACY_KEY_CODES[key];
};

/**
 * @brief Tell whether a keyboard event is Enter.
 *
 * @param event Keyboard event to inspect.
 *
 * @returns Whether the event is Enter.
 */
export const isEnterKey = (event: KeyLikeEvent): boolean => isKey(event, "Enter");

/**
 * @brief Tell whether a keyboard event is Escape.
 *
 * @param event Keyboard event to inspect.
 *
 * @returns Whether the event is Escape.
 */
export const isEscapeKey = (event: KeyLikeEvent): boolean => isKey(event, "Escape");

/**
 * @brief Tell whether a keyboard event is Arrow Up or Arrow Down.
 *
 * @param event Keyboard event to inspect.
 *
 * @returns Whether the event is one of the vertical arrows.
 */
export const isVerticalArrowKey = (event: KeyLikeEvent): boolean =>
   isKey(event, "ArrowUp") || isKey(event, "ArrowDown");

/**
 * @brief Tell whether a keyboard event is Arrow Left or Arrow Right.
 *
 * @param event Keyboard event to inspect.
 *
 * @returns Whether the event is one of the horizontal arrows.
 */
export const isHorizontalArrowKey = (event: KeyLikeEvent): boolean =>
   isKey(event, "ArrowLeft") || isKey(event, "ArrowRight");

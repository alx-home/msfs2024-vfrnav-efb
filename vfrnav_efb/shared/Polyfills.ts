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
 * @brief Language features the simulator is missing.
 *
 * The EFB is compiled to ES2017 and runs on the simulator's own JavaScript engine, which is
 * older than the browser's: it lacks the later additions (`Array.flat`/`flatMap`,
 * `String.replaceAll`, `Object.hasOwn`, the ES2022 array methods) and the recent host functions
 * (`structuredClone`). A browser happily runs the code that breaks inside the simulator, so the
 * features are added here instead of being avoided: every entry point imports this module first,
 * and the code shared by the two then uses them as if the engine supported them.
 */

type AnyRecord = Record<string, unknown>;

/** @brief The global object, whatever the engine calls it. */
const getGlobalScope = () => {
   if (typeof globalThis !== 'undefined') {
      return globalThis;
   }
   if (typeof self !== 'undefined') {
      return self;
   }
   return window;
};
const globalScope = getGlobalScope() as unknown as AnyRecord;

/**
 * @brief Add a member an engine does not have yet.
 *
 * An engine that already provides it is left untouched, so importing this module twice, or on a
 * current browser, changes nothing. The member is not enumerable, like the native ones.
 *
 * @param target Object to complete.
 * @param name Member to add.
 * @param value Implementation.
 */
const defineMember = (target: AnyRecord, name: string, value: unknown) => {
   if (name in target) {
      return;
   }

   Object.defineProperty(target, name, {
      value,
      writable: true,
      enumerable: false,
      configurable: true
   });
};

/** @brief The integer a relative index stands for, clamped to a length. */
const relativeIndex = (length: number, index: number) => {
   const integer = Number.isFinite(index) ? Math.trunc(index) : 0;

   return (integer < 0) ? Math.max(length + integer, 0) : Math.min(integer, length);
};

/**
 * @brief `Object.hasOwn`, added by ES2022.
 *
 * @param target Object to look into.
 * @param key Member to look for.
 *
 * @returns Whether the object owns the member, inherited ones excluded.
 */
const hasOwn = (target: object, key: PropertyKey): boolean =>
   Object.getOwnPropertyDescriptor(target, key) !== undefined;

/**
 * @brief `structuredClone`, added to the browsers and never to the simulator engine.
 *
 * The settings are plain data — objects, arrays and scalars — so a recursive copy is enough,
 * and it keeps the `undefined` values a JSON round trip would drop.
 *
 * @param value Value to copy.
 *
 * @returns A copy sharing no object with the original.
 */
const clone = <T,>(value: T): T => {
   if ((value === null) || (typeof value !== 'object')) {
      return value;
   }

   if (Array.isArray(value)) {
      return value.map(item => clone(item)) as unknown as T;
   }

   const result: AnyRecord = {};
   for (const key of Object.keys(value)) {
      result[key] = clone((value as AnyRecord)[key]);
   }

   return result as T;
};

// `globalThis` itself was added by ES2020, and code written for the browser reaches for it
// (the vendored polyfills included): a missing member cannot even be referenced, so it is
// defined before anything else.
if ('globalThis' in globalScope === false) {
   defineMember(globalScope, 'globalThis', globalScope);
}

defineMember(Object as unknown as AnyRecord, 'hasOwn', hasOwn);

if ('structuredClone' in globalScope === false) {
   defineMember(globalScope, 'structuredClone', clone);
}

/**
 * @brief `Array.prototype.at` and `String.prototype.at`, added by ES2022.
 *
 * @returns The member at the given index, counted from the end when negative.
 */
const at = function at(this: { length: number } & AnyRecord, index: number) {
   const length = this.length;
   const actual = (Number.isFinite(index) ? Math.trunc(index) : 0);

   return this[(actual < 0) ? length + actual : actual];
};

defineMember(Array.prototype as unknown as AnyRecord, 'at', at);
defineMember(String.prototype as unknown as AnyRecord, 'at', at);

/**
 * @brief `Array.prototype.toSpliced`, added by ES2022: `splice` without mutating.
 *
 * @param start Index the removal and the insertions start at.
 * @param deleteCount Number of members to drop, all the remaining ones when omitted.
 * @param items Members to insert.
 *
 * @returns A new array, the original being left untouched.
 */
const toSpliced = function toSpliced(
   this: unknown[], start: number, deleteCount?: number, ...items: unknown[]
) {
   const length = this.length;
   const from = relativeIndex(length, start);
   let removed = length - from;
   if (arguments.length >= 2) {
      const count = Number.isFinite(deleteCount ?? 0) ? Math.trunc(deleteCount!) : 0;
      removed = Math.max(Math.min(count, length - from), 0);
   }

   return [...this.slice(0, from), ...items, ...this.slice(from + removed)];
};

/**
 * @brief `Array.prototype.toSorted`, added by ES2022: `sort` without mutating.
 *
 * @param compareFn Order to sort with, the native one when omitted.
 *
 * @returns A new sorted array.
 */
const toSorted = function toSorted(
   this: unknown[], compareFn?: (_left: unknown, _right: unknown) => number
) {
   return this.slice().sort(compareFn);
};

/**
 * @brief `Array.prototype.toReversed`, added by ES2022: `reverse` without mutating.
 *
 * @returns A new array holding the members in the opposite order.
 */
const toReversed = function toReversed(this: unknown[]) {
   return this.slice().reverse();
};

/**
 * @brief `Array.prototype.findLast`, added by ES2022.
 *
 * @param predicate Test a member has to pass.
 * @param thisArg Value `predicate` is called with.
 *
 * @returns The last member passing the test, undefined when none does.
 */
const findLast = function findLast(
   this: unknown[],
   predicate: (_value: unknown, _index: number, _array: unknown[]) => unknown,
   thisArg?: unknown
) {
   for (let index = this.length - 1; index >= 0; --index) {
      if (predicate.call(thisArg, this[index], index, this)) {
         return this[index];
      }
   }

   return undefined;
};

/**
 * @brief `Array.prototype.findLastIndex`, added by ES2022.
 *
 * @param predicate Test a member has to pass.
 * @param thisArg Value `predicate` is called with.
 *
 * @returns The index of the last member passing the test, -1 when none does.
 */
const findLastIndex = function findLastIndex(
   this: unknown[],
   predicate: (_value: unknown, _index: number, _array: unknown[]) => unknown,
   thisArg?: unknown
) {
   for (let index = this.length - 1; index >= 0; --index) {
      if (predicate.call(thisArg, this[index], index, this)) {
         return index;
      }
   }

   return -1;
};

/**
 * @brief The depth `flat` has to flatten to, defaulting to one level.
 *
 * @param depth Depth given to `flat`, `undefined` when omitted.
 *
 * @returns A depth `flat` can count down from, `Infinity` meaning all levels.
 */
const flattenDepth = (depth: number | undefined) => {
   if (depth === undefined) {
      return 1;
   }

   if (depth === Infinity) {
      return Infinity;
   }

   if (Number.isFinite(depth) === false) {
      return 0;
   }

   return Math.max(Math.trunc(depth), 0);
};

/**
 * @brief Recursive half of `flat`, shared with `flatMap`.
 *
 * @param array Array to flatten.
 * @param depth Number of levels left to flatten.
 *
 * @returns A new array, the original being left untouched.
 */
const flatten = (array: readonly unknown[], depth: number): unknown[] => {
   const result: unknown[] = [];

   for (const item of array) {
      if (Array.isArray(item) && (depth > 0)) {
         result.push(...flatten(item, depth - 1));
      } else {
         result.push(item);
      }
   }

   return result;
};

/**
 * @brief `Array.prototype.flat`, added by ES2019.
 *
 * The simulator engine predates it, and a down-level compilation leaves the call in place.
 *
 * @param depth Number of levels to flatten, one when omitted.
 *
 * @returns A new array holding the members, the original being left untouched.
 */
const flat = function flat(this: readonly unknown[], depth?: number) {
   return flatten(this, flattenDepth(depth));
};

/**
 * @brief `Array.prototype.flatMap`, added by ES2019.
 *
 * @param callback Builds the members to insert in place of a member.
 * @param thisArg Value `callback` is called with.
 *
 * @returns The mapped members, flattened one level.
 */
const flatMap = function flatMap(
   this: readonly unknown[],
   callback: (_value: unknown, _index: number, _array: readonly unknown[]) => unknown,
   thisArg?: unknown
) {
   const mapped: unknown[] = [];

   for (let index = 0; index < this.length; ++index) {
      if (index in this) {
         mapped.push(callback.call(thisArg, this[index], index, this));
      }
   }

   return flatten(mapped, 1);
};

defineMember(Array.prototype as unknown as AnyRecord, 'toSpliced', toSpliced);
defineMember(Array.prototype as unknown as AnyRecord, 'toSorted', toSorted);
defineMember(Array.prototype as unknown as AnyRecord, 'toReversed', toReversed);
defineMember(Array.prototype as unknown as AnyRecord, 'findLast', findLast);
defineMember(Array.prototype as unknown as AnyRecord, 'findLastIndex', findLastIndex);
defineMember(Array.prototype as unknown as AnyRecord, 'flat', flat);
defineMember(Array.prototype as unknown as AnyRecord, 'flatMap', flatMap);

/** Syntax a regular expression reads as an instruction rather than as a character. */
const REGEXP_SPECIALS = String.raw`\^$.*+?()[]{}|`;

/**
 * @brief Escape the regular expression syntax a literal string holds.
 *
 * @param pattern Text to search for, taken literally.
 *
 * @returns The same text, usable as a regular expression body.
 */
const escapeRegExp = (pattern: string) => {
   let escaped = '';

   for (const character of pattern) {
      if (REGEXP_SPECIALS.includes(character)) {
         escaped += `\\${character}`;
      } else {
         escaped += character;
      }
   }

   return escaped;
};

/**
 * @brief `String.prototype.replaceAll`, added by ES2021.
 *
 * The work is done with `replace`, which is the function being completed, and its replacement is
 * passed through untouched: the `$` patterns it recognises (`$&`, `` $` ``, `$'`, `$1`) then keep
 * the meaning they have natively.
 *
 * @param pattern Text or global regular expression to replace.
 * @param replacement Text inserted in its place, or the result of a replacer function.
 *
 * @returns A new string, the original being left untouched.
 *
 * @throws {TypeError} When `pattern` is a regular expression without the `global` flag.
 */
const replaceAll = function replaceAll(
   this: string,
   pattern: string | RegExp,
   replacement: string
) {
   if (typeof pattern === 'string') {
      const globalPattern = new RegExp(escapeRegExp(pattern), 'g');

      return this.replace(globalPattern, replacement);
   }

   if (!pattern.global) {
      throw new TypeError('replaceAll: the regular expression must have the global flag');
   }

   return this.replace(pattern, replacement);
};

defineMember(String.prototype as unknown as AnyRecord, 'replaceAll', replaceAll);

/**
 * @brief Marker making this module a module.
 *
 * The file has no import of its own — its whole purpose is to run — but a declaration file
 * without any top-level import is not a module, and `import()` of it fails to type-check. The
 * bundler drops this constant with the rest of the module's exports.
 */
export const polyfillsInstalled = true;

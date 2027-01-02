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

import { Input } from "@alx-home/Utils";
import { useTranslation } from "@shared/i18n/I18nContext";
import { KeyboardEvent, RefObject, useId, useRef, useState } from "react";
import { useEvent } from "react-use-event-hook";
import { isEnterKey, isEscapeKey, isKey } from "@Utils/KeyEvents";
import { scrollToSection } from "./scrollToSection";

/** @brief A title of the settings page, as the search box knows it. */
interface SearchTarget {
   id: string,
   /** @brief Pinned bar of the title, which also carries its label. */
   bar: HTMLElement,
   /** @brief Element the title belongs to, resolved when a result is taken. */
   container: () => HTMLElement | null
}

/** @brief A title matching what is typed, with the label it is listed under. */
interface SearchResult {
   target: SearchTarget,
   label: string
}

/**
 * @brief Titles currently mounted, the search box querying them without knowing the page.
 *
 * A plain registry rather than a context or a store: the titles write into it from their own
 * ref, and the search box reads it when a key is typed. Nothing subscribes, so mounting a row
 * never re-renders the box, and typing only renders the results it shows.
 */
const targets = new Map<string, SearchTarget>();

/**
 * @brief Register the title of a group, a section or a row in the settings search.
 *
 * The registration happens in a ref callback, not in an effect: it runs when the element is
 * attached or detached, needs no dependency list, and never schedules a render.
 *
 * @param props Ref of the title bar to fill, and the element the title belongs to.
 *
 * @returns The ref to attach to the title bar.
 */
export const useSearchTarget = ({ barRef, containerRef }: {
   barRef: RefObject<HTMLElement | null>,
   containerRef: RefObject<HTMLElement | null>
}) => {
   const id = useId();

   return useEvent((bar: HTMLElement | null) => {
      barRef.current = bar;

      if (bar) {
         targets.set(id, { id, bar, container: () => containerRef.current });
      } else {
         targets.delete(id);
      }
   });
};

/** @brief Text compared without case or accents, so "aerodromes" finds "Aérodromes". */
const normalize = (text: string) =>
   text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** @brief Label of a title, read from the bar itself so it follows the current language. */
const labelOf = (target: SearchTarget) =>
   (target.bar.textContent ?? '').replace(/\s+/g, ' ').trim();

/** @brief How many results are listed at once, the rest being reachable by typing more. */
const MAX_RESULTS = 12;

/**
 * @brief Titles matching what is typed.
 *
 * Every word typed must appear in the label, in any order, so "calques ifr" finds
 * "Calques: IFR" like "ifr calques" does. The registry is read here rather than watched, which
 * is why a row mounting never re-renders the field.
 *
 * @param query Text of the field.
 *
 * @returns The matching titles, sorted by label.
 */
const findTargets = (query: string): SearchResult[] => {
   const words = normalize(query).split(/\s+/).filter(Boolean);

   if (!words.length) {
      return [];
   }

   const found: SearchResult[] = [];

   for (const target of targets.values()) {
      const label = labelOf(target);

      if (words.every(word => normalize(label).includes(word))) {
         found.push({ target, label });
      }
   }

   return found
      .toSorted((left, right) => left.label.localeCompare(right.label))
      .slice(0, MAX_RESULTS);
};

/**
 * @brief Field of the settings header, listing the titles matching what is typed.
 *
 * Every row, section and group title is registered, so typing a few letters reaches any of
 * them: selecting one scrolls it under its pinned title and flashes it, which is the whole
 * point of the field in a page this long.
 */
export const SettingSearch = ({ className }: { className?: string }) => {
   const { t } = useTranslation();
   const [query, setQuery] = useState('');
   const [results, setResults] = useState<SearchResult[]>([]);
   const [active, setActive] = useState(0);
   const inputRef = useRef<HTMLInputElement | null>(null);

   // The widget is uncontrolled, its text is cleared by hand once a result is taken.
   const onQueryChange = useEvent((value: string) => {
      setQuery(value);
      setResults(findTargets(value));
      setActive(0);
   });

   const pick = useEvent(({ target }: SearchResult) => {
      const container = target.container();

      if (container) {
         scrollToSection(container, target.bar);

         // A short flash, so the eye finds the row among its neighbours.
         container.animate?.(
            [{ backgroundColor: 'rgba(0, 180, 255, 0.25)' }, { backgroundColor: 'transparent' }],
            { duration: 1400, easing: 'ease-out' }
         );
      }

      setQuery('');
      setResults([]);
      setActive(0);

      if (inputRef.current) {
         inputRef.current.value = '';
      }
   });

   const onKeyDown = useEvent((event: KeyboardEvent<HTMLInputElement>) => {
      if (isKey(event, 'ArrowDown')) {
         event.preventDefault();
         setActive(index => Math.min(index + 1, results.length - 1));
      } else if (isKey(event, 'ArrowUp')) {
         event.preventDefault();
         setActive(index => Math.max(index - 1, 0));
      } else if (isEnterKey(event)) {
         event.preventDefault();

         if (results[active]) {
            pick(results[active]);
         }
      } else if (isEscapeKey(event)) {
         setQuery('');
         setResults([]);
         setActive(0);
      }
   });

   return <div className={'relative flex flex-row items-center min-w-0 ' + (className ?? '')}>
      <Input active={true} ref={inputRef} inputClass="text-sm"
         placeholder={t('settings.search.placeholder')}
         onChange={onQueryChange} onKeyDown={onKeyDown} className="w-full" />
      {query.trim()
         ? <div className="absolute top-full left-0 right-0 z-50 mt-1 max-h-80 overflow-y-auto
               rounded-sm border border-gray-700 bg-menu shadow-lg">
            {results.length
               ? results.map((result, index) =>
                  <ResultRow key={result.target.id} result={result} active={index === active}
                     onHover={setActive} onPick={pick} index={index} />
               )
               : <div className="px-2 py-1 text-sm text-slate-500">
                  {t('settings.search.noResults')}
               </div>}
         </div>
         : <></>}
   </div>;
};

/** @brief One listed title, under the label it carries in the page. */
const ResultRow = ({ result, active, index, onHover, onPick }: {
   result: SearchResult,
   active: boolean,
   index: number,
   onHover: (_index: number) => void,
   onPick: (_result: SearchResult) => void
}) => {
   const hover = useEvent(() => onHover(index));
   const pick = useEvent(() => onPick(result));

   return <button type="button" onMouseEnter={hover} onClick={pick}
      className={'flex flex-row items-baseline w-full gap-2 px-2 py-1 text-left text-sm '
         + (active ? 'bg-active-item text-white' : 'hover:bg-item-hocus')}>
      <span className="grow min-w-0 truncate">{result.label}</span>
   </button>;
};

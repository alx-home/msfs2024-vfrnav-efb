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

import type { ReactNode } from "react";

type ShortcutMatch = { readonly 0: string; readonly index: number };

const WORD_CHARACTER = /\w/u;

function isWordCharacter(character: string | undefined) {
  return character !== undefined && WORD_CHARACTER.test(character);
}

function scanModifierEnd(value: string, start: number) {
  const continuationPattern = /\s*\+\s*(?:Ctrl|Control|Alt|Shift|Maj|Strg|Umschalt|Mayús|Maiusc|[A-Z0-9])/uy;
  let cursor = start;
  let acceptedEnd = -1;

  for (; ;) {
    if (!isWordCharacter(value[cursor])) {
      acceptedEnd = cursor;
    }
    continuationPattern.lastIndex = cursor;
    const continuation = continuationPattern.exec(value);
    if (!continuation) {
      return acceptedEnd;
    }
    cursor += continuation[0].length;
  }
}

function modifierShortcuts(value: string): ShortcutMatch[] {
  const startPattern = /\b(?:Ctrl|Control|Alt|Shift|Maj|Strg|Umschalt|Mayús|Maiusc)/gu;
  const matches: ShortcutMatch[] = [];
  let searchIndex = 0;

  let searchDone = false;
  while (!searchDone && searchIndex < value.length) {
    startPattern.lastIndex = searchIndex;
    const startMatch = startPattern.exec(value);

    if (!startMatch) {
      searchDone = true;
    } else {
      const end = scanModifierEnd(value, startMatch.index + startMatch[0].length);
      if (end === -1) {
        searchIndex = startMatch.index + startMatch[0].length;
      } else {
        matches.push({ 0: value.slice(startMatch.index, end), index: startMatch.index });
        searchIndex = end;
      }
    }
  }

  return matches;
}

function findShortcuts(value: string) {
  const symbolPattern = /\+\s*\/\s*[-\u2212]/gu;
  const symbolMatches = [...value.matchAll(symbolPattern)].map(match => ({ 0: match[0], index: match.index ?? 0 }));
  return [...modifierShortcuts(value), ...symbolMatches].sort((left, right) => left.index - right.index);
}

function Keycap({ children }: { readonly children: string }) {
  return <kbd className="rounded-md border border-line border-b-2 bg-raised px-2.5 py-1 font-sans text-sm font-semibold text-ink">{children}</kbd>;
}

export default function KeyboardShortcut({ shortcut }: { readonly shortcut: string }) {
  return (
    <span className="inline-flex max-w-full flex-wrap items-center gap-2 align-baseline">
      {shortcut.split("+").map((key, index) => <span key={`${index}-${key}`} className="inline-flex items-center gap-2">
        {index > 0 && <span>+</span>}
        <Keycap>{key.trim()}</Keycap>
      </span>)}
    </span>
  );
}

export function KeyboardText({ children }: { readonly children: string }) {
  const parts: ReactNode[] = [];
  let cursor = 0;
  for (const match of findShortcuts(children)) {
    parts.push(children.slice(cursor, match.index), <span key={match.index} className="mx-1">
      {match[0].startsWith("+")
        ? <span className="inline-flex max-w-full items-center gap-2 align-baseline"><Keycap>+</Keycap>/<Keycap>{match[0].slice(-1)}</Keycap></span>
        : <KeyboardShortcut shortcut={match[0]} />}
    </span>);
    cursor = match.index + match[0].length;
  }
  parts.push(children.slice(cursor));
  return <>{parts}</>;
}

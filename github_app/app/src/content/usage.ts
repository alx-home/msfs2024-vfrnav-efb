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

import { screenshotWalkthrough } from "./screenshots";
import { translations } from "./translations";
import type { Language } from "./types";

const SCREENSHOT_GROUPS: readonly string[] = [
  "0-2",
  "3-7",
  "11-15",
  "8-10,16-17",
  "18-20",
  "21"
] as const;

function parseScreenshotGroups(spec: string): readonly number[] {
  const result: number[] = [];
  for (const part of spec.split(",")) {
    const [startText, endText] = part.split("-");
    const start = Number(startText);
    const endTextValue = endText ?? startText;
    const end = Number(endTextValue);
    for (let value = start; value <= end; value += 1) {
      result.push(value);
    }
  }
  return result;
}

export function getUsageGroups(language: Language) {
  const topics = translations[language].using[2];
  const descriptions = screenshotWalkthrough[language].items;
  const expectedCount = SCREENSHOT_GROUPS.reduce((total, spec) => total + parseScreenshotGroups(spec).length, 0);

  if (topics.length !== SCREENSHOT_GROUPS.length || descriptions.length !== expectedCount) {
    throw new Error("Screenshot walkthrough content does not match the topic groups.");
  }

  return topics.map(([heading, description], index) => {
    const spec = SCREENSHOT_GROUPS[index];
    if (!spec) { throw new Error(`Missing screenshot group for topic ${index + 1}.`); }
    const indices = parseScreenshotGroups(spec);
    const items = indices.map(itemIndex => {
      const item = descriptions[itemIndex];
      if (!item) { throw new Error(`Missing screenshot description ${itemIndex + 1}.`); }
      return item;
    });
    return { heading, description, items };
  });
}

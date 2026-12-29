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

import type { Language } from "./content";
import { releaseChanges } from "./content/releases/index";
import { releaseManifest, type ReleaseComponent } from "./content/releases/manifest";

type CategoryKind = "improvements" | "fixes";
export type ReleaseNote = {
  version: string;
  date: string;
  groups: { component: ReleaseComponent; categories: { kind: CategoryKind; items: string[] }[] }[];
};

/**
 * @brief Releases the website shows, in the order of the manifest.
 *
 * A release marked `draft` is prepared ahead of time and kept here until it is published: it is
 * left out of the page, the version selector and the search until its flag is removed.
 */
export const publishedReleases = releaseManifest.filter(release => !release.draft);

export function getReleaseNotes(language: Language): ReleaseNote[] {
  const changes = releaseChanges[language];
  return publishedReleases.map((release) => ({
    version: release.version,
    date: release.date,
    groups: release.groups.map((group) => ({
      component: group.component,
      categories: (["improvements", "fixes"] as const).flatMap((kind) => {
        const ids = group[kind];
        return ids?.length ? [{ kind, items: ids.map((id) => changes[id]) }] : [];
      })
    }))
  }));
}

export const releaseTopics = publishedReleases.map((release) => ({ id: `release-${release.version}`, label: release.version }));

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

const TITLE_MATCH_WEIGHT = 5;
const SNIPPET_LENGTH = 180;

import { translations, detailedGuide, donationText, type Language } from "./content";
import { donationDetails } from "./content/support";
import { efbModes } from "./content/efbModes";
import { installerGuide } from "./content/installer";
import { getUsageGroups } from "./content/usage";
import { workflowTitles } from "./content/workflow";
import { antivirusText } from "./content/antivirus";
import { efbEditing } from "./content/efbEditing";
import { detailTopicIds, tabLabels, usageTopicIds } from "./navigation";
import { getReleaseNotes, releaseTopics } from "./releaseNotes";

type SearchDocument = { id: string; title: string; section: string; body: string };

export function createSearchDocuments(language: Language): SearchDocument[] {
  const text = translations[language];
  const labels = tabLabels[language];
  const modes = efbModes[language];
  const installer = installerGuide[language];
  const donations = donationText[language];
  const donationNotes = donationDetails[language];

  return [
    { id: "overview", title: text.hero[1], section: labels.overview,
      body: [...text.hero, ...text.route, ...text.workflow, ...workflowTitles[language], ...text.steps,
        ...text.features.slice(0, 2)].join(" ") },
    { id: "install", title: text.install[0], section: labels.install,
      body: [...text.install.slice(1), installer.title, ...installer.features.flat(), installer.connection].join(" ") },
    ...getUsageGroups(language).map((group, index) => ({
      id: usageTopicIds[index], title: group.heading, section: labels.using,
      body: [group.description, ...group.items].join(" ")
    })),
    { id: "efb-modes", title: modes.title, section: labels.using,
      body: [modes.summary, ...modes.twoD, ...modes.panelSteps.flat(), ...modes.threeD, modes.careerWarning, modes.compatibilityWarning, modes.setup, modes.controls,
        efbEditing[language].title, ...efbEditing[language].steps.flat(), efbEditing[language].tip].join(" ") },
    { id: "controls", title: text.controls[0], section: labels.using,
      body: [text.controls[1], ...text.controls[2]].join(" ") },
    { id: "details", title: detailedGuide[language].title, section: labels.details,
      body: detailedGuide[language].intro },
    ...detailedGuide[language].items.map(([title, body], index) => ({
      id: detailTopicIds[index], title, body, section: labels.details
    })),
    { id: "notes", title: text.notes[0], body: text.notes[1], section: labels.notes },
    ...text.notes[2].map(([title, body]) => ({ title, body, id: "notes", section: labels.notes })),
    ...getReleaseNotes(language).map((release, index) => ({
      id: releaseTopics[index].id, title: release.version, section: labels.releases,
      body: [release.date, ...release.groups.flatMap(group => group.categories.flatMap(category => category.items))].join(" ")
    })),
    { id: "antivirus", title: antivirusText[language].title, section: labels.antivirus,
      body: [antivirusText[language].subtitle, antivirusText[language].packing, antivirusText[language].installed, antivirusText[language].hash].join(" ") },
    { id: "support", title: text.support[0], section: labels.support,
      body: [text.support[1], ...text.support[2], donations[0], donations[1], ...donations[2],
        ...donationNotes.badges, ...donationNotes.notes].join(" ") }
  ];
}

function normalize(value: string) {
  return value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}

export function searchHelp(documents: readonly SearchDocument[], query: string) {
  const normalizedQuery = normalize(query.trim());
  if (!normalizedQuery) { return []; }
  const terms = normalizedQuery.split(/\s+/);

  return documents.flatMap(document => {
    const title = normalize(document.title);
    const body = normalize(document.body);
    const searchable = `${title} ${normalize(document.section)} ${body}`;
    if (!terms.every(term => searchable.includes(term))) { return []; }

    const score = terms.filter(term => title.includes(term)).length * TITLE_MATCH_WEIGHT
      + (title.includes(normalizedQuery) ? 10 : 0);
    const match = terms.map(term => body.indexOf(term)).find(index => index >= 0) ?? 0;
    const start = Math.max(0, match - 60);
    const end = Math.min(document.body.length, start + SNIPPET_LENGTH);
    const snippet = `${start ? "..." : ""}${document.body.slice(start, end).trim()}${end < document.body.length ? "..." : ""}`;
    return [{ ...document, score, snippet }];
  }).sort((a, b) => b.score - a.score);
}

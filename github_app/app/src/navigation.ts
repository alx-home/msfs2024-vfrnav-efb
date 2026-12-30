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

import type { LocaleMap } from "./content/types";

export const tabIds = ["overview", "install", "using", "details", "notes", "releases", "antivirus", "support"] as const;
export type TabId = typeof tabIds[number];

export function isPlainLeftClick(event: { button: number; ctrlKey: boolean; metaKey: boolean; shiftKey: boolean; altKey: boolean }) {
  if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey) { return false; }
  return !event.altKey;
}

export function scrollToSection(section: HTMLElement, behavior: ScrollBehavior = "auto") {
  const navigation = document.getElementById("site-navigation");
  if (!navigation) { throw new Error("The site navigation was not found."); }
  window.scrollTo({
    top: Math.max(0, section.getBoundingClientRect().top + window.scrollY - navigation.getBoundingClientRect().height - 16),
    behavior
  });
}

export const tabLabels = {
  en: { overview: "Overview", install: "Install", using: "Usage", details: "Details", notes: "Limits", releases: "Releases", antivirus: "Antivirus", support: "Support" },
  fr: { overview: "Aperçu", install: "Installer", using: "Utiliser", details: "Détails", notes: "Limites", releases: "Releases", antivirus: "Antivirus", support: "Soutien" },
  de: { overview: "Übersicht", install: "Installation", using: "Nutzung", details: "Details", notes: "Grenzen", releases: "Releases", antivirus: "Virenschutz", support: "Support" },
  es: { overview: "Resumen", install: "Instalar", using: "Uso", details: "Detalles", notes: "Límites", releases: "Releases", antivirus: "Antivirus", support: "Apoyo" },
  it: { overview: "Panoramica", install: "Installa", using: "Uso", details: "Dettagli", notes: "Limiti", releases: "Releases", antivirus: "Antivirus", support: "Supporto" },
  ja: { overview: "概要", install: "導入", using: "使い方", details: "詳細", notes: "制限", releases: "Releases", antivirus: "ウイルス対策", support: "支援" },
  nl: { overview: "Overzicht", install: "Installeren", using: "Gebruik", details: "Details", notes: "Beperkingen", releases: "Releases", antivirus: "Antivirus", support: "Steun" },
  pl: { overview: "Przegląd", install: "Instalacja", using: "Obsługa", details: "Szczegóły", notes: "Ograniczenia", releases: "Releases", antivirus: "Antywirus", support: "Wsparcie" },
  pt: { overview: "Início", install: "Instalar", using: "Uso", details: "Detalhes", notes: "Limites", releases: "Releases", antivirus: "Antivírus", support: "Apoiar" },
  "pt-BR": { overview: "Início", install: "Instalar", using: "Uso", details: "Detalhes", notes: "Limites", releases: "Releases", antivirus: "Antivírus", support: "Apoiar" },
  ru: { overview: "Обзор", install: "Установка", using: "Работа", details: "Подробно", notes: "Ограничения", releases: "Releases", antivirus: "Антивирус", support: "Поддержка" },
  sv: { overview: "Översikt", install: "Installera", using: "Användning", details: "Detaljer", notes: "Gränser", releases: "Releases", antivirus: "Antivirus", support: "Stöd" },
  tr: { overview: "Genel bakış", install: "Kurulum", using: "Kullanım", details: "Ayrıntılar", notes: "Sınırlamalar", releases: "Releases", antivirus: "Antivirüs", support: "Destek" },
  "zh-CN": { overview: "概览", install: "安装", using: "使用", details: "详情", notes: "限制", releases: "Releases", antivirus: "病毒检测", support: "支持" }
} satisfies LocaleMap<Record<TabId, string>>;

export const usageTopicIds = [
  "settings-guide", "map-guide", "charts-guide", "navlog-guide", "weather-guide", "review-guide"
] as const;

const [, mapGuideTopicId, chartsGuideTopicId, navlogGuideTopicId, weatherGuideTopicId, reviewGuideTopicId] = usageTopicIds;

export const featureGuideIds = [
  mapGuideTopicId, chartsGuideTopicId, navlogGuideTopicId,
  reviewGuideTopicId, weatherGuideTopicId, "efb-modes"
] as const;

export const detailTopicIds = [
  "detail-settings", "detail-layers", "detail-routes", "detail-navlog",
  "detail-charts", "detail-airports", "detail-recording", "detail-server"
] as const;

const HASH_PREFIX_TABS: ReadonlyArray<readonly [string, TabId]> = [
  ["release-", "releases"],
  ["antivirus-", "antivirus"]
];

const HASH_TOPIC_TABS: Readonly<Record<string, TabId>> = {
  workflow: "overview",
  features: "overview",
  screenshots: "using",
  controls: "using",
  "efb-modes": "using"
};

export function getTabFromHash(locationHash = window.location.hash): TabId {
  const hash = locationHash.slice(1);
  for (const [prefix, tab] of HASH_PREFIX_TABS) {
    if (hash.startsWith(prefix)) { return tab; }
  }
  if (hash in HASH_TOPIC_TABS) { return HASH_TOPIC_TABS[hash]; }
  if ((usageTopicIds as readonly string[]).includes(hash)) { return "using"; }
  if ((detailTopicIds as readonly string[]).includes(hash)) { return "details"; }
  return tabIds.find(tab => tab === hash) ?? "overview";
}

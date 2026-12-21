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

import { useEvent } from "react-use-event-hook";
import { useTranslation } from "@shared/i18n/I18nContext";
import { ALL_SYNC_PATHS } from "@shared/SyncedSettings";
import { useSettings } from "@Settings/SettingsStore";
import { withSyncChoice, syncChoice, SyncKind } from "@Settings/SyncChoices";

import GlobalImg from "@efb-images/sync-global.svg?react";
import LocalImg from "@efb-images/sync-local.svg?react";

/**
 * @brief The icon of a toggle, bright when the setting travels that way, dimmed otherwise.
 *
 * The colour swap follows the icon itself, not the row it sits in: hovering anywhere in the
 * row must not repaint the whole badge set.
 *
 * @param props Way it travels, its state, the action and the label describing both.
 */
const BadgeButton = ({ kind, enabled, label, onToggle }: {
   kind: SyncKind, enabled: boolean, label: string, onToggle: () => void
}) => {
   const { t } = useTranslation();
   const Image = (kind === 'global') ? GlobalImg : LocalImg;

   return <div className="flex items-center justify-center w-7 h-8 shrink-0 grow-0">
      <button className="group/badge flex items-center justify-center p-0.5 bg-transparent" tabIndex={-1}
         onClick={onToggle} aria-label={label}
         title={`${label}: ${enabled ? t('settings.sync.on') : t('settings.sync.off')}`}>
         <Image className={`block w-6 h-6 shrink-0 cursor-pointer `
            + `[--sync-accent:var(--highlight-color)] [--sync-device:#fff] `
            + `group-hover/badge:[--sync-accent:#fff] group-hover/badge:[--sync-device:var(--highlight-color)] `
            + `transition transition-std ${enabled ? 'opacity-100' : 'opacity-25'}`} />
      </button>
   </div>;
};

/**
 * @brief One toggle of a row.
 *
 * A row grouping others (a section) shows the state they all agree on, and switching it on or
 * off drives every setting it groups, so a whole section never has to be toggled row by row.
 *
 * @param props Settings it controls and the way they travel.
 */
const SyncBadge = ({ paths, kind }: { paths: readonly string[], kind: SyncKind }) => {
   const { t } = useTranslation();
   // A row is on only when every path it edits is on.
   const enabled = useSettings(settings => paths.every(path => syncChoice(settings, path)[kind]));
   const setSharedSettings = useSettings(settings => settings.setSharedSettings);
   const toggle = useEvent(() => {
      setSharedSettings(settings => paths.reduce(
         (current, path) => withSyncChoice(current, path, kind, !enabled), settings
      ));
   });

   const label = (kind === 'global') ? t('settings.sync.between') : t('settings.sync.same');

   return <BadgeButton kind={kind} enabled={enabled} label={label} onToggle={toggle} />;
};

/**
 * @brief The two toggles of a row, shown next to its reset arrow.
 *
 * @param props Paths they control: the setting a row edits, the leaves of a colour picker,
 * or every path the rows of a section declare.
 */
export const SyncBadges = ({ paths }: { paths: readonly string[] }) => (
   <div className="flex flex-row items-center shrink-0 grow-0">
      <SyncBadge paths={paths} kind="global" />
      <SyncBadge paths={paths} kind="local" />
   </div>
);

/** @brief A master toggle: lit only when every row is on, and switching it drives them all.
 *
 * It writes one choice per path, keeping the other way untouched for each row: the icons of
 * the whole page therefore follow the master ones, and nothing keeps an opinion that would
 * contradict them.
 *
 * @param props Way it travels.
 */
const GlobalSyncBadge = ({ kind }: { kind: SyncKind }) => {
   const { t } = useTranslation();
   const enabled = useSettings(settings =>
      ALL_SYNC_PATHS.every(path => syncChoice(settings, path)[kind]));
   const setSharedSettings = useSettings(settings => settings.setSharedSettings);
   const toggle = useEvent(() => {
      setSharedSettings(settings => ALL_SYNC_PATHS.reduce(
         (current, path) => withSyncChoice(current, path, kind, !enabled), settings
      ));
   });

   const label = (kind === 'global') ? t('settings.sync.allBetween') : t('settings.sync.allSame');

   return <BadgeButton kind={kind} enabled={enabled} label={label} onToggle={toggle} />;
};

/** @brief The two master toggles of the settings page, shown in its title. */
export const GlobalSyncBadges = () => (
   <div className="flex flex-row items-center shrink-0 grow-0">
      <GlobalSyncBadge kind="global" />
      <GlobalSyncBadge kind="local" />
   </div>
);

/*
 * SPDX-License-Identifier: (GNU General Public License v3.0 only)
 * Copyright © 2024 Alexandre GARCIN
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
import { createI18nContext } from '@common/I18nHelper';

import en from './langs/en.json';
import fr from './langs/fr.json';
import de from './langs/de.json';
import it from './langs/it.json';
import es from './langs/es.json';
import ja from './langs/ja.json';
import nl from './langs/nl.json';
import pl from './langs/pl.json';
import pt from './langs/pt.json';
import ptBR from './langs/pt-BR.json';
import ru from './langs/ru.json';
import sv from './langs/sv.json';
import tr from './langs/tr.json';
import zhCN from './langs/zh-CN.json';

import type { NestedKeyOf } from '@common/I18nHelper';

const translations = { de, en, es, fr, it, ja, nl, pl, pt, ru, sv, tr, 'pt-BR': ptBR, 'zh-CN': zhCN } as const;
export type Language = keyof typeof translations;

export const LANGUAGES: ReadonlyArray<{ id: Language; label: string }> = [
   { id: 'de', label: 'Deutsch' },
   { id: 'en', label: 'English' },
   { id: 'es', label: 'Español' },
   { id: 'fr', label: 'Français' },
   { id: 'it', label: 'Italiano' },
   { id: 'nl', label: 'Nederlands' },
   { id: 'pl', label: 'Polski' },
   { id: 'pt', label: 'Português' },
   { id: 'pt-BR', label: 'Português (Brasil)' },
   { id: 'ru', label: 'Русский' },
   { id: 'sv', label: 'Svenska' },
   { id: 'tr', label: 'Türkçe' },
   { id: 'ja', label: '日本語' },
   { id: 'zh-CN', label: '简体中文' },
];

export type TranslationKey = NestedKeyOf<typeof en>;

const { I18nProvider, useTranslation } = createI18nContext<Language, TranslationKey>({
   translations,
   fallback: 'en',
   labels: LANGUAGES,
   getLang: async () => await window.getLang() as unknown as Language | null,
   setLang: lang => window.setLang(lang),
   watchLang: () => window.watchLang()
});

export { I18nProvider, useTranslation };

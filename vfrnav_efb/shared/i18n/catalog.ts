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

import de from './langs/de.json';
import en from './langs/en.json';
import es from './langs/es.json';
import fr from './langs/fr.json';
import it from './langs/it.json';
import ja from './langs/ja.json';
import nl from './langs/nl.json';
import pl from './langs/pl.json';
import pt from './langs/pt.json';
import ptBR from './langs/pt-BR.json';
import ru from './langs/ru.json';
import sv from './langs/sv.json';
import tr from './langs/tr.json';
import zhCN from './langs/zh-CN.json';

export const languageCatalogs = Object.freeze({
   de,
   en,
   es,
   fr,
   it,
   ja,
   nl,
   pl,
   pt,
   ru,
   sv,
   tr,
   'pt-BR': ptBR,
   'zh-CN': zhCN,
});

export type Language = keyof typeof languageCatalogs;

const languageOrder: readonly Language[] = [
   'de', 'en', 'es', 'fr', 'it', 'nl', 'pl', 'pt', 'pt-BR', 'ru', 'sv', 'tr', 'ja', 'zh-CN'
];

const languageLabels: Readonly<Record<Language, string>> = {
   de: 'Deutsch',
   en: 'English',
   es: 'Español',
   fr: 'Français',
   it: 'Italiano',
   nl: 'Nederlands',
   pl: 'Polski',
   pt: 'Português',
   'pt-BR': 'Português (Brasil)',
   ru: 'Русский',
   sv: 'Svenska',
   tr: 'Türkçe',
   ja: '日本語',
   'zh-CN': '简体中文',
};

export const LANGUAGES: ReadonlyArray<{ id: Language, label: string }> =
   languageOrder.map(id => ({ id, label: languageLabels[id] }));

type NestedKeyOf<T> = T extends object
   ? { [K in keyof T & string]: T[K] extends object ? `${K}.${NestedKeyOf<T[K]>}` : K }[keyof T & string]
   : never;

export type TranslationKey = NestedKeyOf<typeof en>;

const isLanguage = (value: string): value is Language => Object.hasOwn(languageCatalogs, value);

export const detectSystemLanguage = (): Language => {
   const rawLanguage = navigator.language || navigator.languages?.[0] || 'en';
   if (isLanguage(rawLanguage)) {
      return rawLanguage;
   }

   const shortLanguage = rawLanguage.split('-')[0].toLowerCase();
   if (shortLanguage === 'zh') {
      return 'zh-CN';
   }

   return isLanguage(shortLanguage) ? shortLanguage : 'en';
};

const resolvePath = (dictionary: unknown, parts: string[]): unknown => {
   let current = dictionary;
   for (const part of parts) {
      current = (current as Record<string, unknown> | undefined)?.[part];
   }
   return current;
};

export const lookupTranslation = (
   lang: Language,
   key: TranslationKey,
   vars?: Record<string, string | number>
): string => {
   const parts = String(key).split('.');
   const found = resolvePath(languageCatalogs[lang], parts) ?? resolvePath(languageCatalogs.en, parts);
   let text = typeof found === 'string' ? found : String(key);

   if (vars) {
      for (const [name, value] of Object.entries(vars)) {
         text = text.replace(new RegExp(String.raw`\{\{\s*${name}\s*\}\}`, 'g'), String(value));
      }
   }

   return text;
};

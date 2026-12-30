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
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

export type NestedKeyOf<T> = T extends object
   ? { [K in keyof T & string]: T[K] extends object ? `${K}.${NestedKeyOf<T[K]>}` : K }[keyof T & string]
   : never;

export type I18nContextValue<Language extends string, Key extends string> = {
   lang: Language;
   setLang: (_lang: Language) => void;
   t: (_key: Key, _vars?: Record<string, string | number>) => string;
};

export const createI18nContext = <Language extends string, Key extends string>({
   fallback,
   translations,
   labels,
   getLang,
   setLang: setLangBridge,
   watchLang,
   watchNotification,
   applyDetectedOnMissing
}: {
   fallback: Language;
   translations: Record<Language, unknown>;
   labels?: ReadonlyArray<{ id: Language; label: string }>;
   getLang: () => Promise<Language | null>;
   setLang: (_lang: Language) => void;
   watchLang?: () => Promise<string>;
   watchNotification?: (_onNotification: (_language: string) => void) => () => void;
   applyDetectedOnMissing?: boolean;
}) => {
   const I18nContext = createContext<I18nContextValue<Language, Key> | null>(null);

   const detectSystemLanguage = (): Language => {
      const rawLang = navigator.language || navigator.languages?.[0] || fallback;
      if (rawLang in translations) {
         return rawLang as Language;
      }

      const shortLang = rawLang.split('-')[0].toLowerCase();
      if (shortLang === 'zh') {
         return 'zh-CN' as Language;
      }

      return shortLang in translations ? (shortLang as Language) : fallback;
   };

   const lookup = (language: Language, key: Key, vars?: Record<string, string | number>): string => {
      const parts = String(key).split('.');
      const currentDict: unknown = translations[language];
      const fallbackDict: unknown = translations[fallback];

      const rawValue =
         parts.reduce<unknown>((obj, part) => (obj as Record<string, unknown>)?.[part], currentDict) ??
         parts.reduce<unknown>((obj, part) => (obj as Record<string, unknown>)?.[part], fallbackDict);

      const text = typeof rawValue === 'string' ? rawValue : String(key);

      if (!vars) {
         return text;
      }

      return Object.entries(vars).reduce(
         (acc, [k, v]) => acc.replace(new RegExp(String.raw`\{\{\s*${k}\s*\}\}`, 'g'), String(v)),
         text
      );
   };

   const I18nProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
      const [langState, setLangState] = useState<Language>(detectSystemLanguage);

      const setLang = useCallback((newLang: Language) => {
         setLangState(newLang);
         setLangBridge(newLang);
      }, []);

      const t = useCallback((key: Key, vars?: Record<string, string | number>): string =>
         lookup(langState, key, vars), [langState]);

      const provider = useMemo(() => ({ lang: langState, setLang, t }), [langState, setLang, t]);

      useEffect(() => {
         const fetchLang = async () => {
            const saved = await getLang();

            if (saved && (saved in translations)) {
               setLangState(saved);
            } else if (applyDetectedOnMissing) {
               setLang(detectSystemLanguage());
            }
         };

         fetchLang().catch(() => undefined);

         if (watchLang) {
            const callback = (language: string) => {
               setLangState(language as Language);
               watchLang().then(callback).catch(() => undefined);
            };

            watchLang().then(callback).catch(() => undefined);
         }

         if (watchNotification) {
            return watchNotification(language => setLangState(language as Language));
         }

         return undefined;
      }, []);

      return <I18nContext.Provider value={provider}>{children}</I18nContext.Provider>;
   };

   const useTranslation = () => {
      const context = useContext(I18nContext);
      if (!context) {
         throw new Error('useTranslation must be used within I18nProvider');
      }

      return context;
   };

   return { I18nProvider, useTranslation, detectSystemLanguage, lookup, LANGUAGES: labels };
}

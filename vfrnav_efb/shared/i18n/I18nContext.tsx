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

import React, { createContext, useContext, useMemo, useState, useCallback, useEffect } from 'react';
import { useEvent } from 'react-use-event-hook';
import { detectSystemLanguage, languageCatalogs, lookupTranslation } from './catalog';
import type { Language, TranslationKey } from './catalog';

export { LANGUAGES, type Language, type TranslationKey } from './catalog';

interface I18nContextType {
   lang: Language;
   setLang: (_lang: Language) => void;
   t: (_key: TranslationKey, _vars?: Record<string, string | number>) => string;
   system: Language;
}

const I18nContext = createContext<I18nContextType | null>(null);

let currentLang: Language = detectSystemLanguage();

/**
 * Module level translation, for strings produced outside of a React component (errors, handlers...).
 * Components must use the `useTranslation` hook so that they re-render on language change.
 */
export const translate = (key: TranslationKey, vars?: Record<string, string | number>): string =>
   lookupTranslation(currentLang, key, vars);

export const I18nProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
   const [langState, setLangState] = useState<Language>(detectSystemLanguage);

   const setLang = useEvent((newLang: Language) => {
      setLangState(newLang);
      currentLang = newLang;

      void window.setLang(newLang, Date.now()).catch(() => undefined);
   });

   const t = useCallback((key: TranslationKey, vars?: Record<string, string | number>): string =>
      lookupTranslation(langState, key, vars), [langState]);

   const provider = useMemo(() => ({ setLang, t, lang: langState, system: detectSystemLanguage() }), [langState, setLang, t]);

   useEffect(() => {
      const refreshLang = async () => {
         const saved = await window.getLang() as Language | null;
         if (saved && saved in languageCatalogs) {
            setLangState(saved);
         }
      };

      refreshLang().catch(() => undefined);

      const watchLang = async () => {
         const lang = await window.watchLang();

         setLangState(lang as Language);
         watchLang().catch(() => undefined);
      };

      watchLang().catch(() => undefined);

      // The server only pushes language changes. After a (re)connection, re-sync so a
      // client that missed changes while disconnected doesn't keep its stale value.
      const onServerConnected = () => {
         refreshLang().catch(() => undefined);
      };
      window.addEventListener('serverConnected', onServerConnected);

      return () => {
         window.removeEventListener('serverConnected', onServerConnected);
      };
   }, []);

   return <I18nContext.Provider value={provider}>{children}</I18nContext.Provider>;
};

export const useTranslation = () => {
   const ctx = useContext(I18nContext);
   if (!ctx) {
      throw new Error('useTranslation must be used within I18nProvider');
   }

   return ctx;
};

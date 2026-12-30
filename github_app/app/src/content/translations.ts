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
import type { LocaleMap, Translation } from './types';
import en from "./translations/en";
import fr from "./translations/fr";
import de from "./translations/de";
import es from "./translations/es";
import it from "./translations/it";
import ja from "./translations/ja";
import nl from "./translations/nl";
import pl from "./translations/pl";
import pt from "./translations/pt";
import ptBR from "./translations/pt-BR";
import ru from "./translations/ru";
import sv from "./translations/sv";
import tr from "./translations/tr";
import zhCN from "./translations/zh-CN";

export const translations: LocaleMap<Translation> = {
  en,
  fr,
  de,
  es,
  it,
  ja,
  nl,
  pl,
  pt,
  ru,
  sv,
  tr,
  "pt-BR": ptBR,
  "zh-CN": zhCN
};

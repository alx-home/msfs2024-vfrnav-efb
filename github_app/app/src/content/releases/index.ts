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

import type { LocaleMap } from "../types";
import type { ChangeTranslations } from "./types";
import en from "./en";
import fr from "./fr";
import de from "./de";
import es from "./es";
import it from "./it";
import ja from "./ja";
import nl from "./nl";
import pl from "./pl";
import pt from "./pt";
import ptBR from "./pt-BR";
import ru from "./ru";
import sv from "./sv";
import tr from "./tr";
import zhCN from "./zh-CN";

export const releaseChanges = {
  en, fr, de, es, it, ja, nl, pl, pt, "pt-BR": ptBR, ru, sv, tr, "zh-CN": zhCN
} satisfies LocaleMap<ChangeTranslations>;

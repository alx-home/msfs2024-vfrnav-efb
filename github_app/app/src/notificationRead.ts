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

const FNV_PRIME = 16_777_619;

import { notificationText } from "./content/notifications";
import { resourceUrls } from "./content/support";

const cookieName = "vfrnav-read-news";
const SURVEY_RESOURCE_INDEX = 5;

export function notificationHash(content: string): string {
  let hash = 2166136261;
  for (let index = 0; index < content.length; index++) {
    hash = Math.imul(hash ^ content.codePointAt(index)!, FNV_PRIME);
  }
  return `news-${(hash >>> 0).toString(16).padStart(8, "0")}`;
}

export const notificationIds = {
  survey: notificationHash(JSON.stringify([resourceUrls[SURVEY_RESOURCE_INDEX], ...Object.values(notificationText).map(text => text.survey)])),
  version: notificationHash(JSON.stringify(["#release-1.5.0", ...Object.values(notificationText).map(text => text.version)]))
};

export function readNotificationIds(cookies: string): string[] {
  const value = cookies.split(";").map(cookie => cookie.trim())
    .find(cookie => cookie.startsWith(`${cookieName}=`))?.slice(cookieName.length + 1);
  return value ? value.split(",").filter(id => /^[a-z0-9.-]+$/.test(id)) : [];
}

export function notificationCookie(ids: readonly string[], pathname: string, secure: boolean): string {
  const path = pathname.slice(0, pathname.lastIndexOf("/") + 1) || "/";
  return `${cookieName}=${ids.join(",")}; Path=${path}; Max-Age=31536000; SameSite=Lax${secure ? "; Secure" : ""}`;
}

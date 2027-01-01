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

const DEV_SERVER_PORT = 3999;

import { build, createServer, searchForWorkspaceRoot, UserConfig } from "vite";

import { AppConfig, lint } from '@alx-home/build';
import { readAppVersion } from '../../common/ts/version';

import path from "node:path";
import { fileURLToPath } from "node:url";

const currentFile = fileURLToPath(import.meta.url);
const currentDir = path.dirname(currentFile);
const appVersion = readAppVersion();

let watch = false;
for (const val of process.argv) {
   if (val === "--watch") {
      watch = true;
   }
}

const Config = AppConfig({
   define: {
      __VERSION__: JSON.stringify(appVersion),
   },
   output_dir: "../../build/installer/ts/app/dist",
}) as UserConfig;

if (watch) {
   await createServer({
      ...Config,
      server: {
         port: 3999,
         strictPort: true,
         host: 'localhost',
         fs: {
            allow: [
               searchForWorkspaceRoot(currentDir),
               path.resolve(currentDir, "../../submodules/ts-utils/src/fonts")
            ]
         }
      }
   } as UserConfig).then(server => server.listen(DEV_SERVER_PORT));
} else {
   await lint("app");
   await build(Config);
}
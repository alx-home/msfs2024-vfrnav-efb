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

import { UserConfig, build, createServer, searchForWorkspaceRoot } from "vite";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { AppConfig, lint } from '@alx-home/build';

const currentFile = fileURLToPath(import.meta.url);
const currentDir = path.dirname(currentFile);

// Watch-mode ports must match server/Window/template/Window.inl and server/Main/Main.cpp.
const DEV_SERVER_PORTS = {
   app: 4010,
   taskbar: 4011,
   taskbar_tooltip: 4012,
};

let watch = false;
for (const val of process.argv) {
   if (val === "--watch") {
      watch = true;
   }
}

const GetConfig = (name: string) => ({
   ...AppConfig({
      output_dir: `../../../build/server/ts/${name}/dist`
   }),
   root: name,
}) as UserConfig;

const buildProject = async (name: string, port: number) => {
   // console.log(JSON.stringify(GetConfig(name), undefined, 3))

   if (watch) {
      await createServer({
         ...GetConfig(name),
         server: {
            port,
            strictPort: true,
            host: 'localhost',
            fs: {
               allow: [
                  searchForWorkspaceRoot(currentDir),
                  path.resolve(currentDir, "../../submodules/ts-utils/src/fonts")
               ]
            }
         }
      }).then(server => server.listen(port));
   } else {
      await build(GetConfig(name));
   }
}

for (const val of process.argv) {
   if (val === "taskbar") {

      console.log("Building taskbar...") // NOSONAR: diagnostic logging is intentional

      await lint("taskbar");
      await buildProject("taskbar", DEV_SERVER_PORTS.taskbar)

   } else if (val === "taskbar-tooltip") {

      console.log("Building taskbar_tooltip...") // NOSONAR: diagnostic logging is intentional

      await lint("taskbar_tooltip");
      await buildProject("taskbar_tooltip", DEV_SERVER_PORTS.taskbar_tooltip)

   } else if (val === "app") {

      console.log("Building app...") // NOSONAR: diagnostic logging is intentional

      await lint("app");
      await buildProject("app", DEV_SERVER_PORTS.app)

   }
}

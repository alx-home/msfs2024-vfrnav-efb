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

const DEV_SERVER_PORT = 4013;

import { UserConfig, build, createServer, searchForWorkspaceRoot } from "vite";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { lint, LibConfig, VitePlugin } from '@alx-home/build';
import { readAppVersion } from '../../common/ts/version';

import { transform, transformSync } from "esbuild";

import externalGlobals from 'rollup-plugin-external-globals';
import { copyFile, mkdir } from 'node:fs';

import Jpackage from "./package.json" with { type: "json" }; import { config } from "dotenv";

const peerDependencies = Jpackage.peerDependencies;

const currentFile = fileURLToPath(import.meta.url);
const currentDir = path.dirname(currentFile);

let dev = false;
for (const val of process.argv) {
  if (val === "--dev") {
    dev = true;
  }
}


if (dev) {
  config({
    path: "../.env.development"
  });
} else {
  config({
    path: "../.env.production"
  });
}

const msfsEmbedded = true;
const {
  __SIA_AUTH__,
  __SIA_ADDR__,
  __SIA_AZBA_ADDR__,
  __SIA_AZBA_DATE_ADDR__
} = process.env;

let watch = false;
for (const val of process.argv) {
  if (val === "--watch") {
    watch = true;
  }
}

const outputDir = "../../build/vfrnav_efb/dist/"

const appVersion = readAppVersion();

const validateGeneratedBundle = (key: string, code: string): void => {
  try {
    transformSync(code, { target: 'es2017', logLevel: 'silent' });
  } catch (error) {
    throw new Error(`Generated bundle ${key} is not valid JavaScript: ${error}`);
  }
};

const transformPromise = async (key: string, chunk: { code: string }): Promise<void> => {
  // Use the same minifier/target as the official MSFS EFB template app.
  const { code } = await transform(chunk.code, {
    minify: !dev,
    target: 'es2017',
    legalComments: 'none',
  });
  chunk.code = `(()=>{${code}})()`;
  validateGeneratedBundle(key, chunk.code);
};

const minifyBundles = (): VitePlugin => {
  return {
    name: "minifyBundles",
    async generateBundle(_options, bundle): Promise<void> {
      const pending: Promise<void>[] = [];

      for (const key in bundle) {
        if (Object.hasOwn(bundle, key)) {
          const chunk = bundle[key];
          if (chunk.type === 'chunk' && key.endsWith('.js')) {
            pending.push(transformPromise(key, chunk));
          }
        }
      }

      await Promise.all(pending);
    },
  }
}

const copyFiles = () => {
  return {
    name: "copyFiles",
    closeBundle: () => {
      mkdir(path.resolve(currentDir, '../../build/vfrnav_efb/dist/assets/'), { recursive: true }, err => {
        if (err) { throw err; }
      });
      copyFile(path.resolve(currentDir, '../../images/app-icon.svg'), path.resolve(currentDir, '../../build/vfrnav_efb/dist/assets/app-icon.svg'), err => {
        if (err) { throw err; }
      });
    }
  }
}

const GetConfig = (): UserConfig => ({
  ...(LibConfig)({
    name: "EFB",
    with_react: false,
    entries: {
      entry: "./src/main.tsx",
      fileName: () => "VfrNav.js",
      formats: ["es"],
    },
    rollupOptions: {
      output: {},
      external: Object.keys(peerDependencies),
    },
    empty_out: false,
    define: {
      BASE_URL: JSON.stringify(`coui://html_ui/efb_ui/efb_apps/msfs2024-vfrnav`),
      __VERSION__: JSON.stringify(appVersion),
      __MSFS_EMBEDED__: msfsEmbedded,
      __SIA_AUTH__: JSON.stringify(__SIA_AUTH__),
      __SIA_ADDR__: JSON.stringify(__SIA_ADDR__),
      __SIA_AZBA_ADDR__: JSON.stringify(__SIA_AZBA_ADDR__),
      __SIA_AZBA_DATE_ADDR__: JSON.stringify(__SIA_AZBA_DATE_ADDR__),
    },
    plugins:
      [
        externalGlobals({
          "@microsoft/msfs-sdk": "msfssdk",
          "@workingtitlesim/garminsdk": "garminsdk"
        }),
        minifyBundles(),
        copyFiles(),
      ] as VitePlugin[]
    ,
    output_dir: outputDir,
    target: 'es2017',
    with_tailwindcss: false
  }),
  root: ".",
} as UserConfig);

const buildProject = async () => {
  if (watch) {
    await createServer({
      ...GetConfig(),
      server: {
        port: 4013,
        strictPort: true,
        host: 'localhost',
        fs: {
          allow: [
            searchForWorkspaceRoot(currentDir),
            path.resolve(currentDir, "../../build/_deps/ts_utils-build/dist/fonts")
          ]
        }
      }
    }).then(server => server.listen(DEV_SERVER_PORT));
  } else {
    await build(GetConfig());
  }
}

console.log("Building EFB...");

await lint(".")
await buildProject()
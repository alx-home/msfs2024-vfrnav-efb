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

import { lint, AppConfig, VitePlugin } from '@alx-home/build';
import { readAppVersion } from '../../common/ts/version';
import { config } from "dotenv";

import legacy from '@vitejs/plugin-legacy';

/** Port the development server listens on. */
const DEV_SERVER_PORT = 4013;
/** Minimum Chrome version the legacy chunks are transpiled for. */
const LEGACY_CHROME_TARGET = "49";

/** Current module file, replacing the CommonJS globals a bundler does not provide. */
const currentFile = fileURLToPath(import.meta.url);
/** Directory of the current module. */
const currentDirectory = path.dirname(currentFile);

const dev = process.argv.includes("--dev");
const watch = process.argv.includes("--watch");
const msfsEmbedded = process.argv.includes("--embedded");
const appVersion = readAppVersion();

config({
  path: dev ? "../.env.development" : "../.env.production"
});

const { __SIA_AUTH__, __SIA_ADDR__, __SIA_AZBA_ADDR__, __SIA_AZBA_DATE_ADDR__ } = process.env;

const outputDir = msfsEmbedded ? "../../build/vfrnav_efb/dist/efb/" : "../../build/vfrnav_efb/efb";

/**
 * The parts of `@babel/core` this build uses, declared locally because the package ships no types
 * and importing them would require a `@types/babel__core` dependency.
 */
type BabelModule = {
  transformAsync: (code: string, options: unknown) => Promise<{ code?: string } | null>;
};
/** Shape of `@babel/preset-env`, whose default export is the preset itself. */
type PresetEnvModule = { default: unknown };

const getLegacyBabelTools = (() => {
  let promise: Promise<{
    babel: BabelModule;
    presetEnv: unknown;
  }> | undefined;

  return () => {
    const babelModuleName = "@babel/core";
    const presetEnvModuleName = "@babel/preset-env";

    promise ??= Promise.all([
      import(babelModuleName) as Promise<BabelModule>,
      import(presetEnvModuleName) as Promise<PresetEnvModule>,
    ]).then(([babel, presetEnv]) => ({
      babel,
      presetEnv: presetEnv.default,
    }));

    return promise;
  };
})();

const transpileLegacyChunk = async (content: string) => {
  const { babel, presetEnv } = await getLegacyBabelTools();
  const result = await babel.transformAsync(content, {
    babelrc: false,
    browserslistConfigFile: false,
    compact: true,
    configFile: false,
    sourceMaps: false,
    sourceType: "script",
    presets: [[presetEnv, {
      bugfixes: true,
      exclude: ["transform-typeof-symbol"],
      forceAllTransforms: true,
      modules: false,
      shippedProposals: true,
      targets: {
        chrome: LEGACY_CHROME_TARGET,
      },
      useBuiltIns: false,
    }]],
  });

  return result?.code ?? content;
};

/**
 * Minimal shape of the Rollup output entries this plugin rewrites, so the helpers below do not
 * need Rollup's own types.
 */
type ChunkEntry = { type: "chunk"; code: string };
type AssetEntry = { type: "asset"; source: string | Uint8Array; fileName: string };
type BundleEntry = ChunkEntry | AssetEntry;

/**
 * Rewrites the asset references and the CSS colour syntax MSFS cannot parse.
 *
 * @param content File source.
 * @returns Rewritten source.
 */
const rewriteAssets = (content: string): string => content
  .replace(/\/assets\/([^"<>\n]+\.(?!css))/g, "coui://html_ui/efb_ui/efb_apps/msfs2024-vfrnav/efb/assets/$1")
  .replace(/rgb\(([^ ]+) ([^ ]+) ([^ ]+) \/ ([^)]+)\)/g, "rgba($1,$2,$3,$4)");

/**
 * Replaces the iterator helpers Chrome 49 lacks by their `Array.from` equivalent.
 *
 * An identifier and an index expression are matched with a bounded repetition: an unbounded run of
 * word characters before `.values()` makes the engine restart at every position of a long line,
 * which costs more and more as the bundle grows.
 *
 * @param content Script source.
 * @returns Rewritten script.
 */
const transpileIteratorHelpers = (content: string): string => content
  .replace(/([A-Za-z_$][\w$]{0,100}(?:\.[A-Za-z_$][\w$]{0,100}|\[[^\]\n]{1,100}\]){0,100})\.values\(\)\.map\(/g, 'Array.from($1.values()).map(')
  .replace(/([A-Za-z_$][\w$]{0,100}(?:\.[A-Za-z_$][\w$]{0,100}|\[[^\]\n]{1,100}\]){0,100})\.keys\(\)\.map\(/g, 'Array.from($1.keys()).map(')
  .replace(/([A-Za-z_$][\w$]{0,100}(?:\.[A-Za-z_$][\w$]{0,100}|\[[^\]\n]{1,100}\]){0,100})\.entries\(\)\.find\(/g, 'Array.from($1.entries()).find(');

/** Wrapper installed around scripts that may run without the SystemJS runtime. */
const SYSTEM_GUARD_HEAD = `(function () {
if (typeof System === "undefined") {
   return;
}
var __msfsGlobal = typeof self !== "undefined" ? self : (typeof window !== "undefined" ? window : (typeof globalThis !== "undefined" ? globalThis : {}));
if (typeof global === "undefined") {
   __msfsGlobal.global = __msfsGlobal;
}
`;
/** Closes the wrapper opened by {@link SYSTEM_GUARD_HEAD}. */
const SYSTEM_GUARD_TAIL = `
})();`;

/**
 * Applies every script transform the embedded EFB needs.
 *
 * @param key Entry file name in the bundle.
 * @param code Script source.
 * @returns Transformed script.
 */
const transformScript = async (key: string, code: string): Promise<string> => {
  let result = transpileIteratorHelpers(rewriteAssets(code));

  if (key.includes("-legacy")) {
    result = await transpileLegacyChunk(result);
  }

  // Babel hoists its helpers above the transformed module. Wrap the output, not its input, so
  // those helpers stay scoped to this chunk instead of colliding across classic scripts.
  if (!key.includes("polyfills-legacy")) {
    result = `${SYSTEM_GUARD_HEAD}${result}${SYSTEM_GUARD_TAIL}`;
  }

  return result;
};

/**
 * @param key Entry file name in the bundle.
 * @param entry Rollup output entry.
 * @returns Whether this plugin rewrites the entry.
 */
const isRewrittenEntry = (key: string, entry: BundleEntry): boolean =>
  entry.type === "asset" ? key.endsWith(".html") || entry.fileName.endsWith(".css") : key.endsWith(".js");

/**
 * Rewrites one output entry in place.
 *
 * @param key Entry file name in the bundle.
 * @param entry Rollup output entry.
 */
const processBundleEntry = async (key: string, entry: BundleEntry): Promise<void> => {
  if (!isRewrittenEntry(key, entry)) {
    return;
  }

  if (entry.type === "chunk") {
    entry.code = await transformScript(key, entry.code);
    return;
  }

  entry.source = rewriteAssets(entry.source as string);
};

const msfsPostprocess = (): VitePlugin => ({
  name: "msfsPostProcess",
  enforce: "post",
  async generateBundle(_options, bundle): Promise<void> {
    console.assert(msfsEmbedded);

    const promises: Promise<void>[] = [];
    for (const key of Object.keys(bundle)) {
      promises.push(processBundleEntry(key, bundle[key]));
    }

    await Promise.all(promises);
  }
});

/**
 * Tailwind emits the shadow utilities through the `--tw-shadow` / `--tw-shadow-colored` custom
 * properties, whose value references `var(--tw-shadow-color)`. Coherent GT, the simulator's
 * embedded browser, re-resolves such nested custom properties for every shadowed element during a
 * broad style recalc (~16 ms per recalc on NavLog), so the embedded build writes the shadow value
 * straight into `box-shadow` with an inline colour fallback and drops the `--tw-shadow` custom
 * properties from those rules. Browsers keep the stock Tailwind output.
 * `--tw-shadow-color` is reset to `initial` so a colour inherited from an ancestor (e.g. the
 * `shadow-slate-950` popup container) does not tint the nested shadow; the fallback supplies the
 * default colour instead, and a `shadow-<color>` utility on the same element still wins.
 */
type PostcssDeclaration = {
  prop: string;
  value: string;
  remove: () => void;
};

type PostcssRule = {
  walkDecls: (_callback: (_decl: PostcssDeclaration) => void) => void;
  prepend: (_decl: { prop: string; value: string }) => void;
};

type PostcssPlugin = {
  postcssPlugin: string;
  Rule: (_rule: PostcssRule) => void;
};

const SHADOW_VAR = 'var(--tw-shadow)';
const SHADOW_COLOR_VAR = 'var(--tw-shadow-color)';
/** The default shadow colour, used as the inline fallback once `--tw-shadow-color` is reset. */
const SHADOW_COLOR_FALLBACK = 'var(--tw-shadow-color, rgba(2,6,23,var(--tw-shadow-opacity,.2)))';

const msfsDirectShadows = (): PostcssPlugin => ({
  postcssPlugin: 'msfsDirectShadows',
  Rule(rule: PostcssRule): void {
    let shadow: PostcssDeclaration | undefined;
    let colored: PostcssDeclaration | undefined;
    let boxShadow: PostcssDeclaration | undefined;
    let color: PostcssDeclaration | undefined;

    rule.walkDecls(decl => {
      if (decl.prop === '--tw-shadow') {
        shadow = decl;
      } else if (decl.prop === '--tw-shadow-colored') {
        colored = decl;
      } else if (decl.prop === '--tw-shadow-color') {
        color = decl;
      } else if (decl.prop === 'box-shadow' && decl.value.includes(SHADOW_VAR)) {
        boxShadow = decl;
      }
    });

    if (!shadow || !boxShadow || shadow.value.includes(SHADOW_VAR)) {
      return;
    }

    boxShadow.value = boxShadow.value
      .replaceAll(SHADOW_VAR, shadow.value)
      .replaceAll(SHADOW_COLOR_VAR, SHADOW_COLOR_FALLBACK);
    shadow.remove();
    colored?.remove();

    if (color) {
      // A var()-valued custom property is what costs the engine; keep the rule free of it.
      color.value = 'initial';
    } else {
      rule.prepend({ prop: '--tw-shadow-color', value: 'initial' });
    }
  }
});

const withEmbeddedPostcss = (viteConfig: UserConfig): UserConfig => {
  if (msfsEmbedded) {
    const css = viteConfig.css as { postcss?: { plugins?: unknown[] } } | undefined;

    css?.postcss?.plugins?.push(msfsDirectShadows());
  }

  return viteConfig;
};

const GetConfig = (): UserConfig => ({
  ...withEmbeddedPostcss(AppConfig({
    empty_out: true,
    define: {
      __VERSION__: JSON.stringify(appVersion),
      __WATCH_MODE__: watch,
      __MSFS_EMBEDED__: msfsEmbedded,
      __SIA_AUTH__: JSON.stringify(__SIA_AUTH__),
      __SIA_ADDR__: JSON.stringify(__SIA_ADDR__),
      __SIA_AZBA_ADDR__: JSON.stringify(__SIA_AZBA_ADDR__),
      __SIA_AZBA_DATE_ADDR__: JSON.stringify(__SIA_AZBA_DATE_ADDR__),
    },
    rollup_options: {
      output: {
        // Let Vite handle chunk splitting automatically based on dynamic imports: the lazy()
        // components naturally create separate chunks.
        manualChunks: () => undefined,
      }
    },
    plugins: [
      ...(msfsEmbedded ?
        [
          legacy({
            targets: [`chrome >= ${LEGACY_CHROME_TARGET}`],
            renderModernChunks: false,
          }),
          msfsPostprocess(),
        ]
        : []
      ),
    ] as VitePlugin[],
    output_dir: outputDir,
  })),
  root: ".",
} as UserConfig);

const buildProject = async (): Promise<void> => {
  if (watch) {
    const server = await createServer({
      ...GetConfig(),
      server: {
        port: DEV_SERVER_PORT,
        strictPort: true,
        host: 'localhost',
        fs: {
          allow: [
            searchForWorkspaceRoot(currentDirectory),
            path.resolve(currentDirectory, "../../build/_deps/ts_utils-build/dist/fonts")
          ]
        }
      }
    });
    await server.listen(DEV_SERVER_PORT);
    return;
  }

  await build(GetConfig());
};

if (msfsEmbedded) {
  console.info("Building Embedded EFB App...");
} else {
  console.info("Building EFB App...");
}

try {
  await lint(".");
} catch (error) {
  console.info("Lint failed, continuing build:", error);
}

await buildProject();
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

import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './app/App'

import ResizeObserver from 'resize-observer-polyfill';

import InterRegularFont from '@alx-home/fonts/Inter-Regular.ttf';
import InterItalicFont from '@alx-home/fonts/Inter-Italic.ttf';
import InterBoldFont from '@alx-home/fonts/Inter-Bold.ttf';

import "@alx-home/global.css";
import './global.css';
import "./ol.css";

import icon from '@vfrnav/images/app-icon.svg'

import '@polyfills/drag-events/default.css';

import { I18nProvider } from '@shared/i18n/I18nContext';
import { createMessages } from './Messages/Messages';

/** Weight a font file is registered with. */
type FontWeight = "normal" | "bold" | "bolder" | "lighter";

/** Style a font file is registered with. */
type FontStyle = "normal" | "italic";

/** Directory the simulator ships its Noto Sans SC faces in. */
const CJK_FONT_BASE = 'coui://html_ui/efb_ui/efb_os/Assets/fonts/NotoSansSC/';

/** Longest the browser may wait before the faces of the secondary weights are loaded. */
const DEFERRED_FONT_TIMEOUT_MS = 1500;

/** Delay used to load those faces when the browser has no idle callback. */
const DEFERRED_FONT_DELAY_MS = 1000;

/** Time the mouse has to be held before a press on the map starts a drag. */
const DRAG_HOLD_MS = 100;

/** Add the icon of the page, replacing the one the bundler emitted. */
const updateFavicon = () => {
  const favicon = document.querySelector('link[rel="icon"]') as HTMLLinkElement;
  if (favicon) {
    favicon.href = icon;
  } else {
    const newFavicon = document.createElement('link');
    newFavicon.rel = 'icon';
    newFavicon.href = icon;
    document.head.appendChild(newFavicon);
  }
}

/**
 * @brief Register one font file under the family the stylesheets ask for.
 *
 * @param font URL of the file.
 * @param weight Weight of the face, which also names the family (`Inter-bold`).
 * @param style Style of the face.
 */
const loadFont = (font: string, weight: FontWeight, style: FontStyle) => {
  const fontFace = new FontFace(
    `Inter-${weight}`,
    `url(${font})`,
    { style }
  );

  document.fonts.add(fontFace);
  fontFace.load().catch(() => undefined);
}

/** Register the faces every text of the panel uses. */
const loadMainFonts = () => {
  loadFont(InterRegularFont, "normal", "normal");
  loadFont(InterItalicFont, "normal", "italic");
  loadFont(InterBoldFont, "bold", "normal");
}

/**
 * @brief Register Noto Sans SC as the CJK fallback of the font stacks.
 *
 * Inter has no CJK glyphs: the simulator ships Noto Sans SC in the EFB OS assets, so Chinese and
 * Japanese labels fall back to it instead of the generic family.
 */
const loadCjkFonts = () => {
  for (const [file, weight] of [
    ['NotoSansSC-Regular.ttf', '400'],
    ['NotoSansSC-Bold.otf', '700'],
  ] as const) {
    try {
      const fontFace = new FontFace("NotoSansSC", `url(${CJK_FONT_BASE}${file})`, { weight });

      document.fonts.add(fontFace);
      void fontFace.load().catch(() => { /* fallback to sans-serif */ });
    } catch {
      // Font unavailable: the font stack falls back to the generic family.
    }
  }
}

/** Register the faces of the secondary weights, only ever needed by a few labels. */
const loadDeferredFonts = async () => {
  const [
    InterBoldItalicFont,
    InterExtraBoldFont,
    InterExtraBoldItalicFont,
    InterExtraLightFont,
    InterExtraLightItalicFont,
  ] = await Promise.all([
    import('@alx-home/fonts/Inter-BoldItalic.ttf'),
    import('@alx-home/fonts/Inter-ExtraBold.ttf'),
    import('@alx-home/fonts/Inter-ExtraBoldItalic.ttf'),
    import('@alx-home/fonts/Inter-ExtraLight.ttf'),
    import('@alx-home/fonts/Inter-ExtraLightItalic.ttf'),
  ]);

  loadFont(InterBoldItalicFont.default, "bold", "italic");
  loadFont(InterExtraBoldFont.default, "bolder", "normal");
  loadFont(InterExtraBoldItalicFont.default, "bolder", "italic");
  loadFont(InterExtraLightFont.default, "lighter", "normal");
  loadFont(InterExtraLightItalicFont.default, "lighter", "italic");
}

/** Load those faces once the panel is idle, so they never delay the first render. */
const scheduleDeferredFonts = () => {
  if (typeof window.requestIdleCallback === 'function') {
    window.requestIdleCallback(() => {
      void loadDeferredFonts();
    }, { timeout: DEFERRED_FONT_TIMEOUT_MS });

    return;
  }

  setTimeout(() => {
    void loadDeferredFonts();
  }, DEFERRED_FONT_DELAY_MS);
}

/**
 * @brief Add the features the simulator engine lacks.
 *
 * The engine is older than the browser one, so everything it is missing is added here, where it
 * is left out of the browser bundle.
 */
const installEmbeddedPolyfills = async () => {
  await import('abortcontroller-polyfill/dist/polyfill-patch-fetch.js');
  await import('@polyfills/pointer-events.js');
  await import('@polyfills/images.js');
  await import('geometry-polyfill');
  await import("@polyfills/canvas/canvas.js");

  const intlPolyfill = ((await import('intl')) as {
    default: typeof globalThis.Intl & { __disableRegExpRestore?: () => void }
  }).default;

  // The polyfill rebuilds a RegExp from RegExp.$1..$9 to restore the tainted static properties
  // after a format call. That reconstruction swallows an escaped ')' while keeping the synthetic
  // '(' it prepends, producing an invalid pattern ("unmatched parentheses") in the simulator
  // engine. Those statics are engine-managed anyway.
  intlPolyfill.__disableRegExpRestore?.();

  globalThis.Intl = intlPolyfill;

  await import('intl/locale-data/jsonp/en.js');

  const { polyfill: dragPolyfill } = (await import('@polyfills/drag-events/index.js'));
  dragPolyfill({
    holdToDrag: DRAG_HOLD_MS
  });

  if (!globalThis.ResizeObserver) {
    globalThis.ResizeObserver = ResizeObserver;
  }

  await import('@alx-home/pdfjs-dist/build/pdf.worker.min.mjs');
}

/** Load the worker of the PDF renderer, and the icon of the page, in a browser. */
const installBrowserSupport = async () => {
  window.__WEB_SERVER__ ??= true;

  await import("pdfjs-dist/build/pdf.worker.min.mjs");

  updateFavicon();
}

/** Load whatever the engine this build runs on is missing. */
const loadPolyfills = async () => {
  if (__MSFS_EMBEDED__) {
    await installEmbeddedPolyfills();
    return;
  }

  await installBrowserSupport();
}

/** Mount the panel, once everything it reads at start-up is in place. */
const startApplication = async () => {
  if (__MSFS_EMBEDED__) {
    document.documentElement.style.setProperty('--default-font-size', '100%');
  } else {
    document.documentElement.style.setProperty('--default-font-size', '70%');
  }

  await loadPolyfills();

  console.assert((typeof PointerEvent !== "undefined"));

  loadMainFonts();

  if (__MSFS_EMBEDED__) {
    loadCjkFonts();
  }

  scheduleDeferredFonts();

  createMessages();

  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <I18nProvider>
        <App />
      </I18nProvider>
    </StrictMode>
  )
}

const reportStartupError = (error: unknown) => {
  // `console.info`: the only reporting function the logging rule allows, and a start-up failure
  // that went unlogged would leave an empty panel with no trace of the reason.
  console.info('VFRNav failed to start', error);
};

const launch = () => {
  startApplication().catch(reportStartupError);
};

// Defer the async start out of the module's top-level evaluation: the simulator engine's
// legacy target cannot parse top-level await.
setTimeout(launch, 0);
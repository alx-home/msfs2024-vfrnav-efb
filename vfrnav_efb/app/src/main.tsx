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

(async () => {
  document.documentElement.style.setProperty('--default-font-size', __MSFS_EMBEDED__ ? '100%' : '70%');

  if (__MSFS_EMBEDED__) {
    await import('abortcontroller-polyfill/dist/polyfill-patch-fetch.js');
    await import('@polyfills/pointer-events.js');
    await import('@polyfills/images.js');
    await import('geometry-polyfill');
    await import("@polyfills/canvas/canvas.js");
    const intlPolyfill = ((await import('intl')) as {
      default: typeof globalThis.Intl & { __disableRegExpRestore?: () => void }
    }).default;

    // The polyfill rebuilds a RegExp from RegExp.$1..$9 to restore the tainted static
    // properties after a format call. That reconstruction swallows an escaped ')' while
    // keeping the synthetic '(' it prepends, producing an invalid pattern ("unmatched
    // parentheses") in the simulator engine. Those statics are engine-managed anyway.
    intlPolyfill.__disableRegExpRestore?.();

    globalThis.Intl = intlPolyfill;

    await import('intl/locale-data/jsonp/en.js');

    const drag_polyfill = (await import('@polyfills/drag-events/index.js')).polyfill;
    drag_polyfill({
      holdToDrag: 100
    });

    if (!globalThis.ResizeObserver) {
      globalThis.ResizeObserver = ResizeObserver;
    }

    await import('@alx-home/pdfjs-dist/build/pdf.worker.min.mjs');
  } else {
    window.__WEB_SERVER__ ??= true;

    await import("pdfjs-dist/build/pdf.worker.min.mjs");

    updateFavicon()
  }

  console.assert((typeof PointerEvent !== "undefined"));

  const loadFont = (font: string, weight: "normal" | "bold" | "bolder" | "lighter", style: "normal" | "italic") => {
    const fontFace = new FontFace(
      "Inter-" + weight,
      `url(${font})`,
      {
        style: style
      }
    );

    document.fonts.add(fontFace);
    fontFace.load();
  }

  loadFont(InterRegularFont, "normal", "normal");
  loadFont(InterItalicFont, "normal", "italic");
  loadFont(InterBoldFont, "bold", "normal");

  // Inter has no CJK glyphs: the simulator ships Noto Sans SC in the EFB OS assets, so
  // register it as the fallback used by the font stacks (Chinese/Japanese labels).
  if (__MSFS_EMBEDED__) {
    const cjkBase = 'coui://html_ui/efb_ui/efb_os/Assets/fonts/NotoSansSC/';

    for (const [file, weight] of [
      ['NotoSansSC-Regular.ttf', '400'],
      ['NotoSansSC-Bold.otf', '700'],
    ] as const) {
      try {
        const fontFace = new FontFace("NotoSansSC", `url(${cjkBase}${file})`, { weight });

        document.fonts.add(fontFace);
        void fontFace.load().catch(() => { /* fallback to sans-serif */ });
      } catch {
        // Font unavailable: the font stack falls back to the generic family.
      }
    }
  }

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
  };

  if (typeof window.requestIdleCallback === 'function') {
    window.requestIdleCallback(() => {
      void loadDeferredFonts();
    }, { timeout: 1500 });
  } else {
    setTimeout(() => {
      void loadDeferredFonts();
    }, 1000);
  }

  await createMessages();

  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <I18nProvider>
        <App />
      </I18nProvider>
    </StrictMode>
  )
})()
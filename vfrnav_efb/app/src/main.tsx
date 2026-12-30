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

/**
 * Loads the app, once the language features it needs are in place.
 *
 * The simulator runs an older engine than the browser, and `@shared/Polyfills` has to be
 * evaluated before the first module of the app: a static import of the app would be evaluated
 * first, whatever the import order. The app is therefore loaded dynamically, after the
 * polyfills, and only in the embedded build — a browser provides those features already, so
 * their module stays out of its bundle.
 */
const loadApp = async () => {
  if (__MSFS_EMBEDED__) {
    await import('@shared/Polyfills');
  }

  await import('./bootstrap');
};

const launch = () => {
  loadApp().catch((error: unknown) => {
    console.error(error);
  });
};

// Defer the async start out of the module's top-level evaluation: the simulator engine's
// legacy target cannot parse top-level await.
setTimeout(launch, 0);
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
 * App definition to be injected into EFB
 */

// First: this panel only ever runs in the simulator, whose engine lacks the language features
// the shared modules use as soon as they are evaluated. A dynamic import would run after them.
import "@shared/Polyfills";

import { Efb } from "@alx-home/efb-api";
import { VfrNavApp } from "./App";
import { startTabletToolbarSync } from "./TabletToolbarSync";

// eslint-disable-next-line react-hooks/rules-of-hooks
Efb.use(VfrNavApp);
startTabletToolbarSync();

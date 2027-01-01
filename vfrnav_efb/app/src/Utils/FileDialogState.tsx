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

import { useEffect, useState } from "react";

type Listener = (_busy: boolean) => void;

let pendingFileDialogs = 0;
const listeners = new Set<Listener>();

const notify = () => {
   const busy = pendingFileDialogs > 0;
   for (const listener of listeners) {
      listener(busy);
   }
};

export const beginFileDialog = () => {
   pendingFileDialogs += 1;
   notify();
};

export const endFileDialog = () => {
   pendingFileDialogs = Math.max(0, pendingFileDialogs - 1);
   notify();
};

export const useFileDialogBusy = () => {
   const [busy, setBusy] = useState(pendingFileDialogs > 0);

   useEffect(() => {
      const listener = (value: boolean) => setBusy(value);
      listeners.add(listener);
      listener(pendingFileDialogs > 0);

      return () => {
         listeners.delete(listener);
      };
   }, []);

   return busy;
};

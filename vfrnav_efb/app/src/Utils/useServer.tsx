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

import { EfbState, ServerState } from "@shared/Server";
import { messageHandler } from "@shared/MessageHandler";
import { useEffect, useState } from "react"

export const useServer = () => {
   const [connected, setConnected] = useState(!__MSFS_EMBEDED__ && !window.__WEB_SERVER__);

   useEffect(() => {
      if (__MSFS_EMBEDED__ || window.__WEB_SERVER__) {
         const onStateChanged = (message: ServerState) => {
            setConnected(message.state);
         };
         messageHandler.subscribe("__SERVER_STATE__", onStateChanged);

         try {
            messageHandler.send({ "__GET_SERVER_STATE__": true }, false);
         } catch {
            // Not connected yet: the initial state already reports that.
         }

         return () => messageHandler.unsubscribe("__SERVER_STATE__", onStateChanged);
      } else {
         let stop = false;

         const watchServer = async (): Promise<void> => {
            if (stop) {
               return;
            }

            setConnected(await window.watchServerState!() === 'running');

            if (!stop) {
               await watchServer();
            }
         };

         const startWatch = async (): Promise<void> => {
            setConnected(await window.getServerState!() === 'running');
            await watchServer();
         };

         startWatch().catch(() => undefined);

         return () => { stop = true; }
      }
   }, []);

   return connected;
}

export const useEFBServer = () => {
   const [connected, setConnected] = useState(__MSFS_EMBEDED__);

   useEffect(() => {
      if (!__MSFS_EMBEDED__) {
         const onStateChanged = (message: EfbState) => {
            setConnected(message.state);
         };
         messageHandler.subscribe("__EFB_STATE__", onStateChanged);

         try {
            messageHandler.send({ "__GET_EFB_STATE__": true }, false);
         } catch {
            // Not connected yet: the initial state already reports that.
         }

         return () => messageHandler.unsubscribe("__EFB_STATE__", onStateChanged);
      }
      // Lifetime subscription: see useServer above.
      return undefined;
   }, []);

   return connected;
}
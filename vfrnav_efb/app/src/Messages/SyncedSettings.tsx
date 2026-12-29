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

import { declareMessage, declareSubscription } from "@shared/MessageHandler";
import { SyncedEntry } from "@shared/SyncedSettings";

const SYNCED_CHANNEL_NAME = 'vfrnav.synced-settings';

/** @brief The announcement channel shared by the tabs of this origin, if available. */
const peerChannel = (): BroadcastChannel | undefined => {
   try {
      return typeof BroadcastChannel === 'undefined'
         ? undefined
         : new BroadcastChannel(SYNCED_CHANNEL_NAME);
   } catch {
      return undefined;
   }
};

/**
 * @brief Declare the exchanges of this client's synchronised settings.
 *
 * `syncSettings` publishes the changed leaves to the server, or pulls the current state
 * when called with an empty list.
 *
 * When this client keeps its own copy (every context but the simulator panel),
 * `announceSyncedSettings` and `watchSyncedSettingsPeers` keep the instances of the same
 * origin synchronised with each other, so tabs or windows converge even when the desktop
 * application is not running: `watchSyncedSettingsPeers` is a long poll that resolves with
 * the next payload announced by a peer, like `watchServerState`.
 */
export const createSyncedSettingsMessages = async () => {
   window.syncSettings = declareMessage("__SYNC_SETTINGS__",
      (entries: SyncedEntry[], since: number) => ({ entries, since }));

   if (!__MSFS_EMBEDED__) {
      const peers = (() => {
         const current = { payload: '' };
         const resolvers: ((_: string) => void)[] = [];
         const channel = peerChannel();

         if (channel) {
            channel.onmessage = (event: MessageEvent<{ payload?: unknown }>) => {
               if (typeof event.data?.payload !== 'string') {
                  return;
               }

               current.payload = event.data.payload;

               const pending = [...resolvers];
               resolvers.length = 0;
               for (const resolve of pending) {
                  resolve(current.payload);
               }
            };
         }

         return {
            announce: (payload: string) => {
               try {
                  channel?.postMessage({ payload });
               } catch {
                  // Channel closed or payload rejected: the storage copy still holds it.
               }
            },

            watch: async (previous: string) => {
               if (!channel) {
                  // No peer can ever answer: keep the call pending like an unreachable server.
                  return new Promise<string>(() => { });
               }

               if ((current.payload !== '') && (previous !== current.payload)) {
                  return current.payload;
               }

               return new Promise<string>(resolve => resolvers.push(resolve));
            }
         };
      })();

      window.announceSyncedSettings = peers.announce;
      window.watchSyncedSettingsPeers = peers.watch;
   }

   window.watchSyncedSettings = declareSubscription("__SYNCED_SETTINGS__");
};

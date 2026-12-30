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

import { messageHandler } from "@shared/MessageHandler";

const createStateWaiter = () => {
   const state = {
      current: false
   };
   const resolvers: ((_: boolean) => void)[] = [];

   messageHandler.subscribe("__SERVER_STATE__", message => {
      state.current = message.state;
      const pendingResolvers = [...resolvers];
      resolvers.length = 0;
      for (const resolve of pendingResolvers) {
         resolve(state.current);
      }
   });

   messageHandler.send({ __GET_SERVER_STATE__: true });

   return {
      current: () => state.current,
      waitForChange: (currentState: boolean) => {
         if (currentState !== state.current) {
            return Promise.resolve(state.current);
         }

         return new Promise<boolean>(resolve => {
            resolvers.push(resolve);
         });
      }
   };
};

export const createServerStateMessages = () => {
   const waiter = createStateWaiter();
   window.severStateChanged = waiter.waitForChange;
};


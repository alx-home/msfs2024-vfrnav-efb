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

import { isMessage, MessageType } from "@shared/MessageHandler";
import { translate } from "@shared/i18n/I18nContext";

export class Manager {
   private id = 2;

   private socket: WebSocket | undefined = undefined;
   private socketTimeout: ReturnType<typeof setTimeout> | undefined;
   private readonly messageHandler = (message: MessageType) => window.vfrnav_onmessage!(message)
   private serverMessageHandler: ((_id: number, _message: MessageType) => void) | undefined = undefined
   private defaultFuelPreset: { name: string, date: number } | undefined = undefined
   private pendingMessages: { message: MessageType, resolve: () => void }[] = [];


   constructor() {
      this.connectToServer();
   }

   public get isServerConnected() {
      return !!this.serverMessageHandler;
   }

   private broadCastMessage(message: MessageType) {
      this.messageHandler?.(message);
      this.serverMessageHandler?.(1, message);
   }

   private sendMessage(id: number, message: MessageType) {
      if (id === this.id) {
         this.messageHandler?.(message);
      } else {
         this.serverMessageHandler?.(id, message);
      }
   }

   async postMessage(message: MessageType, oneShot: boolean = true) {
      return new Promise<void>((resolve, reject) => {
         if (isMessage('__GET_SERVER_STATE__', message)) {
            this.messageHandler({
               __SERVER_STATE__: true,

               state: !!this.serverMessageHandler
            })

            resolve();
         } else {
            if (isMessage('__DEFAULT_FUEL_PRESET__', message)) {
               this.defaultFuelPreset = { name: message.name, date: message.date };
            }

            if (this.serverMessageHandler) {
               this.serverMessageHandler(0, message);
               resolve();
            } else if (oneShot) {
               reject(new Error(translate('app.error.serverNotConnected'), {
                  cause: 'server not connected'
               }));
            } else {
               this.pendingMessages.push({ message, resolve });
            }
         }
      });
   }

   private connectToServer() {
      if (this.socketTimeout) {
         clearTimeout(this.socketTimeout);
      }
      this.socketTimeout = undefined;

      if (this.socket) {
         this.socket.close();

         // Leave rooms for socket to be correctly closed
         this.socketTimeout = setTimeout(this.connectToServer.bind(this), 1000);
         return;
      }

      this.socket = new WebSocket("ws://" + (__WATCH_MODE__ ? location.hostname + ":48578" : location.host));
      this.id = 2;

      const onClose = () => {
         if (!state.done) {
            state.done = true;
            window.dispatchEvent(new Event('serverDisconnected'));
            this.serverMessageHandler = undefined;

            this.messageHandler({
               __SERVER_STATE__: true,

               state: false
            })
            this.messageHandler({
               __EFB_STATE__: true,

               state: false
            })

            this.socket = undefined;
            if (this.socketTimeout) {
               clearTimeout(this.socketTimeout)
            }
            this.socketTimeout = setTimeout(this.connectToServer.bind(this), 5000);
         }
      }

      const state = {
         done: false
      };
      this.socket.onmessage = (event) => {
         const data = (JSON.parse(event.data) as {
            id: number,
            content: MessageType
         });

         if (isMessage("__HELLO_WORLD__", data.content)) {
            console.assert(data.id === 1)
         } else if (isMessage("__SET_ID__", data.content)) {
            console.assert(this.id === 2);
            console.assert(data.id === 1);

            this.id = data.content.__SET_ID__;

            this.serverMessageHandler = (id: number, message: MessageType) => {
               this.socket?.send(JSON.stringify({
                  id,
                  content: message
               }))
            };
            window.dispatchEvent(new Event('serverConnected'));

            for (const { message, resolve } of this.pendingMessages) {
               this.serverMessageHandler(0, message);
               resolve();
            }
            this.pendingMessages = [];

            this.sendMessage(this.id, {
               "__SERVER_STATE__": true,

               state: true
            });


            if (this.defaultFuelPreset) {
               this.serverMessageHandler?.(0, {
                  __DEFAULT_FUEL_PRESET__: true,

                  ...this.defaultFuelPreset
               })
            }
         } else {
            this.sendMessage(this.id, data.content)
         }
      };

      this.socket.onclose = () => {
         onClose()
      };

      this.socket.onerror = () => {
         onClose();
      }

      this.socket.onopen = () => {
         this.socket?.send(JSON.stringify({
            __HELLO_WORLD__: "Web"
         }));
      };
   }
};

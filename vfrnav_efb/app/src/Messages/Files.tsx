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

import { beginFileDialog, endFileDialog } from "@Utils/FileDialogState";
import { translate } from "@shared/i18n/I18nContext";
import { cancelPendingRequests, createServerNotConnectedError, declareRequest, messageHandler } from "@shared/MessageHandler";

const FILE_REQUEST_TIMEOUT_MS = 15_000;

const serverNotConnected = () => createServerNotConnectedError(translate('app.error.serverNotConnected'));

export const createFilesMessages = () => {
   window.file_exists = declareRequest("__FILE_EXISTS__", "__FILE_EXISTS_RESPONSE__", (path: string) => ({ path }));

   messageHandler.subscribe("__SERVER_STATE__", message => {
      if (!message.state) {
         cancelPendingRequests("__OPEN_FILE_RESPONSE__", serverNotConnected());
         cancelPendingRequests("__SAVE_FILE_RESPONSE__", serverNotConnected());
      }
   });

   window.addEventListener('serverDisconnected', () => {
      cancelPendingRequests("__OPEN_FILE_RESPONSE__", serverNotConnected());
      cancelPendingRequests("__SAVE_FILE_RESPONSE__", serverNotConnected());
   });

   window.openFile = declareRequest("__OPEN_FILE__", "__OPEN_FILE_RESPONSE__", (path: string, filters: {
      name: string,
      value: string[]
   }[]) => ({
      path,
      filters
   }), async promise => {
      beginFileDialog();
      try {
         const result = await promise;

         if (result.length) {
            return result;
         } else {
            throw new Error(translate('app.error.fileNotFound'));
         }
      } finally {
         endFileDialog();
      }
   });

   window.saveFile = declareRequest("__SAVE_FILE__", "__SAVE_FILE_RESPONSE__", (
      name: string, filters: { name: string, value: string[] }[], content: string
   ) => ({
      name,
      filters,
      content
   }), async promise => {
      beginFileDialog();
      try {
         const result = await promise;

         if (result.length) {
            return result;
         } else {
            throw new Error(translate('app.error.fileNotSaved'));
         }
      } finally {
         endFileDialog();
      }
   });

   window.getFile = (() => {
      const id = {
         next: 0
      };

      const resolvers = new Map<number, {
         resolve: (_: string) => void,
         reject: (_: Error) => void,
         resolveBlob: ((_data: string) => void)[],
         timeout: ReturnType<typeof setTimeout>,
         timeoutCB: () => void
      }>();

      messageHandler.subscribe("__FILE_BLOB__", message => {
         const resolver = resolvers.get(message.file_id);

         if (!resolver) {
            console.error(`Received file blob for unknown request with id ${message.file_id}`);
            return;
         }
         clearTimeout(resolver.timeout);
         resolver.timeout = setTimeout(resolver.timeoutCB, FILE_REQUEST_TIMEOUT_MS);

         console.assert(resolver.resolveBlob.length > message.id, `Blob id ${message.id} is out of bounds for file request ${message.file_id}`);
         resolver.resolveBlob[message.id](message.data);
      });

      messageHandler.subscribe("__GET_FILE_RESPONSE__", message => {
         const resolver = resolvers.get(message.id);
         if (!resolver) {
            console.error(`Received file response for unknown request with id ${message.id}`);
            return;
         }

         Promise.all(Array.from({ length: message.num_blobs })
            .map(() => new Promise<string>(resolve => resolver.resolveBlob.push(resolve))))
            .then(blobs => {
               clearTimeout(resolver.timeout);
               resolver.resolve(blobs.join(''))
            })
            .catch(err => resolver.reject(err))
            .finally(() => resolvers.delete(message.id));
      });

      return (name: string): Promise<string> => {
         return new Promise<string>((resolve, reject) => {
            id.next += 1;
            const myId = id.next;

            const timeoutCB = () => {
               reject(new Error(translate('app.error.fileRetrievalTimedOut')));
            };
            const timeout = setTimeout(timeoutCB, FILE_REQUEST_TIMEOUT_MS);

            resolvers.set(myId, {
               resolveBlob: [],
               timeout,
               timeoutCB,
               resolve,
               reject
            });

            messageHandler.send({
               __GET_FILE__: true,

               path: name,
               id: myId
            });
         });
      }
   })();
};

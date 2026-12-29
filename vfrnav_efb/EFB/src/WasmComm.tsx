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

const ERROR_PREFIX_LENGTH = 6;
const DATA_PREFIX_LENGTH = 5;
const WASM_TIMEOUT_MS = 10000;
const WASM_INIT_TIMEOUT_MS = 30000;
const WASM_INIT_RETRY_MS = 500;
const TIMED_EVENTS = new Set([
   "VFRNAV_GET_TABLET_SHORTCUT",
   "VFRNAV_GET_PORT",
   "VFRNAV_TABLET_JOYSTICK",
   "VFRNAV_SET_TABLET_SHORTCUT"
]);

// Same transport as the SDK's CommBus.js, without loading its global class.
class WasmCommBusListener extends ViewListener.ViewListener {
   callWasm(eventName: string, data: string): Promise<unknown> {
      return this.call("COMM_BUS_WASM_CALLBACK", eventName, data);
   }
}

/** @brief Exchange correlated requests and responses with the simulator WASM module. */
export class WasmComm {
   private commBusListener: Promise<CommBusListener> | undefined;

   /**
    * @brief Initialize the CommBus listener once; failed initialization may be retried.
    *
    * The simulator can compile the WASM module after the EFB page starts. Requests sent before
    * its CommBus handlers are registered are dropped, so initialization is resent until the
    * module answers.
    */
   private getListener() {
      this.commBusListener ??= Promise.resolve().then(() => {
         return new Promise<CommBusListener>((resolve, reject) => {
            let settled = false;
            let retry: ReturnType<typeof setTimeout> | undefined;
            let initTimeout: ReturnType<typeof setTimeout> | undefined;

            const stopRetrying = () => {
               if (retry !== undefined) {
                  clearTimeout(retry);
                  retry = undefined;
               }

               if (initTimeout !== undefined) {
                  clearTimeout(initTimeout);
                  initTimeout = undefined;
               }

               listener.off("VFRNAV_WASM_INIT", onInit);
            };

            const fail = (error: Error) => {
               if (settled) {
                  return;
               }

               settled = true;
               stopRetrying();
               reject(error);
            };

            const onInit = (data: string) => {
               if (settled) {
                  return;
               }

               if (data.startsWith("error:")) {
                  fail(new Error(`WASM initialization failed with error: ${data.substring(ERROR_PREFIX_LENGTH)}`));
                  return;
               } else if (!data.startsWith("data:")) {
                  fail(new Error(`Received unexpected initialization data from WASM: ${data}`));
                  return;
               }

               const id = +data.substring(DATA_PREFIX_LENGTH);
               if (!Number.isSafeInteger(id) || id < 0) {
                  fail(new Error(`Received malformed initialization data from WASM: ${data}`));
                  return;
               }

               settled = true;
               stopRetrying();
               this.nextRequestId = id;
               listener.on("VFRNAV_WASM_RESPONSE", (response: string) => {
                  const sepIndex = response.indexOf(":");

                  if (sepIndex === -1) {
                     console.error(`Received malformed response from WASM: ${response}`); // NOSONAR: diagnostic logging is intentional
                     return;
                  }

                  const responseId = +response.substring(0, sepIndex);
                  const responseData = response.substring(sepIndex + 1);

                  const pending = this.pendingResponses.get(responseId);
                  if (pending) {
                     this.pendingResponses.delete(responseId);
                     if (responseData.startsWith("error:")) {
                        pending.reject(responseData.substring(ERROR_PREFIX_LENGTH));
                     } else if (responseData.startsWith("response:")) {
                        pending.resolve(responseData.substring(DATA_PREFIX_LENGTH));
                     } else {
                        pending.reject(`Received response with unexpected format: ${responseData}`);
                     }
                  }
               });

               resolve(listener);
            };

            const sendInit = () => {
               if (settled) {
                  return;
               }

               listener.on("VFRNAV_WASM_INIT", onInit);

               try {
                  void Promise.resolve(
                     listener.callWasm("VFRNAV_WASM_INIT", `${this.nextRequestId}:init`)
                  ).catch(() => undefined);
               } catch (error) {
                  fail(error instanceof Error ? error : new Error(String(error)));
                  return;
               }

               if (settled) {
                  return;
               }

               retry = setTimeout(() => {
                  retry = undefined;
                  if (!settled) {
                     listener.off("VFRNAV_WASM_INIT", onInit);
                     sendInit();
                  }
               }, WASM_INIT_RETRY_MS);
            };

            const listener = RegisterViewListenerT("JS_LISTENER_COMM_BUS", () => {
               void Promise.resolve().then(sendInit);
            }, WasmCommBusListener);

            initTimeout = setTimeout(() => {
               fail(new Error("Timed out waiting for WASM initialization"));
            }, WASM_INIT_TIMEOUT_MS);
            if (settled) {
               clearTimeout(initTimeout);
            }
         });
      }).catch((error: unknown) => {
         this.commBusListener = undefined;
         throw error;
      });
      return this.commBusListener;
   }
   private readonly pendingResponses = new Map<number, { resolve: (_response: string) => void, reject: (_error: string) => void }>();
   private nextRequestId = 0;

   /**
    * @brief Send a request to WASM and await its correlated response.
    *
    * @param eventName CommBus event identifying the requested operation.
    * @param data Payload to send with the request.
    *
    * @returns The response payload.
    *
    * @throws If initialization, dispatch, or the request fails or times out.
    */
   async callWasm(eventName: string, data: string): Promise<string | undefined> {
      const hasTimeout = TIMED_EVENTS.has(eventName);

      return new Promise<string>((resolve, reject) => {
         let settled = false;
         let requestId: number | undefined;
         let timeout: ReturnType<typeof setTimeout> | undefined;

         const finish = (action: () => void) => {
            if (settled) {
               return;
            }

            settled = true;
            if (timeout !== undefined) {
               clearTimeout(timeout);
               timeout = undefined;
            }

            action();
         };

         const fail = (error: unknown) => {
            if (requestId !== undefined) {
               this.pendingResponses.delete(requestId);
            }

            finish(() => reject(error instanceof Error ? error : new Error(String(error))));
         };

         void this.getListener().then(listener => {
            if (settled) {
               return;
            }

            if (hasTimeout) {
               timeout = setTimeout(() => {
                  if (requestId !== undefined) {
                     this.pendingResponses.delete(requestId);
                  }

                  finish(
                     () => reject(new Error(`Timed out waiting for WASM response to ${eventName}`))
                  );
               }, WASM_TIMEOUT_MS);
            }

            this.nextRequestId += 1;
            const id = this.nextRequestId;
            requestId = id;
            this.pendingResponses.set(id, {
               resolve: response => finish(() => resolve(response)),
               reject: error => finish(() => reject(new Error(error)))
            });

            try {
               void Promise.resolve(listener.callWasm(eventName, `${id}:${data}`)).catch(fail);
            } catch (error) {
               fail(error);
            }
         }, fail);
      });
   }

   async on(eventName: string, handler: (_data: string) => void) {
      const listener = await this.getListener();
      listener.on(eventName, handler);
   }

   async off(eventName: string, handler: (_data: string) => void) {
      const listener = await this.getListener();
      listener.off(eventName, handler);
   }
};
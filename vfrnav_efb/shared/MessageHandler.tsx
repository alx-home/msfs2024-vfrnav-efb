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

import { reduce, TypeRecord } from './Types';
import { FacilitiesRecord, GetFacilitiesRecord, GetICAOSRecord, GetLatLonRecord, GetMetarRecord, IcaosRecord, LatLonRecord, MetarRecord, GetFacilityRecord, FacilityRecord } from './Facilities';
import { SetPanelSizeRecord, SetEfbModeRecord, CleanPlaneRecordsRecord, GetPanelSizeRecord, TabletShortcutMessageRecord, TabletJoystickMessageRecord, GetSettingsRecord, SettingsRecord, SetSettingsRecord } from './Settings';
import { SyncSettingsRecord, SyncedSettingsMessageRecord } from './SyncedSettings';
import { EditRecordRecord, GetPlaneBlobRecord, GetRecordsRecord, PlaneBlobRecord, PlanePosRecord, PlaneRecordsRecord, RemoveRecordRecord } from './PlanPos';
import { ByeByeRecord, HelloWorldRecord, SetIdRecord } from './HelloWorld';
import { FileBlobRecord, FileExistRecord, FileExistResponseRecord, GetFileRecord, GetFileResponseRecord, OpenFileRecord, OpenFileResponseRecord, SaveFileRecord, SaveFileResponseRecord } from './Files';
import { EfbStateRecord, GetEFBStateRecord, GetServerStateRecord, ServerStateRecord } from './Server';
import { ExportNavRecord, ImportNavRecord } from './NavData'; import { ExportPdfsRecord, PdfBlobRecord, PdfProcessedRecord } from './Pdfs';
import { FuelRecord, GetFuelRecord } from './Fuel';
import { DateResponseRecord, GetDateRecord } from './Date';
import { ATCIDResponseRecord, GetATCIdRecord } from './ATCId';
import { SetLangRecord, WatchLangRecord, GetLangRecord, GetLangResponseRecord } from './Lang';

export const Messages = {
   "__ATC_ID_RESPONSE__": ATCIDResponseRecord,
   "__BYE_BYE__": ByeByeRecord,
   "__CLEAN_PLANE_RECORDS__": CleanPlaneRecordsRecord,
   "__DATE_RESPONSE__": DateResponseRecord,
   "__EDIT_RECORD__": EditRecordRecord,
   "__EFB_STATE__": EfbStateRecord,
   "__EXPORT_NAV__": ExportNavRecord,
   "__EXPORT_PDFS__": ExportPdfsRecord,
   "__FACILITIES__": FacilitiesRecord,
   "__FACILITY__": FacilityRecord,
   "__FILE_BLOB__": FileBlobRecord,
   "__FILE_EXISTS__": FileExistRecord,
   "__FILE_EXISTS_RESPONSE__": FileExistResponseRecord,
   "__FUEL__": FuelRecord,
   "__GET_ATC_ID__": GetATCIdRecord,
   "__GET_DATE__": GetDateRecord,
   "__GET_EFB_STATE__": GetEFBStateRecord,
   "__GET_FACILITIES__": GetFacilitiesRecord,
   "__GET_FACILITY__": GetFacilityRecord,
   "__GET_FILE__": GetFileRecord,
   "__GET_FILE_RESPONSE__": GetFileResponseRecord,
   "__GET_FUEL__": GetFuelRecord,
   "__GET_ICAOS__": GetICAOSRecord,
   "__GET_LANG__": GetLangRecord,
   "__GET_LANG_RESPONSE__": GetLangResponseRecord,
   "__GET_LAT_LON__": GetLatLonRecord,
   "__GET_METAR__": GetMetarRecord,
   "__GET_PANEL_SIZE__": GetPanelSizeRecord,
   "__GET_PLANE_BLOB__": GetPlaneBlobRecord,
   "__GET_RECORDS__": GetRecordsRecord,
   "__GET_SERVER_STATE__": GetServerStateRecord,
   "__GET_SETTINGS__": GetSettingsRecord,
   "__HELLO_WORLD__": HelloWorldRecord,
   "__ICAOS__": IcaosRecord,
   "__IMPORT_NAV__": ImportNavRecord,
   "__LAT_LON__": LatLonRecord,
   "__METAR__": MetarRecord,
   "__OPEN_FILE__": OpenFileRecord,
   "__OPEN_FILE_RESPONSE__": OpenFileResponseRecord,
   "__SAVE_FILE__": SaveFileRecord,
   "__SAVE_FILE_RESPONSE__": SaveFileResponseRecord,
   "__PDF_BLOB__": PdfBlobRecord,
   "__PDF_PROCESSED__": PdfProcessedRecord,
   "__PLANE_BLOB__": PlaneBlobRecord,
   "__PLANE_POS__": PlanePosRecord,
   "__RECORDS__": PlaneRecordsRecord,
   "__REMOVE_RECORD__": RemoveRecordRecord,
   "__SERVER_STATE__": ServerStateRecord,
   "__SET_EFB_MODE__": SetEfbModeRecord,
   "__SET_ID__": SetIdRecord,
   "__SET_LANG__": SetLangRecord,
   "__SET_PANEL_SIZE__": SetPanelSizeRecord,
   "__SET_SETTINGS__": SetSettingsRecord,
   "__SETTINGS__": SettingsRecord,
   "__SYNCED_SETTINGS__": SyncedSettingsMessageRecord,
   "__SYNC_SETTINGS__": SyncSettingsRecord,
   "__TABLET_JOYSTICK__": TabletJoystickMessageRecord,
   "__TABLET_SHORTCUT__": TabletShortcutMessageRecord,
   "__WATCH_LANG__": WatchLangRecord,
};
export type MessageType = {
   [Id in keyof typeof Messages]: typeof Messages[Id]["defaultValues"]
}[keyof typeof Messages];
export type MessageId = keyof typeof Messages;
export type Callback<T extends MessageId> = (_message: typeof Messages[T]["defaultValues"]) => void;
const MessageIdValues = Object.keys(Messages) as [MessageId];

export const isMessage = <Id extends MessageId,>(id: Id, message: MessageType): message is typeof Messages[Id]["defaultValues"] =>
   id in message;

/**
 * @brief Messages that carry state rather than events.
 *
 * Their latest value is replayed to subscribers that arrive after the message, so a panel
 * opened late is not left stale: the settings merged with the other clients.
 */
const REPLAYED_MESSAGES = new Set<MessageId>([
   '__SYNCED_SETTINGS__'
]);

export class MessageHandler {
   private readonly lastMessages: Partial<Record<MessageId, unknown>> = {};
   private readonly callbacks: Record<MessageId, ((_message: unknown) => void)[]> = (() => {
      const recordStr = MessageIdValues.map(value => `"${value}":[]`).join();
      return JSON.parse(`{${recordStr}}`)
   })();

   private dispatch(obj: MessageType) {
      MessageIdValues.find(value => {
         // eslint-disable-next-line @typescript-eslint/no-explicit-any
         if ((obj as any)[value]) {
            if (REPLAYED_MESSAGES.has(value)) {
               this.lastMessages[value] = obj;
            }

            for (const callback of this.callbacks[value]) {
               callback(obj);
            }

            return true;
         }

         return false;
      });
   }

   private isTrustedSender(source: MessageEventSource | null): boolean {
      const peer = this.iframe ? this.iframe.contentWindow : window.parent;
      return (source !== null) && ((source === peer) || (source === window));
   }

   constructor(private readonly iframe?: HTMLIFrameElement) {
      const onmessage = window.onmessage;

      if (__MSFS_EMBEDED__) {
         window.onmessage = event => {
            if (!(event.origin === window.location.origin
               || event.origin === 'null'
               || event.origin.startsWith('coui://')
               || event.origin.startsWith('app://'))) {
               onmessage?.call(window, event);
               return;
            }

            if (!this.isTrustedSender(event.source) || event.data?.source !== 'vfrNav') {
               onmessage?.call(window, event);
               return;
            }

            const obj = JSON.parse(event.data.value);
            this.dispatch(obj);
         };
      } else {
         window.vfrnav_onmessage = (obj: MessageType) => {
            this.dispatch(obj);
            return Promise.resolve();
         }
      }
   }

   async send<T extends MessageType>(data: T, oneShot = true) {
      for (const value of MessageIdValues) {
         // eslint-disable-next-line @typescript-eslint/no-explicit-any
         if ((data as any)[value]) {
            await this.sendImpl(data, Messages[value], oneShot);
            return;
         }
      }

      console.assert(false, "No matching message id found for data:", data);
   }

   subscribe<T extends MessageId>(uuid: T, callback: Callback<T>) {
      this.callbacks[uuid].push(callback as (_: unknown) => void);

      const last = this.lastMessages[uuid];
      if (last !== undefined) {
         callback(last as typeof Messages[T]["defaultValues"]);
      }
   }

   unsubscribe<T extends MessageId>(uuid: T, callback: Callback<T>) {
      const index = this.callbacks[uuid].indexOf(callback as (_: unknown) => void);

      if (index === -1) {
         console.error(`Unsubscribe: callback not registered for message ${uuid}`);
      } else {
         this.callbacks[uuid].splice(index, 1);
      }
   }

   private async sendImpl(data: MessageType, record: TypeRecord<MessageType>, oneShot: boolean) {
      if (__MSFS_EMBEDED__) {
         const sanitizedData = JSON.stringify(record ? reduce(data, record) : data);

         const elem = this.iframe ? this.iframe.contentWindow : window.top;
         elem?.postMessage({ source: 'vfrNav', value: sanitizedData }, elem.origin);
      } else {
         await window.vfrnav_postMessage!(record ? reduce(data, record) : data, oneShot);
      }
   }
};

export const messageHandler = new MessageHandler();

type RequestMessages = {
   [Id in keyof typeof Messages as typeof Messages[Id]["defaultValues"] extends {
      id: number;
   }
   ? Id
   : never]: typeof Messages[Id]["defaultValues"];
};

type ResponseMessages = {
   [Id in keyof typeof Messages as typeof Messages[Id]["defaultValues"] extends {
      id: number;
      result: unknown;
   }
   ? Id
   : never]: typeof Messages[Id]["defaultValues"];
};

type RequestMessageId = keyof RequestMessages;
type ResponseMessageId = keyof ResponseMessages;

type RequestMessage<T extends RequestMessageId> = RequestMessages[T];
type RequestPayload<U extends RequestMessageId> = Omit<
   RequestMessage<U>,
   U | "id"
>;

type Message<T extends MessageId> = typeof Messages[T]["defaultValues"];
type MessagePayload<U extends MessageId> = Omit<
   Message<U>,
   U
>;

type ResultOf<T extends ResponseMessageId> = typeof Messages[T]["defaultValues"]["result"];

interface PendingRequest<T> {
   resolve: (_: T) => void,
   reject: (_: Error) => void
};

interface RequestRegistry<T> {
   next: number,
   resolvers: Map<number, PendingRequest<T>>
};

/*
 * Several requests can share the same response id (__WATCH_LANG__ and __GET_LANG__ both answer
 * through __GET_LANG_RESPONSE__). They must then also share a single id space and a single
 * subscriber, otherwise a response gets routed to the request that did not issue it.
 */
const requestRegistries = new Map<ResponseMessageId, RequestRegistry<unknown>>();

const getRequestRegistry = <T,>(responseId: ResponseMessageId): RequestRegistry<T> => {
   const existing = requestRegistries.get(responseId) as RequestRegistry<T> | undefined;

   if (existing) {
      return existing;
   }

   const registry: RequestRegistry<T> = {
      next: 0,
      resolvers: new Map()
   };

   requestRegistries.set(responseId, registry as RequestRegistry<unknown>);

   messageHandler.subscribe(responseId, message => {
      const resolver = registry.resolvers.get(message.id);
      console.assert(!!resolver, `No resolver found for message id ${message.id}`);

      registry.resolvers.delete(message.id);
      resolver?.resolve(message.result as T);
   });

   return registry;
};

const SERVER_NOT_CONNECTED_CAUSE = 'server not connected';

const isServerNotConnected = (error: unknown): boolean =>
   error instanceof Error && error.cause === SERVER_NOT_CONNECTED_CAUSE;

export const createServerNotConnectedError = (message: string): Error =>
   new Error(message, {
      cause: SERVER_NOT_CONNECTED_CAUSE
   });

export const cancelPendingRequests = (responseId: ResponseMessageId, error: Error) => {
   const registry = requestRegistries.get(responseId);
   if (!registry) {
      return;
   }

   const pending = [...registry.resolvers.values()];
   registry.resolvers.clear();

   for (const resolver of pending) {
      resolver.reject(error);
   }
};

export const declareRequest = <U extends RequestMessageId, T extends ResponseMessageId, Args extends unknown[] = [], Type = ResultOf<T>>(
   requestId: U,
   responseId: T,
   ...[create, transform]: keyof RequestPayload<U> extends never
      ? [create?: (...args: Args) => RequestPayload<U>,
         transform?: (promise: Promise<Type>, resolve: (value: Type) => void, reject: (error: Error) => void) => Promise<Type>]
      : [create: (...args: Args) => RequestPayload<U>,
         transform?: (promise: Promise<Type>, resolve: (value: Type) => void, reject: (error: Error) => void) => Promise<Type>]
) => {
   const registry = getRequestRegistry<Type>(responseId);

   return (...args: Args): Promise<Type> => {
      registry.next += 1;
      const id = registry.next;

      let resolver!: PendingRequest<Type>;

      let promise = new Promise<Type>((resolve, reject) => {
         resolver = { resolve, reject };
         registry.resolvers.set(id, resolver);

         messageHandler.send({
            [requestId]: true,

            id,
            ...create?.(...args),
         } as RequestMessage<U>).catch(error => {
            if (isServerNotConnected(error)) {
               // Keep the request pending, it is sent again once the server reconnects.
               return;
            }

            registry.resolvers.delete(id);
            reject(error instanceof Error ? error : new Error(String(error)));
         });
      });

      const serverConnected = () => {
         if (!registry.resolvers.has(id)) {
            return;
         }

         messageHandler.send({
            [requestId]: true,

            id,
            ...create?.(...args),
         } as RequestMessage<U>).catch(error => {
            if (isServerNotConnected(error)) {
               return;
            }

            registry.resolvers.delete(id);
            resolver.reject(error instanceof Error ? error : new Error(String(error)));
         });
      };

      let resolved = false;
      promise.then(() => { resolved = true; }, () => undefined);

      if (!resolved) {
         window.addEventListener('serverConnected', serverConnected);

         promise = promise.finally(() => {
            window.removeEventListener('serverConnected', serverConnected);
         });
      }

      return transform ? transform(promise, resolver.resolve, resolver.reject) : promise;
   };
};

export const declareMessage = <U extends MessageId, Args extends unknown[] = []>(
   requestId: U,
   ...[create]: keyof MessagePayload<U> extends never
      ? [create?: (...args: Args) => MessagePayload<U>]
      : [create: (...args: Args) => MessagePayload<U>]
) => {
   return async (...args: Args): Promise<void> => {
      try {
         await messageHandler.send({
            [requestId]: true,

            ...create?.(...args),
         } as Message<U>, false);
      } catch (error) {
         if (!isServerNotConnected(error)) {
            throw error;
         }
      }
   };
};

/**
 * @brief Declare the registration of a message listener, usable from any module.
 *
 * The subscription goes through the shared handler, so a replayed message is delivered to
 * a listener that arrives late.
 *
 * @tparam U Message to listen to.
 *
 * @param messageId Message to listen to.
 *
 * @returns A function taking the callback and returning the matching unsubscriber.
 */
export const declareSubscription = <U extends MessageId>(messageId: U) => {
   return (callback: Callback<U>) => {
      messageHandler.subscribe(messageId, callback);

      return () => messageHandler.unsubscribe(messageId, callback);
   };
};


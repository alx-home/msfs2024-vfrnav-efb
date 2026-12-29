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

import { Button, Scroll } from "@alx-home/Utils";
import { Dispatch, createContext, ReactElement, SetStateAction, useEffect, useState, useContext, useMemo, PropsWithChildren } from 'react';

export type State = {
   installing: boolean,
   setInstalling: Dispatch<SetStateAction<boolean>>
};
export const PopupContext = createContext<State | undefined>(undefined);


let popupRef: Dispatch<SetStateAction<ReactElement | undefined>> | undefined = null;


export enum PopupPriority {
   Info = 0,
   Warning = 1,
   Error = 2,
   Fatal = 3
}

const currentPopup: {
   ref: ReactElement<unknown> | null,
   level: PopupPriority | null
} = { ref: null, level: null };

const popupProms = [{
   ref: Promise.resolve(),
   stack: null as ReactElement<unknown> | null,
   queue_size: 0
}, {
   ref: Promise.resolve(),
   stack: null as ReactElement<unknown> | null,
   queue_size: 0
}, {
   ref: Promise.resolve(),
   stack: null as ReactElement<unknown> | null,
   queue_size: 0
}, {
   ref: Promise.resolve(),
   stack: null as ReactElement<unknown> | null,
   queue_size: 0
}];

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const addPopup = (element: ReactElement<any>, priority: PopupPriority) => {
   const proms = popupProms[priority];

   ++proms.queue_size
   proms.ref = proms.ref.then(() =>
      new Promise<void>(resolve => {
         let close: (() => void) | 'steady' = resolve;
         if (element.props.close === 'steady') {
            close = 'steady';
         } else if (element.props.close) {
            close = () => {
               element.props.close()
               resolve()
            };
         }
         const popup = <element.type {...element.props} close={close} />;

         if (priority < (currentPopup.level ?? 0)) {
            // There is a higher priority popup ongoing go to the stack will be resume later by one of them
            console.assert(!proms.stack);
            proms.stack = popup
         } else {
            // We are the highest priority one 

            if (currentPopup.ref) {
               // There is already a lowest priority Popup : Get out !
               //  => it will be resumed later
               const currentProms = popupProms[currentPopup.level!];
               console.assert(!currentProms.stack);
               currentProms.stack = currentPopup.ref;
            }

            // => let's be displayed !
            currentPopup.level = priority;
            currentPopup.ref = popup;
            popupRef?.(popup)
         }
      }
      )
   ).then(() => {
      let level = currentPopup.level!;
      const currentProms = popupProms[level];

      currentProms.queue_size -= 1;
      if (currentProms.queue_size || level === 0) {
         // Nothing to do there is other promise with equal priority as ours queued
      } else {
         // Check if a lower priority popup has been stacked

         level -= 1;
         for (; level >= 0; --level) {
            const lowerProms = popupProms[level];

            if (lowerProms.stack) {
               // Found one => display it

               currentPopup.ref = lowerProms.stack;
               currentPopup.level = level as PopupPriority;
               lowerProms.stack = null;
               popupRef?.(currentPopup.ref)
               return;
            }
         }
      }

      // No popup => clean everything up
      currentPopup.ref = null;
      currentPopup.level = null;
      popupRef!(undefined);
   })
};

export const MessagePopup = ({ messages, close, title }: {
   title: ReactElement
   messages: string[] | string,
   close?: (() => void) | 'steady'
}) => {
   const Footer = useMemo(() =>
      (close && close !== 'steady') &&
      <div className='flex flex-row grow'>
         <Button active={true} onClick={close}>OK</Button>
      </div>
      , [close]);

   const message = useMemo(() =>
      (Array.isArray(messages) ? messages : [messages])
         .map((line, index) => <div className="flex flex-row grow" key={`${line}_${index}`}>
            {line}
         </div>)
      , [messages]);

   return <div className='flex flex-col grow'>
      {title}
      <div className='text-sm overflow-hidden my-5'>
         <Scroll>
            <div className="flex flex-col m-auto">
               {message}
            </div>
         </Scroll>
      </div>
      {Footer}
   </div>
};

export const LoadingPopup = ({ message, close, title }: {
   title: string
   message: string,
   close?: () => void
}) => {
   const { installing } = useContext(PopupContext)!;

   useEffect(() => {
      if (!installing) {
         close!()
      }
   }, [close, installing])

   return <div className='flex flex-col grow'>
      <div className='text-2xl text-blue-400'>{title}</div>
      <div className='text-sm overflow-hidden my-5'>
         <Scroll>
            <div dangerouslySetInnerHTML={{ __html: message }}></div>
         </Scroll>
      </div>
   </div>
};

window.display_warning = (messages: string[]) => {
   addPopup(<MessagePopup
      title={<div className='text-2xl text-yellow-500'>Warning !</div>}
      messages={messages}
   />, PopupPriority.Warning)
};

window.display_error = (messages: string[]) => {
   addPopup(<MessagePopup
      title={<div className='text-2xl text-red-700'>Error !</div>}
      messages={messages}
   />, PopupPriority.Error)
};

window.display_fatal = (messages: string[]) => {
   addPopup(<MessagePopup
      title={<div className='text-2xl text-red-700'>Fatal Error !</div>}
      messages={messages}
   />, PopupPriority.Fatal)
};

window.display_info = (messages: string[]) => {
   addPopup(<MessagePopup
      title={<div className='text-2xl text-blue-400'>Info</div>}
      messages={messages}
   />, PopupPriority.Info)
};

export const Popup = () => {
   const [popup, setPopup] = useState<ReactElement | undefined>(undefined);

   useEffect(() => {
      popupRef = setPopup;
      return () => popupRef = null
   }, []);

   return <div className={'absolute flex flex-col w-full h-full bg-opacity-80 bg-slate-600 z-50 justify-center'
      + (popup === undefined ? ' hidden' : '')
   }>
      <div className='flex flex-row box-border relative m-auto w-full max-w-2xl max-h-full'>
         <div className='flex flex-row grow bg-menu border-2 hover:border-msfs px-8 py-5 shadow-slate-950 shadow-md m-8 max-h-full'>
            <div className='flex flex-row grow overflow-hidden'>
               {popup ?? <></>}
            </div>
         </div>
      </div>
   </div>
}

export const PopupContextProvider = ({ children }: PropsWithChildren) => {
   const [installing, setInstalling] = useState(false);

   const PopupState = useMemo(() => ({
      installing,
      setInstalling
   }), [installing]);

   return <PopupContext.Provider
      value={PopupState}
   >
      {children}
   </PopupContext.Provider>
}
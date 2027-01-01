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

import { Button, EndSlot, Input, Scroll, SelectOption, Select } from "@alx-home/Utils";
import { PropsWithChildren, RefObject, SetStateAction, useCallback, useEffect, useRef, useState, useContext } from 'react';
import { addPopup, LoadingPopup, PopupContext } from "@common/Popup";
import { useTranslation } from '../i18n/I18nContext';

const Elem = ({ children }: PropsWithChildren) => {
   return <div className='flex flex-row bg-slate-800 px-5 py-4 mt-1 text-left h-16 col-span-2 grid grid-cols-subgrid items-center'>
      {children}
   </div>
}

const Path = ({ onClick, path, defaultValue, placeholder, onChange, validate: _validate, setIsValid, checkParent }: {
   onClick: (_value: string) => void,
   path: string,
   onChange: (_path: string) => void,
   defaultValue?: string,
   placeholder?: string,
   validate?: (_: string) => void,
   setIsValid?: (_: boolean) => void,
   checkParent?: boolean
}) => {
   const { t } = useTranslation();
   const ref = useRef<HTMLInputElement>(null);
   const callback = useCallback(() => onClick(ref.current!.value.length ? ref.current!.value : (defaultValue ?? path)), [onClick, defaultValue, path]);
   const validate = useCallback((candidate: string) => (
      checkParent ?
         window.parentExists(candidate) :
         window.exists(candidate))
      .then(exists => exists ? (_validate?.(candidate) ?? true) : false
      ), [_validate, checkParent]);

   return <div className='flex flex-col grow justify-center'>
      <div className="flex flex-col grow [&:has(.invalid)_:last-child]:opacity-100">
         <div className="flex flex-row transition-all [&>.invalid]:mt-[-10px] justify-end">
            <Input className='peer transition-all pr-0'
               active={true} value={path} ref={ref} defaultValue={defaultValue} placeholder={placeholder} onChange={onChange}
               validate={validate} setIsValid={setIsValid}  >
               <EndSlot>
                  <div className='[&>*]:border-0 [&>*]:hover:border-l-2 [&>*]:bg-slate-600 [&>*]:hover:bg-slate-700 [&>*]:h-full'>
                     <Button active={true} className='px-4'
                        onClick={callback}>...</Button>
                  </div>
               </EndSlot>
            </Input>
         </div>
         <div className="flex flex-row grow opacity-0 transition-all">
            <p className="pt-1 text-red-500 text-sm h-0">
               {t('body.invalidPath')}
            </p>
         </div>
      </div>
   </div>
}


type StartupOption = 'Login' | 'Startup' | 'Never';

const useFolder = ({ placeholder, initPath, autoSub }: {
   placeholder?: string,
   initPath?: string,
   autoSub?: string
}
) => {
   const [path, setPath] = useState(initPath ?? '');
   const [pathValid, setPathValid] = useState(true);
   const forcePath = useCallback((newPath: string) => {
      setPath(newPath)
   }, []);
   const askPath = useCallback(async (value: string) => {
      try {
         const result = await window.openFolder((autoSub && value.lastIndexOf('\\') > 0) ? value.substring(0, value.lastIndexOf('\\') + 1) : value)
         if (result && result !== '') {
            setPath(autoSub ? `${result}\\${autoSub}` : result);
            setPathValid(true);
         }
      } catch {
         // Cancel
      }
   }, [autoSub]);


   return {
      path, valid: pathValid, setValid: setPathValid, ask: askPath, set: forcePath, elem:
         <Path onClick={askPath} onChange={setPath} path={path} defaultValue=''
            placeholder={placeholder} setIsValid={setPathValid} checkParent={!!autoSub} />
   };
}

export const Body = ({ setCanContinue, validateRef }: {
   setCanContinue: (_setter: SetStateAction<boolean>) => void,
   validateRef: RefObject<(() => void) | null>
}) => {
   const { setInstalling } = useContext(PopupContext)!;
   const { t } = useTranslation();

   const { path: communityPath, valid: communityValid, set: setCommunityPath, elem: communityElem } = useFolder({ placeholder: t('body.communityPlaceholder'), autoSub: 'alexhome-msfs2024-vfrnav' });
   const { path: installPath, valid: installPathValid, set: setInstallPath, elem: installPathElem } = useFolder({ placeholder: t('body.serverPlaceholder'), autoSub: 'MSFS2024 VFRNav\' Server' });

   const [startupOption, setStartupOption] = useState<StartupOption>('Login');

   useEffect(() => {
      window.findCommunity().then(community => {
         if (community) {
            setCommunityPath(community);
         }
      }).catch(() => undefined);
   }, [setCommunityPath])

   useEffect(() => {
      window.defaultInstallPath().then(defaultInstallPath => {
         if (defaultInstallPath) {
            setInstallPath(defaultInstallPath);
         }
      }).catch(() => undefined);
   }, [setInstallPath])

   useEffect(() => {
      setCanContinue(communityValid && installPathValid);
   }, [communityValid, installPathValid, setCanContinue]);

   useEffect(() => {
      validateRef.current = () => {
         setInstalling(true);
         addPopup(<LoadingPopup title={t('body.installingTitle')} message={t('body.installingMessage')} />, 0)

         window.validate(startupOption, communityPath, installPath).then(() => {
            setInstalling(false);
         }).catch(() => { setInstalling(false); });
      }
   }, [communityPath, installPath, startupOption, validateRef, setInstalling, t]);

   return <div className='flex flex-row grow min-h-0 overflow-hidden'>
      <Scroll className='flex-col grow'>
         <div className='flex flex-col grow mx-auto min-w-[80%] max-w-6xl justify-center px-5 pb-4 gap-1'>
            <h2 className='mt-6 text-lg'>{t('body.infoTitle')}</h2>
            <blockquote className="p-4 border-s-4 border-gray-500 bg-gray-800">
               <div className='flex flex-col gap-y-3'>
                  <p className="text-sm italic font-medium leading-relaxed text-white">
                     {t('body.infoDescription1')}
                  </p>
                  <p className="text-sm italic font-medium leading-relaxed text-white">
                     {t('body.infoDescription2Line1')}<br />
                     {t('body.infoDescription2Line2')}
                  </p>
               </div>
            </blockquote>
            <h2 className='mt-4 text-lg'>{t('body.startupTitle')}</h2>
            <div className='grid grid-cols-[auto_1fr]'>
               <Elem>
                  <div className='m-auto mr-5 grow min-w-0'>{t('body.autoStartLabel')}</div>
                  <div className='flex flex-row justify-end'>
                     <div className='shrink'>
                        <Select value={startupOption} active={true} onChange={setStartupOption} className='pl-3'>
                           <SelectOption<StartupOption> id={'Login'}>{t('body.startupLogin')}</SelectOption>
                           <SelectOption<StartupOption> id={'Startup'}>{t('body.startupMsfs')}</SelectOption>
                           <SelectOption<StartupOption> id={'Never'}>{t('body.startupNever')}</SelectOption>
                        </Select>
                     </div>
                  </div>
               </Elem>
            </div>
            <h2 className='mt-4 text-lg'>{t('body.installPathTitle')}</h2>
            <div className='grid grid-cols-[auto_1fr]'>
               <Elem>
                  <div className='m-auto mr-4'>{t('body.addonLabel')}</div>
                  {communityElem}
               </Elem>
               <Elem>
                  <div className='m-auto mr-4'>{t('body.serverLabel')}</div>
                  {installPathElem}
               </Elem>
            </div>
         </div>
      </Scroll>
   </div>
}

const RunClosePopup = ({ resolve }: {
   resolve: (_: boolean | PromiseLike<boolean>) => void
}) => {
   const { t } = useTranslation();
   const abort = useCallback(() => {
      resolve(false);
   }, [resolve]);
   const startServer = useCallback(() => {
      resolve(true);
   }, [resolve]);

   return <div className='flex flex-col gap-y-5 grow'>
      <div className='text-2xl text-blue-400'>{t('popup.installSuccessTitle')}</div>
      <div className='text-sm gap-y-2 overflow-hidden'>
         <Scroll>
            <div>
               {t('popup.installSuccessMessage')}
            </div>
         </Scroll>
      </div>
      <div className='flex flex-row [&>*>*]:px-14'>
         <Button active={true} className="grow" onClick={startServer}>{t('popup.startServer')}</Button>
         <div className='flex flex-row [&>*]:bg-red-800 [&>*]:hover:bg-red-500 [&>*]:hover:border-white'>
            <Button active={true} onClick={abort}>{t('popup.close')}</Button>
         </div>
      </div>
   </div>
};

const WarningPopup = ({ resolve, close, messageKey, actionKey, path }: {
   resolve: (_: boolean | PromiseLike<boolean>) => void,
   close?: () => void,
   messageKey: 'popup.removingFolder' | 'popup.serverRunningMessage',
   actionKey: 'popup.continue' | 'popup.closeServer',
   path?: string
}) => {
   const { t } = useTranslation();
   const abort = useCallback(() => {
      resolve(false);
      close!();
   }, [close, resolve]);
   const validate = useCallback(() => {
      resolve(true);
      close!();
   }, [close, resolve]);

   return <div className='flex flex-col gap-y-5 grow'>
      <div className='text-2xl text-yellow-500'>{t('popup.warningTitle')}</div>
      <div className='text-sm gap-y-2 overflow-hidden'>
         <Scroll>
            <div className="flex flex-col">
               <div>{t(messageKey)}</div>
               {path !== undefined && <div>&ldquo;{path}&ldquo;</div>}
            </div>
         </Scroll>
      </div>
      <div className='flex flex-row [&>*>*]:px-14'>
         <Button active={true} className="grow" onClick={validate}>{t(actionKey)}</Button>
         <div className='flex flex-row [&>*]:bg-red-800 [&>*]:hover:bg-red-500 [&>*]:hover:border-white'>
            <Button active={true} onClick={abort}>{t('popup.cancel')}</Button>
         </div>
      </div>
   </div>
};

window.start_program = async (): Promise<boolean> => {
   let resolve: ((_: boolean | PromiseLike<boolean>) => void) | null = null;
   const promise = new Promise<boolean>(resolver => {
      resolve = resolver;
   });

   addPopup(<RunClosePopup resolve={resolve!} />, 1)

   return promise;
};

window.clean_path = async (path: string): Promise<boolean> => {
   let resolve: ((_: boolean | PromiseLike<boolean>) => void) | null = null;
   const promise = new Promise<boolean>(resolver => {
      resolve = resolver;
   });

   addPopup(<WarningPopup resolve={resolve!} messageKey="popup.removingFolder" actionKey="popup.continue" path={path} />, 1)

   return promise;
}

window.close_running_server_popup = async (): Promise<boolean> => {
   let resolve: ((_: boolean | PromiseLike<boolean>) => void) | null = null;
   const promise = new Promise<boolean>(resolver => {
      resolve = resolver;
   });

   addPopup(<WarningPopup resolve={resolve!} messageKey="popup.serverRunningMessage" actionKey="popup.closeServer" />, 1)

   return promise;
}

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

import { MouseContextProvider } from '@alx-home/Events';

import { Menu } from '@app/Menu';
import { useTranslation } from '@shared/i18n/I18nContext';
import { JSX, MouseEvent, ReactElement, Suspense, lazy, useMemo, useState } from 'react';
import { useEvent } from 'react-use-event-hook';

// Lazy load all page components to enable code-splitting
// Each page will be in its own chunk and loaded on demand
const ChartsPage = lazy(() => import('@pages/Charts/ChartsPage').then(m => ({ default: m.ChartsPage })));
const CreditsPage = lazy(() => import('@pages/Credits/CreditsPage').then(m => ({ default: m.CreditsPage })));
const MapPage = lazy(() => import('@pages/Map/MapPage').then(m => ({ default: m.MapPage })));
const SettingsPage = lazy(() => import('@pages/Settings/SettingsPage').then(m => ({ default: m.SettingsPage })));
const NavLogPage = lazy(() => import('@pages/NavLog/NavLogPage').then(m => ({ default: m.NavLogPage })));

import SettingsStoreInitializer from '@Settings/SettingsStore';
import { useFileDialogBusy } from '@Utils/FileDialogState';

import mapImg from '@efb-images/map.svg';
import navlogImg from '@efb-images/navlog.svg';

import settingsImg from '@alx-home/images/settings.svg';
import filesImg from '@alx-home/images/files.svg';
import creditsImg from '@alx-home/images/credits.svg';
import MapSettingsInitializer from '@pages/Map/MapSettings';

// Loading placeholder shown while page chunks are being loaded
const PageLoadingPlaceholder = () => {
  const { t } = useTranslation();

  return <div className='flex items-center justify-center w-full h-full text-gray-400'>{t('app.loading')}</div>;
};

export class Page {
  public readonly type: string = 'page';
  public readonly name: string;
  public readonly icon: JSX.Element;
  public readonly elem: JSX.Element;
  public readonly disabled?: boolean;

  constructor({ name, icon, elem, disabled }: {
    name: string,
    icon: JSX.Element,
    elem: JSX.Element,
    disabled?: boolean
  }) {
    this.name = name;
    this.icon = icon;
    this.elem = elem;
    this.disabled = disabled ?? false;
  }
};

export class Space {
  constructor({ name }: { name: string }) {
    this.name = name;
    this.elem = <div className='my-1' key={name}></div>;
  }

  public readonly name: string;
  public readonly type: string = 'space';
  public readonly elem: JSX.Element;
};

export const App = () => {
  const { t } = useTranslation();
  const [page, setPage] = useState<string>("map");
  const onClickCapture = useEvent((event: MouseEvent<HTMLDivElement>) => {
    if (event.detail > 0 && event.target instanceof Element) {
      event.target.closest('button')?.blur();
    }
  });

  const empty = useMemo(() => <></>, []);
  const [popup, setPopup] = useState<ReactElement>(empty);
  const fileDialogBusy = useFileDialogBusy();

  const pages: (Page | Space)[] = useMemo(() => [
    new Page({
      name: "map",
      icon: <img src={mapImg} alt={t('app.icon.map')} />,
      elem: <MapPage key="map" />
    }),
    new Page({
      name: "navlog",
      icon: <img src={navlogImg} alt={t('app.icon.navLog')} />,
      elem: <NavLogPage key="navlog" />,
    }),
    new Page({
      name: "charts",
      icon: <img src={filesImg} alt={t('app.icon.charts')} />,
      elem: <ChartsPage key="charts" />
    }),
    new Page({
      name: "settings",
      icon: <img src={settingsImg} alt={t('app.icon.settings')} />,
      elem: <SettingsPage key="settings" />
    }),
    new Space({
      name: "space1"
    }),
    new Page({
      name: "credits",
      icon: <img src={creditsImg} alt={t('app.icon.credits')} />,
      elem: <CreditsPage key="credits" />
    })
  ], [t]);


  return (
    <MouseContextProvider>
      <SettingsStoreInitializer setPopup={setPopup} emptyPopup={empty} setPage={setPage}>
        <MapSettingsInitializer>
          <div onClickCapture={onClickCapture} inert={popup === empty || fileDialogBusy}
            className={['fixed top-0 left-0 flex flex-col w-full h-full min-w-0 min-h-0 overflow-hidden bg-opacity-80 bg-slate-600 z-50 justify-center text-sm',
              popup === empty ? 'hidden' : ''
            ].filter(Boolean).join(' ')}>
            <div className='flex flex-col box-border relative m-auto w-full min-w-0 min-h-0 max-w-4xl max-h-full'>
              <div className='flex flex-row grow min-w-0 min-h-0 overflow-hidden bg-menu border-2 hover:border-msfs px-3 py-3 sm:px-8 sm:py-5 [@media(max-height:600px)]:py-3 shadow-slate-950 shadow-md m-2 sm:m-8 [@media(max-height:600px)]:my-2 max-h-full'>
                <div className='flex flex-row grow min-w-0 min-h-0 overflow-auto overscroll-contain'>
                  {popup}
                </div>
              </div>
            </div>
          </div>
          <div key='home' className='flex flex-row w-full h-full min-w-0 min-h-0 overflow-hidden'
            inert={popup !== empty || fileDialogBusy} onClickCapture={onClickCapture}>
            <Menu pages={pages} setPage={setPage} activePage={page} />
            {pages.map(elem =>
              <div className='flex grow max-w-full min-w-0 min-h-0 overflow-hidden' key={elem.name} style={{ display: elem.name === page ? '' : 'none' }}>
                <Suspense fallback={<PageLoadingPlaceholder />}>
                  {elem.elem}
                </Suspense>
              </div>
            )}
          </div>
          {
            fileDialogBusy &&
            <div className='fixed top-0 left-0 w-full h-full z-[60] bg-slate-600 bg-opacity-60' aria-hidden='true' />
          }
        </MapSettingsInitializer>
      </SettingsStoreInitializer>
    </MouseContextProvider>
  );
};

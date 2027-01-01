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

import { Scroll } from "@alx-home/Utils";
import { useTranslation } from "@shared/i18n/I18nContext";

import { PropsWithChildren } from "react";


const Section = ({ children, title }: PropsWithChildren<{
  title: string
}>) => {
  return <ul className={"group [&>*:not(:first-child)]:inter-light transition transition-std"
    + ' flex flex-col shrink-0 p-5 px-4 sm:px-20 first:pt-16 last:pb-16 text-sm hover:bg-item-hocus hover:text-slate-700'
    + ' [&>*:not(:first-child)]:mt-[0.5rem] [&>*]:text-center [&>*:not(:first-child)]:flex [&>*:not(:first-child)]:flex-row [&>*:not(:first-child)]:justify-center'
  }>
    <h1 className="mb-4 text-xl">{title}</h1>
    {children}
  </ul>;
};

export const CreditsPage = () => {
  const { t } = useTranslation();

  return <div className="flex grow p-2 sm:p-12 min-w-0 min-h-0 overflow-hidden align-middle justify-center max-h-full">
    <div className={"flex flex-col m-auto min-w-0 min-h-0 max-w-full max-h-full overflow-hidden transition transition-std shadow-md rounded-sm border-2 bg-gray-700 border-gray-900 hocus:border-msfs"}>
      <Scroll className="flex flex-col">
        <Section title='OpenLayer'>
          <li>
            ©<a href="https://github.com/openlayers/openlayers/blob/main/LICENSE.md" target="_blank" rel="noreferrer">openlayers</a>.
          </li>
        </Section>
        <Section title='OpenLayer Layers'>
          <li>
            ©<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors.
          </li>
          <li>
            2024 Microsoft Corporation.
          </li>
          <li>
            Microsoft <a className="ol-attribution-bing-tos" href="https://www.microsoft.com/maps/product/terms.html" target="_blank" rel="noreferrer">{t('credits.termsOfUse')}</a>.
          </li>
          <li>
            Earthstar Geographics  SIO.
          </li>
          <li>
            ©2024 TomTom.
          </li>
        </Section>
        <Section title="MSFS2024 VFRNav'">
          <li>
            {t('credits.version')} {__VERSION__}
          </li>
          <li>
            ©<a href="https://github.com/alx-home/msfs2024-vfrnav-efb/blob/master/LICENSE" target="_blank" rel="noreferrer">MSFS2024 VFRNav&apos;</a>.
          </li>
        </Section>
      </Scroll>
    </div>
  </div >;
}
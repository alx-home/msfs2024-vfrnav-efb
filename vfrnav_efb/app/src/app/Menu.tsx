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

import { Page, Space } from "@app/App";
import { ServerState } from "@pages/Map/ServerState";
import { memo, useRef } from "react";
import { useEvent } from "react-use-event-hook";

const MenuButton = memo(function MenuButtonComponent({ page, active, onSelect }: {
  page: Page,
  active: boolean,
  onSelect: (_name: string) => void
}) {
  const ref = useRef<HTMLButtonElement | null>(null);
  // Stable handlers: the row is memoized, so raw lambdas would defeat it.
  const select = useEvent(() => onSelect(page.name));
  const blur = useEvent(() => ref.current?.blur());

  return <button
    disabled={page.disabled}
    className={`shadow-md mx-auto border-r-transparent transition-colors group flex min-w-0 cursor-pointer`
      + ` w-[var(--button-width)] h-[var(--button-height)]`
      + ` items-center rounded-[2px] text-left text-sm border-l-[0.12em]${active ? ' bg-active-item border-l-white' : ' bg-item border-l-msfs'
      }${page.disabled ? ' opacity-30' : (' hocus:bg-item-hocus hocus:text-gray-600')}`}
    onClick={select}
    ref={ref}
    onMouseUp={blur}>
    <div className="flex flex-row w-full">
      {{
        ...page.icon, props: {
          ...page.icon.props,
          className: (`h-[0.95em] w-[0.95em] shrink-0 m-auto ${page.disabled ? '' : 'group-hocus:invert-0 '}${active ? '' : 'invert '}${page.icon.props.className ?? ''}`)
        }
      }}
    </div>
  </button>;
});

export const Menu = ({ setPage, pages, activePage }: { pages: (Page | Space)[], setPage: (_page: string) => void, activePage: string }) => {
  return <div className={`relative z-10 shrink-0 min-w-0 bg-menu shadow-smd flex flex-col${__MSFS_EMBEDED__ ?
    ' [&_*]:text-[calc(1rem*var(--dpi-scale))] text-[calc(1rem*var(--dpi-scale))]'
    : ' [&_*]:text-[calc(1.5rem*var(--dpi-scale))] text-[calc(1.5rem*var(--dpi-scale))]'
    } [&>*]:mb-[--menu-margin] w-[2.5em] first:pt-[var(--menu-padding)]`
  }>
    {pages.map(_page => _page.type === 'page'
      ? <MenuButton key={_page.name} page={_page as Page} active={_page.name === activePage} onSelect={setPage} />
      : _page.elem
    )}
    <ServerState />
  </div>;
}

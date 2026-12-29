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

import { Children, isValidElement, PropsWithChildren, ReactElement, ReactNode, useMemo, useState } from "react";
import { isLegend } from "./Legend";
import { Item } from "./Item";
import { useEvent } from 'react-use-event-hook';

export const isItem = <T,>(child: unknown): child is ReactElement<PropsWithChildren<T>> => {
   if (!isValidElement(child)) {
      return false;
   }

   return true
};

type Props = PropsWithChildren<{
   name: string,
   category?: string,
   // Called with the reset signal for children that own their reset logic themselves,
   // such as a group of raw widgets instead of *Item wrappers.
   onReset?: () => void,
   /** @brief Settings this section edits, when its rows declare none of their own. */
   setting?: string | readonly string[]
}>;
/** @brief Paths a row declares, the very ones its own toggles write. */
type RowSettings = {
   sync?: readonly string[]
};

/** @brief Rows computing their paths from their own props, such as a layer key. */
type SyncDeclaring = {
   syncPaths?: (_props: Record<string, unknown>) => readonly string[]
};

/**
 * @brief Settings a section groups, read from the paths its rows declare.
 *
 * A row states the paths it edits (`sync`) or how to derive them from its own props
 * (`syncPaths`), the same list it hands to its own toggles, so a section never has to list
 * its settings by hand: adding a row to it is enough for the row to be driven by the section
 * toggles, and each row keeps reflecting its own state.
 *
 * @param children Rows of the section.
 *
 * @returns The declared paths, deduplicated, empty when the rows declare none.
 */
const syncOfChildren = (children: ReactNode): string[] => {
   const found = new Set<string>();

   for (const child of Children.toArray(children)) {
      if (isValidElement<RowSettings>(child)) {
         const type = child.type as unknown as SyncDeclaring;
         const declared = child.props.sync
            ?? type.syncPaths?.(child.props)
            ?? [];

         for (const path of declared) {
            found.add(path);
         }
      }
   }

   return [...found];
};

export const Items = ({ children, name, category, onReset, setting }: Props) => {
   // An incrementing token rather than a boolean: children apply their defaults when
   // it changes, so the signal never has to be cleared in an effect afterwards.
   const [resetToken, setResetToken] = useState(0);
   const resetCallback = useEvent(() => {
      setResetToken(token => token + 1);
      onReset?.();
   });
   // The hook always runs; an explicit setting simply wins over the deduced ones.
   const deduced = useMemo(() => syncOfChildren(children), [children]);
   const selectedSetting = setting as string | string[] | undefined;
   let sync = deduced;
   if (selectedSetting !== undefined) {
      sync = Array.isArray(selectedSetting) ? selectedSetting : [selectedSetting];
   }
   const childs = useMemo(() =>
      Children.toArray(children).filter(child => isItem(child)).map(child => {
         if (isLegend(child)) {
            return child
         } else {
            return <child.type key={child.key} resetToken={resetToken} className="flex flex-row my-auto" {...child.props}>
               {child.props.children}
            </child.type>
         }
      }
      ), [children, resetToken]);

   // The toggles of a section drive the rows it groups: each row shows the state of its own
   // setting when it has a reset of its own, and the section shows the state they all agree
   // on, switching every one of them at once. Its own header stays pinned while they scroll.
   return <Item name={name} category={category} onReset={resetCallback} sync={sync} sticky={true}>
      {childs}
   </Item>;
}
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

import { Children, isValidElement, PropsWithChildren, ReactElement, useMemo, useState } from "react";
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
   onReset?: () => void
}>;
export const Items = ({ children, name, category, onReset }: Props) => {
   // An incrementing token rather than a boolean: children apply their defaults when
   // it changes, so the signal never has to be cleared in an effect afterwards.
   const [resetToken, setResetToken] = useState(0);
   const resetCallback = useEvent(() => {
      setResetToken(token => token + 1);
      onReset?.();
   });
   const childs = useMemo(() =>
      Children.toArray(children).filter(child => isItem(child)).map((child) => {
         if (isLegend(child)) {
            return child
         } else {
            return <child.type key={child.key} resetToken={resetToken} className="flex flex-row my-auto" {...child.props}>
               {child.props.children}
            </child.type>
         }
      }
      ), [children, resetToken]);

   return <Item name={name} category={category} onReset={resetCallback}>
      {childs}
   </Item>;
}
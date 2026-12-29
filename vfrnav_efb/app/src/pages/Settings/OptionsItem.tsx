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

import { PropsWithChildren, useMemo, Children, isValidElement, ReactElement } from 'react';
import { Item } from "./Item";
import { Select, SelectOption, SelectOptionProps } from "@alx-home/Utils";

import { useEvent } from 'react-use-event-hook';

export type OptionsItemProps<Id> = PropsWithChildren<{
   name: string,
   category?: string,
   defaultValue?: Id,
   value: Id,
   onChange: (_value: Id) => void,
   disabled?: boolean,
   /** @brief Settings edited, as leaf paths: the toggles of the row control them. */
   sync?: readonly string[]
}>;

export const OptionsItem = <Id,>({ children, name, category, value, defaultValue, onChange, disabled, sync = [] }: OptionsItemProps<Id>) => {
   const childs = useMemo(() =>
      Children.toArray(children)
         .filter(child => isValidElement(child))
         .filter(child => child.type === SelectOption<Id>) as ReactElement<SelectOptionProps<Id>>[], [children]);

   const reset = useEvent(
      () => onChange(defaultValue ?? (childs[0].props.id))
   );

   return <Item name={name} category={category} onReset={reset} sync={sync}>
      <Select active={!(disabled ?? false)} value={value} onChange={onChange}>
         {childs}
      </Select>
   </Item>;
}
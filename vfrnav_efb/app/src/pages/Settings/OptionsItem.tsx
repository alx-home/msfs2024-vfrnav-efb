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

import { PropsWithChildren, useMemo, useState, Children, isValidElement, ReactElement, useEffect } from 'react';
import { Item } from "./Item";
import { Select, SelectOption, SelectOptionProps } from "@alx-home/Utils";

export type OptionsItemProps<Id> = PropsWithChildren<{
   name: string,
   category?: string,
   defaultValue?: Id,
   value: Id,
   onChange: (_value: Id) => void,
   disabled?: boolean
}>;

export const OptionsItem = <Id,>({ children, name, category, value, defaultValue, onChange, disabled }: OptionsItemProps<Id>) => {
   const childs = useMemo(() =>
      Children.toArray(children)
         .filter(child => isValidElement(child))
         .filter(child => child.type === SelectOption<Id>) as ReactElement<SelectOptionProps<Id>>[], [children]);

   const [reset, setReset] = useState(false);
   const resetCallback = useMemo(() => () => setReset(true), [setReset]);

   useEffect(() => {
      if (reset) {
         setReset(false);
         onChange(defaultValue ?? (childs[0].props.id));
      }
   }, [childs, reset, setReset, onChange, defaultValue]);

   return <Item name={name} category={category} onReset={resetCallback}>
      <Select active={!(disabled ?? false)} value={value} onChange={onChange}>
         {childs}
      </Select>
   </Item>;
}
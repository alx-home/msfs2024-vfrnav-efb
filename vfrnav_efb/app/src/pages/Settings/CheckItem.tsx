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

import { PropsWithChildren } from "react";
import { Item } from "./Item";
import { CheckBox } from "@alx-home/Utils";

import { useEvent } from 'react-use-event-hook';

export const CheckItem = ({ children, name, category, value, defaultValue, onChange, disabled, sync = [] }: PropsWithChildren<{
   name: string,
   category?: string,
   defaultValue?: boolean,
   value: boolean,
   onChange: (_checked: boolean) => void,
   disabled?: boolean,
   /** @brief Settings edited, as leaf paths: the toggles of the row control them. */
   sync?: readonly string[]
}>) => {
   // The checkbox is fully controlled by `value`, so applying the default through
   // `onChange` is enough: no reset signal has to travel down to the widget.
   const reset = useEvent(() => onChange(defaultValue ?? false));
   const inert = disabled ?? false;

   // A disabled row is dimmed as a whole — title included — and cannot be operated, while
   // still showing the value it holds: `Item` takes care of that for every row.
   return <Item name={name} category={category} onReset={reset} sync={sync} disabled={inert}>
      <CheckBox active={!inert} className="flex flex-row my-auto" value={value} defaultValue={defaultValue} onChange={onChange}>
         <div className="flex grow my-auto whitespace-pre-line">
            {children}
         </div>
      </CheckBox>
   </Item>;
}
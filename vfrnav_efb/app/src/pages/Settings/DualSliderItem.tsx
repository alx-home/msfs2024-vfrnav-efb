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

import { Children, isValidElement, PropsWithChildren, useMemo } from "react";
import { Item } from "./Item";
import { DualSlider } from "@alx-home/Utils";
import { useEvent } from 'react-use-event-hook';

export const DualSliderItem = ({ name, category, className, onChange, defaultValue, value, range, children, sync = [] }: PropsWithChildren<{
   name: string,
   category?: string,
   className?: string,
   defaultValue?: {
      min: number,
      max: number
   },
   value: {
      min: number,
      max: number
   },
   range: { min: number, max: number },
   onChange: (_min: number, _max: number) => void,
   /** @brief Settings edited, as leaf paths: the toggles of the row control them. */
   sync?: readonly string[]
}>) => {
   const childs = useMemo(() => Children.toArray(children), [children]);
   const reset = useEvent(
      () => onChange(defaultValue?.min ?? range.min, defaultValue?.max ?? range.max)
   );

   return <Item name={name} category={category} onReset={reset} sync={sync}>
      {childs.filter(child => isValidElement<{ type: string }>(child) ? child.props.type !== 'Error' : true)}
      <DualSlider defaultValue={defaultValue} value={value} className={"max-w-3xl peer " + (className ?? '')}
         onChange={onChange} active={true} range={range} />
   </Item>;
}
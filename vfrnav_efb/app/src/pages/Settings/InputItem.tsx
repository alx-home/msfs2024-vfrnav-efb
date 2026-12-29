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

import { Children, HTMLInputTypeAttribute, isValidElement, PropsWithChildren, useEffect, useMemo, useRef } from "react";
import { Item } from "./Item";
import { Input } from "@alx-home/Utils";
import { useEvent } from 'react-use-event-hook';

export type InputMode = "email" | "search" | "tel" | "text" | "url" | "none" | "numeric" | "decimal";

export const InputItem = ({ children, name, category, placeholder, pattern, className, type, inputMode, validate, onChange, value, sync = [] }: PropsWithChildren<{
   name: string,
   category?: string,
   placeholder?: string,
   pattern?: string,
   className?: string,
   value?: string,
   inputMode?: InputMode,
   validate?: (_value: string, _blur: boolean) => Promise<boolean>,
   type?: HTMLInputTypeAttribute,
   onChange?: (_value: string) => void,
   /** @brief Settings edited, as leaf paths: the toggles of the row control them. */
   sync?: readonly string[]
}>) => {
   const childs = useMemo(() => Children.toArray(children), [children]);
   const inputRef = useRef<HTMLInputElement | null>(null);
   // The field is uncontrolled: the widget is given no `value` prop, so it never echoes the
   // value it receives back through `onChange` (that echo republished the adopted value and
   // fought the synchronisation). Its DOM is written here instead, after render.
   //
   // While the user is typing, the field keeps what was typed: the values arriving in the
   // meantime are stashed and applied on blur, so a peer update is never lost and never pulls
   // the text from under the cursor. Focus is tracked with its own listeners rather than with
   // `document.activeElement`: an input keeps the focus when clicking a plain element, so a
   // field would otherwise stay "being edited" forever and stop following the settings.
   const editing = useRef(false);
   const pending = useRef<string | null>(null);
   const latest = useRef<string>('');

   useEffect(() => {
      const input = inputRef.current;

      if (!input) {
         return undefined;
      }

      const onFocus = () => {
         editing.current = true;
         pending.current = null;
      };
      const onBlur = () => {
         editing.current = false;

         // The text is brought back to what the settings hold: the value a peer sent while
         // the field had the focus, or the value this client typed once the settings have
         // normalised it (a cleared number is replaced by its default, for instance).
         const blurValue = pending.current ?? latest.current;
         pending.current = null;

         if (input.value !== blurValue) {
            input.value = blurValue;
         }
      };

      input.addEventListener('focus', onFocus);
      input.addEventListener('blur', onBlur);

      return () => {
         input.removeEventListener('focus', onFocus);
         input.removeEventListener('blur', onBlur);
      };
   }, []);

   useEffect(() => {
      latest.current = value ?? '';

      if (editing.current) {
         pending.current = latest.current;
         return;
      }

      const input = inputRef.current;

      if (input && (input.value !== latest.current)) {
         input.value = latest.current;
      }
   }, [value]);

   // Resetting stores an empty text, synchronised like any other value: the field shows its
   // placeholder and the other clients receive the same empty text.
   const reset = useEvent(() => onChange?.(''));

   return <Item name={name} category={category} onReset={reset} sync={sync}>
      {childs.filter(child => isValidElement<{ type: string }>(child) ? child.props.type !== 'Error' : true)}
      <Input ref={inputRef} defaultValue={value}
         className={"max-w-3xl peer " + (className ?? '')} validate={validate}
         onChange={onChange} inputMode={inputMode} type={type} active={true} placeholder={placeholder} pattern={pattern} />
      <div className="no-margin hidden h-0 peer-[.invalid]:flex">
         <p className="pl-8 pt-1 text-red-500 text-sm">
            {childs.filter(child => isValidElement<{ type: string }>(child) && child.props.type === 'Error')}
         </p>
      </div>
   </Item>;
}
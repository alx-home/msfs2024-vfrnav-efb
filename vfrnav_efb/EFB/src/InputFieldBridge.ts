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

/**
 * @brief Make keyboard input reach the app's text fields inside the integrated EFB.
 *
 * The EFB OS only routes the keyboard to a text field that follows its input protocol, and it
 * does not deliver the key the same way a browser does:
 *
 * - Focusing a field must ask the EFB to grab the keys (`UINavigation.lockFocus = true`,
 *   `UINavigation.askGrabKeys()`) and trigger `FOCUS_INPUT_FIELD`. Without it the simulator
 *   keeps the keyboard for the game and the iframe receives nothing at all.
 * - While a field is focused, the EFB sends ordinary `keydown`/`keyup` events (with `keyCode`
 *   but no `key`) for letters, but the validation key (Return) is swallowed: only a stray
 *   `keypress` (keyCode 13) reaches the DOM, so the app's Enter handlers never run.
 *
 * The bridge runs in the EFB shell, which owns `Coherent` and `UINavigation`. It watches the app
 * iframe for text field focus, performs the handshake, translates the Return `keypress` into a
 * proper Enter `keydown` + `keyup`, handles text and blur sent by the EFB OS, and releases the
 * keys on blur. The app components keep their browser key handlers untouched.
 */

const KEY_ENTER = "Enter";
const KEY_ENTER_CODE = 13;

/** @brief Radix of the random suffix given to a field that has no id yet. */
const FIELD_ID_RADIX = 36;
/** @brief Length of that suffix: enough to tell the focused fields of a page apart. */
const FIELD_ID_LENGTH = 8;

/** @brief Input types that never take typed text, and so never need the protocol. */
const NON_TEXT_INPUT_TYPES = new Set([
   "button", "checkbox", "color", "file", "hidden", "image", "radio", "range", "reset", "submit"
]);

/**
 * @brief Identifier given to a focused field that has none.
 *
 * The EFB protocol identifies the focused field by its `id`, which a React input may not set.
 *
 * @returns A fresh identifier, unique on the page.
 */
const nextFieldId = () =>
   Math.random().toString(FIELD_ID_RADIX).slice(2, 2 + FIELD_ID_LENGTH);

/** @brief Navigation facade the EFB OS exposes to grab and release the keyboard. */
export interface InputNavigation {
   lockFocus: boolean;
   askGrabKeys: () => void;
   releaseKeys?: () => void;
}

export interface InputCoherent {
   trigger: (_name: string, ..._args: unknown[]) => void;
   on: (_name: string, _callback: (..._args: unknown[]) => void) => unknown;
   off: (_name: string, _callback: (..._args: unknown[]) => void) => void;
}

export interface InputFieldBridgeOptions {
   /** @brief Simulator engine of the EFB view. */
   coherent: InputCoherent;
   /** @brief EFB OS navigation facade, undefined outside the EFB. */
   getNavigation: () => InputNavigation | undefined;
   /** @brief Document of the app iframe, read on every sync so reloads are handled. */
   getDocument: () => Document | null;
   /** @brief Dispatches the global `InputFieldFocused` event the EFB OS listens to. */
   dispatchInputFocused: () => void;
}

export interface InputFieldBridge {
   /** @brief Attach to the current iframe document, detaching from the previous one. */
   sync: () => void;
   /** @brief Unregister everything and end any focus session. */
   destroy: () => void;
}

/**
 * @brief Tell whether an element accepts typed text.
 *
 * @param element Element that received focus.
 *
 * @returns Whether the simulator should be told a text field is focused.
 */
export const isTextField = (element: Element | null): element is HTMLElement => {
   const tag = element?.tagName?.toUpperCase();

   if (tag === "TEXTAREA") {
      return true;
   }

   if (tag !== "INPUT") {
      return false;
   }

   const type = ((element as HTMLInputElement).type || "text").toLowerCase();

   return !NON_TEXT_INPUT_TYPES.has(type);
};

/**
 * @brief Add a keyboard member the engine did not set from the event init.
 *
 * The simulator engine is an old WebKit/Blink build: it populates keyboard events with
 * `keyCode` but no `key`, while React reads `key` first and only falls back to `keyCode`. The
 * forwarded events carry both, so both React handlers (`event.key`) and legacy handlers
 * (`event.keyCode`) see the forwarded key.
 *
 * @param event Keyboard event to complete.
 * @param name Member to set.
 * @param value Value of the member.
 */
const defineKeyboardMember = (event: Event, name: string, value: unknown) => {
   try {
      Object.defineProperty(event, name, { value, configurable: true });
   } catch {
      // The member cannot be overridden on this engine: its native value stays.
   }
};

/** @brief Keyboard members of the legacy engine, absent from the modern typings. */
interface LegacyKeyboardEvent {
   key?: string | null;
   keyCode?: number;
   which?: number;
}

/**
 * @brief Create the keyboard event an engine constructor may not provide.
 *
 * Modern engines build it with the `KeyboardEvent` constructor. The legacy engine of the EFB
 * exposes that constructor but ignores its init dictionary on some builds; when it throws, a
 * plain `Event` carries the same `type`, and the keyboard members are then added by hand.
 *
 * @param view Window of the document the event belongs to.
 * @param type Event type (`keydown` or `keyup`).
 * @param key Logical key name.
 *
 * @returns The event, ready for its keyboard members to be completed.
 */
const createKeyboardEvent = (
   view: (Window & typeof globalThis) | null | undefined, type: string, key: string
): Event => {
   const KeyboardEventConstructor = view?.KeyboardEvent;

   if (typeof KeyboardEventConstructor === "function") {
      try {
         return new KeyboardEventConstructor(type, { key, bubbles: true, cancelable: true });
      } catch {
         // The engine rejects the constructor: fall back to a plain Event completed below.
      }
   }

   const EventConstructor = typeof view?.Event === "function" ? view.Event : Event;

   return new EventConstructor(type, { bubbles: true, cancelable: true });
};

/**
 * @brief Forward a key press into the app as a DOM `keydown` followed by a `keyup`.
 *
 * Both events are dispatched because the app validates on `keyup` (its shared Input widget)
 * and handles Enter on `keydown` (the suggestion lists).
 *
 * @param target Focused field of the app iframe.
 * @param key Logical key name.
 * @param keyCode Legacy key code.
 */
const forwardKey = (target: HTMLElement, key: string, keyCode: number) => {
   const view = target.ownerDocument?.defaultView;

   for (const type of ["keydown", "keyup"]) {
      const event = createKeyboardEvent(view, type, key);
      const legacy = event as unknown as LegacyKeyboardEvent;

      if (legacy.key !== key) {
         defineKeyboardMember(event, "key", key);
      }
      if (legacy.keyCode !== keyCode) {
         defineKeyboardMember(event, "keyCode", keyCode);
      }
      if (legacy.which !== keyCode) {
         defineKeyboardMember(event, "which", keyCode);
      }

      target.dispatchEvent(event);
   }
};

/**
 * @brief Write a value into a field the way a user edit does.
 *
 * React tracks the `value` property of the fields it renders with its own setter, so assigning
 * `field.value` would be seen as untouched and its `onChange` would not fire. Calling the
 * prototype setter updates the engine value without updating that tracker, and the following
 * `input` event then reaches React's `onChange`.
 *
 * @param field Field to fill.
 * @param value Text written into it.
 */
const setFieldValue = (field: HTMLElement, value: string) => {
   const ownerDocument = field.ownerDocument;
   const view = ownerDocument?.defaultView;
   const prototype = field.tagName?.toUpperCase() === "TEXTAREA"
      ? view?.HTMLTextAreaElement?.prototype
      : view?.HTMLInputElement?.prototype;
   const setter = prototype ? Object.getOwnPropertyDescriptor(prototype, "value")?.set : undefined;

   if (setter) {
      setter.call(field, value);
      return;
   }

   (field as HTMLInputElement).value = value;
};

/**
 * @brief Notify the app that the value of a field changed.
 *
 * @param field Field whose value was written.
 */
const dispatchValueEvents = (field: HTMLElement) => {
   const ownerDocument = field.ownerDocument;
   const view = ownerDocument?.defaultView;
   const EventConstructor = view?.Event ?? Event;

   field.dispatchEvent(new EventConstructor("input", { bubbles: true }));
   field.dispatchEvent(new EventConstructor("change", { bubbles: true }));
};

/**
 * @brief Create the bridge between the EFB input protocol and the app iframe.
 *
 * @param options Engine, navigation facade, iframe document source and focus event dispatcher.
 *
 * @returns The bridge to sync with iframe loads and destroy with the view.
 */
export const createInputFieldBridge = (options: InputFieldBridgeOptions): InputFieldBridge => {
   const {
      coherent,
      getNavigation,
      getDocument,
      dispatchInputFocused
   } = options;

   let document: Document | null = null;
   let focusedField: HTMLElement | null = null;
   let destroyed = false;

   /**
    * @brief Translate the simulator's Return `keypress` into a real Enter key.
    *
    * The EFB sends only a `keypress` with keyCode 13 for Return while a field is focused, so
    * React's `onKeyDown`/`onKeyUp` never see it. The event is stopped and re-dispatched as
    * `keydown` then `keyup`, the sequence a browser produces.
    *
    * @param event Keypress event seen in the app document.
    */
   const onKeyPress = (event: Event) => {
      const legacy = event as unknown as LegacyKeyboardEvent;
      const keyCode = legacy.keyCode || legacy.which;

      if (keyCode !== KEY_ENTER_CODE) {
         return;
      }

      const target = focusedField ?? (event.target as HTMLElement | null);

      if (!target) {
         return;
      }

      event.preventDefault();
      event.stopPropagation();
      forwardKey(target, KEY_ENTER, KEY_ENTER_CODE);
   };

   const onMousePressOutsideView = () => {
      blurFocused();
   };

   /**
    * @brief Handle the text the EFB OS injects into the focused field.
    *
    * @param text Text sent by the EFB OS.
    */
   const onSetInputTextFromOS = (text: unknown) => {
      const field = focusedField;

      if (!field) {
         return;
      }

      const value = typeof text === "string" ? text : "";

      setFieldValue(field, value);
      dispatchValueEvents(field);
      forwardKey(field, KEY_ENTER, KEY_ENTER_CODE);
      blurFocused();
   };

   function releaseNavigation() {
      const navigation = getNavigation();

      if (!navigation) {
         return;
      }

      navigation.lockFocus = false;
      navigation.releaseKeys?.();
   }

   function endSession() {
      const field = focusedField;

      if (!field) {
         return;
      }

      focusedField = null;

      coherent.off("mousePressOutsideView", onMousePressOutsideView);
      coherent.off("SetInputTextFromOS", onSetInputTextFromOS);

      try {
         coherent.trigger("UNFOCUS_INPUT_FIELD", field.id);
      } catch {
         // Focus state is lost if the view was already torn down.
      }

      releaseNavigation();
   }

   function blurFocused() {
      const field = focusedField;

      if (!field) {
         return;
      }

      if (typeof field.blur === "function") {
         field.blur();
      }

      // The engine does not dispatch `focusout` when the focused element is hidden or removed.
      if (focusedField === field) {
         endSession();
      }
   }

   function startSession(field: HTMLElement) {
      if (destroyed || (focusedField === field)) {
         return;
      }

      if (focusedField) {
         endSession();
      }

      focusedField = field;

      if (!field.id) {
         field.id = `vfrnav-input-${nextFieldId()}`;
      }

      const navigation = getNavigation();

      if (navigation) {
         navigation.lockFocus = true;
         navigation.askGrabKeys();
      }

      dispatchInputFocused();

      coherent.trigger("FOCUS_INPUT_FIELD", field.id, "", "", "", (field as HTMLInputElement).type === "number");
      coherent.on("mousePressOutsideView", onMousePressOutsideView);
      coherent.on("SetInputTextFromOS", onSetInputTextFromOS);
   }

   const onFocusIn = (event: Event) => {
      const target = event.target as Element | null;

      if (isTextField(target)) {
         startSession(target);
      }
   };

   const onFocusOut = (event: Event) => {
      if (event.target === focusedField) {
         endSession();
      }
   };

   function detachDocument() {
      if (!document) {
         return;
      }

      document.removeEventListener("focusin", onFocusIn);
      document.removeEventListener("focusout", onFocusOut);
      document.removeEventListener("keypress", onKeyPress);
      document = null;
   }

   function sync() {
      if (destroyed) {
         return;
      }

      const current = getDocument();

      if (current === document) {
         return;
      }

      endSession();
      detachDocument();

      if (!current) {
         return;
      }

      document = current;
      document.addEventListener("focusin", onFocusIn);
      document.addEventListener("focusout", onFocusOut);
      document.addEventListener("keypress", onKeyPress);

      const active = current.activeElement;

      if (isTextField(active)) {
         startSession(active);
      }
   }

   function destroy() {
      if (destroyed) {
         return;
      }

      destroyed = true;
      endSession();
      detachDocument();
   }

   return { sync, destroy };
};

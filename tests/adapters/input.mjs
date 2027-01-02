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


const PROCESS_ARGV_MODULE_INDEX = 3;

import { pathToFileURL } from "node:url";
process.env.TSX_DISABLE_CACHE = "1";
const { tsImport } = await import("tsx/esm/api");
const source = await tsImport(pathToFileURL(process.argv[PROCESS_ARGV_MODULE_INDEX]).href, import.meta.url);
const { createInputFieldBridge, isTextField } = source;

const observations = [];
const observe = value => observations.push(JSON.stringify(value));

/** @brief Common behaviour of the fake DOM events: cancellable and stoppable. */
class FakeEvent {
  constructor(type, init = {}) {
    this.type = type;
    Object.assign(this, init);
    this.defaultPrevented = false;
    this.propagationStopped = false;
  }
  preventDefault() {
    this.defaultPrevented = true;
  }
  stopPropagation() {
    this.propagationStopped = true;
  }
}

/** @brief Keyboard event of the fake window, built from the event init like the DOM one. */
class FakeKeyboardEvent extends FakeEvent {}

/**
 * Minimal DOM + engine fakes reproducing the Coherent GT keyboard behaviour observed in the EFB:
 * keyboard events carry `keyCode` but no `key`, and Return only arrives as a `keypress`.
 */
const createFixture = () => {
  const docListeners = {};
  const doc = {
    activeElement: null,
    addEventListener(type, callback) {
      docListeners[type] = docListeners[type] || [];
      docListeners[type].push(callback);
    },
    removeEventListener(type, callback) {
      docListeners[type] = (docListeners[type] || []).filter(entry => entry !== callback);
    },
    dispatch(type, event) {
      for (const callback of (docListeners[type] || []).slice()) {
        callback(event);
      }
    },
    createEvent() {
      return {
        initEvent(type) {
          this.type = type;
        }
      };
    },
    defaultView: {
      Event: FakeEvent,
      KeyboardEvent: FakeKeyboardEvent
    }
  };

  const makeField = (tagName, type, id) => ({
    tagName,
    type,
    id: id ?? "",
    ownerDocument: doc,
    dispatched: [],
    blurred: false,
    blur() {
      this.blurred = true;
    },
    dispatchEvent(event) {
      this.dispatched.push(event);
      return !event.defaultPrevented;
    }
  });

  let protoValue = "";
  doc.defaultView.HTMLInputElement = {
    prototype: {
      get value() {
        return protoValue;
      },
      set value(next) {
        protoValue = next;
      }
    }
  };

  const coherentLog = [];
  const coherentCallbacks = {};
  const coherent = {
    trigger(name, ...args) {
      coherentLog.push({ name, args });
    },
    on(name, callback) {
      coherentCallbacks[name] = coherentCallbacks[name] || [];
      coherentCallbacks[name].push(callback);
    },
    off(name, callback) {
      coherentCallbacks[name] = (coherentCallbacks[name] || []).filter(entry => entry !== callback);
    }
  };

  const navLog = [];
  const navigation = {
    lockFocus: false,
    askGrabKeys() {
      navLog.push("grab");
    },
    releaseKeys() {
      navLog.push("release");
    }
  };

  let inputFocused = 0;

  const bridge = createInputFieldBridge({
    coherent,
    getNavigation: () => navigation,
    getDocument: () => doc,
    dispatchInputFocused: () => {
      inputFocused += 1;
    }
  });

  return {
    doc, makeField, coherent, coherentLog, coherentCallbacks, navigation, navLog, bridge,
    inputFocused: () => inputFocused,
    protoValue: () => protoValue,
    resetProtoValue: () => {
      protoValue = "";
    },
    listeners: docListeners
  };
};

switch (process.argv[2]) {
  case "handshake": {
    const fixture = createFixture();
    const field = fixture.makeField("INPUT", "text");
    fixture.doc.activeElement = field;
    fixture.bridge.sync();
    observe({
      id: field.id.startsWith("vfrnav-input-"),
      lock: fixture.navigation.lockFocus,
      nav: fixture.navLog,
      inputFocused: fixture.inputFocused(),
      triggers: fixture.coherentLog.map(entry => entry.name),
      offEvents: Object.fromEntries(Object.entries(fixture.coherentCallbacks).map(([name, list]) => [name, list.length]))
    });

    // Leaving the field releases the keyboard and forgets the session.
    fixture.doc.dispatch("focusout", { type: "focusout", target: field });
    observe({
      lock: fixture.navigation.lockFocus,
      nav: fixture.navLog,
      triggers: fixture.coherentLog.map(entry => entry.name),
      offEvents: Object.fromEntries(Object.entries(fixture.coherentCallbacks).map(([name, list]) => [name, list.length]))
    });
    fixture.bridge.destroy();
    observe(Object.fromEntries(Object.entries(fixture.listeners).map(([name, list]) => [name, list.length])));
    break;
  }
  case "textfields": {
    observe([
      isTextField({ tagName: "INPUT", type: "text" }),
      isTextField({ tagName: "INPUT", type: "checkbox" }),
      isTextField({ tagName: "INPUT", type: "" }),
      isTextField({ tagName: "TEXTAREA" }),
      isTextField({ tagName: "BUTTON" }),
      isTextField(null)
    ]);
    break;
  }
  case "enter": {
    const fixture = createFixture();
    const field = fixture.makeField("INPUT", "text", "search");
    fixture.doc.activeElement = field;
    fixture.bridge.sync();

    // A letter keypress stays untouched.
    const fake = fixture.doc.defaultView.KeyboardEvent;
    const letter = new fake("keypress", { keyCode: 120, which: 120 });
    fixture.listeners.keypress[0](letter);
    observe({ forwarded: field.dispatched.length, stopped: letter.propagationStopped });

    // Return only arrives as a keypress with keyCode 13 in the Coherent GT engine.
    const enter = new fake("keypress", { keyCode: 13, which: 13 });
    fixture.listeners.keypress[0](enter);
    observe({
      stopped: enter.propagationStopped,
      prevented: enter.defaultPrevented,
      forwarded: field.dispatched.map(event => [event.type, event.key ?? null, event.keyCode ?? null, event.which ?? null])
    });

    // Return pressed on a child element of the focused field routes to the focused field.
    const child = fixture.makeField("SPAN", undefined);
    const other = new fake("keypress", { keyCode: 13, which: 13, target: child });
    fixture.listeners.keypress[0](other);
    observe({ routed: field.dispatched.length, other: child.dispatched.length, originalForwarded: other.propagationStopped });
    break;
  }
  case "os": {
    const fixture = createFixture();
    const field = fixture.makeField("INPUT", "text", "search");
    fixture.doc.activeElement = field;
    fixture.bridge.sync();

    // The EFB OS injects a value typed on a virtual keyboard, then blurs the field.
    for (const callback of fixture.coherentCallbacks.SetInputTextFromOS || []) {
      callback("oaci");
    }
    observe({
      value: fixture.protoValue(),
      events: field.dispatched.map(event => [event.type, event.key ?? null, event.keyCode ?? null]),
      blurred: field.blurred,
      lock: fixture.navigation.lockFocus,
      unfocused: fixture.coherentLog.some(entry => entry.name === "UNFOCUS_INPUT_FIELD")
    });
    break;
  }
  case "keys": {
    const { isEnterKey, isEscapeKey, isKey } = source;
    // Coherent GT: keyCode only, no key name.
    const legacyEnter = { key: null, keyCode: 13, which: 13 };
    const legacyEscape = { key: null, keyCode: 27, which: 27 };
    const legacyDown = { key: null, keyCode: 40, which: 40 };
    const legacyLetter = { key: null, keyCode: 65, which: 65 };
    observe([
      isEnterKey(legacyEnter),
      isEscapeKey(legacyEscape),
      isKey(legacyDown, "ArrowDown"),
      isEnterKey({ key: "Enter", keyCode: 0 })
    ]);
    // Modern engines, and a key the event names but whose keyCode belongs to another key.
    observe([
      isKey({ key: "Enter", keyCode: 13 }, "Enter"),
      isKey({ key: "a", keyCode: 13 }, "Enter"),
      isEnterKey(legacyLetter),
      isKey({ key: null, keyCode: 39 }, "ArrowRight")
    ]);
    break;
  }
  default: throw new Error(`Unknown input scenario: ${process.argv[2]}`);
}

for (const value of observations) {
  process.stdout.write(`${Buffer.from(value, "utf8").toString("hex")}\n`);
}

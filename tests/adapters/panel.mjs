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

async function createPanel(ready = 1, acknowledged = true, failure = undefined) {
  const listeners = new Map();
  const output = { textContent: "" };
  let hidden = 1;
  const active = [];
  const local = [];
  let tick;
  const frame = {
    visible: true,
    addEventListener: (name, callback) => listeners.set(name, callback),
    removeEventListener: name => listeners.delete(name),
  };
  const classes = new Set();
  const button = {
    addEventListener: (name, callback) => listeners.set(name, callback),
    removeEventListener: name => listeners.delete(name),
  };
  /** @type {new () => { connectedCallback(): void }} */
  let panelClass;
  const writes = [];
  const panelContext = {
    TemplateElement: class {
      classList = {
        toggle: (name, force) => { if (force) { classes.add(name); } else { classes.delete(name); } },
      };
      connectedCallback() {
        // Simulator lifecycle hook: the fixture has no per-connection setup.
      }
      disconnectedCallback() {
        // Simulator lifecycle hook: the fixture releases no resources on disconnect.
      }
      querySelector(selector) {
        if (selector === "ingame-ui") {
          return frame;
        }
        if (selector === "button") {
          return button;
        }
        return output;
      }
    },
    SimVar: {
      "GetSimVarValue": name => {
        if (name === "L:VFRNAV_EFB_READY") {
          return ready;
        }
        if (name === "L:VFRNAV_EFB_HIDDEN") {
          return hidden;
        }
        if (acknowledged) {
          return 0;
        }
        return 1;
      },
      "SetSimVarValue": async (name, unit, value) => {
        if (failure) { throw failure; }
        writes.push([name, unit, value]);
        if (acknowledged) { hidden = 1 - hidden; }
      },
    },
    customElements: { define: (_name, value) => { panelClass = value; } },
    checkAutoload() { },
    "RegisterToolBarListener": () => ({
      setButtonChildActive: (_id, value) => { active.push(value); },
      pushLocalPanelVisibility: (_id, value) => { local.push(value); },
    }),
    setInterval: callback => { tick = callback; return 1; },
    clearInterval: () => { tick = null; },
    setTimeout: callback => callback(),
    console: { info() { } },
  };

  for (const [name, value] of Object.entries(panelContext)) {
    Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
  }

  const moduleUrl = `${pathToFileURL(process.argv[PROCESS_ARGV_MODULE_INDEX]).href}?scenario=${encodeURIComponent(process.argv[2])}`;
  await import(moduleUrl);
  const PanelClass = panelClass;
  const panel = new PanelClass();
  panel.connectedCallback();
  return {
    panel, listeners, output, writes, active, local, frame, classes,
    keyboard: value => { hidden = value; tick?.(); }
  };
}

const observations = [];
const observe = value => observations.push(JSON.stringify(value));
switch (process.argv[2]) {
  case "hidden": {
    const state = await createPanel();
    observe(state.frame.visible);
    state.frame.visible = true;
    await state.listeners.get("panelActive")();
    observe(state.frame.visible);
    observe(state.classes.has("failed"));
    break;
  }
  case "deactivate-error": {
    const state = await createPanel(0);
    await state.listeners.get("panelActive")();
    observe(state.frame.visible);
    observe(state.classes.has("failed"));
    await state.listeners.get("panelInactive")();
    observe(state.frame.visible);
    observe(state.classes.has("failed"));
    observe(state.writes.length);
    break;
  }
  case "feedback": {
    const state = await createPanel();
    const activate = state.listeners.get("panelActive");
    await Promise.all([activate(), activate()]);
    observe(state.writes);
    observe(state.active);
    observe(state.local.at(-1));
    await activate();
    observe(state.writes.length);
    await state.listeners.get("click")();
    observe(state.writes.length);
    observe(state.active.at(-1));
    state.panel.disconnectedCallback();
    observe(state.listeners.size);
    break;
  }
  case "missing-rig": {
    const state = await createPanel(0, true);
    await state.listeners.get("panelActive")();
    observe(state.output.textContent);
    observe(state.writes.length);
    observe(state.local.at(-1));
    break;
  }
  case "rejection": {
    const state = await createPanel(1, true, new Error("Write failed"));
    await state.listeners.get("panelActive")();
    observe(state.output.textContent);
    await state.listeners.get("click")();
    observe(state.local.at(-1));
    observe(state.writes.length);
    break;
  }
  case "acknowledgement": {
    const state = await createPanel(1, false);
    await state.listeners.get("panelActive")();
    observe(state.output.textContent);
    observe(state.writes.length);
    observe(state.local.at(-1));
    break;
  }
  case "keyboard": {
    const state = await createPanel();
    state.keyboard(0);
    observe(state.active.at(-1));
    await state.listeners.get("panelActive")();
    observe(state.writes.length);
    await state.listeners.get("panelInactive")();
    observe(state.writes.length);
    observe(state.active.at(-1));
    await state.listeners.get("panelInactive")();
    observe(state.writes.length);
    break;
  }
  default: throw new Error(`Unknown panel scenario: ${process.argv[2]}`);
}
for (const value of observations) {
  process.stdout.write(`${Buffer.from(value, "utf8").toString("hex")}\n`);
}

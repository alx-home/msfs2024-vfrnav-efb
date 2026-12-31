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


const PROCESS_ARGV_SOURCE_INDEX = 3;
const FRAME_CENTER_Y = 20;
const FRAME_OFFSET = 50;
const WORLD_MIN_Y = 60;
const WORLD_MAX_Y = 80;
const WORLD_MIN_X = 100;
const WORLD_MAX_X = 120;
const POINTER_X = 140;
const POINTER_END_X = 180;
const POINTER_MOVE_X = 240;
const POINTER_DRAG_X = 300;
const POINTER_CANCEL_X = 500;
const FRAME_HEIGHT = 600;
const FRAME_PIXEL_WIDTH = 800;
const FIRST_TAP_TIME = 1080;
const DRAG_TIME = 1100;
const SECOND_TAP_TIME = 1300;
const SETTINGS_LIST_TOP = 191;
const SETTINGS_SECTION_OFFSET = 1410;
const SETTINGS_SCROLL_HEIGHT = 7051;
const SETTINGS_VIEWPORT_HEIGHT = 335;
const SETTINGS_STATIC_TITLE_TOP = 1415;
const SETTINGS_PINNED_TITLE_TOP = 32;

import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { runInNewContext } from "node:vm";
import ts from "typescript";

const source = readFileSync(process.argv[PROCESS_ARGV_SOURCE_INDEX], "utf8");
const ast = ts.createSourceFile(process.argv[PROCESS_ARGV_SOURCE_INDEX], source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
const callbacks = new Map();
function visit(node) {
  if (ts.isVariableDeclaration(node) && node.initializer) {
    let callback = node.initializer;
    if (ts.isCallExpression(node.initializer)) {
      callback = node.initializer.arguments[0];
    }
    if (callback && (ts.isArrowFunction(callback) || ts.isFunctionExpression(callback))) { callbacks.set(node.name.getText(ast), callback); }
  }
  ts.forEachChild(node, visit);
}
visit(ast);
function loadCallback(name, globals) {
  const callback = callbacks.get(name);
  if (!callback) { throw new Error(`Production callback not found: ${name}`); }
  const compiled = ts.transpileModule(`(${callback.getText(ast)});`, {
    compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.React }
  }).outputText;
  return runInNewContext(compiled, globals);
}
const constants = new Map();
function isNumericExpression(node) {
  if (ts.isNumericLiteral(node)) {
    return true;
  }
  return ts.isPrefixUnaryExpression(node)
    && (node.operator === ts.SyntaxKind.MinusToken || node.operator === ts.SyntaxKind.PlusToken)
    && ts.isNumericLiteral(node.operand);
}
function collectConstants(node) {
  if (ts.isVariableStatement(node)) {
    for (const declaration of node.declarationList.declarations) {
      if (declaration.initializer && isNumericExpression(declaration.initializer)) {
        constants.set(declaration.name.getText(ast), declaration.initializer.getText(ast));
      }
    }
  }
  ts.forEachChild(node, collectConstants);
}
collectConstants(ast);
function loadHelper(name, globals) {
  if (globals[name] !== undefined) {
    return;
  }
  if (constants.has(name)) {
    globals[name] = Number(constants.get(name));
    return;
  }
  if (callbacks.has(name)) {
    globals[name] = loadCallback(name, globals);
  }
}
function loadHelpers(names, globals) {
  for (const name of names) {
    loadHelper(name, globals);
  }
}
const require = createRequire(pathToFileURL(process.argv[PROCESS_ARGV_SOURCE_INDEX]));
const observe = value => process.stdout.write(`${Buffer.from(JSON.stringify(value), "utf8").toString("hex")}\n`);
const rounded = values => values.map(value => Math.round(value * 1e6) / 1e6);

async function renderFrame(pixelRatio, center = [0, 0], resolution = 1, rotation = 0) {
  const { default: MultiLineString } = await import(pathToFileURL(require.resolve("ol/geom/MultiLineString.js")).href);
  const { rotate } = await import(pathToFileURL(require.resolve("ol/coordinate.js")).href);
  const { apply, compose, makeInverse, multiply } = await import(pathToFileURL(require.resolve("ol/transform.js")).href);
  const size = [FRAME_PIXEL_WIDTH, FRAME_HEIGHT];
  const world = [[-WORLD_MIN_X, WORLD_MAX_Y], [WORLD_MAX_X, -WORLD_MIN_Y]];
  const screen = compose([], size[0] / 2, size[1] / 2, 1 / resolution, -1 / resolution, -rotation, -center[0], -center[1]);
  const inverse = makeInverse([], screen);
  const cosine = Math.abs(Math.cos(rotation)), sine = Math.abs(Math.sin(rotation));
  const renderTransform = compose([],
    (size[0] * cosine + size[1] * sine) * pixelRatio / 2,
    (size[0] * sine + size[1] * cosine) * pixelRatio / 2,
    pixelRatio / resolution, -pixelRatio / resolution, 0, -center[0], -center[1]);
  const nativePixels = [world.map(point => apply(renderTransform, [...point]))];
  let matrix = [1, 0, 0, 1, 0, 0], path = [];
  const saved = [], strokes = [], widths = [], markers = [];
  const context = {
    save() { saved.push([...matrix]); },
    restore() {
      if (!saved.length) { throw new Error("Unbalanced navigation canvas state"); }
      matrix = saved.pop();
    },
    scale(x, y) { multiply(matrix, [x, 0, 0, y, 0, 0]); },
    translate(x, y) { multiply(matrix, [1, 0, 0, 1, x, y]); },
    rotate(angle) { multiply(matrix, [Math.cos(angle), Math.sin(angle), -Math.sin(angle), Math.cos(angle), 0, 0]); },
    measureText(text) { return { width: text.length * 8 }; },
    strokeText() { },
    fillText() { },
    beginPath() { path = []; },
    moveTo(x, y) { path.push(rounded(apply(matrix, [x, y]))); },
    lineTo(x, y) { path.push(rounded(apply(matrix, [x, y]))); },
    stroke() {
      strokes.push([...path]);
      widths.push(this.lineWidth * Math.hypot(matrix[0], matrix[1]));
    },
    drawImage(_image, _x, _y, width) { markers.push(width * Math.hypot(matrix[0], matrix[1])); }
  };
  const properties = {
    active: true, CH: 90, TC: 90, MH: 90, dist: 10, altitude: 1500,
    dur: { days: 0, hours: 0, minutes: 10, seconds: 0 }, remark: ""
  };
  const geometry = new MultiLineString([world]);
  const globals = {
    console, rotate,
    navData: [{ id: 1, properties: [properties], waypoints: ["FROM", "TO"] }],
    map: {
      getSize: () => size,
      getPixelFromCoordinate: point => apply(screen, [...point]),
      getCoordinateFromPixel: point => apply(inverse, [...point]),
      getView: () => ({ getRotation: () => rotation })
    },
    mapSettings: {
      markerSize: 24,
      text: {
        maxSize: 20, minSize: 9, borderSize: 2,
        borderColor: { red: 0, green: 0, blue: 0, alpha: 1 },
        color: { red: 255, green: 255, blue: 255, alpha: 1 }
      }
    },
    updateNavProps: () => properties,
    PropertiesRecord: { defaultValues: properties },
    greenMarkerImg: { current: {} }, redMarkerImg: { current: {} }, blueMarkerImg: { current: {} }
  };
  const render = loadCallback("navRenderer", globals);
  const helpers = [
    "DEGREES_PER_HALF_TURN", "DEGREES_PER_QUARTER_TURN", "DEGREES_PER_FULL_TURN",
    "NEGATIVE_QUARTER_TURN", "NEGATIVE_HALF_TURN", "MARKER_OFFSET_RATIO",
    "LABEL_OFFSET_RATIO", "LABEL_VERTICAL_PADDING",
    "getIntersection", "clipRouteSegment", "drawSingleRouteText", "drawSplitRouteText",
    "drawRouteText", "formatRouteDuration", "getRouteLabelAngle", "getRouteLabelOffset",
    "getRouteLabelPlacement", "getRouteLabelGeometry", "formatRouteDelta",
    "formatRouteAltitude", "buildRouteLabelTexts", "drawRouteLabel", "drawRouteLines",
    "drawRouteMarkers"
  ];
  loadHelpers(helpers, globals);
  render(nativePixels, { context, pixelRatio, rotation, geometry, feature: { getId: () => 1 } }, geometry);
  observe(strokes[0]);
  observe(nativePixels[0].map(rounded));
  observe({ markerSize: markers[0] / pixelRatio, lineWidth: widths[0] / pixelRatio });
  observe({ transform: rounded(matrix), saved: saved.length });
}

switch (process.argv[2]) {
  case "donation": {
    const bridge = readFileSync(resolve(dirname(process.argv[PROCESS_ARGV_SOURCE_INDEX]), "../../../Window/template/Bindings/Taskbar.inl"), "utf8");
    const allowed = new Set([...bridge.matchAll(/url != "(https:\/\/[^"]+)"/g)].map(match => match[1]));
    let error = "", fail = false, opened = "";
    const React = {
      createElement: (type, props, ...children) => ({ props: props ?? {}, children, type })
    };
    const globals = {
      React, Error, useState: () => [error, value => { error = value; }],
      useTranslation: () => ({ t: key => key }),
      donationImg: "", paypalImg: "", buymeaCoffeeImg: "", liberpayImg: "",
      window: {
        openDonationLink: async url => {
          if (!allowed.has(url)) { throw new Error("Invalid donation link."); }
          if (fail) { throw new Error("Browser unavailable"); }
          opened = url;
        }
      }
    };
    const Donation = loadCallback("Donation", globals);
    const elements = (node, type) => {
      if (!node || typeof node !== "object") { return []; }
      let matching = [];
      if (node.type === type) { matching = [node]; }
      return [...matching, ...node.children.flatMap(child => elements(child, type))];
    };
    const anchors = elements(Donation(), "a");
    const clickAnchor = async anchor => {
      let prevented = false;
      await anchor.props.onClick({
        preventDefault: () => { prevented = true; },
        currentTarget: { href: new URL(anchor.props.href).href }
      });
      observe({ url: opened, prevented, error });
    };
    await anchors.reduce((chain, anchor) => chain.then(() => clickAnchor(anchor)), Promise.resolve());
    fail = true;
    await anchors[0].props.onClick({ preventDefault() { }, currentTarget: { href: anchors[0].props.href } });
    observe({ error, alert: elements(Donation(), "p").find(node => node.props.role === "alert")?.children[0] });
    fail = false;
    await anchors[0].props.onClick({ preventDefault() { }, currentTarget: { href: anchors[0].props.href } });
    observe({ error, alert: elements(Donation(), "p").some(node => node.props.role === "alert") });
    break;
  }
  case "dpi":
    await [1, 2, PROCESS_ARGV_SOURCE_INDEX].reduce((chain, ratio) => chain.then(() => renderFrame(ratio)), Promise.resolve());
    break;
  case "motion":
    await renderFrame(2, [FRAME_OFFSET, FRAME_CENTER_Y]);
    await renderFrame(2, [0, 0], 1, Math.PI / 2);
    await renderFrame(PROCESS_ARGV_SOURCE_INDEX, [0, 0], 0.5);
    break;
  case "button-focus":
  case "shared-button-focus": {
    let focused, clicks = 0;
    const button = { blur() { focused = null; } };
    class Element {
      constructor(buttonElement) { this.button = buttonElement; }
      closest() { return this.button; }
    }
    const shared = process.argv[2] === "shared-button-focus";
    let callbackName = "onClickCapture";
    if (shared) { callbackName = "handleClick"; }
    const click = loadCallback(callbackName, {
      Element, onClick: () => { clicks += 1; }
    });
    focused = button;
    click({ detail: 1, target: new Element(button), currentTarget: button });
    observe(!focused);
    focused = button;
    click({ detail: 0, target: new Element(button), currentTarget: button });
    observe(focused === button);
    if (shared) {
      observe(clicks);
    } else {
      const input = new Element(null);
      focused = input;
      click({ detail: 1, target: input });
      observe(focused === input);
    }
    break;
  }
  case "menu": {
    const React = require("react");
    const { renderToStaticMarkup } = require("react-dom/server");
    const useEvent = require("react-use-event-hook").default;
    const buttonStub = props => React.createElement("button", {
      title: props.title, className: props.className, disabled: props.disabled
    }, props.children);
    const containerStub = props => React.createElement("div", null, props.children);
    const globals = {
      React, useEvent,
      useMemo: React.useMemo, useState: React.useState,
      useEFBServer: () => false,
      useTranslation: () => ({
        t: key => ({
          "map.nav.create": "Create navigation", "map.nav.import": "Import navigation",
          "map.nav.export": "Export navigation"
        })[key] ?? key
      }),
      useMapSubSettings: selector => selector({ navData: [] }),
      newFileImg: "new-file.svg", importImg: "import.svg", exportImg: "export.svg",
      __MSFS_EMBEDED__: false,
      "Button": buttonStub,
      "Draggable": containerStub,
      "Scroll": containerStub
    };
    globals.Add = loadCallback("Add", globals);
    const Nav = loadCallback("Nav", globals);
    for (const reduced of [true, false]) {
      const html = renderToStaticMarkup(React.createElement(Nav, {
        reduced, className: "", style: {}, closeMenu() { }
      }));
      observe({
        create: html.includes('title="Create navigation"'), icon: html.includes('src="new-file.svg"'),
        import: html.includes('title="Import navigation"'), export: html.includes('title="Export navigation"'),
        compact: !html.includes("px-2")
      });
    }
    break;
  }
  case "settings-scroll": {
    const fixture = simulator => {
      const scroller = { scrollHeight: SETTINGS_SCROLL_HEIGHT, clientHeight: SETTINGS_VIEWPORT_HEIGHT, scrollTop: 0 };
      const containerStyle = { overflowY: "scroll" };
      const container = {
        parentElement: null,
        get scrollHeight() { return scroller.scrollHeight; },
        get clientHeight() { return scroller.clientHeight; },
        get scrollTop() { return scroller.scrollTop; },
        set scrollTop(value) {
          scroller.scrollTop = Math.max(0, Math.min(value, scroller.scrollHeight - scroller.clientHeight));
        },
        getBoundingClientRect: () => ({ top: SETTINGS_LIST_TOP })
      };
      const bar = { style: {} };
      const sectionRect = () => ({
        top: SETTINGS_LIST_TOP + SETTINGS_SECTION_OFFSET - scroller.scrollTop
      });
      const section = { parentElement: container, getBoundingClientRect: sectionRect };
      const scrollCalls = [];
      container.scrollTo = options => { scrollCalls.push(options); scroller.scrollTop = options.top; };
      let barStyle;
      if (simulator) {
        barStyle = { position: "static", top: `${SETTINGS_STATIC_TITLE_TOP}px` };
      } else {
        barStyle = { position: "sticky", top: `${SETTINGS_PINNED_TITLE_TOP}px` };
      }
      const computedStyle = element => {
        if (element === container) {
          return containerStyle;
        }
        return barStyle;
      };
      const globals = { __MSFS_EMBEDED__: simulator, getComputedStyle: computedStyle };
      for (const name of ["scrollContainerOf", "offsetOf", "stickyInsetOf"]) {
        globals[name] = loadCallback(name, globals);
      }
      return {
        scrollToSection: loadCallback("scrollToSection", globals), section, bar, scroller, scrollCalls
      };
    };
    const embedded = fixture(true);
    embedded.scrollToSection(embedded.section, embedded.bar);
    observe(embedded.scroller.scrollTop);
    observe(embedded.scrollCalls.length);
    const browser = fixture(false);
    browser.scrollToSection(browser.section, browser.bar);
    observe(browser.scroller.scrollTop);
    observe(browser.scrollCalls);
    break;
  }
  case "menu-resize": {
    const fixture = () => {
      // The component holds the width the user chose and the one of the last release, the
      // effective width following the open state: `open ? (userWidth || defaultWidth) : 0`.
      let userWidth = 35, defaultWidth = 35, open = true, active = 0, cursor = "";
      const globals = {
        closeWidth: 10, reduceWidth: 35, minWidth: 120, maxWidth: 250,
        widthRef: { current: userWidth }, resize: { current: null }, unsubscribe: { current: null },
        handleRef: { current: { blur() { } } },
        setUserWidth: value => userWidth = value, setDefaultWidth: value => defaultWidth = value,
        setOpen: value => open = value, cursorChangeHandler: value => cursor = value,
        listenPointerGesture: () => {
          active += 1;
          return () => { active -= 1; };
        }
      };
      // The effective width is read by the pointer handlers as a free variable, so it is
      // recomputed on every access rather than captured once.
      Object.defineProperty(globals, "width", {
        get: () => {
          if (!open) {
            return 0;
          }
          if (userWidth) {
            return userWidth;
          }
          return defaultWidth;
        }
      });
      for (const name of ["stopResize", "updateWidth", "onPointerMove", "onPointerEnd", "onHandleRef", "handleKey", "onPointerDown"]) {
        globals[name] = loadCallback(name, globals);
      }
      const event = (type, x = 300, pointerId = 1, isPrimary = true) => ({
        clientX: x, button: 0, preventDefault() { }, isPrimary, pointerId, type
      });
      return {
        globals, event,
        active: () => active,
        observe: () => {
          const width = globals.width;
          observe({ width, defaultWidth, open, active, cursor });
        }
      };
    }
    const tap = fixture();
    tap.globals.onPointerDown(tap.event("pointerdown"));
    observe(tap.active());
    tap.globals.onPointerEnd(tap.event("pointerup"));
    tap.observe();
    const drag = fixture();
    drag.globals.onPointerDown(drag.event("pointerdown"));
    drag.globals.onPointerMove(drag.event("pointermove", POINTER_MOVE_X));
    drag.globals.onPointerMove(drag.event("pointermove", 0, 2));
    drag.globals.onPointerDown(drag.event("pointerdown", 0, 2));
    drag.globals.onPointerEnd(drag.event("pointerup", 0, 2));
    drag.globals.onPointerEnd(drag.event("pointerup", POINTER_END_X));
    drag.globals.onPointerMove(drag.event("pointermove", POINTER_DRAG_X));
    drag.observe();
    const cancel = fixture();
    cancel.globals.onPointerDown(cancel.event("pointerdown"));
    cancel.globals.onPointerMove(cancel.event("pointermove", 100));
    cancel.globals.onPointerEnd(cancel.event("pointercancel", POINTER_CANCEL_X));
    cancel.observe();
    const unmount = fixture();
    unmount.globals.onPointerDown(unmount.event("pointerdown"));
    unmount.globals.onHandleRef(null);
    unmount.globals.onPointerMove(unmount.event("pointermove", 100));
    unmount.observe();
    break;
  }
  case "graph-taps": {
    const fixture = () => {
      let time = 1000, active = 0;
      const calls = [];
      const globals = {
        lastTap: { current: null }, press: { current: null },
        unsubscribe: { current: null }, dataset_index: 0, index: 1,
        Date: { now: () => time }, DOUBLE_TAP_INTERVAL_MS: 300, setPointCount() { },
        editPoint: () => calls.push("edit"), removePoint: () => calls.push("remove"),
        listenPointerGesture: () => {
          active += 1;
          return () => { active -= 1; };
        }
      };
      for (const name of ["stopTracking", "onPointerMove", "onPointerEnd", "onPointerDown", "onRef"]) {
        globals[name] = loadCallback(name, globals);
      }
      const event = (type, x = 100, button = 0, isPrimary = true) => ({
        clientX: x, clientY: 100, pointerId: 1, isPrimary, type, button
      });
      return {
        globals, event, time: value => time = value,
        observe() { observe(calls); observe(globals.lastTap.current === null); observe(active); }
      };
    }
    const tap = fixture();
    tap.globals.onPointerDown(tap.event("pointerdown"));
    tap.time(FIRST_TAP_TIME);
    tap.globals.onPointerEnd(tap.event("pointerup"));
    tap.time(SECOND_TAP_TIME);
    tap.globals.onPointerDown(tap.event("pointerdown"));
    tap.globals.onPointerEnd(tap.event("pointerup"));
    tap.observe();
    const drag = fixture();
    drag.globals.onPointerDown(drag.event("pointerdown"));
    drag.globals.onPointerMove(drag.event("pointermove", POINTER_X));
    drag.globals.onPointerEnd(drag.event("pointerup", POINTER_X));
    drag.time(DRAG_TIME);
    drag.globals.onPointerDown(drag.event("pointerdown", POINTER_X));
    drag.globals.onPointerEnd(drag.event("pointercancel", POINTER_X));
    drag.observe();
    const secondary = fixture();
    secondary.globals.onPointerDown(secondary.event("pointerdown", 100, 0, false));
    secondary.globals.onPointerDown(secondary.event("pointerdown", 100, 1));
    secondary.observe();
    const unmount = fixture();
    unmount.globals.onPointerDown(unmount.event("pointerdown"));
    unmount.globals.onRef(null);
    unmount.observe();
    break;
  }
  case "graph-delete": {
    for (const mode of ["None", "Strong", "Weak"]) {
      let data = [[[0, 0, false], [FRAME_OFFSET, FRAME_OFFSET, false], [WORLD_MIN_X, WORLD_MIN_X, false]]];
      let edit = [0, 1], editing = true, weak = data;
      const remove = loadCallback("removePoint", {
        fullCoverMode: mode, baseDatasets: data,
        setEditIndex: value => edit = value, setEditMode: value => editing = value,
        setBaseDatasets: update => data = update(data),
        setBaseDatasetsWeak: update => weak = update(weak)
      });
      let removeCount = 0;
      if (mode === "None") { removeCount = 1; }
      remove(0, removeCount);
      let selected = data;
      if (mode === "Weak") { selected = weak; }
      observe(selected);
      observe(!edit);
      observe(editing);
    }
    break;
  }
  default: throw new Error(`Unknown UI scenario: ${process.argv[2]}`);
}

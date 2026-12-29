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

import { pathToFileURL } from "node:url";
process.env.TSX_DISABLE_CACHE = "1";
const { tsImport } = await import("tsx/esm/api");
const source = await tsImport(pathToFileURL(process.argv[3]).href, import.meta.url);
const gesture = process.argv[2] === "listeners" ? undefined : new source.PanZoomGesture();
const observations = [];
const observe = value => observations.push(value === undefined ? "undefined" : JSON.stringify(value));
const point = (x, y) => ({ x, y });
const view = (left, top, zoom) => ({ left, top, zoom });

switch (process.argv[2]) {
  case "listeners": {
    globalThis.document = new EventTarget();
    const events = [];
    const stop = source.listenPointerGesture(
      event => events.push(event.type),
      event => events.push(event.type)
    );
    for (const type of ["pointermove", "pointerup", "pointercancel"]) { document.dispatchEvent(new Event(type)); }
    observe([...events]);
    stop();
    stop();
    for (const type of ["pointermove", "pointerup", "pointercancel"]) { document.dispatchEvent(new Event(type)); }
    observe(events);
    break;
  }
  case "pan": {
    gesture.start(1, point(100, 80), view(200, 120, 1.5));
    const moved = gesture.move(1, point(140, 100));
    observe(moved);
    gesture.end(1, moved);
    observe(gesture.move(1, point(200, 200)));
    break;
  }
  case "pinch": {
    gesture.start(1, point(100, 100), view(50, 0, 2));
    gesture.start(2, point(200, 100), view(50, 0, 2));
    observe(gesture.move(2, point(300, 100)));
    observe(gesture.move(2, point(150, 100)));
    observe(gesture.move(2, point(120, 100)));
    break;
  }
  case "transition": {
    gesture.start(1, point(100, 80), view(200, 120, 2));
    const panned = gesture.move(1, point(140, 100));
    gesture.start(2, point(240, 100), panned);
    gesture.start(3, point(1000, 1000), panned);
    observe(gesture.move(3, point(1500, 1500)));
    const pinched = gesture.move(2, point(340, 100));
    observe(pinched);
    gesture.end(2, pinched);
    observe(gesture.move(1, point(150, 110)));
    break;
  }
  case "cancel": {
    gesture.start(1, point(100, 80), view(200, 120, 2));
    gesture.cancel(99);
    observe(gesture.move(1, point(140, 100)));
    gesture.cancel(1);
    observe(gesture.move(1, point(200, 200)));
    gesture.start(2, point(0, 0), view(50, 60, 1));
    gesture.cancel();
    observe(gesture.move(2, point(10, 10)));
    gesture.start(3, point(200, 200), view(0, 0, 1));
    observe(gesture.move(3, point(210, 200)));
    break;
  }
  case "coincident": {
    gesture.start(1, point(0, 0), view(50, 60, 2));
    gesture.start(2, point(0, 0), view(50, 60, 2));
    observe(gesture.move(2, point(20, 0)));
    observe(gesture.move(2, point(40, 0)));
    break;
  }
  default: throw new Error(`Unknown touch scenario: ${process.argv[2]}`);
}
for (const value of observations) {
  process.stdout.write(`${Buffer.from(value, "utf8").toString("hex")}\n`);
}

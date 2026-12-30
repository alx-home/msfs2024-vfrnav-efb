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


const PROCESS_ARGV_SOURCE_INDEX = 3;
const TOUCH_MIN_X = 20;
const TOUCH_SECOND_X = 40;
const VIEW_WIDTH = 50;
const TOUCH_START_Y = 80;
const INACTIVE_POINTER_ID = 99;
const DEFAULT_ZOOM = 1.5;
const PAN_DELTA_Y = 110;
const PAN_DELTA_X = 120;
const PAN_STEP_X = 140;
const SPREAD_DISTANCE = 150;
const TOUCH_X = 200;
const COINCIDENT_OFFSET_X = 210;
const THIRD_POINTER_X = 240;
const PINCH_X = 300;
const PINCH_RESULT_X = 340;
const FAR_TOUCH_X = 1500;

import { pathToFileURL } from "node:url";
process.env.TSX_DISABLE_CACHE = "1";
const { tsImport } = await import("tsx/esm/api");
const source = await tsImport(pathToFileURL(process.argv[PROCESS_ARGV_SOURCE_INDEX]).href, import.meta.url);
let gesture;
if (process.argv[2] !== "listeners") {
  gesture = new source.PanZoomGesture();
}
const observations = [];
const observe = value => {
  if (value === undefined) {
    observations.push("undefined");
  } else {
    observations.push(JSON.stringify(value));
  }
};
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
    gesture.start(1, point(100, TOUCH_START_Y), view(TOUCH_X, PAN_DELTA_X, DEFAULT_ZOOM));
    const moved = gesture.move(1, point(PAN_STEP_X, 100));
    observe(moved);
    gesture.end(1, moved);
    observe(gesture.move(1, point(TOUCH_X, TOUCH_X)));
    break;
  }
  case "pinch": {
    gesture.start(1, point(100, 100), view(VIEW_WIDTH, 0, 2));
    gesture.start(2, point(TOUCH_X, 100), view(VIEW_WIDTH, 0, 2));
    observe(gesture.move(2, point(PINCH_X, 100)));
    observe(gesture.move(2, point(SPREAD_DISTANCE, 100)));
    observe(gesture.move(2, point(PAN_DELTA_X, 100)));
    break;
  }
  case "transition": {
    gesture.start(1, point(100, TOUCH_START_Y), view(TOUCH_X, PAN_DELTA_X, 2));
    const panned = gesture.move(1, point(PAN_STEP_X, 100));
    gesture.start(2, point(THIRD_POINTER_X, 100), panned);
    gesture.start(PROCESS_ARGV_SOURCE_INDEX, point(1000, 1000), panned);
    observe(gesture.move(PROCESS_ARGV_SOURCE_INDEX, point(FAR_TOUCH_X, FAR_TOUCH_X)));
    const pinched = gesture.move(2, point(PINCH_RESULT_X, 100));
    observe(pinched);
    gesture.end(2, pinched);
    observe(gesture.move(1, point(SPREAD_DISTANCE, PAN_DELTA_Y)));
    break;
  }
  case "cancel": {
    gesture.start(1, point(100, TOUCH_START_Y), view(TOUCH_X, PAN_DELTA_X, 2));
    gesture.cancel(INACTIVE_POINTER_ID);
    observe(gesture.move(1, point(PAN_STEP_X, 100)));
    gesture.cancel(1);
    observe(gesture.move(1, point(TOUCH_X, TOUCH_X)));
    gesture.start(2, point(0, 0), view(VIEW_WIDTH, 60, 1));
    gesture.cancel();
    observe(gesture.move(2, point(10, 10)));
    gesture.start(PROCESS_ARGV_SOURCE_INDEX, point(TOUCH_X, TOUCH_X), view(0, 0, 1));
    observe(gesture.move(PROCESS_ARGV_SOURCE_INDEX, point(COINCIDENT_OFFSET_X, TOUCH_X)));
    break;
  }
  case "coincident": {
    gesture.start(1, point(0, 0), view(VIEW_WIDTH, 60, 2));
    gesture.start(2, point(0, 0), view(VIEW_WIDTH, 60, 2));
    observe(gesture.move(2, point(TOUCH_MIN_X, 0)));
    observe(gesture.move(2, point(TOUCH_SECOND_X, 0)));
    break;
  }
  default: throw new Error(`Unknown touch scenario: ${process.argv[2]}`);
}
for (const value of observations) {
  process.stdout.write(`${Buffer.from(value, "utf8").toString("hex")}\n`);
}

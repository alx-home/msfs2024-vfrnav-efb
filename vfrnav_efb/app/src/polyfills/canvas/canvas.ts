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

export { };

type StackValue = { a: number, b: number, c: number, d: number, e: number, f: number };
type Stack = StackValue[];


declare global {
  interface CanvasRenderingContext2D {
    _t2stack: Stack;
    setTransform(_a: number, _b: number, _c: number, _d: number, _e: number, _f: number): void;
  }

  interface HTMLCanvasElement {
    getContext(_contextId: "2d", _options?: CanvasRenderingContext2DSettings): CanvasRenderingContext2D | null;
  }
}

type CanvasContext = CanvasRenderingContext2D;

const ELLIPSE_CENTER_ANGLE = 0;
const ELLIPSE_CENTER_X = 0;
const ELLIPSE_UNIT_RADIUS = 1;

const installMethod = (target: object, name: string, value: unknown, onlyWhenMissing = false): void => {
  const current = Reflect.get(target, name) as unknown;
  if (onlyWhenMissing && current !== undefined && current !== null) {
    return;
  }

  Object.defineProperty(target, name, {
    value,
    writable: true,
    configurable: true,
  });
};

const canvasPolyfill = () => {
  const prototype = CanvasRenderingContext2D.prototype;

  installMethod(prototype, "ellipse", function (
    this: CanvasContext,
    ...args: [
      number, number, number, number, number, number, number, boolean?
    ]
  ) {
    const [x, y, radiusX, radiusY, rotation, startAngle, endAngle, antiClockwise = false] = args;
    this.save();
    this.translate(x, y);
    this.rotate(rotation);
    this.scale(radiusX, radiusY);
    this.arc(ELLIPSE_CENTER_X, ELLIPSE_CENTER_ANGLE, ELLIPSE_UNIT_RADIUS, startAngle, endAngle, antiClockwise);
    this.restore();
  }, true);

  if (prototype.getTransform !== undefined) {
    return;
  }

  const setTransform = prototype.setTransform;
  installMethod(prototype, "getTransform", function (this: CanvasContext): DOMMatrix {
    console.assert(this._t2stack !== undefined, "getTransform: _t2stack not initialized, context created before canvasPolyfill()");
    const m = new DOMMatrix();
    const t = this._t2stack.at(-1)!;
    m.a = t.a;
    m.b = t.b;
    m.c = t.c;
    m.d = t.d;
    m.e = t.e;
    m.f = t.f;

    return m;
  });

  const save = prototype.save;
  installMethod(prototype, "save", function (this: CanvasContext) {
    const t = this.getTransform();
    this._t2stack.push({ a: t.a, b: t.b, c: t.c, d: t.d, e: t.e, f: t.f });
    save.call(this);
    setTransform.call(this, t.a, t.b, t.c, t.d, t.e, t.f);
  });

  const restore = prototype.restore;
  installMethod(prototype, "restore", function (this: CanvasContext) {
    console.assert(this._t2stack !== undefined, "restore: _t2stack not initialized, context created before canvasPolyfill()");

    this._t2stack.pop()!;

    if (!this._t2stack.length) {
      this._t2stack.push({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 });
    }

    const t = this._t2stack.at(-1)!;
    restore.call(this);
    setTransform.call(this, t.a, t.b, t.c, t.d, t.e, t.f);
  });

  const transform = (context: CanvasContext, a: number, b: number, c: number, d: number, e: number, f: number): void => {
    const t = context.getTransform();
    context.setTransform(
      t.a * a + t.c * b,
      t.b * a + t.d * b,
      t.a * c + t.c * d,
      t.b * c + t.d * d,
      t.e + t.a * e + t.c * f,
      t.f + t.b * e + t.d * f
    );
  };
  installMethod(prototype, "transform", function (this: CanvasContext, a: number, b: number, c: number, d: number, e: number, f: number): void {
    transform(this, a, b, c, d, e, f);
  });

  installMethod(prototype, "setTransform", function (
    this: CanvasContext | undefined,
    a: number | DOMMatrix2DInit | undefined,
    b?: number,
    c?: number,
    d?: number,
    e?: number,
    f?: number
  ): void {
    const canvasContext = this!;
    // setTransform has two signature
    if (typeof a === "object" || a === undefined) {
      const matrix = a ?? {};
      const { a: aa = 1, b: bb = 0, c: cc = 0, d: dd = 1, e: ee = 0, f: ff = 0 } = matrix;
      canvasContext._t2stack[canvasContext._t2stack.length - 1] = { a: aa, b: bb, c: cc, d: dd, e: ee, f: ff };
      setTransform.call(canvasContext, aa, bb, cc, dd, ee, ff);
      return;
    }

    const values = [a, b!, c!, d!, e!, f!] as const;
    const cIndex = 2;
    const dIndex = 3;
    const eIndex = 4;
    const fIndex = 5;
    canvasContext._t2stack[canvasContext._t2stack.length - 1] = { a: values[0], b: values[1], c: values[cIndex], d: values[dIndex], e: values[eIndex], f: values[fIndex] };
    setTransform.call(canvasContext, values[0], values[1], values[cIndex], values[dIndex], values[eIndex], values[fIndex]);
  });

  installMethod(prototype, "resetTransform", function (this: CanvasContext) {
    this.setTransform(1, 0, 0, 1, 0, 0);
  });

  installMethod(prototype, "scale", function (this: CanvasContext, sx: number, sy: number): void {
    const t = this.getTransform();
    this.setTransform(
      t.a * sx, t.b * sx,
      t.c * sy, t.d * sy,
      t.e, t.f);
  });

  installMethod(prototype, "rotate", function (this: CanvasContext, w: number) {
    const t = this.getTransform();

    const cw = Math.cos(w);
    const sw = Math.sin(w);

    this.setTransform(
      t.a * cw + t.c * sw,
      t.b * cw + t.d * sw,
      t.c * cw - t.a * sw,
      t.d * cw - t.b * sw,
      t.e, t.f);
  });

  installMethod(prototype, "translate", function (this: CanvasContext, x: number, y: number) {
    const t = this.getTransform();
    this.setTransform(t.a, t.b, t.c, t.d,
      t.e + x * t.a + y * t.c,
      t.f + x * t.b + y * t.d);
  });

  const getContext = HTMLCanvasElement.prototype.getContext;
  installMethod(HTMLCanvasElement.prototype, "getContext", function (
    this: HTMLCanvasElement,
    contextId: "2d",
    options?: CanvasRenderingContext2DSettings
  ): CanvasRenderingContext2D | null {
    const context = getContext.call(this, contextId, options) as CanvasRenderingContext2D | null;
    if (context) {
      context._t2stack = [{ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }];
    }
    return context;
  });
};

canvasPolyfill();
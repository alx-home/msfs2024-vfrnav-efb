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

export type GesturePoint = { x: number, y: number };
export type GestureView = { left: number, top: number, zoom: number };

export class PanZoomGesture {
  private readonly pointers = new Map<number, GesturePoint>();
  private origin: { center: GesturePoint, distance: number, view: GestureView } | null = null;

  get active() { return this.pointers.size !== 0; }

  start(id: number, point: GesturePoint, view: GestureView) {
    if (this.pointers.size >= 2 || this.pointers.has(id)) {
      return;
    }

    this.pointers.set(id, point);
    this.resetOrigin(view);
  }

  move(id: number, point: GesturePoint): GestureView | undefined {
    if (!this.pointers.has(id) || !this.origin) {
      return;
    }

    this.pointers.set(id, point);

    const { center, distance } = this.measure();
    const zoom = this.origin.distance > 0
      ? Math.max(1, this.origin.view.zoom * distance / this.origin.distance)
      : this.origin.view.zoom;
    const ratio = zoom / this.origin.view.zoom;
    const view = {
      zoom,
      left: (this.origin.view.left + this.origin.center.x) * ratio - center.x,
      top: (this.origin.view.top + this.origin.center.y) * ratio - center.y
    };

    if (this.pointers.size === 2 && this.origin.distance === 0 && distance > 0) {
      this.resetOrigin(view);
    }

    return view;
  }

  end(id: number, view: GestureView) {
    if (this.pointers.delete(id)) {
      this.resetOrigin(view);
    }
  }

  cancel(id?: number) {
    if (id !== undefined && !this.pointers.has(id)) {
      return;
    }

    this.pointers.clear();
    this.origin = null;
  }

  private measure() {
    const [first, second = first] = [...this.pointers.values()];

    return {
      center: { x: (first.x + second.x) / 2, y: (first.y + second.y) / 2 },
      distance: Math.hypot(first.x - second.x, first.y - second.y)
    };
  }

  private resetOrigin(view: GestureView) {
    this.origin = this.pointers.size ? { ...this.measure(), view: { ...view } } : null;
  }
}

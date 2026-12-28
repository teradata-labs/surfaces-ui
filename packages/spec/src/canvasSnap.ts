import { CANVAS_GRID, CANVAS_MIN_SIDE, type CanvasDocument, type CanvasItem } from "@surfaces-ui/document";

/*
 * Where an item goes when a person moves or sizes it on a canvas: kept on the board, and, with snapping on, drawn
 * to the edges and middles of the board and of the other items when it is near one, and to the grid otherwise.
 * No DOM: an editor gives it numbers in the canvas's units and draws what it answers.
 */

/** A line an item snapped to, for an editor to draw: across the board at `at`, on the axis it measures. */
export interface CanvasGuide {
  axis: "x" | "y";
  at: number;
}

/** Which edges a drag moves: all of the item (a move), or the sides a handle holds. */
export type CanvasGrip = "move" | "n" | "s" | "e" | "w" | "ne" | "nw" | "se" | "sw";

export interface SnapOptions {
  /** False places it exactly where the pointer is, kept on the board. */
  snap: boolean;
  /** How near, in units, a line must be to draw the item to it. */
  within?: number;
}

const round = (value: number) => Math.round(value * 100) / 100;

/** The lines to snap to on one axis: the board's edges and middle, and every other item's. */
function lines(canvas: CanvasDocument, id: string, axis: "x" | "y"): number[] {
  const size = axis === "x" ? canvas.width : canvas.height;
  const found = [0, size / 2, size];
  for (const other of canvas.items) {
    if (other.id === id) continue;
    const from = axis === "x" ? other.x : other.y;
    const length = axis === "x" ? other.w : other.h;
    found.push(from, from + length / 2, from + length);
  }
  return found;
}

/** The nearest of `to` to any of `points`, within reach: how far to shift, and the line. */
function nearest(points: number[], to: number[], within: number): { shift: number; at: number } | undefined {
  let best: { shift: number; at: number } | undefined;
  for (const point of points) {
    for (const line of to) {
      const shift = line - point;
      if (Math.abs(shift) <= within && (!best || Math.abs(shift) < Math.abs(best.shift))) best = { shift, at: line };
    }
  }
  return best;
}

/**
 * The item as it would be after a drag: `dx` and `dy` are how far the pointer has travelled since the item was
 * `from`. A move keeps its size; a handle moves only its own edges, and never makes the item smaller than the
 * least side. The answer is always on the board.
 */
export function dragCanvasItem(canvas: CanvasDocument, from: CanvasItem, grip: CanvasGrip, dx: number, dy: number, options: SnapOptions): { item: CanvasItem; guides: CanvasGuide[] } {
  const grid = canvas.grid ?? CANVAS_GRID;
  const within = options.within ?? 6;
  const guides: CanvasGuide[] = [];
  let { x, y, w, h } = from;

  if (grip === "move") {
    x += dx;
    y += dy;
    if (options.snap) {
      const onX = nearest([x, x + w / 2, x + w], lines(canvas, from.id, "x"), within);
      if (onX) {
        x += onX.shift;
        guides.push({ axis: "x", at: onX.at });
      } else x = Math.round(x / grid) * grid;
      const onY = nearest([y, y + h / 2, y + h], lines(canvas, from.id, "y"), within);
      if (onY) {
        y += onY.shift;
        guides.push({ axis: "y", at: onY.at });
      } else y = Math.round(y / grid) * grid;
    }
    x = Math.max(0, Math.min(canvas.width - w, x));
    y = Math.max(0, Math.min(canvas.height - h, y));
    return { item: { ...from, x: round(x), y: round(y) }, guides };
  }

  // An edge that moves, snapped; the opposite edge stays where it was.
  const edge = (axis: "x" | "y", value: number): number => {
    if (!options.snap) return value;
    const on = nearest([value], lines(canvas, from.id, axis), within);
    if (on) {
      guides.push({ axis, at: on.at });
      return on.at;
    }
    return Math.round(value / grid) * grid;
  };
  let left = x;
  let right = x + w;
  let top = y;
  let bottom = y + h;
  if (grip.includes("w")) left = Math.max(0, Math.min(right - CANVAS_MIN_SIDE, edge("x", left + dx)));
  if (grip.includes("e")) right = Math.min(canvas.width, Math.max(left + CANVAS_MIN_SIDE, edge("x", right + dx)));
  if (grip.includes("n")) top = Math.max(0, Math.min(bottom - CANVAS_MIN_SIDE, edge("y", top + dy)));
  if (grip.includes("s")) bottom = Math.min(canvas.height, Math.max(top + CANVAS_MIN_SIDE, edge("y", bottom + dy)));
  return { item: { ...from, x: round(left), y: round(top), w: round(right - left), h: round(bottom - top) }, guides };
}

/** A place for something new of this size: the middle of the board, stepped down and along while another item starts there. */
export function freeCanvasPlace(canvas: CanvasDocument, w: number, h: number): { x: number; y: number } {
  const grid = canvas.grid ?? CANVAS_GRID;
  const fit = (value: number, most: number) => Math.max(0, Math.min(most, Math.round(value / grid) * grid));
  let x = fit((canvas.width - w) / 2, canvas.width - w);
  let y = fit((canvas.height - h) / 2, canvas.height - h);
  for (let tries = 0; tries < 20 && canvas.items.some((item) => item.x === x && item.y === y); tries++) {
    x = fit(x + grid, canvas.width - w);
    y = fit(y + grid, canvas.height - h);
  }
  return { x, y };
}

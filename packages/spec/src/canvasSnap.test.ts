import type { CanvasDocument } from "@surfaces-ui/document";
import { describe, expect, it } from "vitest";
import { dragCanvasItem, freeCanvasPlace } from "./canvasSnap.js";

const canvas: CanvasDocument = {
  id: "c",
  title: "C",
  catalogId: "urn:test",
  width: 960,
  height: 540,
  items: [
    { id: "a", x: 100, y: 100, w: 200, h: 100 },
    { id: "b", x: 500, y: 300, w: 200, h: 100 },
  ],
  components: [],
};
const a = canvas.items[0]!;

describe("dragging on a canvas", () => {
  it("moves to the grid when nothing is near, and exactly when snapping is off", () => {
    expect(dragCanvasItem(canvas, a, "move", 33, 47, { snap: true }).item).toMatchObject({ x: 140, y: 140, w: 200, h: 100 });
    expect(dragCanvasItem(canvas, a, "move", 33, 47, { snap: false }).item).toMatchObject({ x: 133, y: 147 });
  });

  it("draws an edge to another item's edge when near, and says which line", () => {
    // a's left edge comes within reach of b's left edge at 500.
    const moved = dragCanvasItem(canvas, a, "move", 397, 0, { snap: true });
    expect(moved.item.x).toBe(500);
    expect(moved.guides).toContainEqual({ axis: "x", at: 500 });
    // Its middle to the board's middle.
    expect(dragCanvasItem(canvas, a, "move", 283, 0, { snap: true }).item.x).toBe(380);
  });

  it("keeps an item on the board", () => {
    expect(dragCanvasItem(canvas, a, "move", 5000, -5000, { snap: true }).item).toMatchObject({ x: 760, y: 0 });
  });

  it("sizes from a handle, moving only that handle's edges, never under the least side", () => {
    expect(dragCanvasItem(canvas, a, "se", 43, 18, { snap: true }).item).toEqual({ id: "a", x: 100, y: 100, w: 240, h: 120 });
    expect(dragCanvasItem(canvas, a, "nw", -41, -19, { snap: true }).item).toEqual({ id: "a", x: 60, y: 80, w: 240, h: 120 });
    expect(dragCanvasItem(canvas, a, "e", -1000, 0, { snap: false }).item.w).toBe(8);
  });

  it("finds a place for something new that is not on top of another", () => {
    expect(freeCanvasPlace(canvas, 200, 100)).toEqual({ x: 380, y: 220 });
    const taken = { ...canvas, items: [...canvas.items, { id: "c", x: 380, y: 220, w: 200, h: 100 }] };
    expect(freeCanvasPlace(taken, 200, 100)).toEqual({ x: 400, y: 240 });
  });
});

import { describe, expect, it } from "vitest";
import { type DropBox, type DropTarget, type Pair, SLOT, besideAt, dropTarget, halfOf } from "./drop.js";

const r = (left: number, top: number, width: number, height: number) => ({ left, top, width, height });
const kid = (id: string, ...box: [number, number, number, number]) => ({ id, label: id, rect: r(...box) });
// A page 800 wide: a heading, a two-up grid of cards, a card holding a stack; 24 between each.
const page: DropBox = { id: "root", label: "The page", depth: 0, rect: r(0, 0, 800, 700), sideBySide: false, children: [kid("head", 20, 20, 760, 60), kid("grid", 20, 104, 760, 200), kid("card", 20, 328, 760, 200)] };
const grid: DropBox = { id: "grid", label: "Grid", depth: 1, rect: r(20, 104, 760, 200), sideBySide: true, children: [kid("a", 20, 104, 368, 200), kid("b", 412, 104, 368, 200)] };
const stack: DropBox = { id: "in", label: "Card", depth: 1, rect: r(40, 348, 720, 160), sideBySide: false, children: [kid("c", 40, 348, 720, 60), kid("d", 40, 448, 720, 60)] };
const boxes = [page, grid, stack];
const at = (x: number, y: number, was?: DropTarget) => dropTarget(boxes, x, y, was);
const said = (t: DropTarget | undefined) => (t?.kind === "place" ? `${t.container} ${t.index}` : t?.kind === "beside" ? `${t.side} of ${t.of}` : undefined);

describe("where a drag would land", () => {
  it("has an answer everywhere, gaps and margins included", () => {
    for (let y = -20; y <= 760; y += 3) for (let x = -20; x <= 820; x += 20) expect(at(x, y), `${x},${y}`).toBeDefined();
  });
  it("gives a gap to the place it is", () => {
    expect(said(at(400, 92))).toBe("root 1");
    expect(said(at(400, 316))).toBe("root 2");
    expect(said(at(400, 690))).toBe("root 3");
    expect(said(at(400, 4))).toBe("root 0");
    expect(said(at(400, 428))).toBe("in 1");
  });
  it("goes between what is side by side, and before or after it at its rim", () => {
    expect(said(at(60, 200))).toBe("grid 0");
    expect(said(at(400, 200))).toBe("grid 1");
    expect(said(at(700, 200))).toBe("grid 2");
    expect(said(at(400, 108))).toBe("root 1");
    expect(said(at(400, 300))).toBe("root 2");
  });
  it("marks a place tall enough to see, as wide as what is there, and says where it is", () => {
    const t = at(400, 92)!;
    expect(t.slot).toEqual(r(20, 80, 760, 24));
    expect(t.text).toBe("In the page, after head");
    expect(at(400, 4)!.slot.height).toBeGreaterThanOrEqual(SLOT);
    const across = at(400, 200)!;
    expect(across.slot).toMatchObject({ top: 104, height: 200, width: 24 });
  });
  it("does not flicker at a boundary", () => {
    const above = at(400, 340 + 30)!;
    expect(said(above)).toBe("in 0");
    expect(said(at(400, 382, above))).toBe("in 0");
    expect(said(at(400, 395, above))).toBe("in 1");
    const left = at(150, 200)!;
    expect(said(at(208, 200, left))).toBe("grid 0");
    expect(said(at(230, 200, left))).toBe("grid 1");
  });
  it("makes a column only on the box for one, shown for what the pointer is over in a stack", () => {
    expect(besideAt(boxes, 400, 50).map((b) => b.id)).toEqual(["head"]);
    const head = besideAt(boxes, 400, 50)[0]!;
    expect(head.left.width).toBe(72);
    expect(halfOf(head, "right")).toEqual(r(408, 20, 372, 60));
    expect(said(at(30, 50))).toBe("left of head");
    expect(said(at(760, 50))).toBe("right of head");
    // The card keeps a strip at its side; what it holds has the rest.
    expect(besideAt(boxes, 400, 378).map((b) => [b.id, b.left.width])).toEqual([["card", 24], ["c", 72]]);
    expect(said(at(30, 378))).toBe("left of card");
    expect(said(at(60, 378))).toBe("left of c");
    const over = at(400, 50)!;
    // Never from the side of the page or a gap, however long the pointer is there, nor in what is side by side already.
    let t: DropTarget | undefined = over;
    for (let i = 0; i < 50; i++) t = at(4, 50, t);
    expect(t?.kind).toBe("place");
    expect(said(at(60, 200))).toBe("grid 0");
    expect(besideAt([{ ...page, children: [kid("thin", 20, 20, 90, 40)] }], 60, 30)).toEqual([]);
  });
  it("puts what is in a row in order at a cell's sides, and goes into the cell in its middle", () => {
    const cell: DropBox = { id: "in-b", label: "Card b", depth: 2, rect: r(424, 116, 344, 176), sideBySide: false, children: [kid("t", 424, 116, 344, 80), kid("u", 424, 212, 344, 80)] };
    const all = [page, { ...grid, home: true }, cell];
    expect(said(dropTarget(all, 760, 150, undefined))).toBe("grid 2");
    expect(said(dropTarget(all, 440, 150, undefined))).toBe("grid 1");
    expect(said(dropTarget(all, 600, 130, undefined))).toBe("in-b 0");
  });
  it("offers a column in a cell to what comes from elsewhere", () => {
    const cell: DropBox = { id: "in-b", label: "Card b", depth: 2, rect: r(424, 116, 344, 176), sideBySide: false, children: [kid("t", 424, 116, 344, 80), kid("u", 424, 212, 344, 80)] };
    expect(said(dropTarget([page, grid, cell], 735, 150, undefined))).toBe("right of t");
    expect(said(dropTarget([page, grid, cell], 764, 150, undefined))).toBe("grid 2");
  });
  it("offers none where it would be drawn one above the other", () => {
    expect(besideAt([{ ...page, pairWidth: 761 }], 30, 50)).toEqual([]);
    expect(besideAt([{ ...page, pairWidth: 760 }], 30, 50).map((b) => b.id)).toEqual(["head"]);
  });
  it("goes into an empty container", () => {
    const empty: DropBox = { ...stack, children: [] };
    expect(said(dropTarget([page, empty], 400, 352, undefined))).toBe("in 0");
  });
  it("reads a grid's short last row across, the empty part of it included", () => {
    const three: DropBox = { ...grid, rect: r(20, 104, 760, 420), children: [...grid.children, kid("e", 20, 324, 368, 200)] };
    const alone = { ...page, children: page.children.slice(0, 2) };
    const t = dropTarget([alone, three], 600, 360, undefined);
    expect(said(t)).toBe("grid 3");
    expect(t!.slot).toMatchObject({ top: 324, height: 200 });
    expect(said(dropTarget([alone, three], 40, 420, undefined))).toBe("grid 2");
  });
  it("treats a grid drawn narrow as the stack it is drawn as", () => {
    const narrow: DropBox = { ...grid, children: [kid("a", 20, 104, 760, 90), kid("b", 20, 214, 760, 90)] };
    expect(said(dropTarget([page, narrow, stack], 400, 204, undefined))).toBe("grid 1");
  });

  // The whole page, every 7 px, however the pointer got there.
  const spots = Array.from({ length: 100 }, (_, r) => Array.from({ length: 114 }, (_, k) => [k * 7, r * 7] as const)).flat();
  it("settles at once: a still pointer never changes the answer", () => {
    const moved = spots.filter(([x, y]) => {
      const once = at(x, y);
      return said(at(x, y, once)) !== said(once);
    });
    expect(moved).toEqual([]);
  });
  it("offers the same column wherever the pointer came from", () => {
    const from = [undefined, at(400, 92), at(400, 378), at(60, 200), at(400, 50), at(60, 378)];
    const differ = spots.filter(([x, y]) => new Set(from.map((was) => { const t = at(x, y, was); return t?.kind === "beside" ? said(t) : ""; })).size > 1);
    // Only within the few pixels it holds on for.
    expect(differ.length / spots.length).toBeLessThan(0.01);
  });
  it("gives the same answer for the same spot, whatever path the pointer took, wherever it is clear of a boundary", () => {
    // A spot is clear when the answer, with nothing held, is the same all round it, further than any hold reaches.
    const R = 12;
    const ring = [[R, 0], [-R, 0], [0, R], [0, -R], [R, R], [-R, -R], [R, -R], [-R, R]] as const;
    const clear = spots.filter(([x, y]) => ring.every(([dx, dy]) => said(at(x + dx, y + dy)) === said(at(x, y))));
    expect(clear.length).toBeGreaterThan(spots.length / 2);
    const from = [undefined, at(400, 92), at(400, 378), at(60, 200), at(400, 50), at(60, 378), at(700, 200), at(400, 428)];
    const differ = clear.filter(([x, y]) => new Set(from.map((was) => said(at(x, y, was)))).size > 1);
    expect(differ).toEqual([]);
  });
  it("draws the column where the pair was measured, not by a guess", () => {
    const pair: Pair = { fits: true, gap: 20, left: { dx: 5, width: 351 }, right: { dx: 385, width: 350 } };
    const measured: DropBox = { ...page, children: [{ ...kid("head", 20, 20, 760, 60), pair }, ...page.children.slice(1)] };
    const head = besideAt([measured], 400, 50)[0]!;
    expect(halfOf(head, "left")).toEqual(r(25, 20, 351, 60));
    expect(halfOf(head, "right")).toEqual(r(405, 20, 350, 60));
    expect(said(dropTarget([measured], 30, 50, undefined))).toBe("left of head");
    // A measured pair that would be drawn one above the other is not offered, whatever the width.
    const stacked: DropBox = { ...measured, children: [{ ...kid("head", 20, 20, 760, 60), pair: { ...pair, fits: false } }] };
    expect(besideAt([stacked], 30, 50)).toEqual([]);
  });
});

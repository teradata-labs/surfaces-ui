/*
 * Where a dragged element would land, from where things are drawn. Pure: no DOM and no React, so it is tested on boxes
 * and a host can feed it boxes of its own (`measureDrop` reads them from an arranged surface).
 *
 * Every point has an answer (a gap belongs to the nearer place, the margin to the page), so the mark never goes out
 * while something is dragged. The same spot gives the same answer whatever path the pointer took, except within a few
 * pixels of a boundary, where the answer it had is held until the pointer is clearly past it, so it does not flicker.
 * And side by side is only ever a box a person drops on, never worked out from how long the pointer rested.
 */
export interface Rect {
  left: number;
  top: number;
  width: number;
  height: number;
}
/**
 * What two elements put side by side where an element sits are drawn as, measured (`measureDrop`): whether they land on
 * one line, the gap between them, and the left and right one's box, as an offset from the element's left edge and a
 * width. Where it is not given, `DropBox.pairWidth` and `PAIR_GAP` stand in.
 */
export interface Pair {
  fits: boolean;
  gap: number;
  left: { dx: number; width: number };
  right: { dx: number; width: number };
}
export interface DropBox {
  /** The container, and how it reads: "The page", "Card “Sales”". */
  id: string;
  label: string;
  depth: number;
  rect: Rect;
  /** What it holds, in order, without the element being dragged. */
  children: { id: string; label: string; rect: Rect; pair?: Pair }[];
  /** An empty container's own room, below its bar, which is what is marked; its whole box takes the drop. */
  room?: Rect;
  /** A Row or Grid: what it holds is already beside one another. */
  sideBySide: boolean;
  /** It holds the element being dragged, so a drag over another of its cells is most likely to put them in order. */
  home?: boolean;
  /** The least width two things put side by side here are drawn so in; narrower, they are drawn one above the other. */
  pairWidth?: number;
  /** It reads right to left: what is side by side runs from its right edge, so a place between two is counted from there. */
  rtl?: boolean;
}
export type DropTarget =
  | { kind: "place"; container: string; index: number; slot: Rect; across: boolean; empty?: boolean; text: string }
  | { kind: "beside"; of: string; side: "left" | "right"; container: string; slot: Rect; text: string }
  | { kind: "page"; where: "above" | "below"; slot: Rect; text: string };

/** The least a slot is drawn, across the line; a wider gap is filled. */
export const SLOT = 14;
/** How far past the middle of something the pointer goes before the answer changes back. */
const HOLD = 10;
/** How far out of a column's zone the pointer goes before it is let go. */
const EASE = 4;
/** How near a container's own top or bottom (or side, across) the pointer is to mean before or after it, not in it. */
const RIM = 10;
/** The most of a cell's side that is its row's or grid's own. */
const CELL = 72;
/** And when what is dragged is not from that row: the cell has nearly all of it, to take a column of its own. */
const STRIP = 24;
/** A column box at an element's side: this share of its width, between these. */
export const COLUMN = { share: 0.14, least: 28, most: 72 };

const right = (r: Rect) => r.left + r.width;
const bottom = (r: Rect) => r.top + r.height;
const inside = (r: Rect, x: number, y: number, by = 0) => x >= r.left - by && x <= right(r) + by && y >= r.top - by && y <= bottom(r) + by;

/** Whether two boxes share a line: their heights overlap by at least half of the smaller. */
const sameLine = (a: Rect, b: Rect) => Math.min(bottom(a), bottom(b)) - Math.max(a.top, b.top) > Math.min(a.height, b.height) / 2;

/** What a container holds, as the lines it is drawn in: one thing to a line when stacked, as a Row or Grid does when narrow. */
export function linesOf(box: DropBox): { index: number; rect: Rect }[][] {
  const lines: { index: number; rect: Rect }[][] = [];
  box.children.forEach((c, index) => {
    const line = lines.at(-1);
    if (line && sameLine(line[0]!.rect, c.rect)) line.push({ index, rect: c.rect });
    else lines.push([{ index, rect: c.rect }]);
  });
  return lines;
}

/** The place between two things (or before the first, after the last), filled when there is room and never less than `SLOT`. */
function slotBetween(a: Rect | undefined, b: Rect | undefined, frame: Rect, across: boolean): Rect {
  const start = across ? (a ? right(a) : (b ? b.left - SLOT : frame.left)) : a ? bottom(a) : b ? b.top - SLOT : frame.top;
  const end = across ? (b ? b.left : a ? right(a) + SLOT : right(frame)) : b ? b.top : a ? bottom(a) + SLOT : bottom(frame);
  const size = Math.max(SLOT, Math.min(end - start, SLOT * 2));
  const middle = (start + end) / 2;
  if (!across) return { left: frame.left, width: frame.width, top: middle - size / 2, height: size };
  const top = Math.min(...[a, b].flatMap((r) => (r ? [r.top] : [])));
  const foot = Math.max(...[a, b].flatMap((r) => (r ? [bottom(r)] : [])));
  return { left: middle - size / 2, width: size, top, height: foot - top };
}

/** An element the dragged one can be put beside, and the two zones at its sides that mean so. */
export interface Beside {
  id: string;
  container: string;
  label: string;
  rect: Rect;
  left: Rect;
  right: Rect;
  pair?: Pair;
}

/** How much of its side something that holds other things keeps for itself; the rest is theirs. */
const OUTER = 24;

/**
 * What the dragged element can be put beside at a point, outermost first: each thing the pointer is over that sits in a
 * stack. Something holding another of these keeps a strip at its sides, and what it holds has the rest, so each is
 * reached the same way wherever the pointer came from. Nothing is here that is too narrow to have a side and a middle.
 */
export function besideAt(boxes: readonly DropBox[], x: number, y: number): Beside[] {
  const over = [...boxes]
    .sort((a, b) => a.depth - b.depth)
    .flatMap((box) => (box.sideBySide ? [] : box.children.filter((c) => inside(c.rect, x, y)).map((c) => ({ ...c, container: box.id, least: box.pairWidth ?? 0 }))));
  return over.flatMap((c, i) => {
    const inner = over[i + 1];
    const full = Math.max(COLUMN.least, Math.min(COLUMN.most, c.rect.width * COLUMN.share));
    // A row or grid takes columns itself, as first or last in it.
    // Measured, a pair either lands on one line or does not; unmeasured, it needs the least width the container says.
    const fits = c.pair ? c.pair.fits : c.rect.width >= c.least;
    if (!fits || c.rect.width < full * 4 || boxes.some((b) => b.id === c.id && b.sideBySide)) return [];
    const width = inner ? Math.min(OUTER, full) : full;
    return [{ id: c.id, container: c.container, label: c.label, rect: c.rect, left: { ...c.rect, width }, right: { ...c.rect, left: right(c.rect) - width, width }, ...(c.pair ? { pair: c.pair } : {}) }];
  });
}

/** The gap a pair made side by side has between its two (`--sf-space-4` as standard; the theme's density changes it). */
export const PAIR_GAP = 16;
/**
 * Where the new column would be: its box as measured where the pair is drawn, and otherwise half of the element, less
 * half the gap between the two.
 */
export const halfOf = (b: Pick<Beside, "rect" | "pair">, side: "left" | "right", gap = PAIR_GAP): Rect => {
  const measured = b.pair?.[side];
  if (measured) return { ...b.rect, left: b.rect.left + measured.dx, width: measured.width };
  const width = Math.max(0, (b.rect.width - gap) / 2);
  return { ...b.rect, width, left: side === "left" ? b.rect.left : b.rect.left + b.rect.width - width };
};

/** The container the pointer is in: the innermost, unless it is at that one's rim, which means before or after it. */
function containerAt(boxes: readonly DropBox[], x: number, y: number, was?: string): DropBox | undefined {
  const root = boxes.find((b) => b.depth === 0);
  const within = boxes.filter((b) => b.depth > 0 && inside(b.rect, x, y)).sort((a, b) => b.depth - a.depth);
  for (const box of within) {
    // What lists it, or the thing it is in (a card's own stack).
    const holder = boxes.filter((b) => b.depth < box.depth && b.children.some((c) => c.id === box.id || (inside(c.rect, x, y) && c.rect.width >= box.rect.width && c.rect.height >= box.rect.height))).sort((a, b) => b.depth - a.depth)[0];
    const across = holder?.sideBySide ?? false;
    // Across, the side is the cell's own, which has the padding of what is in it.
    const cell = (across && holder?.children.find((c) => inside(c.rect, x, y))?.rect) || box.rect;
    const size = across ? cell.width : box.rect.height;
    const from = across ? Math.min(x - cell.left, right(cell) - x) : Math.min(y - box.rect.top, bottom(box.rect) - y);
    // In a row or grid, a quarter of each cell at either side is the row's own, so what is in it can be put in order.
    const rim = across ? (holder?.home ? Math.min(CELL, size / 4) : Math.min(STRIP, size / 8)) : Math.min(RIM, size / 4);
    // At the edge of the rim, whichever it was: in it stays in, out of it stays out.
    const at = was === box.id ? rim - 4 : was === holder?.id ? rim + 4 : rim;
    if (box.children.length === 0 || from >= Math.max(0, at)) return box;
  }
  return root;
}

export function dropTarget(boxes: readonly DropBox[], x: number, y: number, was: DropTarget | undefined, gap = PAIR_GAP): DropTarget | undefined {
  // In a zone for a column: the outermost whose zone it is, held until the pointer is clearly out of it.
  const column = was?.kind === "beside" ? was : undefined;
  const box = containerAt(boxes, x, y, was && was.kind !== "page" ? was.container : undefined);
  const depth = (id: string) => boxes.find((b) => b.id === id)?.depth ?? 0;
  // Not beside what is in a cell, while the pointer is at the side of it that is its row's.
  for (const b of besideAt(boxes, x, y).filter((b) => depth(b.container) <= (box?.depth ?? 0)))
    for (const side of ["left", "right"] as const)
      if (inside(b[side], x, y, column?.of === b.id && column.side === side ? EASE : 0)) return { kind: "beside", of: b.id, side, container: b.container, slot: halfOf(b, side, gap), text: `New column ${side} of ${b.label}` };
  if (!box) return undefined;
  const held = was?.kind === "place" && was.container === box.id ? was : undefined;
  const place = (index: number, slot: Rect, across: boolean): DropTarget => {
    const before = box.children[index - 1];
    const after = box.children[index];
    const where = before ? `after ${before.label}` : after ? `before ${after.label}` : "";
    return { kind: "place", container: box.id, index, slot, across, text: `In ${box.depth === 0 ? box.label.replace(/^T/, "t") : box.label}${where ? `, ${where}` : ""}` };
  };
  if (box.children.length === 0) return { ...place(0, box.room ?? box.rect, false), empty: true } as DropTarget;
  const lines = linesOf(box);
  // A line runs the width of what the container holds, not over its padding.
  const from = Math.min(...box.children.map((c) => c.rect.left));
  const content = { ...box.rect, left: from, width: Math.max(...box.children.map((c) => right(c.rect))) - from };
  // The line the pointer is nearest, with a gap between two lines belonging to the nearer.
  const away = (line: { rect: Rect }[]) => Math.max(Math.min(...line.map((c) => c.rect.top)) - y, y - Math.max(...line.map((c) => bottom(c.rect))), 0);
  const line = lines.reduce((best, l) => (away(l) < away(best) ? l : best));
  // A grid's last row reads across however few are in it.
  if (line.length > 1 || (box.sideBySide && lines.some((l) => l.length > 1))) {
    // Order runs from the right in a right-to-left container: its first child is the one drawn rightmost.
    const passed = line.filter((c) => (box.rtl ? x < c.rect.left + c.rect.width / 2 : x > c.rect.left + c.rect.width / 2)).length;
    let at = passed;
    const wasAt = held?.across ? line.findIndex((c) => c.index === held.index) : -1;
    const heldAt = held?.across && held.index === line.at(-1)!.index + 1 ? line.length : wasAt;
    // One step from where it was: not until the pointer is clearly past the middle between them.
    if (heldAt >= 0 && Math.abs(heldAt - at) === 1) {
      const c = line[Math.min(heldAt, at)]!.rect;
      if (Math.abs(x - (c.left + c.width / 2)) < HOLD) at = heldAt;
    }
    // The two boxes the place is between, as they are drawn left to right.
    const [before, after] = box.rtl ? [line[at]?.rect, line[at - 1]?.rect] : [line[at - 1]?.rect, line[at]?.rect];
    return place(at < line.length ? line[at]!.index : line.at(-1)!.index + 1, slotBetween(before, after, box.rect, true), true);
  }
  const only = line[0]!;
  let after = y > only.rect.top + only.rect.height / 2;
  if (held && !held.across && Math.abs(held.index - (only.index + (after ? 1 : 0))) === 1 && Math.abs(y - (only.rect.top + only.rect.height / 2)) < Math.min(HOLD, only.rect.height / 4)) after = held.index === only.index + 1;
  const index = only.index + (after ? 1 : 0);
  return place(index, slotBetween(box.children[index - 1]?.rect, box.children[index]?.rect, content, false), false);
}

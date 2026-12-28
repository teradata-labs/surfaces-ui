import { CANVAS_GRID, CANVAS_LIMITS, type CanvasContainer, type CanvasDocument, type CanvasItem, canvasItemComponents } from "./canvas.js";
import { A2UI_VERSION } from "./dynamic.js";
import type { PageDocument } from "./page.js";
import type { SurfaceComponent } from "./surface.js";

/*
 * A page and a canvas hold the same components and differ in what places them: a page's containers, which reflow,
 * or a canvas's positions, which do not. These two turn one into the other. Neither is exact, and neither is the
 * other's inverse: a canvas made from a page is that page at one width, with heights estimated; a page made from a
 * canvas keeps the reading order and what sits beside what, and lets go of the exact positions and of overlap.
 *
 * A canvas made from a page remembers that page's containers (`containers`), so the page made from it again has
 * the same ones wherever they still hold the same things: a page that goes to a canvas and back with nothing
 * moved comes back as it was.
 *
 * Nothing here knows any catalog: the caller names the containers that stack and the ones that sit side by side.
 */

/** The ids a container holds, in order: its `children` list. */
const childrenOf = (component: SurfaceComponent | undefined): string[] => (Array.isArray(component?.children) ? (component.children as unknown[]).filter((child): child is string => typeof child === "string") : []);

export interface PageToCanvasOptions {
  /** The components that stack their children top to bottom ("Column"): taken apart, their children placed one under the other. */
  columns: readonly string[];
  /** The components that set their children side by side ("Row"): taken apart, their children sharing the width equally. */
  rows?: readonly string[];
  /** The components that wrap their children onto rows of `columns` each ("Grid"), and how many when it says none. */
  grids?: readonly string[];
  gridColumns?: number;
  /** The share of the width each child of a row or each column of a grid takes, where the component says. Left out, equal shares. */
  sharesOf?(component: SurfaceComponent): readonly number[] | undefined;
  /** The board's width. Defaults to 960. */
  width?: number;
  /** The least the board is tall. It grows to hold everything. Defaults to 540. */
  height?: number;
  /** The room left around the edge, and between things. Default to 40 and 20. */
  margin?: number;
  gap?: number;
  /** How tall a component is at a width, in the canvas's units. Nothing is drawn here, so this is an estimate. Defaults to 120. */
  heightOf?(component: SurfaceComponent, width: number, components: ReadonlyMap<string, SurfaceComponent>): number;
}

/**
 * A page as a canvas: its layout containers are taken apart and everything else is placed where they would have
 * put it at the canvas's width, so a person can then move each thing freely. A container the caller did not name
 * (a card, tabs) stays whole, with everything it holds. The page's `record` does not come along: a canvas has none.
 */
export function pageToCanvas(page: PageDocument, options: PageToCanvasOptions): CanvasDocument {
  const { columns, rows = [], grids = [], gridColumns = 2, width = 960, margin = 40, gap = 20, heightOf = () => 120 } = options;
  const byId = new Map(page.components.map((component) => [component.id, component]));
  const items: CanvasItem[] = [];
  const kept: SurfaceComponent[] = [];
  const seen = new Set<string>();
  const containers: CanvasContainer[] = [];
  // "root" is the one id a canvas may not use: a root that is itself placed takes another name.
  let rootName = "page";
  while (byId.has(rootName)) rootName += "-1";

  /** Places a component and what is under it at a width, and answers how tall it came out. */
  const place = (id: string, x: number, y: number, w: number): number => {
    const component = byId.get(id);
    if (!component || seen.has(id)) return 0;
    const children = childrenOf(component);
    const apart = columns.includes(component.component) ? 1 : rows.includes(component.component) ? Math.max(1, children.length) : grids.includes(component.component) ? Math.max(1, Math.round(Number(component.columns) || gridColumns)) : 0;
    if (apart > 0) {
      seen.add(id);
      const beside = !columns.includes(component.component);
      containers.push({ component, beside, ...(beside && !rows.includes(component.component) ? { across: apart } : {}) });
      const given = apart > 1 ? options.sharesOf?.(component) : undefined;
      const shares = given?.length === apart && given.every((share) => share > 0) ? given : Array.from({ length: apart }, () => 1);
      const room = (w - gap * (apart - 1)) / shares.reduce((sum, share) => sum + share, 0);
      const lefts = shares.map((_, index) => x + index * gap + room * shares.slice(0, index).reduce((sum, share) => sum + share, 0));
      let top = y;
      for (let start = 0; start < children.length; start += apart) {
        const tallest = Math.max(0, ...children.slice(start, start + apart).map((child, index) => place(child, lefts[index]!, top, room * shares[index]!)));
        if (tallest > 0) top += tallest + gap;
      }
      return Math.max(0, top - gap - y);
    }
    const h = Math.max(8, Math.round(heightOf(component, w, byId)));
    const name = id === "root" ? rootName : id;
    items.push({ id: name, x: Math.round(x), y: Math.round(y), w: Math.max(8, Math.round(w)), h });
    for (const part of canvasItemComponents({ components: page.components }, id)) {
      if (seen.has(part.id)) continue;
      seen.add(part.id);
      kept.push(part.id === "root" ? { ...part, id: rootName } : part);
    }
    return h;
  };

  const bottom = margin + place("root", margin, margin, width - margin * 2);
  const step = CANVAS_GRID;
  const height = Math.min(CANVAS_LIMITS.side, Math.max(options.height ?? 540, Math.ceil((bottom + margin) / step) * step));
  return {
    id: page.id,
    title: page.title,
    ...(page.description !== undefined ? { description: page.description } : {}),
    catalogId: page.catalogId,
    a2ui: page.a2ui ?? A2UI_VERSION,
    width,
    height,
    items,
    components: kept,
    ...(containers.length > 0 ? { containers } : {}),
    ...(page.data !== undefined ? { data: page.data } : {}),
    ...(page.theme !== undefined ? { theme: page.theme } : {}),
  };
}

export interface CanvasToPageOptions {
  /** The catalog's container that stacks its children top to bottom: the page's root, and each stack on it. */
  column: string;
  /** The container that sets its children side by side. Left out, things beside each other are stacked, left to right. */
  row?: string;
  /**
   * Extra props for a row, given the widths of what it holds, so a catalog can keep their shares. `kept` is the
   * page's own container when the row is one the canvas remembers, whose shares or count changed on the canvas.
   */
  rowProps?(widths: number[], kept?: SurfaceComponent): Record<string, unknown>;
  /** The share of the width a remembered container gave each child of a row or each column of a grid. Left out, equal shares. */
  sharesOf?(component: SurfaceComponent): readonly number[] | undefined;
}

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
  /** What the box is: an item's id, or a group of boxes made here. */
  of: string | Group;
}
/** Boxes that belong together: one under the other, or side by side with the width each has. */
interface Group {
  stack: boolean;
  kids: (string | Group)[];
  widths: number[];
}

/** Splits boxes into runs along an axis: boxes whose spans overlap are one run. Runs come back in order. */
function runs(boxes: Box[], axis: "x" | "y"): Box[][] {
  const size = axis === "x" ? "w" : "h";
  const sorted = [...boxes].sort((a, b) => a[axis] - b[axis] || a[axis === "x" ? "y" : "x"] - b[axis === "x" ? "y" : "x"]);
  const out: Box[][] = [];
  let end = Number.NEGATIVE_INFINITY;
  for (const box of sorted) {
    // A sliver of overlap is still apart: things placed by hand rarely line up to the unit.
    const slack = Math.min(box[size], 16) / 4;
    if (out.length === 0 || box[axis] >= end - slack) out.push([box]);
    else out[out.length - 1]!.push(box);
    end = Math.max(end, box[axis] + box[size]);
  }
  return out;
}

const sameSet = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((id) => b.includes(id));
const parts = (shares: readonly number[]) => {
  const total = shares.reduce((sum, share) => sum + share, 0) || 1;
  return shares.map((share) => share / total);
};

/**
 * A canvas as a page: what is on it, in reading order, in containers that reflow. Things above one another become
 * a stack; things beside one another become a row; the two nest as the canvas does. Exact positions, sizes and
 * overlap are let go: things that overlap both ways are stacked, back to front.
 *
 * Where the canvas remembers the containers of the page it was made from, one that still holds the same things is
 * the same container again: its id, its kind and its settings, with its children in the order they now have. One
 * that lost or gained something keeps its id and settings too. Only a grouping the page never had gets a new one.
 */
export function canvasToPage(canvas: CanvasDocument, options: CanvasToPageOptions): PageDocument {
  const around = (boxes: Box[], of: Group): Box => {
    const x = Math.min(...boxes.map((box) => box.x));
    const y = Math.min(...boxes.map((box) => box.y));
    return { x, y, w: Math.max(...boxes.map((box) => box.x + box.w)) - x, h: Math.max(...boxes.map((box) => box.y + box.h)) - y, of };
  };
  const group = (boxes: Box[], stack: boolean): Box => around(boxes, { stack, kids: boxes.map((box) => box.of), widths: boxes.map((box) => box.w) });

  /** One box for a group: the group cut into bands, each band into columns, until nothing more comes apart. */
  const build = (boxes: Box[], axis: "y" | "x"): Box => {
    if (boxes.length === 1) return boxes[0]!;
    const cut = runs(boxes, axis);
    const other = axis === "y" ? "x" : "y";
    if (cut.length === 1) {
      // Does not come apart this way. If it comes apart the other way, go on from there; if not, it overlaps
      // both ways, and is stacked in the order it is drawn.
      if (runs(boxes, other).length > 1) return build(boxes, other);
      return group(boxes, true);
    }
    return group(cut.map((part) => build(part, other)), axis === "y" || !options.row);
  };

  const remembered = (canvas.containers ?? []).filter((each) => each.component.id !== "root");
  const first = canvas.containers?.find((each) => each.component.id === "root" && !each.beside)?.component;
  const taken = new Set([...canvas.components, ...remembered.map((each) => each.component)].map((component) => component.id));
  const used = new Set<string>();
  const made: SurfaceComponent[] = [];
  let count = 0;
  const fresh = (kind: string): string => {
    let id = `${kind.toLowerCase()}-${++count}`;
    while (taken.has(id)) id = `${kind.toLowerCase()}-${++count}`;
    taken.add(id);
    return id;
  };
  const heldIn = (component: SurfaceComponent) => childrenOf(component);
  const keep = (found: CanvasContainer, component: SurfaceComponent): string => {
    used.add(found.component.id);
    made.push(component);
    return found.component.id;
  };
  const free = (beside: boolean) => remembered.filter((each) => !used.has(each.component.id) && each.beside === beside);

  /** A stack's children, with any run of them that a remembered stack held put back inside it. */
  const regroup = (ids: string[]): string[] => {
    let now = ids;
    for (let again = true; again; ) {
      again = false;
      for (const found of free(false)) {
        const held = heldIn(found.component);
        if (held.length === 0 || held.length >= now.length || !held.every((id) => now.includes(id))) continue;
        const at = Math.min(...held.map((id) => now.indexOf(id)));
        const run = now.slice(at, at + held.length);
        if (!sameSet(run, held)) continue;
        now = [...now.slice(0, at), keep(found, { ...found.component, children: run }), ...now.slice(at + held.length)];
        again = true;
        break;
      }
    }
    return now;
  };

  /** A remembered row with the children and widths it has now: as it was where neither changed. */
  const rowAgain = (found: CanvasContainer, ids: string[], widths: number[]): SurfaceComponent => {
    const held = heldIn(found.component);
    const given = options.sharesOf?.(found.component);
    const per = found.across ?? held.length;
    const was = (id: string) => (given?.length === per ? given[held.indexOf(id) % per]! : 1);
    const unchanged = sameSet(ids, held) && (found.across === undefined || ids.length <= found.across);
    const now = parts(widths);
    const sameShares = unchanged && parts(ids.map(was)).every((share, index) => Math.abs(share - now[index]!) < 0.02);
    const sameOrder = unchanged && ids.every((id, index) => id === held[index]);
    if (sameShares && (sameOrder || !given || given.every((share) => share === given[0]))) return { ...found.component, children: ids };
    return { ...found.component, children: ids, ...(options.rowProps?.(widths, found.component) ?? {}) };
  };

  /** The remembered container a group is: the one that held just these, or failing that most of them. */
  const match = (beside: boolean, ids: string[]): CanvasContainer | undefined => {
    const fits = (each: CanvasContainer) => !beside || each.across === undefined || ids.length <= each.across;
    const exact = free(beside).find((each) => sameSet(heldIn(each.component), ids) && fits(each));
    if (exact) return exact;
    return free(beside).find((each) => {
      const held = heldIn(each.component);
      const both = held.filter((id) => ids.includes(id)).length;
      return both > 0 && both * 2 >= held.length && both * 2 >= ids.length;
    });
  };

  /** The ids a stack holds: a wrapping container whose rows are all here comes back whole, then each group by itself. */
  const inside = (kids: (string | Group)[]): string[] => {
    const out: string[] = [];
    for (let at = 0; at < kids.length; at++) {
      const kid = kids[at]!;
      const rowsFrom = (across: number): string[][] | undefined => {
        const rows: string[][] = [];
        for (let next = at; next < kids.length; next++) {
          const row = kids[next]!;
          const one = typeof row === "string" ? (across === 1 || next > at ? [row] : undefined) : !row.stack && row.kids.every((each) => typeof each === "string") ? (row.kids as string[]) : undefined;
          if (!one || one.length > across) break;
          rows.push(one);
          if (one.length < across) break;
        }
        return rows.length > 0 ? rows : undefined;
      };
      const whole = free(true).find((each) => {
        if (each.across === undefined) return false;
        const rows = rowsFrom(each.across);
        if (!rows || rows.length < 2) return false;
        const held = heldIn(each.component);
        let got = 0;
        for (const row of rows) {
          got += row.length;
          if (got >= held.length) break;
        }
        return got === held.length && sameSet(rows.flat().slice(0, held.length), held);
      });
      if (whole) {
        const held = heldIn(whole.component);
        const rows = rowsFrom(whole.across!)!;
        const ids: string[] = [];
        let took = 0;
        while (ids.length < held.length) ids.push(...rows[took++]!);
        out.push(keep(whole, { ...whole.component, children: ids }));
        at += took - 1;
      } else out.push(typeof kid === "string" ? kid : resolve(kid));
    }
    return out;
  };

  /** The id of the container a group becomes, its own groups first. */
  function resolve(of: Group): string {
    if (of.stack) {
      const ids = regroup(inside(of.kids));
      const found = match(false, ids);
      if (found) return keep(found, { ...found.component, children: ids });
      const id = fresh(options.column);
      made.push({ id, component: options.column, children: ids });
      return id;
    }
    const ids = of.kids.map((kid) => (typeof kid === "string" ? kid : resolve(kid)));
    const found = match(true, ids);
    if (found) return keep(found, rowAgain(found, ids, of.widths));
    const id = fresh(options.row!);
    made.push({ id, component: options.row!, ...(options.rowProps?.(of.widths) ?? {}), children: ids });
    return id;
  }

  /*
   * First, the page's own containers, innermost first: one whose things are still together on the board, arranged
   * as it arranges them with nothing else among them, is that container again, whatever a reading of the positions
   * alone would say (a short thing beside a tall stack reads as a row with the rest of the stack under it).
   */
  let boxes: Box[] = canvas.items.map((item) => ({ x: item.x, y: item.y, w: item.w, h: item.h, of: item.id }));
  const together = (found: CanvasContainer, whole: boolean): boolean => {
    const held = heldIn(found.component);
    const mine = boxes.filter((box) => typeof box.of === "string" && held.includes(box.of));
    if (mine.length === 0 || (whole ? mine.length < held.length : mine.length * 2 < held.length)) return false;
    const all = around(mine, { stack: true, kids: [], widths: [] });
    // Something else within their bounds: they are no longer a group of their own.
    const inset = 4;
    if (boxes.some((box) => !mine.includes(box) && box.x < all.x + all.w - inset && box.x + box.w > all.x + inset && box.y < all.y + all.h - inset && box.y + box.h > all.y + inset)) return false;
    const down = runs(mine, "y");
    let ordered: Box[];
    if (!found.beside) {
      if (down.length !== mine.length) return false;
      ordered = down.flat();
    } else {
      const across = found.across ?? mine.length;
      const rows = down.map((row) => runs(row, "x"));
      if (rows.some((row, index) => row.some((cell) => cell.length > 1) || row.length > across || (index < rows.length - 1 && row.length !== across))) return false;
      ordered = rows.flat(2);
    }
    const ids = ordered.map((box) => box.of as string);
    const component = !found.beside || found.across !== undefined ? { ...found.component, children: ids } : rowAgain(found, ids, ordered.map((box) => box.w));
    boxes = [...boxes.filter((box) => !mine.includes(box)), { ...all, of: keep(found, component) }];
    return true;
  };
  // Whole ones until no more come together, so one inside another is there before the outer is tried; then one
  // that lost something, and whole ones again around it.
  const pass = (whole: boolean) => remembered.some((found) => !used.has(found.component.id) && together(found, whole));
  do while (pass(true));
  while (pass(false));

  const top = boxes.length > 0 ? build(boxes, "y") : undefined;
  // The root is a stack called "root": the page's own where the canvas remembers it, holding the whole board.
  const children = !top ? [] : typeof top.of !== "string" && top.of.stack ? regroup(inside(top.of.kids)) : regroup(inside([top.of]));
  const root: SurfaceComponent = { ...(first ?? { id: "root", component: options.column }), children };
  return {
    id: canvas.id,
    title: canvas.title,
    ...(canvas.description !== undefined ? { description: canvas.description } : {}),
    catalogId: canvas.catalogId,
    a2ui: canvas.a2ui ?? A2UI_VERSION,
    components: [root, ...made, ...canvas.components],
    ...(canvas.data !== undefined ? { data: canvas.data } : {}),
    ...(canvas.theme !== undefined ? { theme: canvas.theme } : {}),
  };
}

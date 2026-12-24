import { type DropBox, type DropTarget, type Pair, type Rect, besideAt, dropTarget } from "../drop.js";
import { componentLabel } from "../arrange.js";
import type { Surface, SurfaceComponent } from "@surfaces-ui/document";

/*
 * Where a dragged component would land, read from where the surface is drawn: its containers and what they hold as
 * boxes (`measureDrop`), and what a pointer at a point is over (`aimDrop`). The answer itself is `dropTarget`
 * (`../drop.ts`), which is pure. Reading the page is all that is here, and the only number it takes from the
 * stylesheet is the one the stylesheet gives it: whether two side by side in an element's place are drawn on one line,
 * and their boxes, are read from a hidden `.sf-a2-grid` of two (`measurePair`), never worked out here.
 */

const rectOf = (element: Element | null | undefined): Rect | undefined => {
  const r = element?.getBoundingClientRect();
  return r && r.width > 0 && r.height > 0 ? { left: r.left, top: r.top, width: r.width, height: r.height } : undefined;
};

/** What was measured for pairs in this drag, by what holds the element and its width. A drag makes its own, so a resize or a theme change is never read stale. */
export type PairCache = Map<Element, Map<number, Pair | undefined>>;

/**
 * What two things put side by side in an element's place are drawn as, there: a hidden Grid of two (the class the
 * renderer gives a Grid, in frames like Arrange's) is put where the element is, given the element's width, read, and
 * taken off again before anything is drawn. So the stylesheet is the only place the container rules live (one
 * column in a narrow container or window, two only where each has room). Hidden from people and from assistive
 * technology, out of the layout of everything else (absolute) and out of React's children (it is gone in the same turn).
 */
export function measurePair(element: HTMLElement, cache?: PairCache): Pair | undefined {
  const holder = element.parentElement;
  const drawn = element.getBoundingClientRect().width;
  if (!holder || drawn <= 0) return undefined;
  // In a scaled host what is drawn and what is laid out differ, and the stylesheet's rules are about the second.
  const laid = element.offsetWidth;
  const width = laid > 0 && Math.abs(drawn - laid) > 1 ? laid : drawn;
  const key = Math.round(width * 10);
  const kept = cache?.get(holder);
  if (kept?.has(key)) return kept.get(key);
  const box = (className: string, ...inside: HTMLElement[]) => {
    const made = document.createElement("div");
    made.className = className;
    made.append(...inside);
    return made;
  };
  const grid = box("sf-a2-grid", box("sf-arrange-frame"), box("sf-arrange-frame"));
  const probe = box("sf-arrange-frame", grid);
  probe.setAttribute("aria-hidden", "true");
  probe.setAttribute("inert", "");
  probe.style.cssText = `position:absolute;visibility:hidden;pointer-events:none;inset-block-start:0;inline-size:${width}px`;
  let pair: Pair | undefined;
  holder.append(probe);
  try {
    const whole = probe.getBoundingClientRect();
    const cells = [...grid.children].map((cell) => cell.getBoundingClientRect()).sort((a, b) => a.left - b.left);
    const [a, b] = cells;
    if (a && b) {
      const level = Math.abs(a.top - b.top) < 1;
      pair = { fits: level, gap: Math.max(0, b.left - a.right), left: { dx: a.left - whole.left, width: a.width }, right: { dx: b.left - whole.left, width: b.width } };
    }
  } finally {
    probe.remove();
  }
  if (cache) {
    const at = cache.get(holder) ?? new Map<number, Pair | undefined>();
    at.set(key, pair);
    cache.set(holder, at);
  }
  return pair;
}

/** A frame drawn for a component, by its id: Arrange's own, or the surface's root. */
const FRAME = ".sf-arrange-frame, .sf-arrange-root";
const frameOf = (scope: ParentNode, id: string) => scope.querySelector<HTMLElement>(`:is(${FRAME})[data-component="${CSS.escape(id)}"]`);

export interface MeasureOptions {
  /** How a container reads in the words by the pointer: its kind's name and id. Defaults to `componentLabel`: its kind and name, or id. */
  label?(id: string, kind: string): string;
  /** What the surface's root is called ("The page"). */
  rootLabel?: string;
  /** Pair measurements kept for this drag; see `PairCache`. */
  cache?: PairCache;
}

/** How far outside the surface a drop still lands on it: the margin beside a page is the page's. */
const MARGIN = 24;

/** The part of one box that is in another. */
const overlap = (view: Rect, other: Rect): Rect => {
  const left = Math.max(view.left, other.left);
  const top = Math.max(view.top, other.top);
  const right = Math.min(view.left + view.width, other.left + other.width);
  const bottom = Math.min(view.top + view.height, other.top + other.height);
  return { left, top, width: Math.max(0, right - left), height: Math.max(0, bottom - top) };
};

export interface DropMeasure {
  boxes: DropBox[];
  /** The part of the surface that is in view, with a little of its margin: what the marks are drawn over. */
  view: Rect;
  /**
   * Where a pointer lands on the surface; outside it, nowhere. Taller than `view`: what is above or below the surface in
   * its scrolling area is its first or last place, so a drag that scrolled to the end and past it still lands. `view` when
   * it is left out.
   */
  reach?: Rect;
  /** Whether something that is not the surface lies over it at a point (`coveredAt`): a pointer there lands nowhere. */
  covered?(at: { x: number; y: number }): boolean;
  /** The surface's containers read right to left. */
  rtl: boolean;
}

/**
 * The surface's containers and what each holds, as drawn now, without the component being dragged (`moving`; empty for
 * one that is not on the surface yet, such as one dragged in from a panel). `region` is the element around the
 * surface (the one `useArrange` gives `region` props to); `view` is the part of it to drop on, which a scrolling
 * ancestor clips.
 */
export function measureDrop(surface: Surface | undefined, region: Element | null | undefined, moving: string, options: MeasureOptions = {}): DropMeasure {
  const scope: ParentNode = region ?? document;
  const viewport: Rect = { left: 0, top: 0, width: window.innerWidth, height: window.innerHeight };
  const clip = rectOf(region) ?? viewport;
  const around: Rect = { left: clip.left - MARGIN, top: clip.top - MARGIN, width: clip.width + 2 * MARGIN, height: clip.height + 2 * MARGIN };
  const scrolls = scrollingView(region) ?? viewport;
  const view = overlap(overlap(around, viewport), scrolls);
  const reach = overlap({ ...viewport, left: around.left, width: around.width }, scrolls);
  const components = surface?.components ?? {};
  const name = (id: string, kind: string) => options.label?.(id, kind) ?? componentLabel(surface, id, kind);
  const holderOf = (id: string) => Object.values(components).find((c) => Array.isArray(c.children) && (c.children as unknown[]).includes(id));
  const boxes: DropBox[] = [];
  const seen = new Set<string>();
  const label = (c: SurfaceComponent) => (c.id === "root" ? (options.rootLabel ?? "The page") : name(c.id, String(c.component)));
  const walk = (id: string, depth: number, as?: string) => {
    const c = components[id];
    if (!c || seen.has(id) || id === moving) return;
    seen.add(id);
    const list = Array.isArray(c.children);
    const own = list ? frameOf(scope, id) : null;
    const rect = rectOf(own);
    if (list && rect && own) {
      const across = c.component === "Row" || c.component === "Grid";
      const home = moving ? holderOf(moving)?.id === id : false;
      const held = (c.children as string[]).filter((k) => k !== moving && components[k]);
      const children = held.flatMap((k) => {
        const element = frameOf(scope, k);
        const box = rectOf(element);
        if (!box || !element) return [];
        const pair = across ? undefined : measurePair(element, options.cache);
        return [{ id: k, label: label(components[k]!), rect: box, ...(pair ? { pair } : {}) }];
      });
      const bar = children.length === 0 ? rectOf(own.querySelector(":scope > .sf-arrange-bar")) : undefined;
      const room = bar ? { ...rect, top: bar.top + bar.height, height: Math.max(0, rect.top + rect.height - bar.top - bar.height) } : undefined;
      boxes.push({ id, label: as ?? label(c), depth, rect, sideBySide: across, ...(room ? { room } : {}), ...(home ? { home: true } : {}), ...(getComputedStyle(own).direction === "rtl" ? { rtl: true } : {}), children });
    }
    for (const k of Array.isArray(c.children) ? (c.children as string[]) : []) walk(k, list ? depth + 1 : depth);
    // A card's own stack goes by the card.
    if (typeof c.child === "string") walk(c.child, depth, as ?? label(c));
    if (typeof c.aside === "string") walk(c.aside, depth, as ?? label(c));
    // What is drawn in a tab, a workspace's panel or a showcase's example takes a drop too; one that is not drawn has no box.
    for (const held of [c.tabs, c.panels, c.examples]) if (Array.isArray(held)) for (const entry of held) if (typeof (entry as { child?: unknown } | null)?.child === "string") walk((entry as { child: string }).child, depth, label(c));
  };
  walk("root", 0);
  const rtl = getComputedStyle(frameOf(scope, "root") ?? document.documentElement).direction === "rtl";
  return { boxes, view, reach, covered: (at) => coveredAt(region, at), rtl };
}

/** The nearest ancestor of `region` that scrolls up and down, as a box, or nothing when the page itself scrolls. */
function scrollingView(region: Element | null | undefined): Rect | undefined {
  for (let at = region?.parentElement; at && at !== document.documentElement; at = at.parentElement) {
    const flow = getComputedStyle(at).overflowY;
    if ((flow === "auto" || flow === "scroll") && at.scrollHeight > at.clientHeight) return rectOf(at);
  }
  return undefined;
}

/** The element a node is in, out of a shadow root too. */
const parentOf = (element: Element): Element | null => element.parentElement ?? ((element.getRootNode() as ShadowRoot).host as Element | undefined) ?? null;

/**
 * Whether something that is neither the surface nor what it sits in lies over it at a point, such as a panel along the
 * foot of a phone's window. It looks only at whose the topmost thing there is, so nothing inside the surface matters, and
 * what takes no pointer (the marks, the chip) is not there at all. Over the surface, and at its sides, anything else covers.
 * Above and below it, what is in the page's flow (a heading, the text after it) does not: that is the reach beyond its
 * ends. What is placed over the page, or lies over the surface, does.
 */
export function coveredAt(region: Element | null | undefined, at: { x: number; y: number }): boolean {
  if (!region || typeof document.elementFromPoint !== "function") return false;
  let top = document.elementFromPoint(at.x, at.y);
  while (top?.shadowRoot) {
    const inner = top.shadowRoot.elementFromPoint(at.x, at.y);
    if (!inner || inner === top) break;
    top = inner;
  }
  if (!top) return false;
  const holders = new Set<Element>();
  for (let up: Element | null = region; up; up = parentOf(up)) holders.add(up);
  // The branch from what is there to what it has in common with the surface.
  const branch: Element[] = [];
  let up: Element | null = top;
  for (; up && !holders.has(up); up = parentOf(up)) branch.push(up);
  if (up === region || branch.length === 0) return false;
  const box = region.getBoundingClientRect();
  const view = scrollingView(region);
  const ends = { top: Math.max(box.top, view?.top ?? box.top), bottom: Math.min(box.bottom, view ? view.top + view.height : box.bottom) };
  const beyond = at.x >= box.left && at.x <= box.right && (at.y < box.top || at.y > box.bottom);
  if (!beyond) return true;
  return branch.some((element) => {
    if (["fixed", "absolute", "sticky"].includes(getComputedStyle(element).position)) return true;
    const r = element.getBoundingClientRect();
    return r.width > 0 && r.left < box.right && r.right > box.left && r.top < ends.bottom - 1 && r.bottom > ends.top + 1;
  });
}

/** What is shown for a pointer at a point: where it would land, what takes it, the zones for a column, the bands for the whole width. */
export interface Shown {
  target?: DropTarget;
  /** What takes it, outlined. */
  container?: Rect;
  /** The zones for a column beside what the pointer is over, each side of each. */
  columns: { of: string; side: "left" | "right"; rect: Rect }[];
  /** Above and below everything, for a surface that lays out across. */
  bands?: { above: Rect; below: Rect };
  view: Rect;
  x: number;
  y: number;
}

/** The height of a band above or below everything, and how far it keeps from the view's edge. */
const BAND = { height: 36, inset: 4 };

/** Only the part of a tall element that is in view, so what is drawn on it is too. */
const inView = (r: Rect, view: Rect): Rect => {
  const top = Math.max(r.top, view.top + 4);
  return { ...r, top, height: Math.max(0, Math.min(r.top + r.height, view.top + view.height - 4) - top) };
};

/**
 * What a drag at `at` is over: `measure` read again for a pointer that has not moved but the page has (it scrolled),
 * and `was`, the answer it had, to hold on to near a boundary. `across` is whether the surface's root lays out across,
 * which gives it bands for above and below everything.
 */
export function aimDrop(measure: DropMeasure, at: { x: number; y: number }, was: DropTarget | undefined, across = false): Shown {
  const { boxes, view, reach = view } = measure;
  const strip = { left: view.left + 8, width: Math.max(0, view.width - 16), height: BAND.height };
  const bands = across ? { above: { ...strip, top: view.top + BAND.inset }, below: { ...strip, top: view.top + view.height - BAND.height - BAND.inset } } : undefined;
  const over = (r: Rect) => at.x >= r.left && at.x <= r.left + r.width && at.y >= r.top && at.y <= r.top + r.height;
  // Dragged off the surface, it lands nowhere.
  const out = !over(reach) || measure.covered?.(at) === true;
  const target: DropTarget | undefined = out
    ? undefined
    : bands && over(bands.above)
      ? { kind: "page", where: "above", slot: bands.above, text: "Above everything" }
      : bands && over(bands.below)
        ? { kind: "page", where: "below", slot: bands.below, text: "Below everything" }
        : dropTarget(boxes, at.x, at.y, was);
  const taker = target && target.kind !== "page" ? boxes.find((b) => b.id === target.container) : target ? boxes.find((b) => b.depth === 0) : undefined;
  const columns = target ? besideAt(boxes, at.x, at.y).flatMap((b) => (["left", "right"] as const).map((side) => ({ of: b.id, side, rect: inView(b[side], view) }))) : [];
  return { ...(target ? { target } : {}), ...(taker ? { container: taker.rect } : {}), columns, ...(bands && !out ? { bands } : {}), view, x: at.x, y: at.y };
}

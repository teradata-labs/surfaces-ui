import { z } from "zod";
import type { Catalog, ValidationIssue } from "./catalog.js";
import { A2UI_VERSION } from "./dynamic.js";
import type { Surface, SurfaceComponent } from "./surface.js";
import { upgradeComponent } from "./upgrade.js";
import type { ThemeRequest } from "@surfaces-ui/tokens";

/*
 * A canvas: catalog components placed wherever a person or an agent puts them, each with a position and a size,
 * on a board of a fixed size. Nothing on it reflows: it is drawn at its own size and scaled to the room it has,
 * as a slide or a poster is. A page is the document for what must fit any width; a canvas is for what must look
 * the same everywhere.
 */

/** One thing on a canvas: where the component with the same id sits, in the canvas's own units, from its top left. */
export interface CanvasItem {
  /** The id of the component it places (a container's children come with it). Unique among the items. */
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  /**
   * How much larger than usual what it holds is drawn: 1.5 is half as large again, type and all. The item's own
   * box stays `w` by `h`. Left out, 1.
   */
  scale?: number;
  /** The group it is in: items with one name are selected, moved and copied as one. Left out, on its own. */
  group?: string;
}

export interface CanvasDocument {
  id: string;
  title: string;
  description?: string;
  catalogId: string;
  a2ui?: string;
  /** The board's size, in its own units: every position and size on it is in these. A component is drawn as if a unit were a CSS pixel. */
  width: number;
  height: number;
  /** The step of the grid items snap to while a person arranges them. Left out, `CANVAS_GRID`. */
  grid?: number;
  /** What is on it, back to front: a later item is drawn over an earlier one. */
  items: CanvasItem[];
  /** The placed components and whatever they hold, as a page lists them. None may have the id "root". */
  components: SurfaceComponent[];
  /**
   * The layout containers of the page this canvas was made from, where it was made from one. Nothing on the canvas
   * is drawn from them: they are how the page made from it again keeps their ids and settings.
   */
  containers?: CanvasContainer[];
  /** Values the components bind to with `{ "@path": … }`. */
  data?: unknown;
  theme?: ThemeRequest;
}

/** A layout container of the page a canvas was made from, taken apart to make it. */
export interface CanvasContainer {
  /** The container as the page had it, its children included. The page's root keeps the id "root". */
  component: SurfaceComponent;
  /** Whether it set its children side by side (a row, a grid), not one under the other. */
  beside: boolean;
  /** How many it set to a row before wrapping, for one that wraps (a grid). */
  across?: number;
}

/** The grid step of a canvas that names none, the smallest side an item may have, and the most items a canvas holds. */
export const CANVAS_GRID = 20;
export const CANVAS_MIN_SIDE = 8;
export const CANVAS_LIMITS = { items: 200, side: 8000 } as const;

const measure = z.number().finite();
const canvasSchema = z.looseObject({
  id: z.string().min(1),
  title: z.string(),
  catalogId: z.string().min(1),
  width: measure.min(64).max(CANVAS_LIMITS.side),
  height: measure.min(64).max(CANVAS_LIMITS.side),
  grid: measure.min(2).max(400).optional(),
  items: z.array(z.strictObject({ id: z.string().min(1), x: measure, y: measure, w: measure.min(CANVAS_MIN_SIDE), h: measure.min(CANVAS_MIN_SIDE), scale: measure.min(0.25).max(8).optional(), group: z.string().min(1).max(64).optional() })).max(CANVAS_LIMITS.items),
  components: z.array(z.looseObject({ id: z.string().min(1), component: z.string() })),
  containers: z.array(z.strictObject({ component: z.looseObject({ id: z.string().min(1), component: z.string() }), beside: z.boolean(), across: z.number().int().min(1).optional() })).optional(),
});

const shapeIssues = (error: z.ZodError): ValidationIssue[] => error.issues.map((issue) => ({ path: `/${issue.path.join("/")}`, message: issue.message }));

/** A canvas in the current A2UI version. Safe on every canvas taken from storage. */
export function upgradeCanvas(canvas: CanvasDocument): CanvasDocument {
  if (canvas.a2ui === A2UI_VERSION) return canvas;
  return { ...canvas, a2ui: A2UI_VERSION, components: canvas.components.map(upgradeComponent) };
}

/** Reads a canvas from outside: the document, or every problem with its shape. */
export function parseCanvas(input: unknown): { canvas: CanvasDocument } | { problems: ValidationIssue[] } {
  const parsed = canvasSchema.safeParse(input);
  if (!parsed.success) return { problems: shapeIssues(parsed.error) };
  return { canvas: upgradeCanvas(parsed.data as unknown as CanvasDocument) };
}

/** The ids a component names as what it holds. */
/**
 * Every id a component names as something it holds: its `children`, its `child`, and a `child` anywhere inside its
 * props, which is how a component with several named places (the panels of tabs) says what is in each.
 */
export function heldBy(component: SurfaceComponent): string[] {
  const out = Array.isArray(component.children) ? (component.children as unknown[]).filter((child): child is string => typeof child === "string") : [];
  const walk = (value: unknown, top: boolean) => {
    if (Array.isArray(value)) for (const each of value) walk(each, false);
    else if (value && typeof value === "object")
      for (const [key, inner] of Object.entries(value)) {
        if (key === "child" && typeof inner === "string") out.push(inner);
        else if (!(top && key === "children")) walk(inner, false);
      }
  };
  walk(component, true);
  return out;
}

/** A component with the ids it holds renamed, wherever it names them. */
function renameHeld(component: SurfaceComponent, renamed: (id: string) => string): SurfaceComponent {
  const walk = (value: unknown, top: boolean): unknown => {
    if (Array.isArray(value)) return value.map((each) => walk(each, false));
    if (!value || typeof value !== "object") return value;
    return Object.fromEntries(
      Object.entries(value).map(([key, inner]) => {
        if (key === "child" && typeof inner === "string") return [key, renamed(inner)];
        if (top && key === "children" && Array.isArray(inner)) return [key, inner.map((child) => (typeof child === "string" ? renamed(child) : child))];
        return [key, walk(inner, false)];
      }),
    );
  };
  return walk(component, true) as SurfaceComponent;
}

/** An item's component and everything beneath it. */
export function canvasItemComponents(canvas: Pick<CanvasDocument, "components">, id: string): SurfaceComponent[] {
  const byId = new Map(canvas.components.map((component) => [component.id, component]));
  const found: SurfaceComponent[] = [];
  const seen = new Set<string>();
  const walk = (at: string) => {
    const component = byId.get(at);
    if (!component || seen.has(at)) return;
    seen.add(at);
    found.push(component);
    for (const held of heldBy(component)) walk(held);
  };
  walk(id);
  return found;
}

/** One item taken off a canvas to put on another, or on the same one again: its place, and all it is made of. */
export interface CanvasCopy {
  item: CanvasItem;
  components: SurfaceComponent[];
}

/** A copy of one item: where it is and everything it is made of. Undefined when the canvas has no such item. */
export function copyCanvasItem(canvas: Pick<CanvasDocument, "items" | "components">, id: string): CanvasCopy | undefined {
  const item = canvas.items.find((each) => each.id === id);
  return item ? { item: { ...item }, components: canvasItemComponents(canvas, id).map((component) => ({ ...component })) } : undefined;
}

/**
 * The edit that puts a copy on a canvas: every part under an id the canvas does not use yet (the parts still point
 * at each other), set a little down and right of where it was copied from so it is seen, sized and kept on the board.
 */
export function pasteCanvasItem(canvas: Pick<CanvasDocument, "items" | "components" | "width" | "height" | "grid">, copy: CanvasCopy, at?: { x: number; y: number }): Extract<CanvasEdit, { op: "add" }> {
  let n = canvas.components.length + 1;
  const taken = (id: string) => canvas.components.some((component) => component.id === id || component.id.startsWith(`${id}-`));
  while (taken(`item-${n}`)) n++;
  const root = `item-${n}`;
  const names = new Map(copy.components.map((component, index) => [component.id, component.id === copy.item.id ? root : `${root}-${index}`]));
  const components = copy.components.map((component) => ({ ...renameHeld(component, (id) => names.get(id) ?? id), id: names.get(component.id)! }));
  const w = Math.min(copy.item.w, canvas.width);
  const h = Math.min(copy.item.h, canvas.height);
  const step = canvas.grid ?? CANVAS_GRID;
  // Where it was is taken (pasted where it was copied): step aside until it is somewhere of its own.
  let x = at?.x ?? copy.item.x;
  let y = at?.y ?? copy.item.y;
  while (!at && canvas.items.some((each) => each.x === x && each.y === y) && x + step + w <= canvas.width && y + step + h <= canvas.height) {
    x += step;
    y += step;
  }
  x = Math.max(0, Math.min(x, canvas.width - w));
  y = Math.max(0, Math.min(y, canvas.height - h));
  return { op: "add", item: { ...copy.item, id: root, x, y, w, h }, components };
}

/** A name for a group that no item of the canvas is in yet. */
export function freshCanvasGroup(canvas: Pick<CanvasDocument, "items">, taken: Iterable<string> = []): string {
  const used = new Set([...canvas.items.flatMap((item) => (item.group ? [item.group] : [])), ...taken]);
  let n = 1;
  while (used.has(`group-${n}`)) n++;
  return `group-${n}`;
}

/** The ids given, and every item grouped with one of them: what a press on a grouped item selects. */
export function withCanvasGroups(canvas: Pick<CanvasDocument, "items">, ids: readonly string[]): string[] {
  const groups = new Set(canvas.items.flatMap((item) => (ids.includes(item.id) && item.group ? [item.group] : [])));
  if (groups.size === 0) return [...ids];
  const mates = canvas.items.filter((item) => item.group && groups.has(item.group) && !ids.includes(item.id)).map((item) => item.id);
  return [...ids, ...mates];
}

/**
 * Every problem in a canvas: its shape, an item with no component or off the board, two with one id, and each
 * component checked against the catalog. A canvas that passes can be drawn.
 */
export function validateCanvas(given: CanvasDocument, catalog: Catalog): ValidationIssue[] {
  const shape = canvasSchema.safeParse(given);
  if (!shape.success) return shapeIssues(shape.error);
  const canvas = upgradeCanvas(given);
  const issues: ValidationIssue[] = [];
  if (canvas.catalogId !== catalog.id) issues.push({ path: "/catalogId", message: `The canvas is for catalog "${canvas.catalogId}", not "${catalog.id}".` });
  const ids = new Set<string>();
  for (const component of canvas.components) {
    if (component.id === "root") issues.push({ path: "/components/root", message: 'No component of a canvas may have the id "root": a canvas has no one root.' });
    if (ids.has(component.id)) issues.push({ path: `/components/${component.id}`, message: "Two components have this id." });
    ids.add(component.id);
    for (const issue of catalog.validateComponent(component)) issues.push({ path: `/components/${component.id}${issue.path}`, message: issue.message });
  }
  for (const component of canvas.components) {
    for (const held of heldBy(component)) if (!ids.has(held)) issues.push({ path: `/components/${component.id}`, message: `Refers to "${held}", which is not on the canvas.` });
  }
  const placed = new Set<string>();
  for (const [index, item] of canvas.items.entries()) {
    const at = `/items/${index}`;
    if (placed.has(item.id)) issues.push({ path: at, message: `Two items place "${item.id}".` });
    placed.add(item.id);
    if (!ids.has(item.id)) issues.push({ path: at, message: `Places "${item.id}", which is not among the components.` });
    if (item.x < 0 || item.y < 0 || item.x + item.w > canvas.width || item.y + item.h > canvas.height) {
      issues.push({ path: at, message: `"${item.id}" does not fit on the canvas, which is ${canvas.width} by ${canvas.height}: it is at ${item.x}, ${item.y} and is ${item.w} by ${item.h}.` });
    }
  }
  return issues;
}

/**
 * One item as a surface, ready for `SurfaceView`: its component stands as the root, and everything else on the
 * canvas comes with it, so what it holds is found.
 */
export function canvasItemSurface(given: CanvasDocument, id: string): Surface {
  const canvas = upgradeCanvas(given);
  const components = Object.fromEntries(canvas.components.map((component) => [component.id, component]));
  const own = components[id];
  return {
    surfaceId: `${canvas.id}:${id}`,
    catalogId: canvas.catalogId,
    a2ui: A2UI_VERSION,
    components: own ? { ...components, root: { ...own, id: "root" } } : components,
    data: canvas.data ?? {},
    ...(canvas.theme ? { theme: { ...canvas.theme } } : {}),
  };
}

/** One change to a canvas. An agent or an editor changing a canvas answers with a list of these. */
export type CanvasEdit =
  /** Moves or sizes an item: whichever of x, y, w and h are given. */
  | { op: "place"; id: string; x?: number; y?: number; w?: number; h?: number; scale?: number }
  /** Puts items in one group, so they are selected and moved as one. With no `group`, each is on its own again. */
  | { op: "group"; ids: string[]; group?: string }
  /** Puts something new on the canvas: the item, and its component with whatever it holds. `index` is how far from the back; left out, in front. */
  | { op: "add"; item: CanvasItem; components: SurfaceComponent[]; index?: number }
  /** Takes an item off, with its component and whatever that holds. */
  | { op: "remove"; id: string }
  /** Moves an item back or forward: 0 is the back. */
  | { op: "order"; id: string; index: number }
  /** Changes some props of a component. A prop set to null is removed. */
  | { op: "update"; id: string; props: Record<string, unknown> }
  /** Changes the grid's step. */
  | { op: "grid"; grid: number };

export interface CanvasEditResult {
  canvas: CanvasDocument;
  /** Edits that were refused, each with why. The canvas holds every edit that was not. */
  issues: ValidationIssue[];
}

/** Applies edits in order. One that would leave the canvas invalid is refused and reported, and the rest still apply. */
export function editCanvas(given: CanvasDocument, edits: CanvasEdit[], catalog: Catalog): CanvasEditResult {
  let canvas = upgradeCanvas(given);
  const issues: ValidationIssue[] = [];
  for (const [n, edit] of edits.entries()) {
    const at = `/${n}`;
    const missing = (id: string) => issues.push({ path: at, message: `There is no item "${id}". The canvas has: ${canvas.items.map((item) => item.id).join(", ") || "nothing"}.` });
    let next: CanvasDocument | undefined;
    if (edit.op === "grid") next = { ...canvas, grid: edit.grid };
    else if (edit.op === "group") {
      const unknown = (edit.ids ?? []).find((id) => !canvas.items.some((item) => item.id === id));
      if (unknown !== undefined) {
        missing(unknown);
        continue;
      }
      next = {
        ...canvas,
        items: canvas.items.map((item) => {
          if (!edit.ids.includes(item.id)) return item;
          const { group: _was, ...rest } = item;
          return edit.group ? { ...rest, group: edit.group } : rest;
        }),
      };
    }
    else if (edit.op === "add") {
      const items = [...canvas.items];
      items.splice(Math.max(0, Math.min(items.length, edit.index ?? items.length)), 0, edit.item);
      next = { ...canvas, items, components: [...canvas.components, ...(edit.components ?? [])] };
    } else if (edit.op === "update") {
      const index = canvas.components.findIndex((component) => component.id === edit.id);
      if (index < 0) {
        issues.push({ path: at, message: `There is no component "${edit.id}" on the canvas.` });
        continue;
      }
      const changed: SurfaceComponent = { ...canvas.components[index]! };
      for (const [prop, value] of Object.entries(edit.props ?? {})) {
        if (prop === "id" || prop === "component") continue;
        if (value === null) delete (changed as Record<string, unknown>)[prop];
        else (changed as Record<string, unknown>)[prop] = value;
      }
      next = { ...canvas, components: canvas.components.map((component, i) => (i === index ? changed : component)) };
    } else {
      const index = canvas.items.findIndex((item) => item.id === edit.id);
      if (index < 0) {
        missing(edit.id);
        continue;
      }
      const items = [...canvas.items];
      if (edit.op === "place") {
        const { op: _op, id: _id, ...where } = edit;
        items[index] = { ...items[index]!, ...Object.fromEntries(Object.entries(where).filter(([, value]) => value !== undefined)) };
        next = { ...canvas, items };
      } else if (edit.op === "order") {
        const [item] = items.splice(index, 1);
        items.splice(Math.max(0, Math.min(items.length, edit.index)), 0, item!);
        next = { ...canvas, items };
      } else {
        const gone = new Set(canvasItemComponents(canvas, edit.id).map((component) => component.id));
        items.splice(index, 1);
        next = { ...canvas, items, components: canvas.components.filter((component) => !gone.has(component.id)) };
      }
    }
    const problems = validateCanvas(next, catalog);
    if (problems.length > 0) issues.push(...problems.map((problem) => ({ path: `${at}${problem.path}`, message: problem.message })));
    else canvas = upgradeCanvas(next);
  }
  return { canvas, issues };
}

/** A canvas with nothing on it. */
export function emptyCanvas(id: string, title: string, catalogId: string, size: { width: number; height: number }): CanvasDocument {
  return { id, title, catalogId, a2ui: A2UI_VERSION, width: size.width, height: size.height, items: [], components: [] };
}

/** What an agent is told about a canvas: its shape, and how things are placed on it. Goes with the catalog's own prompt. */
export function canvasPromptLines(size?: { width: number; height: number }): string[] {
  return [
    "A canvas is `{ \"id\", \"title\", \"catalogId\", \"width\", \"height\", \"grid\"?, \"items\": [ … ], \"components\": [ … ] }`.",
    size ? `Here it is ${size.width} wide and ${size.height} high.` : "`width` and `height` are the board's size, in its own units.",
    "`components` is a flat list of catalog components, as on a page, but with no root: none may have the id \"root\".",
    "An item is `{ \"id\", \"x\", \"y\", \"w\", \"h\" }`: it places the component with that `id` (and whatever that holds) with its top left at `x`, `y`, `w` wide and `h` high, all in the canvas's units and all inside the board. A unit is drawn as a CSS pixel before the whole canvas is scaled, so ordinary text is about 22 units a line and a heading about 40.",
    "An item may also give `\"scale\"`: what it holds is drawn that many times larger, type and all, in the same box. Use it for a slide's large type: a heading at scale 1.5, a title at 2.",
    "Items are listed back to front. Nothing reflows: give every item the room its content needs, keep a margin of at least 40 from the edges, line items up on multiples of 20, and do not overlap them unless one is meant to sit on another.",
    "Use Row, Column and Grid only inside one item, to lay out what that item holds. Where things sit on the canvas is the items' job.",
  ];
}

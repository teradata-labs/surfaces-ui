import type { CanvasDocument, Catalog, SurfaceComponent } from "@surfaces-ui/document";

/*
 * Any component of a catalog as something to put on a canvas: a new one made from the catalog's own example, with
 * ids the canvas does not use, something to see inside it where it holds other components, and its data pointed at
 * a table the host has. What a library of components to drag from is made of.
 */

/** A table of the host's data, as much as is needed to point a new chart or table at it. */
export interface MakeTable {
  source: string;
  name: string;
  columns: readonly { name: string; numeric?: boolean }[];
}

/** One component of a catalog as a library lists it. */
export interface LibraryEntry {
  name: string;
  /** The first sentence of what the catalog says it is for. */
  description: string;
  group: (typeof LIBRARY_GROUPS)[number];
  /** It draws the host's data, so it can only be added where the host has said what data it has. */
  needsData: boolean;
}

/** The headings of a library, in order. */
export const LIBRARY_GROUPS = ["Words and pictures", "Layout", "Charts and data", "Controls", "More"] as const;

const WORDS = new Set(["Text", "Markdown", "Image", "Icon", "Stat", "Badge", "Divider", "Callout", "Avatar", "Code"]);
const firstSentence = (text: string) => /^.*?[.!?](\s|$)/.exec(text)?.[0].trim() ?? text;

/** Every component of a catalog, grouped by what it is for, in the order to offer them. */
export function libraryEntries(catalog: Catalog): LibraryEntry[] {
  const entries = Object.entries(catalog.components).map(([name, definition]): LibraryEntry => {
    const props = definition.props as Record<string, unknown>;
    const example = definition.example;
    const needsData = "sourceId" in props || typeof example.sourceId === "string";
    const holds = "children" in props || "child" in props || JSON.stringify(example).includes('"child"');
    const acts = "action" in props || "value" in props || "checked" in props || "options" in props;
    const group: LibraryEntry["group"] = needsData ? "Charts and data" : WORDS.has(name) ? "Words and pictures" : name === "Button" || (acts && !holds) ? "Controls" : holds ? "Layout" : acts ? "Controls" : "More";
    return { name, description: firstSentence(definition.description), group, needsData };
  });
  return entries.sort((a, b) => LIBRARY_GROUPS.indexOf(a.group) - LIBRARY_GROUPS.indexOf(b.group) || a.name.localeCompare(b.name));
}

export interface MadeComponent {
  /** The component placed first, then whatever it holds. */
  components: SurfaceComponent[];
  /** How large it starts, in the canvas's units. */
  w: number;
  h: number;
}

const kebab = (name: string) => name.replace(/([a-z0-9])([A-Z])/g, "$1-$2").toLowerCase().replace(/[^a-z0-9-]/g, "") || "part";
const said = (name: string) => name.replace(/_/g, " ").replace(/^./, (first) => first.toUpperCase());

/** How large a new component starts: room for what it is, to be sized by hand after. */
function startSize(kind: string, component: Record<string, unknown>, needsData: boolean): { w: number; h: number } {
  if (needsData) return typeof component.sql === "string" || Array.isArray(component.y) ? { w: 480, h: 300 } : { w: 240, h: 110 };
  if (kind === "Button") return { w: 160, h: 48 };
  if (kind === "Divider") return { w: 400, h: 20 };
  if (kind === "Image") return { w: 480, h: 300 };
  if (kind === "Text") return { w: 360, h: 60 };
  if (kind === "Stat" || kind === "Badge" || kind === "Icon") return { w: 220, h: 100 };
  if (Array.isArray(component.children) || typeof component.child === "string") return { w: 360, h: 200 };
  if ("label" in component && !("text" in component)) return { w: 280, h: 80 };
  return { w: 360, h: 160 };
}

/**
 * A new component of one kind for a canvas, or why there cannot be one. Made from the catalog's example: under ids
 * the canvas does not use; where it lists children or holds one, a line of text stands in, so there is something to
 * see and to replace; a picture is the first the host has; and what draws data reads the first of the host's
 * tables, a name across and a number as the measure.
 */
export function makeCanvasComponent(kind: string, catalog: Catalog, canvas: Pick<CanvasDocument, "components" | "width" | "height">, options: { tables?: readonly MakeTable[]; images?: readonly { name: string; shows: string }[] } = {}): MadeComponent | { problem: string } {
  const definition = catalog.components[kind];
  if (!definition) return { problem: `The catalog has no ${kind}.` };
  const taken = new Set(canvas.components.map((component) => component.id));
  const fresh = (stem: string) => {
    let id = stem;
    for (let n = 2; taken.has(id); n++) id = `${stem}-${n}`;
    taken.add(id);
    return id;
  };
  const id = fresh(kebab(kind));
  const extra: SurfaceComponent[] = [];
  const standIn = (text: string) => {
    if (!catalog.components.Text) return undefined;
    const held = fresh(`${id}-content`);
    extra.push({ id: held, component: "Text", text });
    return held;
  };
  const fill = (value: unknown, key: string): unknown => {
    if (key === "children" && Array.isArray(value)) {
      const held = standIn("Content");
      return held ? [held] : [];
    }
    if (key === "child" && typeof value === "string") return standIn(kind === "Button" ? "Button" : "Content") ?? value;
    if (Array.isArray(value)) return value.map((each) => fill(each, ""));
    if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, fill(v, k)]));
    return value;
  };
  const { id: _id, component: _component, ...example } = structuredClone(definition.example) as Record<string, unknown>;
  const props = fill(example, "") as Record<string, unknown>;
  if (kind === "Text") props.text = "New text";

  const needsData = typeof props.sourceId === "string";
  if (needsData) {
    const table = options.tables?.[0];
    if (!table) return { problem: `A ${kind} draws data, and there is no data here to draw.` };
    const number = table.columns.find((column) => column.numeric && !/(^|_)id$/i.test(column.name)) ?? table.columns.find((column) => column.numeric);
    const name = table.columns.find((column) => !column.numeric) ?? table.columns[0];
    props.sourceId = table.source;
    if (typeof props.sql === "string") props.sql = `SELECT * FROM ${table.name}`;
    if (typeof props.table === "string") props.table = table.name;
    if (Array.isArray(props.tables)) props.tables = [table.name];
    if (typeof props.x === "string" && name) props.x = name.name;
    if (typeof props.column === "string" && number) props.column = number.name;
    for (const key of ["y", "measures"]) {
      if (Array.isArray(props[key]) && number) props[key] = (props[key] as Record<string, unknown>[]).slice(0, 1).map((each) => ({ ...each, column: number.name, label: said(number.name) }));
    }
    if (Array.isArray(props.rows) && props.rows.every((each) => typeof each === "string") && name) props.rows = [name.name];
    if (Array.isArray(props.columns) && props.columns.every((each) => typeof each === "string")) props.columns = table.columns.slice(0, 4).map((column) => column.name);
    if (typeof props.yTitle === "string" && number) props.yTitle = said(number.name);
    if (typeof props.label === "string" && number && typeof props.column === "string") props.label = said(number.name);
    delete props.splitBy;
    delete props.title;
  }
  if (kind === "Image") {
    const image = options.images?.[0];
    if (!image) return { problem: "There are no pictures here to add." };
    props.src = image.name;
    props.alt = image.shows;
  }
  const size = startSize(kind, props, needsData);
  return { components: [{ id, component: kind, ...props } as SurfaceComponent, ...extra], w: Math.min(size.w, canvas.width), h: Math.min(size.h, canvas.height) };
}

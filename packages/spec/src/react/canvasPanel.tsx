import { Button, Select, Switch, TextField } from "@surfaces-ui/components";
import { type CanvasDocument, type CanvasEdit, type CanvasItem, type Catalog, type SurfaceComponent, canvasItemComponents, copyCanvasItem, editCanvas, freshCanvasGroup, pasteCanvasItem } from "@surfaces-ui/document";
import { useRef, useState } from "react";
import { freeCanvasPlace } from "../canvasSnap.js";

/** A picture a canvas may use: the name a component gives as its `src`, and what it shows. */
export interface CanvasImage {
  name: string;
  shows: string;
  /** Its size in pixels, where the host knows it: a picture put on a canvas starts in that shape. */
  width?: number;
  height?: number;
}

/** A picture as something to put on a canvas: its component, and a size in its own shape that fits in `most`. */
export function pictureItem(id: string, image: CanvasImage, most = { w: 480, h: 320 }): { component: SurfaceComponent; w: number; h: number } {
  const ratio = image.width && image.height ? image.width / image.height : most.w / most.h;
  const w = Math.round(Math.min(most.w, most.h * ratio));
  return { component: { id, component: "Image", src: image.name, alt: image.shows, fit: "contain" }, w, h: Math.round(w / ratio) };
}

/**
 * Takes a picture a person chose from their computer and keeps it, answering with the name a component can use for
 * it and what it shows. The host decides where it is kept; the document only ever holds the name.
 */
export type AddImage = (file: File) => Promise<CanvasImage>;

export interface PictureChoiceProps {
  /** The name of the picture in use. */
  value: string;
  images: readonly CanvasImage[];
  /** Called with the picture chosen, from the list or just added from a file. */
  onChoose(image: CanvasImage): void;
  /** Left out, a person can only choose from `images`. */
  onAddImage?: AddImage;
}

/** Which picture: one of those the host has, or, where the host takes files, one from the person's computer. */
export function PictureChoice({ value, images, onChoose, onAddImage }: PictureChoiceProps) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  return (
    <div className="sf-picture-choice">
      {images.length > 0 ? (
        <Select
          label="Picture"
          value={value}
          onChange={(name) => {
            const image = images.find((each) => each.name === name);
            if (image) onChoose(image);
          }}
          options={images.map((image) => ({ value: image.name, label: image.shows }))}
        />
      ) : null}
      {onAddImage ? (
        <>
          <input
            ref={input}
            type="file"
            accept="image/png,image/jpeg,image/webp,image/gif"
            hidden
            onChange={async (event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (!file) return;
              setBusy(true);
              setProblem("");
              try {
                onChoose(await onAddImage(file));
              } catch (error) {
                setProblem(error instanceof Error ? error.message : String(error));
              } finally {
                setBusy(false);
              }
            }}
          />
          <Button size="sm" busy={busy} onClick={() => input.current?.click()}>
            Choose from your computer…
          </Button>
          <p className="sf-deck-editor-refused" role="status" data-error="">
            {problem}
          </p>
        </>
      ) : null}
    </div>
  );
}

/** A table of the host's data that a chart or a table on the canvas can read: where it is, its name, its columns. */
export interface CanvasTable {
  /** The data source it is read from: the `sourceId` a component names. */
  source: string;
  name: string;
  columns: readonly { name: string; numeric?: boolean }[];
}

export interface CanvasPanelProps {
  canvas: CanvasDocument;
  /** Called with the canvas after each change, already checked against the catalog. */
  onCanvas(canvas: CanvasDocument): void;
  catalog: Catalog;
  images?: readonly CanvasImage[];
  /** Lets a person use a picture from their computer. */
  onAddImage?: AddImage;
  /** The host's data, where it says what it has: charts and tables can then be added, and their columns picked. */
  tables?: readonly CanvasTable[];
  selected: string | undefined;
  onSelect(id: string | undefined): void;
  /** Everything selected, `selected` among them, where several are: the panel then offers what can be done to all. */
  group?: readonly string[];
  onGroup?(ids: string[]): void;
  grid: boolean;
  onGrid(on: boolean): void;
  snap: boolean;
  onSnap(on: boolean): void;
  /** What the last change did, or why it was refused: shown at the foot. */
  status?: { text: string; error?: boolean };
  say?(status: { text: string; error?: boolean }): void;
}

/**
 * What a person can put on a canvas from here. Each makes components that are valid at once, the first being the
 * one placed, and says how large it starts.
 */
const ADDABLE: { needs: string[]; label: string; w: number; h: number; make(id: string, image?: CanvasImage): SurfaceComponent[] }[] = [
  { needs: ["Text"], label: "Heading", w: 520, h: 60, make: (id) => [{ id, component: "Text", text: "New heading", variant: "h2" }] },
  { needs: ["Text"], label: "Text", w: 360, h: 80, make: (id) => [{ id, component: "Text", text: "New text" }] },
  { needs: ["Markdown"], label: "Bullets", w: 360, h: 140, make: (id) => [{ id, component: "Markdown", text: "- First point\n- Second point\n- Third point" }] },
  { needs: ["Image"], label: "Picture", w: 480, h: 300, make: (id, image) => (image ? [{ id, component: "Image", src: image.name, alt: image.shows, fit: "contain" }] : []) },
  { needs: ["Stat"], label: "Big number", w: 220, h: 100, make: (id) => [{ id, component: "Stat", label: "What it counts", value: "0" }] },
  {
    needs: ["Card", "Markdown"],
    label: "Callout",
    w: 320,
    h: 140,
    make: (id) => [
      { id, component: "Card", child: `${id}-words` },
      { id: `${id}-words`, component: "Markdown", text: "**The point to remember**\n\nOne or two sentences about it." },
    ],
  },
  { needs: ["Divider"], label: "Line", w: 400, h: 20, make: (id) => [{ id, component: "Divider" }] },
];

/** The words of a component a person can type over here: which of its props, and what to call each. */
const WORDS: Record<string, { prop: string; label: string; rows?: number }[]> = {
  Text: [{ prop: "text", label: "Text", rows: 2 }],
  Markdown: [{ prop: "text", label: "Text", rows: 5 }],
  Stat: [
    { prop: "label", label: "Label" },
    { prop: "value", label: "Number" },
  ],
};
/** The choices a catalog gives for a prop that is one of a few words, read from its schema. None for any other prop. */
function choices(schema: unknown): string[] {
  let at = schema as { options?: unknown; unwrap?: () => unknown } | undefined;
  for (let depth = 0; at && depth < 4; depth++) {
    if (Array.isArray(at.options) && at.options.every((option) => typeof option === "string")) return at.options as string[];
    at = typeof at.unwrap === "function" ? (at.unwrap() as typeof at) : undefined;
  }
  return [];
}

const words = (name: string) => name.replace(/_/g, " ").replace(/^./, (first) => first.toUpperCase());

/** What a chart needs to draw a table: its first words across, its first number as the measure. */
function chartOver(table: CanvasTable) {
  const across = table.columns.find((each) => !each.numeric) ?? table.columns[0];
  const measure = table.columns.find((each) => each.numeric && each !== across);
  return { sourceId: table.source, sql: `SELECT * FROM ${table.name}`, x: across?.name ?? "", y: [measure ? { column: measure.name, aggregate: "sum" } : { aggregate: "count" }] };
}

interface ChartSeries {
  column?: string;
  aggregate?: string;
  label?: string;
  [more: string]: unknown;
}

/**
 * A chart's settings: its form, what is on each axis, each series, and its titles. What it draws comes from a
 * query over the host's data, so the columns are named, not picked: the query is shown last for those who know it.
 */
export function ChartFields({ part, catalog, tables, update }: { part: SurfaceComponent & Record<string, unknown>; catalog: Catalog; tables: readonly CanvasTable[]; update(props: Record<string, unknown>): void }) {
  // The table the chart reads, where its query names one the host described: its columns can then be picked.
  const table = tables.find((each) => each.source === part.sourceId && new RegExp(`\\bfrom\\s+"?${each.name}"?(\\s|$)`, "i").test(String(part.sql ?? "")));
  const column = (label: string, value: string, onChange: (value: string) => void, none?: string) =>
    table ? (
      <Select
        label={label}
        value={value}
        onChange={onChange}
        options={[...(none ? [{ value: "", label: none }] : []), ...[...new Set([...table.columns.map((each) => each.name), ...(value ? [value] : [])])].map((name) => ({ value: name, label: name }))]}
      />
    ) : (
      <TextField label={label} value={value} onChange={onChange} />
    );
  const props = (catalog.components.Chart?.props ?? {}) as Record<string, unknown>;
  const has = (name: string) => name in props;
  const series = Array.isArray(part.y) ? (part.y as ChartSeries[]) : [];
  const types = choices(props.type);
  // A series entry's own choices are inside the list's schema: the usual ones stand in where they cannot be read.
  const aggregates = ["sum", "avg", "count", "count_distinct", "min", "max", "median"];
  const setSeries = (at: number, change: Partial<ChartSeries>) =>
    update({
      y: series.map((each, index) => {
        if (index !== at) return each;
        const next: ChartSeries = { ...each, ...change };
        for (const key of Object.keys(change)) if (next[key] === "" || next[key] === undefined) delete next[key];
        return next;
      }),
    });
  const text = (name: string, label: string, help?: string) =>
    has(name) ? <TextField key={name} label={label} {...(help ? { help } : {})} value={typeof part[name] === "string" ? (part[name] as string) : ""} onChange={(value) => update({ [name]: value || undefined })} /> : null;
  return (
    <>
      {types.length > 0 ? <Select label="Chart type" value={String(part.type ?? types[0])} onChange={(type) => update({ type })} options={types.map((type) => ({ value: type, label: words(type) }))} /> : null}
      {tables.length > 1 ? (
        <Select
          label="Data"
          value={table ? `${table.source}/${table.name}` : ""}
          onChange={(chosen) => {
            const next = tables.find((each) => `${each.source}/${each.name}` === chosen);
            if (next) update(chartOver(next));
          }}
          options={[...(table ? [] : [{ value: "", label: "Its own query" }]), ...tables.map((each) => ({ value: `${each.source}/${each.name}`, label: each.name }))]}
        />
      ) : null}
      {column("Across (x column)", typeof part.x === "string" ? part.x : "", (x) => (x ? update({ x }) : undefined))}
      {series.map((each, index) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: series have no id of their own; their place is what names them.
        <fieldset key={index} className="sf-deck-editor-parts">
          <legend>{series.length > 1 ? `Series ${index + 1}` : "What it measures"}</legend>
          {column("Column", each.column ?? "", (name) => setSeries(index, { column: name }))}
          <Select
            label="Summarised as"
            value={each.aggregate ?? ""}
            onChange={(aggregate) => setSeries(index, { aggregate })}
            options={[{ value: "", label: "Not summarised" }, ...[...new Set([...aggregates, ...(each.aggregate ? [each.aggregate] : [])])].map((name) => ({ value: name, label: words(name) }))]}
          />
          <TextField label="Called" value={each.label ?? ""} onChange={(label) => setSeries(index, { label })} />
          {series.length > 1 ? (
            <Button size="sm" variant="danger" onClick={() => update({ y: series.filter((_, at) => at !== index) })}>
              Remove series
            </Button>
          ) : null}
        </fieldset>
      ))}
      {series.length > 0 && series.length < 8 ? (
        <Button size="sm" onClick={() => update({ y: [...series, { ...series.at(-1)!, label: undefined }].map((each) => Object.fromEntries(Object.entries(each).filter(([, value]) => value !== undefined))) })}>
          Add a series
        </Button>
      ) : null}
      {has("splitBy") ? column("Split into series by", typeof part.splitBy === "string" ? part.splitBy : "", (splitBy) => update({ splitBy: splitBy || undefined }), "Not split") : null}
      {has("stacked") ? <Switch label="Stacked" description="Stack the series on each other." checked={part.stacked === true} onChange={(stacked) => update({ stacked: stacked || undefined })} /> : null}
      {has("horizontal") ? <Switch label="On its side" description="Bars run across, names down the left." checked={part.horizontal === true} onChange={(horizontal) => update({ horizontal: horizontal || undefined })} /> : null}
      {choices(props.sort).length > 0 ? (
        <Select
          label="Order of bars"
          value={typeof part.sort === "string" ? part.sort : ""}
          onChange={(sort) => update({ sort: sort || undefined })}
          options={[
            { value: "", label: "Largest first" },
            { value: "x", label: "As the names sort" },
          ]}
        />
      ) : null}
      {text("xTitle", "Title under the chart")}
      {text("yTitle", "Title beside the chart")}
      {has("sql") ? <TextField label="Query" help="The data the chart draws, from the host's tables. Change it only if you know the tables." rows={3} value={typeof part.sql === "string" ? part.sql : ""} onChange={(sql) => (sql ? update({ sql }) : undefined)} /> : null}
    </>
  );
}

const TEXT_SIZES = [
  { value: "h1", label: "Title" },
  { value: "h2", label: "Heading" },
  { value: "h3", label: "Small heading" },
  { value: "body", label: "Body" },
  { value: "caption", label: "Caption" },
];

/**
 * The controls beside a canvas being arranged (`CanvasStage`): the grid and snapping, switched on and off; what can
 * be added; and the selected item's words, picture, order and removal. Every control applies a `CanvasEdit` with
 * `editCanvas`, as the stage's drags do.
 */
/** Places for several items lined up with each other, inside the box they span together. */
const ALIGN: { label: string; to(item: CanvasItem, box: { x: number; y: number; r: number; b: number }): Partial<CanvasItem> }[] = [
  { label: "Left", to: (_item, box) => ({ x: box.x }) },
  { label: "Centre", to: (item, box) => ({ x: Math.round((box.x + box.r - item.w) / 2) }) },
  { label: "Right", to: (item, box) => ({ x: box.r - item.w }) },
  { label: "Top", to: (_item, box) => ({ y: box.y }) },
  { label: "Middle", to: (item, box) => ({ y: Math.round((box.y + box.b - item.h) / 2) }) },
  { label: "Bottom", to: (item, box) => ({ y: box.b - item.h }) },
];

export function CanvasPanel({ canvas, onCanvas, catalog, images = [], onAddImage, tables = [], selected, onSelect, group = [], onGroup, grid, onGrid, snap, onSnap, status, say }: CanvasPanelProps) {
  const apply = (edits: CanvasEdit[], done: string) => {
    const result = editCanvas(canvas, edits, catalog);
    if (result.issues.length > 0) {
      say?.({ text: result.issues[0]!.message, error: true });
      return false;
    }
    onCanvas(result.canvas);
    say?.({ text: done });
    return true;
  };
  const nextId = () => {
    let n = canvas.components.length + 1;
    while (canvas.components.some((component) => component.id === `item-${n}` || component.id.startsWith(`item-${n}-`))) n++;
    return `item-${n}`;
  };
  const add = (entry: (typeof ADDABLE)[number]) => {
    const id = nextId();
    const components = entry.make(id, images[0]);
    if (components.length === 0) return say?.({ text: "There are no pictures to add.", error: true });
    const w = Math.min(entry.w, canvas.width);
    const h = Math.min(entry.h, canvas.height);
    if (apply([{ op: "add", item: { id, ...freeCanvasPlace(canvas, w, h), w, h }, components }], `Added a ${entry.label.toLowerCase()}. Drag it where you want it.`)) onSelect(id);
  };

  const fileInput = useRef<HTMLInputElement>(null);
  const [adding, setAdding] = useState(false);
  /** A picture from the person's computer, put on the canvas in its own shape. */
  const addFile = async (file: File) => {
    if (!onAddImage) return;
    setAdding(true);
    try {
      const image = await onAddImage(file);
      const id = nextId();
      const { component, w, h } = pictureItem(id, image, { w: Math.min(480, canvas.width), h: Math.min(320, canvas.height) });
      if (apply([{ op: "add", item: { id, ...freeCanvasPlace(canvas, w, h), w, h }, components: [component] }], "Added your picture. Drag it where you want it.")) onSelect(id);
    } catch (error) {
      say?.({ text: error instanceof Error ? error.message : String(error), error: true });
    } finally {
      setAdding(false);
    }
  };

  const index = canvas.items.findIndex((item) => item.id === selected);
  const item = canvas.items[index];
  const parts = item ? (canvasItemComponents(canvas, item.id) as (SurfaceComponent & Record<string, unknown>)[]) : [];
  const update = (id: string, props: Record<string, unknown>) => apply([{ op: "update", id, props }], "Changed.");

  // Several selected: what can be done to all of them.
  const many = group.includes(selected ?? "") ? canvas.items.filter((each) => group.includes(each.id)) : [];
  const box = { x: Math.min(...many.map((each) => each.x)), y: Math.min(...many.map((each) => each.y)), r: Math.max(...many.map((each) => each.x + each.w)), b: Math.max(...many.map((each) => each.y + each.h)) };
  const placeAll = (to: (each: CanvasItem) => Partial<CanvasItem>, done: string) =>
    apply(
      many.map((each) => {
        const { x, y, w, h } = { ...each, ...to(each) };
        return { op: "place" as const, id: each.id, x, y, w, h };
      }),
      done,
    );
  /** Evens out the gaps between them, the first and last staying where they are. */
  const spread = (axis: "x" | "y") => {
    const side = axis === "x" ? "w" : "h";
    const inOrder = [...many].sort((a, b) => a[axis] - b[axis]);
    const room = inOrder.at(-1)![axis] + inOrder.at(-1)![side] - inOrder[0]![axis] - inOrder.reduce((sum, each) => sum + each[side], 0);
    const gap = room / (inOrder.length - 1);
    let at = inOrder[0]![axis];
    const places = new Map<string, number>();
    for (const each of inOrder) {
      places.set(each.id, Math.round(at));
      at += each[side] + gap;
    }
    placeAll((each) => ({ [axis]: places.get(each.id)! }), axis === "x" ? "Spaced evenly across." : "Spaced evenly down.");
  };
  const texts = many.flatMap((each) => (canvasItemComponents(canvas, each.id) as (SurfaceComponent & Record<string, unknown>)[]).filter((part) => part.component === "Text"));
  const updateTexts = (props: Record<string, unknown>) =>
    apply(
      texts.map((part) => ({ op: "update" as const, id: part.id, props })),
      "Changed.",
    );
  const shared = <T,>(values: T[]) => (values.every((value) => value === values[0]) ? values[0] : undefined);

  return (
    <div className="sf-canvas-tools">
      <div>
        <span className="sf-deck-editor-label">Add</span>
        <div className="sf-deck-editor-row">
          {ADDABLE.filter((entry) => entry.needs.every((name) => name in catalog.components) && (entry.needs[0] !== "Image" || images.length > 0)).map((entry) => (
            <Button key={entry.label} size="sm" onClick={() => add(entry)}>
              {entry.label}
            </Button>
          ))}
          {tables[0] && "Chart" in catalog.components ? (
            <Button size="sm" onClick={() => add({ needs: [], label: "Chart", w: 480, h: 300, make: (id) => [{ id, component: "Chart", type: "bar", ...chartOver(tables[0]!), height: 260 }] })}>
              Chart
            </Button>
          ) : null}
          {tables[0] && "DataGrid" in catalog.components ? (
            <Button size="sm" onClick={() => add({ needs: [], label: "Table", w: 480, h: 280, make: (id) => [{ id, component: "DataGrid", sourceId: tables[0]!.source, sql: `SELECT * FROM ${tables[0]!.name}` }] })}>
              Table
            </Button>
          ) : null}
          {onAddImage && "Image" in catalog.components ? (
            <>
              <input
                ref={fileInput}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif"
                hidden
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  event.target.value = "";
                  if (file) void addFile(file);
                }}
              />
              <Button size="sm" variant="primary" busy={adding} onClick={() => fileInput.current?.click()}>
                Picture from your computer…
              </Button>
            </>
          ) : null}
        </div>
      </div>
      {many.length > 1 ? (
        <fieldset className="sf-deck-editor-parts">
          <legend>Selected: {many.length} items</legend>
          <div className="sf-deck-editor-row">
            {many.every((each) => each.group && each.group === many[0]!.group) ? (
              <Button size="sm" onClick={() => apply([{ op: "group", ids: many.map((each) => each.id) }], "Ungrouped. Each is on its own again.")}>
                Ungroup
              </Button>
            ) : (
              <Button size="sm" onClick={() => apply([{ op: "group", ids: many.map((each) => each.id), group: freshCanvasGroup(canvas) }], "Grouped. A press on one selects them all.")}>
                Group
              </Button>
            )}
          </div>
          <span className="sf-deck-editor-label">Line up</span>
          <div className="sf-deck-editor-row">
            {ALIGN.map((way) => (
              <Button key={way.label} size="sm" onClick={() => placeAll((each) => way.to(each, box), `Lined up: ${way.label.toLowerCase()}.`)}>
                {way.label}
              </Button>
            ))}
          </div>
          <span className="sf-deck-editor-label">Space and size</span>
          <div className="sf-deck-editor-row">
            <Button size="sm" disabled={many.length < 3} onClick={() => spread("x")}>
              Space across
            </Button>
            <Button size="sm" disabled={many.length < 3} onClick={() => spread("y")}>
              Space down
            </Button>
            <Button size="sm" onClick={() => placeAll(() => ({ w: item?.w ?? many[0]!.w }), "Made the same width.")}>
              Same width
            </Button>
            <Button size="sm" onClick={() => placeAll(() => ({ h: item?.h ?? many[0]!.h }), "Made the same height.")}>
              Same height
            </Button>
          </div>
          {texts.length > 0 ? (
            <>
              <Select
                label="Text size"
                value={shared(texts.map((part) => (typeof part.variant === "string" ? part.variant : "body"))) ?? ""}
                onChange={(variant) => (variant ? updateTexts({ variant }) : undefined)}
                options={[...(shared(texts.map((part) => part.variant ?? "body")) === undefined ? [{ value: "", label: "Mixed" }] : []), ...TEXT_SIZES]}
              />
              {"color" in (catalog.components.Text?.props ?? {}) ? (
                <Select
                  label="Text colour"
                  value={shared(texts.map((part) => (typeof part.color === "string" ? part.color : "usual"))) ?? ""}
                  onChange={(color) => (color ? updateTexts({ color: color === "usual" ? undefined : color }) : undefined)}
                  options={[
                    ...(shared(texts.map((part) => part.color ?? "usual")) === undefined ? [{ value: "", label: "Mixed" }] : []),
                    { value: "usual", label: "Usual for its size" },
                    { value: "default", label: "Text" },
                    { value: "muted", label: "Muted" },
                    { value: "accent", label: "Accent" },
                  ]}
                />
              ) : null}
            </>
          ) : null}
          <Select
            label="Scale"
            help="Draws each larger or smaller in its own box."
            value={String(shared(many.map((each) => each.scale ?? 1)) ?? "")}
            onChange={(scale) =>
              scale
                ? apply(
                    many.map((each) => ({ op: "place" as const, id: each.id, scale: Number(scale) })),
                    `Drawn at ${Math.round(Number(scale) * 100)}%.`,
                  )
                : undefined
            }
            options={[...(shared(many.map((each) => each.scale ?? 1)) === undefined ? [{ value: "", label: "Mixed" }] : []), ...[0.75, 1, 1.15, 1.25, 1.5, 2, 3].map((scale) => ({ value: String(scale), label: `${Math.round(scale * 100)}%` }))]}
          />
          <div className="sf-deck-editor-row">
            <Button
              size="sm"
              onClick={() =>
                apply(
                  many.map((each) => ({ op: "order" as const, id: each.id, index: canvas.items.length - 1 })),
                  "Brought to the front.",
                )
              }
            >
              To front
            </Button>
            <Button
              size="sm"
              onClick={() =>
                apply(
                  [...many].reverse().map((each) => ({ op: "order" as const, id: each.id, index: 0 })),
                  "Sent to the back.",
                )
              }
            >
              To back
            </Button>
            <Button
              size="sm"
              onClick={() => {
                let next = canvas;
                const made: string[] = [];
                const groups = new Map<string, string>();
                for (const each of many) {
                  const edit = pasteCanvasItem(next, copyCanvasItem(next, each.id)!);
                  if (each.group) {
                    if (!groups.has(each.group)) groups.set(each.group, freshCanvasGroup(canvas, groups.values()));
                    edit.item = { ...edit.item, group: groups.get(each.group)! };
                  }
                  const result = editCanvas(next, [edit], catalog);
                  if (result.issues.length > 0) return say?.({ text: result.issues[0]!.message, error: true });
                  next = result.canvas;
                  made.push(edit.item.id);
                }
                onCanvas(next);
                onGroup?.(made);
                onSelect(made.at(-1));
                say?.({ text: "Duplicated." });
              }}
            >
              Duplicate
            </Button>
            <Button
              size="sm"
              variant="danger"
              onClick={() => {
                if (
                  apply(
                    many.map((each) => ({ op: "remove" as const, id: each.id })),
                    `Removed ${many.length}.`,
                  )
                ) {
                  onGroup?.([]);
                  onSelect(undefined);
                }
              }}
            >
              Remove
            </Button>
          </div>
        </fieldset>
      ) : item ? (
        <fieldset className="sf-deck-editor-parts">
          <legend>Selected: {parts[0]?.component ?? "item"}</legend>
          {parts.flatMap((part) => {
            const fields = (WORDS[part.component] ?? [])
              .filter((word) => typeof part[word.prop] === "string")
              .map((word) => <TextField key={`${part.id}.${word.prop}`} label={word.label} {...(word.rows ? { rows: word.rows } : {})} value={part[word.prop] as string} onChange={(value) => update(part.id, { [word.prop]: value })} />);
            if (part.component === "Text") fields.push(<Select key={`${part.id}.variant`} label="Size" value={typeof part.variant === "string" ? part.variant : "body"} onChange={(variant) => update(part.id, { variant })} options={TEXT_SIZES} />);
            if (part.component === "Text" && "color" in (catalog.components.Text?.props ?? {}))
              fields.push(
                <Select
                  key={`${part.id}.color`}
                  label="Colour"
                  value={typeof part.color === "string" ? part.color : ""}
                  onChange={(color) => update(part.id, { color: color || undefined })}
                  options={[
                    { value: "", label: "Usual for its size" },
                    { value: "default", label: "Text" },
                    { value: "muted", label: "Muted" },
                    { value: "accent", label: "Accent" },
                  ]}
                />,
              );
            if (part.component === "Chart") fields.push(<ChartFields key={`${part.id}.chart`} part={part} catalog={catalog} tables={tables} update={(props) => update(part.id, props)} />);
            if (part.component === "Image") {
              fields.push(
                <PictureChoice key={`${part.id}.src`} value={String(part.src)} images={images} {...(onAddImage ? { onAddImage } : {})} onChoose={(image) => update(part.id, { src: image.name, alt: image.shows })} />,
                <Select
                  key={`${part.id}.fit`}
                  label="Fit"
                  value={part.fit === "cover" ? "cover" : "contain"}
                  onChange={(fit) => update(part.id, { fit })}
                  options={[
                    { value: "contain", label: "Show all of it" },
                    { value: "cover", label: "Fill the box, cropping" },
                  ]}
                />,
              );
            }
            return fields;
          })}
          <Select
            label="Scale"
            help="Draws it larger or smaller in the same box, type and all."
            value={String(item.scale ?? 1)}
            onChange={(scale) => apply([{ op: "place", id: item.id, scale: Number(scale) }], `Drawn at ${Math.round(Number(scale) * 100)}%.`)}
            options={[...new Set([0.75, 1, 1.15, 1.25, 1.5, 2, 3, item.scale ?? 1])].sort((a, b) => a - b).map((scale) => ({ value: String(scale), label: `${Math.round(scale * 100)}%` }))}
          />
          <div className="sf-deck-editor-row">
            <Button size="sm" disabled={index === canvas.items.length - 1} onClick={() => apply([{ op: "order", id: item.id, index: canvas.items.length - 1 }], "Brought to the front.")}>
              To front
            </Button>
            <Button size="sm" disabled={index === 0} onClick={() => apply([{ op: "order", id: item.id, index: 0 }], "Sent to the back.")}>
              To back
            </Button>
            <Button
              size="sm"
              variant="danger"
              onClick={() => {
                if (apply([{ op: "remove", id: item.id }], "Removed.")) onSelect(undefined);
              }}
            >
              Remove
            </Button>
          </div>
        </fieldset>
      ) : (
        <p className="sf-deck-editor-hint">Press something to select it and change it here. Double-click its words to type over them in place. To select several, hold Shift and press each, or drag a box over empty space.</p>
      )}
      <Switch label="Grid" description="Show the grid on the canvas." checked={grid} onChange={onGrid} />
      <Switch label="Snap" description="Line things up with the grid and with each other. Hold Alt while dragging to place freely." checked={snap} onChange={onSnap} />
      <p className="sf-deck-editor-refused" role="status" data-error={status?.error ? "" : undefined}>
        {status?.text ?? ""}
      </p>
    </div>
  );
}

import { type Lineage, type LineageColumnRef, lineageKey, lineageProblems, traceColumns } from "@surfaces-ui/data";
import { ColumnDerivation, type ColumnLineage as ColumnLineageMessage, LineageDirection } from "@surfaces-ui/proto";
import { useProvided, useTraced } from "@surfaces-ui/trace/react";
import { type KeyboardEvent, type ReactNode, createContext, useContext, useEffect, useId, useMemo, useState } from "react";
import type { OnContext } from "../controls/context.js";
import { messageOf } from "../data/useRowWindow.js";
import { numberFormat } from "../locale/locale.js";
import { FIT_PADDING, PanZoomControls, fitView, usePanZoom } from "../panzoom/usePanZoom.js";

export type { LineageColumnRef };

/** How a column's values come from another's. `condition` is not in the values: it chose the rows (a filter, a join key, a group). */
export type LineageHow = "copied" | "computed" | "aggregated" | "condition" | "unknown";
export type LineageWay = "both" | "upstream" | "downstream";

export interface LineageColumnSpec {
  name: string;
  type?: string;
  description?: string;
}

/** A table, view, file or dataset with its columns. */
export interface LineageTableSpec {
  /** Unique within the lineage; edges name tables by it. */
  id: string;
  /** What a person calls it. Defaults to the id. */
  name?: string;
  /** What it is, in a word or two: "Source", "Table", "View". */
  kind?: string;
  columns: LineageColumnSpec[];
}

/** One column made from another. */
export interface LineageEdgeSpec {
  fromTable: string;
  fromColumn: string;
  toTable: string;
  toColumn: string;
  how?: LineageHow;
  /** The expression as written: "price * quantity". */
  expression?: string;
}

const HOW_TEXT: Record<LineageHow, string> = { copied: "Copied", computed: "Computed", aggregated: "Summarised", condition: "Chooses rows", unknown: "Connected" };
const HOW_FROM: Record<LineageHow, string> = { copied: "copied from", computed: "computed from", aggregated: "summarised from", condition: "limited to rows chosen by", unknown: "connected to" };
const HOW_TO: Record<LineageHow, string> = { copied: "is copied into", computed: "is used to compute", aggregated: "is summarised into", condition: "chooses the rows behind", unknown: "is connected to" };
const HOW_OF: Record<ColumnDerivation, LineageHow> = {
  [ColumnDerivation.UNSPECIFIED]: "unknown",
  [ColumnDerivation.COPIED]: "copied",
  [ColumnDerivation.COMPUTED]: "computed",
  [ColumnDerivation.AGGREGATED]: "aggregated",
  [ColumnDerivation.CONDITION]: "condition",
};
const WAY: Record<LineageWay, LineageDirection> = { both: LineageDirection.UNSPECIFIED, upstream: LineageDirection.UPSTREAM, downstream: LineageDirection.DOWNSTREAM };

/** A lineage as a backend sends it, as the plain tables and edges `ColumnLineage` draws. */
export function lineageSpec(lineage: ColumnLineageMessage): { tables: LineageTableSpec[]; edges: LineageEdgeSpec[] } {
  return {
    tables: lineage.tables.map((t) => ({ id: t.id, name: t.name || t.id, kind: t.kind || undefined, columns: t.columns.map((c) => ({ name: c.name, type: c.nativeType || undefined, description: c.description || undefined })) })),
    edges: lineage.edges.map((e) => ({ fromTable: e.fromTable, fromColumn: e.fromColumn, toTable: e.toTable, toColumn: e.toColumn, how: HOW_OF[e.derivation] ?? "unknown", expression: e.expression || undefined })),
  };
}

const TABLE_WIDTH = 224;
const HEAD_HEIGHT = 40;
const ROW_HEIGHT = 32;
/** The smallest zoom: a column is pressed, so its row never gets shorter than the smallest target (24px). */
const ZOOM_FLOOR = 24 / ROW_HEIGHT;
const FOOT_HEIGHT = 24;
const GAP_X = 96;
const GAP_Y = 24;
const PAD = 16;

export interface LineageLayout {
  /** Where each table's card sits and which of its columns are drawn, in order. */
  tables: Record<string, { x: number; y: number; height: number; layer: number; columns: string[]; hidden: number }>;
  width: number;
  height: number;
}

/**
 * Places tables in columns from left to right: a table sits one column after the furthest table any of its columns
 * is made from. `columns` says which columns of each table are drawn (the rest are counted as `hidden`). The
 * lineage itself comes from the backend; this only decides where to draw it. A loop does not hang it.
 */
export function layoutLineage(tables: readonly LineageTableSpec[], edges: readonly LineageEdgeSpec[], drawn?: (table: string, column: string) => boolean): LineageLayout {
  const ids = new Set(tables.map((t) => t.id));
  const inputs = new Map<string, Set<string>>(tables.map((t) => [t.id, new Set()]));
  for (const edge of edges) if (ids.has(edge.fromTable) && ids.has(edge.toTable) && edge.fromTable !== edge.toTable) inputs.get(edge.toTable)!.add(edge.fromTable);
  const layer = new Map<string, number>();
  const visit = (id: string, trail: Set<string>): number => {
    const known = layer.get(id);
    if (known !== undefined) return known;
    if (trail.has(id)) return 0;
    trail.add(id);
    const depth = Math.max(-1, ...[...inputs.get(id)!].map((from) => visit(from, trail))) + 1;
    trail.delete(id);
    layer.set(id, depth);
    return depth;
  };
  for (const table of tables) visit(table.id, new Set());
  const layout: LineageLayout = { tables: {}, width: 0, height: 0 };
  const foot = new Map<number, number>();
  let layers = 0;
  for (const table of tables) {
    const columns = table.columns.filter((c) => !drawn || drawn(table.id, c.name)).map((c) => c.name);
    if (drawn && columns.length === 0) continue;
    const at = layer.get(table.id)!;
    const hidden = table.columns.length - columns.length;
    const height = HEAD_HEIGHT + columns.length * ROW_HEIGHT + (hidden > 0 ? FOOT_HEIGHT : 0);
    const y = foot.get(at) ?? PAD;
    layout.tables[table.id] = { x: PAD + at * (TABLE_WIDTH + GAP_X), y, height, layer: at, columns, hidden };
    foot.set(at, y + height + GAP_Y);
    layers = Math.max(layers, at + 1);
    layout.height = Math.max(layout.height, y + height + PAD);
  }
  layout.width = layers === 0 ? 0 : PAD * 2 + layers * TABLE_WIDTH + (layers - 1) * GAP_X;
  return layout;
}

const list = (names: string[]): string => (names.length <= 1 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`);
const plural = (n: number, one: string, many = `${one}s`) => `${numberFormat().format(n)} ${n === 1 ? one : many}`;

/**
 * What a column is made from and what it feeds, in sentences: its direct inputs by how they are used, with the
 * expression where the backend has it, its direct outputs, then how far the lineage reaches either way.
 */
export function lineageReading(tables: readonly LineageTableSpec[], edges: readonly LineageEdgeSpec[], at: LineageColumnRef, way: LineageWay = "both"): string {
  const nameOf = (table: string, column: string) => `${tables.find((t) => t.id === table)?.name ?? table}.${column}`;
  const self = nameOf(at.table, at.column);
  const trace = traceColumns({ edges }, [at], { direction: WAY[way] });
  const up = [...trace.steps.values()].filter((step) => step < 0).length;
  const down = [...trace.steps.values()].filter((step) => step > 0).length;
  const sentences: string[] = [];
  if (way !== "downstream") {
    const inputs = edges.filter((e) => e.toTable === at.table && e.toColumn === at.column);
    if (inputs.length === 0) sentences.push(`${self} is not made from any other column here: it is where its values start.`);
    else {
      const parts = (["copied", "computed", "aggregated", "unknown", "condition"] as const)
        .map((how) => {
          const of = inputs.filter((e) => (e.how ?? "unknown") === how);
          if (of.length === 0) return "";
          const expressions = [...new Set(of.map((e) => e.expression).filter(Boolean))];
          return `${HOW_FROM[how]} ${list(of.map((e) => nameOf(e.fromTable, e.fromColumn)))}${expressions.length > 0 ? ` (${expressions.join("; ")})` : ""}`;
        })
        .filter(Boolean);
      sentences.push(`${self} is ${list(parts)}.`);
    }
  }
  if (way !== "upstream") {
    const outputs = edges.filter((e) => e.fromTable === at.table && e.fromColumn === at.column);
    if (outputs.length === 0) sentences.push(way === "downstream" ? `Nothing here is made from ${self}.` : "Nothing here is made from it.");
    else {
      const parts = (["copied", "computed", "aggregated", "unknown", "condition"] as const)
        .map((how) => {
          const of = outputs.filter((e) => (e.how ?? "unknown") === how);
          return of.length === 0 ? "" : `${HOW_TO[how]} ${list(of.map((e) => nameOf(e.toTable, e.toColumn)))}`;
        })
        .filter(Boolean);
      sentences.push(`${way === "downstream" ? self : "It"} ${list(parts)}.`);
    }
  }
  const reach = [way !== "downstream" && up > 0 ? `${plural(up, "column")} upstream` : "", way !== "upstream" && down > 0 ? `${plural(down, "column")} downstream` : ""].filter(Boolean);
  if (reach.length > 0) sentences.push(`In all, ${list(reach)}.`);
  return sentences.join(" ");
}

export interface ColumnLineageProps {
  tables: LineageTableSpec[];
  edges: LineageEdgeSpec[];
  /** The chosen column. Its lineage is lit and the rest dimmed. */
  selected?: LineageColumnRef;
  /** Called when a person chooses a column, or with nothing when they clear the choice. Without it the component keeps the choice itself. */
  onSelect?(column: LineageColumnRef | undefined): void;
  /** Which way to follow the chosen column. Defaults to both. */
  direction?: LineageWay;
  /** `path` draws only the chosen column's lineage once one is chosen; `all` (the default) draws everything and dims the rest. */
  show?: "all" | "path";
  /** True when the backend stopped at its depth with more beyond. Said beneath the diagram. */
  truncated?: boolean;
  /** Largest height of the canvas in px; a smaller lineage takes less. Defaults to 420. */
  height?: number;
  /** Accessible name. Defaults to "Column lineage". */
  label?: string;
  /** Offered on each table's name when given. */
  onOpenTable?(table: LineageTableSpec): void;
  onContext?: OnContext;
  className?: string;
}

/**
 * Column-level lineage: tables from left to right as cards of their columns, a line from each column to every
 * column made from it. Choosing a column lights what it is made from and what it feeds, says so in a sentence, and
 * lists those links in a table. A dashed line is a column worked out or summarised from another; a dotted one chose
 * the rows and is not in the values. Display only: the lineage is the backend's, and nothing here reads a row.
 */
export function ColumnLineage(props: ColumnLineageProps) {
  const { tables, edges, direction = "both", show = "all", height = 420, label = "Column lineage" } = props;
  const [own, setOwn] = useState<LineageColumnRef | undefined>(props.selected);
  useEffect(() => setOwn(props.selected), [props.selected?.table, props.selected?.column]); // eslint-disable-line react-hooks/exhaustive-deps
  const chosen = props.onSelect ? props.selected : own;
  const selected = chosen && tables.some((t) => t.id === chosen.table && t.columns.some((c) => c.name === chosen.column)) ? chosen : undefined;
  const id = useId();

  const problems = useMemo(() => lineageProblems({ tables, edges }), [tables, edges]);
  const trace = useMemo(() => (selected ? traceColumns({ edges }, [selected], { direction: WAY[direction] }) : undefined), [edges, selected?.table, selected?.column, direction]); // eslint-disable-line react-hooks/exhaustive-deps
  // A column with no link to anything has no line to draw: it is counted under its table, not listed.
  const linked = useMemo(() => new Set(edges.flatMap((e) => [lineageKey(e.fromTable, e.fromColumn), lineageKey(e.toTable, e.toColumn)])), [edges]);
  const layout = useMemo(
    () => layoutLineage(tables, edges, (table, column) => (show === "path" && trace ? trace.columns.has(lineageKey(table, column)) : linked.has(lineageKey(table, column)))),
    [tables, edges, linked, show, trace],
  );
  const panZoom = usePanZoom({ content: { width: layout.width, height: layout.height }, min: ZOOM_FLOOR });
  const fitted = panZoom.viewport.width > 0 ? fitView(layout, { width: panZoom.viewport.width, height }, { min: ZOOM_FLOOR }).k : 1;
  const boxHeight = Math.min(height, Math.max(Math.ceil(layout.height * fitted) + FIT_PADDING * 2, Math.min(height, 160)));
  const drawnTables = tables.filter((t) => layout.tables[t.id]).sort((a, b) => layout.tables[a.id]!.x - layout.tables[b.id]!.x || layout.tables[a.id]!.y - layout.tables[b.id]!.y);
  const nameOf = (table: string) => tables.find((t) => t.id === table)?.name ?? table;

  const select = (at: LineageColumnRef | undefined) => {
    if (!props.onSelect) setOwn(at);
    props.onSelect?.(at);
    if (!at) {
      props.onContext?.({ kind: "column.cleared", summary: "Cleared the chosen column in the lineage.", subject: {} });
      return;
    }
    const found = traceColumns({ edges }, [at], { direction: WAY[direction] });
    const steps = [...found.steps.values()];
    props.onContext?.({
      kind: "column.selected",
      summary: lineageReading(tables, edges, at, direction),
      subject: { table: at.table, column: at.column, upstream: steps.filter((s) => s < 0).length, downstream: steps.filter((s) => s > 0).length },
    });
  };

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    const step = event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : 0;
    if (step === 0) return;
    event.preventDefault();
    event.stopPropagation();
    const buttons = [...(event.currentTarget.closest(".sf-col-lineage-plane")?.querySelectorAll<HTMLButtonElement>("button.sf-col-lineage-column") ?? [])];
    buttons[Math.max(0, Math.min(buttons.length - 1, buttons.indexOf(event.currentTarget) + step))]?.focus();
  };

  if (problems.length > 0)
    return (
      <div className="sf-search-error" role="alert">
        <p>This lineage cannot be drawn.</p>
        <ul>
          {problems.slice(0, 5).map((problem) => (
            <li key={problem}>{problem}</li>
          ))}
        </ul>
      </div>
    );
  if (tables.length === 0 || edges.length === 0) return <p className="sf-object-muted">No lineage is recorded here.</p>;

  const lit = edges.map((_, index) => !trace || trace.edges.has(index));
  const listed = edges.map((edge, index) => ({ edge, index })).filter(({ index }) => lit[index]);
  const columnCount = drawnTables.reduce((n, t) => n + layout.tables[t.id]!.columns.length, 0);
  const reading = selected
    ? lineageReading(tables, edges, selected, direction)
    : `${plural(drawnTables.length, "table")}, ${plural(columnCount, "column")} and ${plural(edges.length, "link")}. Choose a column to see what it is made from and what it feeds.`;

  return (
    <div className={["sf-col-lineage", "sf-container", props.className].filter(Boolean).join(" ")}>
      <div className="sf-col-lineage-bar">
        {selected ? (
          <button type="button" className="sf-button" onClick={() => select(undefined)}>
            Show every column
          </button>
        ) : null}
        <PanZoomControls panZoom={panZoom} label={`Zoom the ${label.toLowerCase()}`} />
      </div>
      <div ref={panZoom.viewportRef} className="sf-pipeline sf-panzoom" style={{ height: boxHeight }} role="group" aria-label={label} aria-describedby={`${id}-keys`} {...panZoom.viewportProps}>
        <span id={`${id}-keys`} className="sf-a2-visually-hidden">
          Drag the background or scroll to move around. Plus and minus zoom, 0 fits the lineage to view, arrow keys move it. On a column, up and down move between columns.
        </span>
        <div className="sf-col-lineage-plane sf-pipeline-plane sf-panzoom-plane" style={{ width: layout.width, height: layout.height, ...panZoom.planeStyle }} data-animate={panZoom.animate || undefined}>
          <svg width={layout.width} height={layout.height} aria-hidden="true">
            {edges.map((edge, index) => {
              const from = layout.tables[edge.fromTable];
              const to = layout.tables[edge.toTable];
              const fromRow = from?.columns.indexOf(edge.fromColumn) ?? -1;
              const toRow = to?.columns.indexOf(edge.toColumn) ?? -1;
              if (!from || !to || fromRow < 0 || toRow < 0) return null;
              const forward = to.x > from.x;
              const [x1, y1] = [forward ? from.x + TABLE_WIDTH : from.x, from.y + HEAD_HEIGHT + (fromRow + 0.5) * ROW_HEIGHT];
              const [x2, y2] = [forward ? to.x : to.x + TABLE_WIDTH, to.y + HEAD_HEIGHT + (toRow + 0.5) * ROW_HEIGHT];
              const bend = Math.max(24, Math.abs(x2 - x1) / 2) * (forward ? 1 : -1);
              return (
                <path
                  key={`${edge.fromTable}.${edge.fromColumn}>${edge.toTable}.${edge.toColumn}:${index}`}
                  d={`M ${x1} ${y1} C ${x1 + bend} ${y1}, ${x2 - bend} ${y2}, ${x2} ${y2}`}
                  data-how={edge.how ?? "unknown"}
                  data-lit={trace && lit[index] ? "" : undefined}
                  data-dim={lit[index] ? undefined : ""}
                />
              );
            })}
          </svg>
          {drawnTables.map((table) => {
            const at = layout.tables[table.id]!;
            const onPath = !trace || at.columns.some((column) => trace.columns.has(lineageKey(table.id, column)));
            return (
              <section key={table.id} className="sf-col-lineage-table" style={{ left: at.x, top: at.y, width: TABLE_WIDTH, height: at.height }} data-dim={onPath ? undefined : ""} data-pan-ignore="" aria-label={`${table.name ?? table.id}${table.kind ? `, ${table.kind}` : ""}`}>
                <header style={{ height: HEAD_HEIGHT }}>
                  {props.onOpenTable ? (
                    <button type="button" className="sf-col-lineage-open" onClick={() => props.onOpenTable?.(table)}>
                      {table.name ?? table.id}
                    </button>
                  ) : (
                    <span className="sf-col-lineage-name">{table.name ?? table.id}</span>
                  )}
                  {table.kind ? <span className="sf-col-lineage-kind">{table.kind}</span> : null}
                </header>
                {at.columns.map((name) => {
                  const column = table.columns.find((c) => c.name === name)!;
                  const key = lineageKey(table.id, name);
                  const isSelected = selected?.table === table.id && selected.column === name;
                  const madeFrom = edges.filter((e) => e.toTable === table.id && e.toColumn === name).length;
                  const feeds = edges.filter((e) => e.fromTable === table.id && e.fromColumn === name).length;
                  return (
                    <button
                      key={name}
                      type="button"
                      className="sf-col-lineage-column"
                      style={{ height: ROW_HEIGHT }}
                      aria-pressed={isSelected}
                      title={column.description}
                      data-dim={trace && !trace.columns.has(key) ? "" : undefined}
                      data-lit={trace && trace.columns.has(key) ? "" : undefined}
                      onClick={() => select(isSelected ? undefined : { table: table.id, column: name })}
                      onKeyDown={onKeyDown}
                    >
                      <span className="sf-col-lineage-column-name">{name}</span>
                      {/* A space, so the name read out is "orders BIGINT" and not one word. */}{" "}
                      {column.type ? <span className="sf-col-lineage-type">{column.type}</span> : null}
                      <span className="sf-visually-hidden">{` (made from ${plural(madeFrom, "column")}, feeds ${plural(feeds, "column")})`}</span>
                    </button>
                  );
                })}
                {at.hidden > 0 ? (
                  <p className="sf-col-lineage-more" style={{ height: FOOT_HEIGHT }}>
                    {show === "path" && trace ? `${plural(at.hidden, "other column")}` : `${plural(at.hidden, "column")} with no link here`}
                  </p>
                ) : null}
              </section>
            );
          })}
        </div>
      </div>
      <p className="sf-col-lineage-reading" aria-live="polite">
        {reading}
        {props.truncated ? " The lineage goes further than is shown: the walk stopped at its depth." : ""}
      </p>
      <p className="sf-col-lineage-key">
        <span data-how="copied">Copied</span>
        <span data-how="computed">Computed or summarised</span>
        <span data-how="condition">Chooses rows</span>
      </p>
      <details className="sf-col-lineage-links">
        <summary>{selected ? `${plural(listed.length, "link")} in this column's lineage, as a table` : `All ${plural(listed.length, "link")} as a table`}</summary>
        <div className="sf-col-lineage-scroll" tabIndex={0} role="region" aria-label={`${label}: links`}>
          <table role="table">
            <thead role="rowgroup">
              <tr role="row">
                <th scope="col" role="columnheader">From</th>
                <th scope="col" role="columnheader">To</th>
                <th scope="col" role="columnheader">How</th>
                <th scope="col" role="columnheader">Expression</th>
              </tr>
            </thead>
            <tbody role="rowgroup">
              {listed.map(({ edge, index }) => (
                <tr key={index} role="row">
                  <td role="cell">{`${nameOf(edge.fromTable)}.${edge.fromColumn}`}</td>
                  <td role="cell">{`${nameOf(edge.toTable)}.${edge.toColumn}`}</td>
                  <td role="cell">{HOW_TEXT[edge.how ?? "unknown"]}</td>
                  <td role="cell">{edge.expression ? <code>{edge.expression}</code> : ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}

const LineageContext = createContext<Lineage | undefined>(undefined);

/** Makes a Lineage backend available to the lineage components below it. */
export function LineageProvider({ lineage, children }: { lineage: Lineage; children: ReactNode }) {
  useProvided("lineage", lineage);
  return <LineageContext.Provider value={lineage}>{children}</LineageContext.Provider>;
}

/** The Lineage backend if one is available, for places that must work without it. */
export function useOptionalLineage(override?: Lineage): Lineage | undefined {
  const fromContext = useContext(LineageContext);
  return useTraced("Lineage", override ?? fromContext);
}

/** The Lineage backend from the nearest `LineageProvider`, or the one passed in. */
export function useLineage(override?: Lineage): Lineage {
  const lineage = useOptionalLineage(override);
  if (!lineage) throw new Error("No Lineage backend: wrap the component in <LineageProvider> or pass lineage.");
  return lineage;
}

export interface ColumnLineageViewProps extends Omit<ColumnLineageProps, "tables" | "edges" | "truncated" | "selected"> {
  sourceId: string;
  /** The table to start from, as the backend names it. */
  table: string;
  /** The column to start from, chosen when the lineage arrives. Without it the walk starts from every column of the table. */
  column?: string;
  /** How many steps to walk. Without it the backend decides. */
  depth?: number;
  /** The chosen column, when the host keeps it. Defaults to `column`. */
  selected?: LineageColumnRef;
  /** A backend to use in place of the provider's. */
  lineage?: Lineage;
}

/** `ColumnLineage` read from the backend: the lineage of one column, or of a table's columns, as far as `depth`. */
export function ColumnLineageView({ sourceId, table, column, depth, lineage: given, selected, ...rest }: ColumnLineageViewProps) {
  const backend = useLineage(given);
  const direction = rest.direction ?? "both";
  const [found, setFound] = useState<{ tables: LineageTableSpec[]; edges: LineageEdgeSpec[]; truncated: boolean } | undefined>();
  const [error, setError] = useState<string | undefined>();
  // The column asked for starts chosen; a person's own choice then stands until another column is asked for.
  const [chosen, setChosen] = useState<LineageColumnRef | undefined>(column ? { table, column } : undefined);
  useEffect(() => setChosen(column ? { table, column } : undefined), [table, column]);
  useEffect(() => {
    let alive = true;
    setFound(undefined);
    setError(undefined);
    backend.getColumnLineage({ sourceId, table, column: column ?? "", direction: WAY[direction], depth: depth ?? 0 }).then(
      (response) => alive && setFound({ ...lineageSpec(response.lineage ?? ({ tables: [], edges: [] } as unknown as ColumnLineageMessage)), truncated: response.lineage?.truncated ?? false }),
      (e) => alive && setError(messageOf(e)),
    );
    return () => {
      alive = false;
    };
  }, [backend, sourceId, table, column, direction, depth]);

  if (error)
    return (
      <p className="sf-search-error" role="alert" data-error={error}>
        The lineage could not be read.
      </p>
    );
  if (!found) return <p className="sf-object-muted">Reading the lineage…</p>;
  if (found.edges.length === 0) return <p className="sf-object-muted">{`No lineage is recorded for ${column ? `${table}.${column}` : table}.`}</p>;
  return (
    <ColumnLineage
      {...rest}
      tables={found.tables}
      edges={found.edges}
      truncated={found.truncated}
      selected={selected ?? chosen}
      onSelect={(at) => {
        setChosen(at);
        rest.onSelect?.(at);
      }}
    />
  );
}

import { create } from "@bufbuild/protobuf";
import { Chart, DataGrid, FileBrowser, type FilePlace, ObjectBrowser, SegmentedControl, type TreeRow, TreeTable } from "@surfaces-ui/components";
import { type DataSource, memoryDataSource } from "@surfaces-ui/data";
import { DescribeTableResponseSchema, ListCatalogsResponseSchema, ListSchemasResponseSchema, ListTablesRequestSchema, ListTablesResponseSchema, TableKind } from "@surfaces-ui/proto";
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ActiveSource } from "../source.js";

const whole = new Intl.NumberFormat("en");
const compact = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 });
const ms = (value: number | undefined) => (value === undefined ? "…" : `${whole.format(Math.round(value))} ms`);
const nextFrame = () => new Promise<number>((resolve) => requestAnimationFrame(resolve));

/** The size each list opens at and the browser tests hold their budgets at: a table a person has seen work well. */
const BENCHMARK = 50_000;

/** How many steps a scroll test takes from the top of a list to its end. */
const SCROLL_STEPS = 60;

interface ScrollRun {
  worst: number;
  average: number;
  mostRows: number;
}

interface BenchProps {
  /** Names the panel for tests and links: `data-bench`. */
  id: string;
  title: string;
  /** What is measured here and how the component keeps its cost down. */
  about: ReactNode;
  sizes: readonly number[];
  /** The size the panel opens at. Defaults to the first. */
  start?: number;
  /** What a size counts: "rows", "files", "tables", "points". */
  unit: string;
  /** What the data holds at a size, when that is not the size itself (a tree's parents). */
  total?(size: number): number;
  /** The rows the component has put in the page. */
  rowSelector?: string;
  /** In the page once the component has drawn real content, not a placeholder. */
  readySelector: string;
  /** The box that scrolls. Without one there is no scroll test (a canvas). */
  scrollSelector?: string;
  children(size: number): ReactNode;
}

/**
 * One component at a size a person picks, with what it costs beside it: how much the data holds, how many rows and
 * elements are in the page, how long the first draw took, and how frames held up over a scroll from top to end.
 */
function Bench(props: BenchProps) {
  const { sizes, rowSelector, readySelector, scrollSelector } = props;
  const [size, setSize] = useState(props.start ?? sizes[0]!);
  const stage = useRef<HTMLDivElement>(null);
  // When this size was asked for: the page opening, or the size being chosen.
  const started = useRef(performance.now());
  const [counts, setCounts] = useState({ rows: 0, elements: 0 });
  const [firstDraw, setFirstDraw] = useState<number>();
  const [run, setRun] = useState<ScrollRun>();
  const [running, setRunning] = useState(false);

  const choose = (next: number) => {
    started.current = performance.now();
    setFirstDraw(undefined);
    setRun(undefined);
    setSize(next);
  };

  useEffect(() => {
    const root = stage.current;
    if (!root) return;
    let live = true;
    let drawn = false;
    let queued = false;
    const read = () => {
      queued = false;
      if (!live) return;
      setCounts({ rows: rowSelector ? root.querySelectorAll(rowSelector).length : 0, elements: root.getElementsByTagName("*").length });
    };
    const look = () => {
      if (!drawn && root.querySelector(readySelector)) {
        drawn = true;
        // The frame after the content is in the page is the one a person sees it in.
        requestAnimationFrame(() => live && setFirstDraw(performance.now() - started.current));
      }
      if (!queued) {
        queued = true;
        requestAnimationFrame(read);
      }
    };
    const observer = new MutationObserver(look);
    observer.observe(root, { childList: true, subtree: true });
    look();
    return () => {
      live = false;
      observer.disconnect();
    };
  }, [size, rowSelector, readySelector]);

  const scrollTest = useCallback(async () => {
    const box = scrollSelector ? stage.current?.querySelector<HTMLElement>(scrollSelector) : undefined;
    if (!box) return;
    setRunning(true);
    const frames: number[] = [];
    let mostRows = 0;
    box.scrollTop = 0;
    let last = await nextFrame();
    for (let step = 1; step <= SCROLL_STEPS; step++) {
      // Read again each step: a list that fetches as it goes grows under the scroll.
      box.scrollTop = (step / SCROLL_STEPS) * (box.scrollHeight - box.clientHeight);
      const now = await nextFrame();
      frames.push(now - last);
      last = now;
      if (rowSelector) mostRows = Math.max(mostRows, stage.current?.querySelectorAll(rowSelector).length ?? 0);
    }
    setRun({ worst: Math.max(...frames), average: frames.reduce((a, b) => a + b, 0) / frames.length, mostRows });
    setRunning(false);
  }, [scrollSelector, rowSelector]);

  const total = props.total?.(size) ?? size;
  return (
    <section className="card perf-bench" aria-label={props.title} data-bench={props.id}>
      <div className="card-head">
        <h2>{props.title}</h2>
        <SegmentedControl label={`${props.title}: ${props.unit}`} options={sizes.map((s) => ({ value: String(s), label: compact.format(s) }))} value={String(size)} onChange={(value) => choose(Number(value))} />
      </div>
      <p className="hint">{props.about}</p>
      <dl className="perf-readouts">
        <div>
          <dt>In the data</dt>
          <dd data-perf="rows-in-data" data-value={total}>
            {whole.format(total)} {props.unit}
          </dd>
        </div>
        {rowSelector && (
          <div>
            <dt>Rows in the page</dt>
            <dd data-perf="rows-in-page" data-value={counts.rows}>
              {whole.format(counts.rows)}
            </dd>
          </div>
        )}
        <div>
          <dt>Elements in the page</dt>
          <dd data-perf="dom-elements" data-value={counts.elements}>
            {whole.format(counts.elements)}
          </dd>
        </div>
        <div>
          <dt>First draw</dt>
          <dd data-perf="first-draw-ms" data-value={firstDraw === undefined ? undefined : Math.round(firstDraw)}>
            {ms(firstDraw)}
          </dd>
        </div>
        {scrollSelector && (
          <>
            <div>
              <dt>Worst frame in a scroll</dt>
              <dd data-perf="worst-frame-ms" data-value={run ? Math.round(run.worst) : undefined}>
                {run ? ms(run.worst) : "Not run"}
              </dd>
            </div>
            <div>
              <dt>Most rows in a scroll</dt>
              <dd data-perf="most-rows" data-value={run?.mostRows}>
                {run ? whole.format(run.mostRows) : "Not run"}
              </dd>
            </div>
          </>
        )}
      </dl>
      {scrollSelector && (
        <div className="perf-actions">
          <button type="button" className="sf-button" onClick={() => void scrollTest()} disabled={running || firstDraw === undefined}>
            Run scroll test
          </button>
          <p className="hint" role="status">
            {running
              ? "Scrolling from the top to the end…"
              : run
                ? `Scrolled ${whole.format(total)} ${props.unit} in ${SCROLL_STEPS} steps: an average frame of ${ms(run.average)}, the worst ${ms(run.worst)}, and never more than ${whole.format(run.mostRows)} rows in the page.`
                : ""}
          </p>
        </div>
      )}
      <div className="perf-stage sf-container" ref={stage} key={size}>
        {props.children(size)}
      </div>
    </section>
  );
}

/** Rows made by the engine, so a million of them are never sent to the page: only the block in view is. */
const gridSql = (rows: number) =>
  `SELECT i + 1 AS id, 'Customer ' || (i % 5000) AS customer, CASE i % 4 WHEN 0 THEN 'North America' WHEN 1 THEN 'Europe' WHEN 2 THEN 'Asia Pacific' ELSE 'Latin America' END AS region, ((i * 7919) % 100000) / 100.0 AS amount, DATE '2024-01-01' + CAST(i % 730 AS INTEGER) AS ordered_on FROM range(${rows}) t(i)`;

/** A wave with some scatter on it, one point a row. The step is a whole number the axis can place, not a 64-bit one it would name. */
const pointsSql = (rows: number) => `SELECT CAST(i AS INTEGER) AS step, round(sin(i / ${Math.max(1, rows / 40)}.0) * 100 + ((i * 7919) % 97) - 48, 2) AS reading FROM range(${rows}) t(i)`;

/** One reading a minute, rising and falling over the months, for the engine to average by month. */
const readingsSql = (rows: number) =>
  `SELECT TIMESTAMP '2000-01-01' + to_minutes(CAST(i AS INTEGER)) AS read_at, round(50 + 40 * sin(i / 250000.0) + ((i * 7919) % 1000) / 50.0, 2) AS reading FROM range(${rows}) t(i)`;

const TREE_DIVISIONS = 10;
const TREE_LEAVES = 50;
const treeGroups = (leaves: number) => Math.ceil(leaves / TREE_LEAVES);
const treeTotal = (leaves: number) => leaves + treeGroups(leaves) + TREE_DIVISIONS;

/** Ten divisions, groups of fifty beneath them, every row open. */
function treeRows(leaves: number): { rows: TreeRow[]; open: string[] } {
  const open: string[] = [];
  const groups = treeGroups(leaves);
  const rows: TreeRow[] = [];
  let leaf = 0;
  for (let d = 0; d < TREE_DIVISIONS; d++) {
    const children: TreeRow[] = [];
    for (let g = d; g < groups; g += TREE_DIVISIONS) {
      const items: TreeRow[] = [];
      for (let n = 0; n < TREE_LEAVES && leaf < leaves; n++, leaf++) {
        items.push({ id: `item-${leaf}`, cells: { name: `Item ${String(leaf + 1).padStart(6, "0")}`, owner: `Team ${(leaf % 12) + 1}`, cost: whole.format((leaf * 7919) % 10000) } });
      }
      open.push(`group-${g}`);
      children.push({ id: `group-${g}`, cells: { name: `Group ${g + 1}`, owner: "", cost: "" }, children: items });
    }
    open.push(`division-${d}`);
    rows.push({ id: `division-${d}`, cells: { name: `Division ${d + 1}`, owner: "", cost: "" }, children });
  }
  return { rows, open };
}

const TREE_COLUMNS = [
  { id: "name", label: "Name" },
  { id: "owner", label: "Owner" },
  { id: "cost", label: "Cost", align: "end" as const },
];

function TreeBench({ leaves }: { leaves: number }) {
  const tree = useMemo(() => treeRows(leaves), [leaves]);
  return <TreeTable label="Generated items" columns={TREE_COLUMNS} rows={tree.rows} defaultExpanded={tree.open} height={420} />;
}

/** A folder of generated files, listed whole so that what is measured is the drawing. */
function filesPlace(count: number): FilePlace {
  return {
    id: "generated",
    label: `Generated folder (${whole.format(count)} files)`,
    origin: "source",
    list: async (path) => ({
      items: path
        ? []
        : Array.from({ length: count }, (_, i) => {
            const name = `part-${String(i + 1).padStart(6, "0")}.parquet`;
            return { name, path: name, kind: "file" as const, size: 1024 * (1 + ((i * 7919) % 4096)), format: "parquet" as const };
          }),
    }),
  };
}

function FilesBench({ count }: { count: number }) {
  const places = useMemo(() => [filesPlace(count)], [count]);
  return <FileBrowser places={places} height={420} label="Generated files" />;
}

/** A source with `count` tables in one schema: names only, made as they are asked for. */
function tablesSource(count: number): DataSource {
  const name = (i: number) => `table_${String(i + 1).padStart(6, "0")}`;
  const ref = (table: string) => ({ catalog: "generated", schema: "main", table });
  return {
    ...memoryDataSource({ sourceId: "generated", tables: {} }),
    listCatalogs: async () => create(ListCatalogsResponseSchema, { catalogs: [{ name: "generated" }] }),
    listSchemas: async () => create(ListSchemasResponseSchema, { schemas: [{ catalog: "generated", name: "main" }] }),
    listTables: async (init) => {
      const request = create(ListTablesRequestSchema, init);
      const search = request.search.toLowerCase();
      const offset = Number(request.pageToken || 0);
      const end = Math.min(count, request.pageSize > 0 ? offset + request.pageSize : count);
      const tables = [];
      for (let i = offset; i < end; i++) if (!search || name(i).includes(search)) tables.push({ ref: ref(name(i)), kind: TableKind.TABLE });
      return create(ListTablesResponseSchema, { tables, nextPageToken: end < count ? String(end) : "" });
    },
    describeTable: async (init) =>
      create(DescribeTableResponseSchema, {
        table: {
          summary: { ref: ref(init.ref?.table ?? ""), kind: TableKind.TABLE },
          columns: ["id", "name", "amount", "updated_at"].map((column, i) => ({ name: column, nativeType: i === 0 ? "BIGINT" : "VARCHAR", arrowType: i === 0 ? "Int64" : "Utf8" })),
        },
      }),
  };
}

function TablesBench({ count }: { count: number }) {
  const dataSource = useMemo(() => tablesSource(count), [count]);
  // One page holds every table, so the scroll test reaches the last of them.
  return <ObjectBrowser sourceId="generated" dataSource={dataSource} pageSize={count} height={420} />;
}

/**
 * The components that have to hold up at size, each over data made for the purpose, with what it costs the page shown
 * beside it. The grid and the charts ask DuckDB for their rows; the trees are given theirs by the page.
 */
export function PerformancePage({ source }: { source: ActiveSource }) {
  // `range()` is DuckDB's: the sample orders are on it whether the dev server or the page runs the engine.
  const sourceId = source.sampleId;
  const needsEngine = (
    <p className="hint" role="note">
      This panel asks DuckDB to make its rows, and the page is on rows held in memory. Start the dev server with <code>pnpm serve</code>, or use a browser that can run DuckDB.
    </p>
  );
  const engine = source.kind !== "memory";
  return (
    <div className="perf">
      <p className="lede">
        A list costs the page what is on screen, never what is in the data. Pick a size and the rows in the page should stay where they were; run a scroll test and the frames should too.
      </p>
      <Bench
        id="grid"
        title="Data grid"
        unit="rows"
        sizes={[1_000, 50_000, 1_000_000]}
        start={BENCHMARK}
        about="DataGrid draws the rows and columns in view and asks the engine for one block at a time, so sorting, filtering and paging stay in SQL."
        rowSelector=".sf-grid-row"
        readySelector=".sf-grid-row .sf-grid-cell:not(:has(.sf-grid-skeleton))"
        scrollSelector=".sf-grid-scroll"
      >
        {(rows) => (engine ? <DataGrid sourceId={sourceId} sql={gridSql(rows)} height={420} label="Generated orders" /> : needsEngine)}
      </Bench>
      <Bench
        id="tree"
        title="Tree table"
        unit="rows"
        sizes={[1_000, 50_000, 100_000]}
        start={BENCHMARK}
        total={treeTotal}
        about="TreeTable is given every row, all of them open, and draws only those in view under headings that stay put."
        rowSelector="tr[aria-level]"
        readySelector="tr[aria-level]"
        scrollSelector=".sf-tree-table-scroll"
      >
        {(leaves) => <TreeBench leaves={leaves} />}
      </Bench>
      <Bench
        id="tables"
        title="Object browser"
        unit="tables"
        sizes={[1_000, 10_000, 50_000]}
        start={BENCHMARK}
        about="ObjectBrowser over a source with this many tables in one schema. A real backend would hand them over a page at a time; here one page holds them all, so the drawing is what is measured."
        rowSelector='[role="treeitem"]'
        readySelector='[role="treeitem"]'
        scrollSelector=".sf-schema-list"
      >
        {(count) => <TablesBench count={count} />}
      </Bench>
      <Bench
        id="files"
        title="File browser"
        unit="files"
        sizes={[1_000, 50_000, 100_000]}
        start={BENCHMARK}
        about="FileBrowser over one folder holding this many files, listed whole so that the drawing is what is measured."
        rowSelector='[role="treeitem"]'
        readySelector='[role="treeitem"]'
        scrollSelector=".sf-schema-list"
      >
        {(count) => <FilesBench count={count} />}
      </Bench>
      <Bench
        id="chart-points"
        title="Chart, every point drawn"
        unit="points"
        sizes={[1_000, 10_000, 100_000]}
        about="A line with a point for every step, on a canvas: the engine hands back one row a step, in order. Past 2,000 points the chart draws in large mode and thins the line to what the pixels can show."
        readySelector=".sf-chart-canvas canvas"
      >
        {(points) => (engine ? <Chart sourceId={sourceId} sql={pointsSql(points)} type="line" x="step" y={[{ column: "reading", aggregate: "max" }]} limit={points + 1} height={320} label={`A line of ${whole.format(points)} readings`} /> : needsEngine)}
      </Bench>
      <Bench
        id="chart-summary"
        title="Chart, summarised by the engine"
        unit="rows"
        sizes={[100_000, 1_000_000, 10_000_000]}
        about="One reading a minute, added up by month in the engine: the chart receives a point a month however many rows there are."
        readySelector=".sf-chart-canvas canvas"
      >
        {(rows) =>
          engine ? (
            <Chart sourceId={sourceId} sql={readingsSql(rows)} type="line" x="read_at" xGrain="month" y={[{ column: "reading", aggregate: "avg" }]} height={320} label={`Average reading by month over ${whole.format(rows)} rows`} />
          ) : (
            needsEngine
          )
        }
      </Bench>
    </div>
  );
}

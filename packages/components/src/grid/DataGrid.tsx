import type { DataSource, QueryErrorInfo } from "@surfaces-ui/data";
import { type Notice, SortDirection } from "@surfaces-ui/proto";
import { DENSITY_SCALE } from "@surfaces-ui/tokens";
import { DataType, type Field } from "apache-arrow";
import { type CSSProperties, type DragEvent, type KeyboardEvent, type MouseEvent, type PointerEvent, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { useDataSource } from "../data/DataSourceProvider.js";
import { DataNotes, dataNotes } from "../data/DataNotes.js";
import type { DataMessages } from "../data/messages.js";
import { QueryFailure } from "../data/QueryFailure.js";
import { columnWords } from "../data/words.js";
import { type ColumnFormat, displayCell, formatCellAs, isNumeric } from "../data/format.js";
import { dateFormat, label as text, numberFormat } from "../locale/locale.js";
import { type FilterInit, type StoredInfo, type TimeTravelInit, type ValueInit, useRowWindow } from "../data/useRowWindow.js";
import { type MenuItem, copyText, useContextMenu } from "../menu/ContextMenu.js";
import { useOptionalTheme } from "../theme/ThemeProvider.js";
import { Button } from "../controls/Button.js";
import { Dialog } from "../controls/Dialog.js";
import { CodeBlock } from "../text/Markdown.js";
import { type GridBar, type GridRule, barShare, cellRule } from "./rules.js";

export interface GridSort {
  column: string;
  desc: boolean;
}

/** How a grid's columns are laid out. Every part is optional, so `{}` is the default layout. */
export interface GridColumns {
  /** Column names in display order. Columns not named follow in the query's order. */
  order?: string[];
  /** Columns not shown. They are still fetched, so showing one again is instant. */
  hidden?: string[];
  /** Widths in px, by column name. */
  widths?: Record<string, number>;
  /** Headers to show in place of column names, by column name ("Starts" for `starts_at`). Sorting, filters and the layout keep the names. */
  labels?: Record<string, string>;
  /** Columns kept in view at the start edge while the rest scroll sideways: a name or an id beside whatever is being read. */
  pinned?: string[];
}

/** The names to show, in order, for the columns a query returned. */
export function arrangeColumns(names: string[], layout: GridColumns = {}): string[] {
  const hidden = new Set(layout.hidden ?? []);
  const first = (layout.order ?? []).filter((name, i, all) => names.includes(name) && all.indexOf(name) === i);
  const arranged = [...first, ...names.filter((name) => !first.includes(name))].filter((name) => !hidden.has(name));
  // Pinned columns come first, in the order they would have had among themselves.
  const pinned = new Set(layout.pinned ?? []);
  return pinned.size === 0 ? arranged : [...arranged.filter((name) => pinned.has(name)), ...arranged.filter((name) => !pinned.has(name))];
}

/** A layout with `name` moved to sit before `before` (or to the end), among the shown columns. */
export function moveColumn(names: string[], layout: GridColumns, name: string, before: string | undefined): GridColumns {
  const shown = arrangeColumns(names, layout).filter((n) => n !== name);
  const at = before === undefined ? shown.length : shown.indexOf(before);
  shown.splice(at < 0 ? shown.length : at, 0, name);
  return { ...layout, order: shown };
}

const COLUMN_MIME = "application/x-surfaces-grid-column";
const RESIZE_STEP = 16;

/** What the grid knows about its query, for surrounding UI such as "show SQL". */
export interface DataGridInfo {
  total: number | undefined;
  executedSql: string;
  notices: Notice[];
  fields: Field[];
  error: string | undefined;
  /** Code and position of the error in the SQL, when the backend reports them. */
  errorInfo: QueryErrorInfo | undefined;
  /** Set when the rows come from a result the backend kept; the data is as of `createdAt`. */
  stored: StoredInfo | undefined;
  /** Runs the query again, discarding any kept result. */
  refresh(): void;
  /** True while the first rows are on their way. */
  loading: boolean;
  /** Stops a query that is still running. */
  cancel(): void;
}

export interface DataGridProps extends DataMessages {
  /** Which source to query. */
  sourceId: string;
  /** The base SQL. Sorting, filtering and paging are applied around it by the backend. */
  sql: string;
  filters?: FilterInit[];
  parameters?: ValueInit[];
  timeTravel?: TimeTravelInit;
  /** ISO 8601 time of the run this grid belongs to; see `RowWindowQuery.notBefore`. */
  notBefore?: string;
  /** How to write particular columns, by name: currency, percent, compact numbers, dates. */
  formats?: Record<string, ColumnFormat>;
  /** Conditional formatting: a tone on the cells (or rows) whose value passes a test. The first rule that matches wins. */
  rules?: GridRule[];
  /** Columns drawn with a bar behind each number, as long as the value is large. */
  bars?: GridBar[];
  /**
   * A person can open a cell's whole value (long text, JSON set out) or a row as a list of its fields: a double
   * click, Space on the active cell, or the cell's menu. On by default; `false` leaves it out.
   */
  detail?: boolean;
  /** Controlled sort. Omit to let the grid keep its own. */
  sorts?: GridSort[];
  onSortsChange?(sorts: GridSort[]): void;
  /** Controlled column order, hidden columns and widths. Omit to let the grid keep its own. */
  columns?: GridColumns;
  onColumnsChange?(columns: GridColumns): void;
  /** Adds "Filter to this value" and "Leave this value out" to a cell's menu. */
  onCellFilter?(column: string, value: unknown, exclude: boolean): void;
  /** Adds SQL items to the column menu, called with the generated statement. */
  onUseSql?(sql: string): void;
  /**
   * "scroll" (default) scrolls through every row, loading blocks as needed.
   * "pages" shows one page at a time with Previous and Next.
   */
  mode?: "scroll" | "pages";
  /** Rows per page in "pages" mode. Defaults to 50. */
  pageSize?: number;
  /** Height of the grid. A number is px. Defaults to 420. */
  height?: number | string;
  /**
   * The line under the rows: the row count, the time the query took, "as of" with Run again for a kept result,
   * and Show hidden columns. `false` leaves it out, for a small look at a few rows inside something else; the
   * row count is still announced. In "pages" mode the footer stays, since it holds Previous and Next.
   */
  footer?: boolean;
  /**
   * Shows each heading as the column's own name (`customer_name`) where it would be read as words ("Customer name").
   * For a tool whose reader writes SQL and needs the name to type; a page for readers leaves it out. A heading given in
   * `columns.labels` is shown as given either way.
   */
  rawNames?: boolean;
  /**
   * `false` leaves the footer to what a reader needs: the count, hidden columns and the pager. The query's time and
   * "Run again" are for a person working on the query; a kept result still says when it was read. Default true.
   */
  queryInfo?: boolean;
  /**
   * Draws the table with rules alone: no outer edge, no filled header or footer, no striped rows, and no query
   * time under it. For a page that sets its own tables out; leave it out in a dashboard.
   */
  plain?: boolean;
  /** Row height in px. Defaults to the theme's density. */
  rowHeight?: number;
  /** Called when the row count, executed SQL, notices, columns or error change. */
  onInfo?(info: DataGridInfo): void;
  /** Called with the row's values when a row is clicked. */
  onRowClick?(row: Record<string, unknown>, index: number): void;
  /** Uses this DataSource instead of the one from DataSourceProvider. */
  dataSource?: DataSource;
  /** Accessible name for the grid. */
  label?: string;
  className?: string;
}

type GridDetail =
  | { kind: "value"; title: string; type: string; isNull: boolean; text: string; json: string | undefined }
  | { kind: "row"; title: string; fields: { name: string; text: string; isNull: boolean }[]; json: string };

/** The text set out as JSON when it is a JSON object or list; undefined for anything else. */
export function prettyJson(value: string): string | undefined {
  const trimmed = value.trim();
  if (!/^[[{]/.test(trimmed)) return undefined;
  try {
    return JSON.stringify(JSON.parse(trimmed), null, 2);
  } catch {
    return undefined;
  }
}

/** Browsers stop laying out elements taller than a few tens of millions of px. */
const MAX_BODY_HEIGHT = 10_000_000;
/**
 * A table whose `height` would cut off no more than this many of its rows is drawn whole: a table that looks finished
 * but hides its last row or two under the edge is read as having fewer rows than it has.
 */
const SPARE_ROWS = 3;
const OVERSCAN_ROWS = 6;
const OVERSCAN_PX = 240;
const MIN_COLUMN = 60;
const MAX_COLUMN = 1200;
const count = { format: (n: number | bigint) => numberFormat().format(n) };

/** A column is as wide as its kind of value needs, and wide enough for the heading it is shown under (a label can be far longer than the column's name). */
function defaultWidth(field: Field, heading: string = field.name): number {
  const type = field.type;
  const base = DataType.isBool(type)
    ? 90
    : DataType.isTimestamp(type)
      ? 190
      : DataType.isDate(type)
        ? 120
        : isNumeric(type)
          ? 120
          : 180;
  return Math.max(base, headingWidth(heading));
}

/** What a heading needs: its words, the sort mark and the handle beside them. */
function headingWidth(heading: string): number {
  return Math.min(320, heading.length * 9 + 48);
}

/** How many of the first rows a column's width is read from. */
const FIT_ROWS = 50;
/** The widest a column makes itself for its values; a longer value is cut short and read whole in the viewer. */
const FIT_MAX = 320;
/** A cell's padding on both sides, and the room a rule's mark takes before the value. */
const FIT_PADDING = 28;
const FIT_MARK = 18;
/** The room a heading's sort mark and resize handle take. */
const FIT_HEAD_MARKS = 28;

/** Measures text in the grid's own font. A browser measures it; without a canvas (a test, a server) a letter counts as 8px. */
function textMeasure(element: Element | null): (value: string) => number {
  const rough = (value: string) => value.length * 8;
  if (!element || typeof OffscreenCanvas === "undefined" || typeof getComputedStyle === "undefined") return rough;
  const context = new OffscreenCanvas(1, 1).getContext("2d");
  if (!context) return rough;
  const style = getComputedStyle(element);
  context.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
  return (value) => context.measureText(value).width;
}

/**
 * A table that scales with the data, not the browser: rows are fetched in
 * blocks as they scroll into view, only visible rows and columns are in the
 * DOM, and sorting sends a new query instead of sorting loaded rows.
 */
export function DataGrid(props: DataGridProps) {
  const { sourceId, sql, filters, parameters, timeTravel, mode = "scroll", pageSize = 50, height = 420, label } = props;
  const dataSource = useDataSource(props.dataSource);
  const theme = useOptionalTheme();
  const rowHeight = props.rowHeight ?? DENSITY_SCALE[theme?.theme.density ?? "comfortable"].rowHeight;

  const [ownSorts, setOwnSorts] = useState<GridSort[]>([]);
  const sorts = props.sorts ?? ownSorts;
  const setSorts = (next: GridSort[]) => {
    if (props.sorts === undefined) setOwnSorts(next);
    props.onSortsChange?.(next);
  };

  const window = useRowWindow(
    dataSource,
    {
      sourceId,
      sql,
      filters,
      parameters,
      timeTravel,
      notBefore: props.notBefore,
      sorts: sorts.map((s) => ({ column: s.column, direction: s.desc ? SortDirection.DESC : SortDirection.ASC })),
    },
    { blockSize: mode === "pages" ? pageSize : 200 },
  );
  const { fields, total } = window;

  const onInfo = useRef(props.onInfo);
  onInfo.current = props.onInfo;
  useEffect(() => {
    onInfo.current?.({
      total: window.total,
      executedSql: window.executedSql,
      notices: window.notices,
      fields: window.fields,
      error: window.status === "error" ? window.error : undefined,
      errorInfo: window.status === "error" ? window.errorInfo : undefined,
      stored: window.stored,
      refresh: window.refresh,
      loading: window.status === "loading",
      cancel: window.cancel,
    });
  }, [window.total, window.executedSql, window.notices, window.fields, window.status, window.error, window.errorInfo, window.stored, window.refresh, window.cancel]);

  // Reset position when the query changes.
  const [page, setPage] = useState(0);
  const scroller = useRef<HTMLDivElement>(null);
  const queryKey = `${sourceId}\n${sql}\n${JSON.stringify(sorts)}`;
  useEffect(() => {
    setPage(0);
    if (scroller.current) scroller.current.scrollTop = 0;
  }, [queryKey]);

  // Column layout: order, hidden columns and widths, the grid's own unless the host controls it.
  const [ownColumns, setOwnColumns] = useState<GridColumns>({});
  const layout = props.columns ?? ownColumns;
  const layoutRef = useRef(layout);
  layoutRef.current = layout;
  const setColumns = (next: GridColumns) => {
    layoutRef.current = next;
    if (props.columns === undefined) setOwnColumns(next);
    props.onColumnsChange?.(next);
  };
  const names = fields.map((f) => f.name);
  const shown = arrangeColumns(names, layout).map((name) => ({ field: fields[names.indexOf(name)]!, source: names.indexOf(name) }));
  const sizes = layout.widths ?? {};
  // A heading reads as words (`columnWords`); the column's own name is still what is sorted, filtered and exported.
  const headerOf = (name: string) => layout.labels?.[name] || (props.rawNames ? name : columnWords(name));
  const setSize = (name: string, width: number | undefined) => {
    const { [name]: _, ...rest } = layoutRef.current.widths ?? {};
    setColumns({ ...layoutRef.current, widths: width === undefined ? rest : { ...rest, [name]: Math.max(MIN_COLUMN, Math.min(MAX_COLUMN, Math.round(width))) } });
  };
  const [resizing, setResizing] = useState<string | undefined>();
  const [dropBefore, setDropBefore] = useState<string | null | undefined>();
  const [note, setNote] = useState("");
  const menu = useContextMenu();
  const gridId = useId();
  // A column with no width of its own is as wide as the values in the first rows need, so a short code does not take
  // the room a long name is cut short for. Read once for a query, so a column never changes width as rows scroll by.
  const fitKey = `${sourceId}\n${sql}\n${names.join("\u0001")}`;
  const [fit, setFit] = useState<{ key: string; widths: Record<string, number> }>({ key: "", widths: {} });
  const fitted = fit.key === fitKey ? fit.widths : {};
  const firstLoaded = fields.length > 0 && total !== undefined && total > 0 && window.isLoaded(0);
  useLayoutEffect(() => {
    if (!firstLoaded || fit.key === fitKey) return;
    const measure = textMeasure(scroller.current);
    // A heading is measured in its own font, with room for the sort mark and the handle beside it.
    const head = scroller.current?.querySelector(".sf-grid-head") ?? null;
    const measureHead = head ? textMeasure(head) : undefined;
    const next: Record<string, number> = {};
    const rowsRead = Math.min(FIT_ROWS, total ?? 0);
    fields.forEach((field, column) => {
      let widest = 0;
      for (let row = 0; row < rowsRead && window.isLoaded(row); row++) {
        const cell = displayCell(window.getCell(row, column), field.type, props.formats?.[field.name]);
        widest = Math.max(widest, measure(cell.text));
      }
      const mark = props.rules?.some((rule) => rule.column === field.name) ? FIT_MARK : 0;
      const heading = measureHead ? measureHead(headerOf(field.name)) + FIT_PADDING + FIT_HEAD_MARKS : 0;
      next[field.name] = Math.ceil(Math.min(FIT_MAX, Math.max(widest + FIT_PADDING + mark, heading)));
    });
    setFit({ key: fitKey, widths: next });
  });
  const widths = shown.map(({ field }) => {
    if (sizes[field.name] !== undefined) return sizes[field.name]!;
    const heading = headerOf(field.name);
    const own = fitted[field.name];
    return own === undefined ? defaultWidth(field, heading) : Math.max(own, MIN_COLUMN);
  });
  const offsets: number[] = [];
  let totalWidth = 0;
  for (const width of widths) {
    offsets.push(totalWidth);
    totalWidth += width;
  }
  const startResize = (name: string, startWidth: number) => (event: PointerEvent<HTMLSpanElement>) => {
    event.preventDefault();
    const handle = event.currentTarget;
    const startX = event.clientX;
    handle.setPointerCapture?.(event.pointerId);
    setResizing(name);
    const move = (e: globalThis.PointerEvent) => setSize(name, startWidth + e.clientX - startX);
    const stop = () => {
      handle.removeEventListener("pointermove", move);
      handle.removeEventListener("pointerup", stop);
      handle.removeEventListener("pointercancel", stop);
      setResizing(undefined);
    };
    handle.addEventListener("pointermove", move);
    handle.addEventListener("pointerup", stop);
    handle.addEventListener("pointercancel", stop);
  };

  // Viewport. jsdom and hidden containers report 0, so fall back to the props.
  const [viewport, setViewport] = useState({ width: 0, height: 0 });
  const [scroll, setScroll] = useState({ top: 0, left: 0 });
  useLayoutEffect(() => {
    const element = scroller.current;
    if (!element) return;
    const measure = () => setViewport({ width: element.clientWidth, height: element.clientHeight });
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  const viewHeight = Math.max(0, (viewport.height || (typeof height === "number" ? height - 40 : 380)) - rowHeight);
  const viewWidth = viewport.width || 960;

  // Pinned columns lead the shown ones. They stay put while the rest scroll, unless they would leave too little
  // room for the rest (a phone): then the last of them scroll like any other.
  const pinnedNames = new Set(layout.pinned ?? []);
  let pinnedCount = 0;
  while (pinnedCount < shown.length && pinnedNames.has(shown[pinnedCount]!.field.name)) pinnedCount++;
  while (pinnedCount > 0 && offsets[pinnedCount - 1]! + widths[pinnedCount - 1]! > viewWidth * 0.6) pinnedCount--;
  const pinnedWidth = pinnedCount > 0 ? offsets[pinnedCount - 1]! + widths[pinnedCount - 1]! : 0;

  // Rows in play: everything in scroll mode, one page in pages mode.
  const pages = total === undefined ? 1 : Math.max(1, Math.ceil(total / pageSize));
  const rowBase = mode === "pages" ? page * pageSize : 0;
  const rowCount = total === undefined ? 0 : mode === "pages" ? Math.max(0, Math.min(pageSize, total - rowBase)) : total;

  // Past the browser's height limit the scrollbar becomes proportional: its
  // position maps onto the row range instead of onto pixels.
  const fullHeight = rowCount * rowHeight;
  const bodyHeight = Math.min(fullHeight, MAX_BODY_HEIGHT);
  const scaled = fullHeight > MAX_BODY_HEIGHT;
  // What the table is taller than `height` so that its last rows are not cut off (see `SPARE_ROWS`), measured from
  // what the scroll area holds beyond what it shows; it starts again for another result, row height or `height`.
  const spareKey = `${rowCount}|${rowHeight}|${height}`;
  const [spare, setSpare] = useState({ key: spareKey, px: 0 });
  const spared = spare.key === spareKey ? spare.px : 0;
  const mayGrow = typeof height === "number" && window.status === "ready" && rowCount > 0 && !scaled;
  useLayoutEffect(() => {
    const element = scroller.current;
    if (!mayGrow || !element) return;
    const hidden = Math.ceil(element.scrollHeight - element.clientHeight);
    if (hidden > 1 && spared + hidden <= SPARE_ROWS * rowHeight) setSpare({ key: spareKey, px: spared + hidden });
  });
  const visibleRows = Math.ceil(viewHeight / rowHeight) + 1;
  let firstRow: number;
  let rowTop: (index: number) => number;
  if (scaled) {
    const range = Math.max(1, bodyHeight - viewHeight);
    const lead = Math.round((Math.min(scroll.top, range) / range) * Math.max(0, rowCount - visibleRows + 1));
    firstRow = lead;
    rowTop = (index) => scroll.top + (index - lead) * rowHeight;
  } else {
    firstRow = Math.max(0, Math.floor(scroll.top / rowHeight) - OVERSCAN_ROWS);
    rowTop = (index) => index * rowHeight;
  }
  const lastRow = Math.min(rowCount, firstRow + visibleRows + (scaled ? 0 : OVERSCAN_ROWS * 2));

  const { ensure } = window;
  useEffect(() => {
    if (rowCount > 0) ensure(rowBase + firstRow, rowBase + lastRow);
  }, [ensure, rowBase, firstRow, lastRow, rowCount]);

  // Columns in view.
  let firstColumn = pinnedCount;
  while (firstColumn < widths.length - 1 && offsets[firstColumn]! + widths[firstColumn]! < scroll.left + pinnedWidth - OVERSCAN_PX) firstColumn++;
  let lastColumn = firstColumn;
  while (lastColumn < widths.length && offsets[lastColumn]! < scroll.left + viewWidth + OVERSCAN_PX) lastColumn++;
  const visibleColumns = [
    ...shown.slice(firstColumn, lastColumn).map(({ field, source }, i) => ({ field, source, index: firstColumn + i })),
    // Last in the row, so they are drawn over the columns that scroll beneath them.
    ...shown.slice(0, pinnedCount).map(({ field, source }, index) => ({ field, source, index })),
  ];

  // The active cell, for the keyboard. `row` counts within the rows in play (a page, or everything).
  const [active, setActive] = useState<{ row: number; column: number } | undefined>();
  const activeCell = active && active.row < rowCount && active.column < shown.length ? active : undefined;
  const reveal = (row: number, column: number) => {
    const element = scroller.current;
    if (!element) return;
    if (!scaled) {
      const top = row * rowHeight;
      if (top < element.scrollTop) element.scrollTop = top;
      else if (top + rowHeight > element.scrollTop + viewHeight) element.scrollTop = top + rowHeight - viewHeight;
    }
    const left = offsets[column] ?? 0;
    const width = widths[column] ?? 0;
    if (column < pinnedCount) return;
    if (left < element.scrollLeft + pinnedWidth) element.scrollLeft = left - pinnedWidth;
    else if (left + width > element.scrollLeft + viewWidth) element.scrollLeft = left + width - viewWidth;
  };
  const goTo = (row: number, column: number) => {
    if (rowCount === 0 || shown.length === 0) return;
    const next = { row: Math.max(0, Math.min(rowCount - 1, row)), column: Math.max(0, Math.min(shown.length - 1, column)) };
    setActive(next);
    reveal(next.row, next.column);
  };
  const say = (message: string) => setNote(message);
  const copy = (value: string, what: string) => void copyText(value).then((ok) => say(ok ? text("grid.copied", { what }) : text("grid.copyFailed")));
  const cellText = (row: number, column: number) => {
    const at = shown[column];
    if (!at || !window.isLoaded(rowBase + row)) return "";
    const value = window.getCell(rowBase + row, at.source);
    return value == null ? "" : formatCellAs(value, at.field.type, undefined).text;
  };
  const onGridKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    // Keys pressed in the header (sort buttons) are theirs.
    if (event.target !== event.currentTarget) return;
    const at = activeCell ?? { row: 0, column: 0 };
    const page = Math.max(1, Math.floor(viewHeight / rowHeight) - 1);
    const mod = event.ctrlKey || event.metaKey;
    const done = (row: number, column: number) => {
      event.preventDefault();
      goTo(row, column);
    };
    if (event.key === "ArrowDown") return done(activeCell ? at.row + 1 : 0, at.column);
    if (event.key === "ArrowUp") return done(at.row - 1, at.column);
    if (event.key === "ArrowRight") return done(at.row, activeCell ? at.column + 1 : 0);
    if (event.key === "ArrowLeft") return done(at.row, at.column - 1);
    if (event.key === "PageDown") return done(at.row + page, at.column);
    if (event.key === "PageUp") return done(at.row - page, at.column);
    if (event.key === "Home") return done(mod ? 0 : at.row, 0);
    if (event.key === "End") return done(mod ? rowCount - 1 : at.row, shown.length - 1);
    if (!activeCell) return;
    if (event.key === " " && props.detail !== false) {
      event.preventDefault();
      return viewValue(at.row, at.column);
    }
    if (mod && event.key.toLowerCase() === "c") {
      event.preventDefault();
      return copy(cellText(at.row, at.column), text("grid.copiedCell"));
    }
    if (event.key === "Enter" && props.onRowClick && window.isLoaded(rowBase + at.row)) {
      event.preventDefault();
      props.onRowClick(rowObject(rowBase + at.row), rowBase + at.row);
    }
  };

  const quoted = (name: string) => (/^[A-Za-z_]\w*$/.test(name) ? name : `"${name.replace(/"/g, '""')}"`);
  const offerSql = (statement: string) => (props.onUseSql ? props.onUseSql(statement) : copy(statement, text("grid.copiedSql")));
  const headerMenu = (name: string, index: number): MenuItem[] => {
    const all = arrangeColumns(names, { ...layout, hidden: [] });
    const hidden = layout.hidden ?? [];
    const pinned = layout.pinned ?? [];
    const isPinned = pinned.includes(name);
    const from = `(${sql.trim().replace(/;\s*$/, "")}) AS t`;
    return [
      { label: text("grid.sortAscending"), onSelect: () => setSorts([{ column: name, desc: false }]) },
      { label: text("grid.sortDescending"), onSelect: () => setSorts([{ column: name, desc: true }]) },
      { label: text("grid.clearSorting"), disabled: sorts.length === 0, onSelect: () => setSorts([]) },
      { separator: true },
      { label: text("grid.moveLeft"), hint: "Alt ←", disabled: index === 0, onSelect: () => setColumns(moveColumn(names, layout, name, shown[index - 1]?.field.name)) },
      { label: text("grid.moveRight"), hint: "Alt →", disabled: index >= shown.length - 1, onSelect: () => setColumns(moveColumn(names, layout, name, shown[index + 2]?.field.name)) },
      { label: text("grid.hideColumn"), disabled: shown.length <= 1, onSelect: () => setColumns({ ...layout, hidden: [...hidden, name] }) },
      {
        label: text(isPinned ? "grid.unpinColumn" : "grid.pinColumn"),
        onSelect: () => {
          setColumns({ ...layout, pinned: isPinned ? pinned.filter((n) => n !== name) : [...pinned, name] });
          say(text(isPinned ? "grid.unpinned" : "grid.pinned", { name: headerOf(name) }));
        },
      },
      { label: hidden.length ? text("grid.showAllColumnsHidden", { count: count.format(hidden.length) }) : text("grid.showAllColumns"), disabled: hidden.length === 0, onSelect: () => setColumns({ ...layout, hidden: [] }) },
      { label: text("grid.resetWidth"), hint: text("grid.resetWidthHint"), disabled: sizes[name] === undefined, onSelect: () => setSize(name, undefined) },
      { label: text("grid.resetLayout"), disabled: all.join() === names.join() && hidden.length === 0 && pinned.length === 0 && Object.keys(sizes).length === 0, onSelect: () => setColumns({}) },
      { separator: true },
      { label: text("grid.copyColumnName"), onSelect: () => copy(name, text("grid.copiedColumnName")) },
      { label: text("grid.sqlCountValues"), onSelect: () => offerSql(`SELECT ${quoted(name)}, COUNT(*) AS row_count\nFROM ${from}\nGROUP BY ${quoted(name)}\nORDER BY row_count DESC`) },
      { label: text("grid.sqlRange"), onSelect: () => offerSql(`SELECT MIN(${quoted(name)}) AS lowest, MAX(${quoted(name)}) AS highest, COUNT(*) - COUNT(${quoted(name)}) AS missing\nFROM ${from}`) },
    ];
  };
  const cellMenu = (row: number, column: number): MenuItem[] => {
    const at = shown[column];
    if (!at || !window.isLoaded(rowBase + row)) return [];
    const value = window.getCell(rowBase + row, at.source);
    const json = () => JSON.stringify(rowObject(rowBase + row), (_, v) => (typeof v === "bigint" ? v.toString() : v), 2);
    return [
      { label: text("grid.copyValue"), hint: "Ctrl/⌘ C", onSelect: () => copy(cellText(row, column), text("grid.copiedCell")) },
      { label: text("grid.copyRowJson"), onSelect: () => copy(json(), text("grid.copiedRow")) },
      ...(props.detail !== false
        ? [
            { label: text("grid.viewValue"), hint: text("grid.viewValueHint"), onSelect: () => viewValue(row, column) },
            { label: text("grid.viewRow"), onSelect: () => viewRow(row) },
          ]
        : []),
      ...(props.onCellFilter
        ? [
            { separator: true },
            { label: text("grid.filterToValue"), onSelect: () => props.onCellFilter?.(at.field.name, value, false) },
            { label: text("grid.leaveValueOut"), onSelect: () => props.onCellFilter?.(at.field.name, value, true) },
          ]
        : []),
    ];
  };
  const onHeaderKeyDown = (name: string, index: number) => (event: KeyboardEvent<HTMLElement>) => {
    const step = event.key === "ArrowLeft" ? -1 : event.key === "ArrowRight" ? 1 : 0;
    if (step === 0) return;
    if (event.altKey) {
      event.preventDefault();
      const target = index + step;
      if (target < 0 || target >= shown.length) return;
      setColumns(moveColumn(names, layout, name, shown[step < 0 ? target : target + 1]?.field.name));
      say(text(step < 0 ? "grid.movedLeft" : "grid.movedRight", { name }));
    } else if (event.shiftKey) {
      event.preventDefault();
      setSize(name, (widths[index] ?? MIN_COLUMN) + step * RESIZE_STEP);
    }
  };
  const onHeaderDrop = (target: string, index: number) => (event: DragEvent<HTMLElement>) => {
    const name = event.dataTransfer.getData(COLUMN_MIME);
    setDropBefore(undefined);
    if (!name || name === target) return;
    event.preventDefault();
    const box = event.currentTarget.getBoundingClientRect();
    const after = event.clientX > box.left + box.width / 2;
    setColumns(moveColumn(names, layout, name, after ? shown[index + 1]?.field.name : target));
    say(text("grid.moved", { name }));
  };

  const toggleSort = (column: string, event: MouseEvent) => {
    const current = sorts.find((s) => s.column === column);
    const next: GridSort | undefined = !current ? { column, desc: false } : current.desc ? undefined : { column, desc: true };
    if (event.shiftKey) {
      const others = sorts.filter((s) => s.column !== column);
      setSorts(next ? [...others, next] : others);
    } else {
      setSorts(next ? [next] : []);
    }
  };

  // A pinned column is moved along with the scroll, so it stays at the edge.
  const cellStyle = (index: number): CSSProperties => ({ left: index < pinnedCount ? offsets[index]! + scroll.left : offsets[index], width: widths[index] });
  const pinMarks = (index: number) => ({ "data-pinned": index < pinnedCount || undefined, "data-pin-edge": (pinnedCount > 0 && index === pinnedCount - 1) || undefined });
  const rowObject = (row: number) => Object.fromEntries(fields.map((f, c) => [f.name, window.getCell(row, c)]));

  // A whole value or a whole row, opened to read: what a cell cuts short.
  const [detail, setDetail] = useState<GridDetail | undefined>();
  const [lastDetail, setLastDetail] = useState<GridDetail | undefined>();
  const openDetail = (next: GridDetail) => {
    setDetail(next);
    setLastDetail(next);
  };
  function viewValue(row: number, column: number) {
    const at = shown[column];
    if (!at || !window.isLoaded(rowBase + row)) return;
    const value = window.getCell(rowBase + row, at.source);
    const plain = value == null ? "" : formatCellAs(value, at.field.type, undefined).text;
    openDetail({ kind: "value", title: headerOf(at.field.name), type: String(at.field.type), isNull: value == null, text: plain, json: prettyJson(plain) });
  }
  function viewRow(row: number) {
    if (!window.isLoaded(rowBase + row)) return;
    openDetail({
      kind: "row",
      title: text("grid.rowTitle", { row: count.format(rowBase + row + 1) }),
      fields: arrangeColumns(names, { ...layout, hidden: [] }).map((name) => {
        const c = names.indexOf(name);
        const cell = displayCell(window.getCell(rowBase + row, c), fields[c]!.type, props.formats?.[name]);
        return { name: headerOf(name), text: cell.text, isNull: cell.isNull };
      }),
      json: JSON.stringify(rowObject(rowBase + row), (_, v) => (typeof v === "bigint" ? v.toString() : v), 2),
    });
  }
  const valueOf = (absolute: number) => (name: string) => {
    const c = names.indexOf(name);
    return c < 0 ? undefined : { value: window.getCell(absolute, c), type: fields[c]!.type };
  };

  const rows = [];
  for (let index = firstRow; index < lastRow; index++) {
    const absolute = rowBase + index;
    const loaded = window.isLoaded(absolute);
    rows.push(
      <div
        key={absolute}
        role="row"
        aria-rowindex={absolute + 2}
        className="sf-grid-row"
        data-odd={absolute % 2 === 1 || undefined}
        data-clickable={props.onRowClick ? true : undefined}
        style={{ top: rowTop(index), height: rowHeight, width: totalWidth }}
        onClick={props.onRowClick && loaded ? () => props.onRowClick?.(rowObject(absolute), absolute) : undefined}
      >
        {visibleColumns.map(({ field, source, index: column }) => {
          if (!loaded) {
            return (
              <div key={field.name} role="gridcell" aria-colindex={column + 1} className="sf-grid-cell" {...pinMarks(column)} style={cellStyle(column)}>
                <span className="sf-grid-skeleton" />
              </div>
            );
          }
          const raw = window.getCell(absolute, source);
          const cell = displayCell(raw, field.type, props.formats?.[field.name]);
          const rule = cellRule(props.rules, field.name, valueOf(absolute));
          // A rule on the row tints every cell; its mark and its words sit on the cell it tests.
          const marked = rule && rule.column === field.name ? (rule.label ?? text(`grid.tone.${rule.tone}`)) : undefined;
          const bar = props.bars?.find((b) => b.column === field.name);
          const share = bar ? barShare(bar, raw, field.type) : undefined;
          const isActive = activeCell?.row === index && activeCell.column === column;
          return (
            <div
              key={field.name}
              role="gridcell"
              aria-colindex={column + 1}
              className="sf-grid-cell"
              data-numeric={cell.numeric || undefined}
              data-null={cell.isNull || undefined}
              data-active={isActive || undefined}
              data-tone={rule?.tone}
              title={marked}
              {...pinMarks(column)}
              onDoubleClick={props.detail !== false ? () => viewValue(index, column) : undefined}
              id={isActive ? `${gridId}-active` : undefined}
              aria-selected={isActive || undefined}
              style={cellStyle(column)}
              onMouseDown={() => setActive({ row: index, column })}
              onContextMenu={(event) => {
                setActive({ row: index, column });
                menu.open(event, text("grid.cellMenu", { name: headerOf(field.name) }), cellMenu(index, column));
              }}
            >
              {share !== undefined && <span className="sf-grid-bar" aria-hidden="true" style={{ inlineSize: `${Math.round(share * 100)}%` }} />}
              {marked !== undefined && <span className="sf-grid-mark" aria-hidden="true" />}
              {share !== undefined ? <span className="sf-grid-value">{cell.text}</span> : cell.text}
              {marked !== undefined && <span className="sf-visually-hidden">, {marked}</span>}
            </div>
          );
        })}
      </div>,
    );
  }

  const status =
    // The failure says so itself, in the table's body, so the footer does not say it twice.
    window.status === "error"
      ? ""
      : total === undefined
        ? text("grid.loading")
        : text(total === 1 ? "grid.rowsOne" : "grid.rows", { count: count.format(total) });

  return (
    <div
      className={["sf-grid", props.className].filter(Boolean).join(" ")}
      data-plain={props.plain ? "" : undefined}
      data-failed={window.status === "error" ? "" : undefined}
      // A failed table is at least its height and grows to fit the failure, so a short table never cuts "Try again" off.
      style={window.status === "error" ? { minHeight: typeof height === "number" ? `${height}px` : height } : { height: typeof height === "number" ? `${height + spared}px` : height }}
    >
      <div
        ref={scroller}
        className="sf-grid-scroll"
        role="grid"
        aria-label={label ?? text("grid.label")}
        aria-rowcount={total === undefined ? -1 : total + 1}
        aria-colcount={shown.length}
        aria-activedescendant={activeCell ? `${gridId}-active` : undefined}
        onKeyDown={onGridKeyDown}
        onContextMenu={(event) => {
          // The Menu key and Shift+F10 on the grid itself open the active cell's menu.
          if (event.target === event.currentTarget && activeCell) menu.open(event, text("grid.activeCellMenu"), cellMenu(activeCell.row, activeCell.column));
        }}
        aria-busy={window.status === "loading"}
        tabIndex={0}
        onScroll={(event) => setScroll({ top: event.currentTarget.scrollTop, left: event.currentTarget.scrollLeft })}
      >
        <div role="row" aria-rowindex={1} className="sf-grid-header" style={{ width: totalWidth, height: rowHeight }}>
          {visibleColumns.map(({ field, index }) => {
            const sort = sorts.find((s) => s.column === field.name);
            const order = sorts.length > 1 && sort ? sorts.indexOf(sort) + 1 : undefined;
            return (
              <div
                key={field.name}
                role="columnheader"
                aria-colindex={index + 1}
                aria-sort={sort ? (sort.desc ? "descending" : "ascending") : "none"}
                className="sf-grid-head"
                data-numeric={isNumeric(field.type) || undefined}
                data-drop={dropBefore === field.name || undefined}
                {...pinMarks(index)}
                style={cellStyle(index)}
                draggable
                onDragStart={(event) => {
                  // Dragging the edge resizes; it must not also pick the column up.
                  if (resizing) return event.preventDefault();
                  event.dataTransfer.setData(COLUMN_MIME, field.name);
                  event.dataTransfer.effectAllowed = "move";
                }}
                onDragOver={(event) => {
                  if (!event.dataTransfer.types.includes(COLUMN_MIME)) return;
                  event.preventDefault();
                  setDropBefore(field.name);
                }}
                onDragLeave={() => setDropBefore(undefined)}
                onDragEnd={() => setDropBefore(undefined)}
                onDrop={onHeaderDrop(field.name, index)}
                onContextMenu={(event) => menu.open(event, text("grid.columnMenu", { name: headerOf(field.name) }), headerMenu(field.name, index))}
              >
                <button
                  type="button"
                  className="sf-grid-sort"
                  title={`${headerOf(field.name) === field.name ? "" : `${field.name} · `}${String(field.type)}`}
                  aria-keyshortcuts="Alt+ArrowLeft Alt+ArrowRight Shift+ArrowLeft Shift+ArrowRight Shift+F10"
                  onClick={(event) => toggleSort(field.name, event)}
                  onKeyDown={onHeaderKeyDown(field.name, index)}
                >
                  <span className="sf-grid-name">{headerOf(field.name)}</span>
                  {sort && (
                    <span className="sf-grid-arrow" aria-hidden="true">
                      {sort.desc ? "↓" : "↑"}
                      {order}
                    </span>
                  )}
                </button>
                <span
                  className="sf-grid-resize"
                  data-resizing={resizing === field.name || undefined}
                  onPointerDown={startResize(field.name, widths[index]!)}
                  onDoubleClick={() => setSize(field.name, undefined)}
                  aria-hidden="true"
                />
              </div>
            );
          })}
        </div>
        <div className="sf-grid-body" style={{ height: bodyHeight, width: totalWidth }}>
          {rows}
        </div>
        {window.status === "error" && (
          <QueryFailure className="sf-grid-failure" error={window.error ?? ""} message={props.errorMessage} onError={props.onError} onRetry={window.refresh} />
        )}
        {window.status === "ready" && total === 0 && <p className="sf-grid-message">{props.emptyMessage ?? text("grid.noRows")}</p>}
      </div>
      {props.footer === false && mode !== "pages" ? (
        <span className="sf-visually-hidden" aria-live="polite">
          {status}
        </span>
      ) : (
        <div className="sf-grid-footer">
          <span aria-live="polite">{status}</span>
          {(layout.hidden?.length ?? 0) > 0 && (
            <button type="button" className="sf-button" onClick={() => setColumns({ ...layout, hidden: [] })}>
              {text(layout.hidden!.length === 1 ? "grid.showHiddenOne" : "grid.showHidden", { count: count.format(layout.hidden!.length) })}
            </button>
          )}
          <span className="sf-grid-note" role="status">
            {note}
          </span>
          {window.elapsedMs !== undefined && window.status === "ready" && !props.plain && props.queryInfo !== false && <span className="sf-grid-elapsed">{text("grid.elapsed", { ms: window.elapsedMs })}</span>}
          {window.stored && window.status === "ready" && (
            <span className="sf-grid-asof">
              {text("grid.asOf", { time: dateFormat({ hour: "numeric", minute: "2-digit", second: "2-digit" }).format(new Date(window.stored.createdAt)) })}
              {props.queryInfo !== false && (
                <button type="button" className="sf-button" onClick={window.refresh}>
                  {text("grid.runAgain")}
                </button>
              )}
            </span>
          )}
          {mode === "pages" && total !== undefined && (
            <span className="sf-grid-pager">
              <button type="button" className="sf-button" disabled={page === 0} onClick={() => setPage(page - 1)}>
                {text("grid.previous")}
              </button>
              <span>{text("grid.page", { page: count.format(page + 1), pages: count.format(pages) })}</span>
              <button type="button" className="sf-button" disabled={page + 1 >= pages} onClick={() => setPage(page + 1)}>
                {text("grid.next")}
              </button>
            </span>
          )}
        </div>
      )}
      <DataNotes notes={dataNotes(window.notices)} />
      {menu.element}
      {props.detail !== false && lastDetail && (
        <Dialog
          open={detail !== undefined}
          title={lastDetail.title}
          description={lastDetail.kind === "value" ? lastDetail.type : undefined}
          size="lg"
          onClose={() => setDetail(undefined)}
          actions={
            <Button onClick={() => copy(lastDetail.kind === "value" ? lastDetail.text : lastDetail.json, text(lastDetail.kind === "value" ? "grid.copiedCell" : "grid.copiedRow"))}>
              {text(lastDetail.kind === "value" ? "grid.copyValue" : "grid.copyRowJson")}
            </Button>
          }
        >
          {lastDetail.kind === "row" ? (
            <dl className="sf-grid-detail-row">
              {lastDetail.fields.map((field) => (
                <div key={field.name}>
                  <dt>{field.name}</dt>
                  <dd data-null={field.isNull || undefined}>{field.text}</dd>
                </div>
              ))}
            </dl>
          ) : lastDetail.isNull ? (
            <p className="sf-grid-detail-text" data-null>
              {text("cell.null")}
            </p>
          ) : lastDetail.json !== undefined ? (
            <CodeBlock code={lastDetail.json} language="json" bare />
          ) : (
            <p className="sf-grid-detail-text">{lastDetail.text}</p>
          )}
        </Dialog>
      )}
    </div>
  );
}

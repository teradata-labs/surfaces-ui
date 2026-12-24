import type { DataSource, QueryErrorInfo } from "@surfaces-ui/data";
import { type Notice, SortDirection } from "@surfaces-ui/proto";
import { DENSITY_SCALE } from "@surfaces-ui/tokens";
import { DataType, type Field } from "apache-arrow";
import { type CSSProperties, type DragEvent, type KeyboardEvent, type MouseEvent, type PointerEvent, type RefObject, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { useDataSource } from "../data/DataSourceProvider.js";
import { DataNotes, dataNotes } from "../data/DataNotes.js";
import { columnWords } from "../data/words.js";
import { type DataMessages, ReportError } from "../data/messages.js";
import { type ColumnFormat, displayCell, formatCellAs, isNumeric, numericValue, sizedFormat } from "../data/format.js";
import { dateFormat, label as text, numberFormat } from "../locale/locale.js";
import { type FilterInit, type StoredInfo, type TimeTravelInit, type ValueInit, useRowWindow } from "../data/useRowWindow.js";
import { type MenuItem, copyText, useContextMenu } from "../menu/ContextMenu.js";
import { useOptionalTheme } from "../theme/ThemeProvider.js";
import { refreshIcon } from "@surfaces-ui/icons";
import { Button } from "../controls/Button.js";
import { OutlineIcon } from "../controls/OutlineIcon.js";
import { Tooltip } from "../controls/Tooltip.js";
import { Dialog } from "../controls/Dialog.js";
import { CodeBlock } from "../text/Markdown.js";
import { type Measured, type ProbeColumn, measureColumns } from "./measure.js";
import { type GridBar, type GridRule, badgeRule, barShare, cellRule, ruleMatches, ruleMeaning, ruleWords } from "./rules.js";
import { SUMMARY_FROM, lowerWords, sortWords, summable, totalWords, useColumnTotal } from "./summary.js";
import { BADGE_CHARS, CELL_PADDING, STRETCH_FROM, type ColumnNeed, HEAD_PADDING, allocateWidths, columnPage, columnsBeyond, cutsText, keysInView, likelyCut, moreToSide, textWidth, visualLength } from "./widths.js";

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
  /** Text columns that may wrap to two lines instead of being cut. Every row is then two lines tall. */
  wrap?: string[];
}

/** Something for a grid's author, not its readers: a rule or a format that is probably not what was meant. */
export interface GridNote {
  rule: string;
  message: string;
  /** What to do instead. */
  instead?: string;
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
  /** How long the backend took to answer the latest block, in milliseconds (the grid shows it only with `timing`). */
  elapsedMs: number | undefined;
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
  /**
   * Columns the page leaves out: never drawn, never counted or offered back (not by Show hidden columns, not by the
   * column menu), and left out of the row viewer and "Copy row as JSON". Unlike `columns.hidden`, which a person
   * undoes. They are still fetched (and `onRowClick` still gets them), so this is a display choice, not a way to keep
   * a value from a person who can read the page's data some other way.
   */
  leftOut?: string[];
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
   * The line under the rows: the row count (in "pages" mode the range, "1–10 of 46", with Previous and Next), a
   * refresh button with the time of a kept result, and Show hidden columns. `false` leaves it out, for a small look
   * at a few rows inside something else; the row count is still announced. In "pages" mode only the pager stays.
   */
  footer?: boolean;
  /**
   * A line above a long list (from 25 rows): how many rows there are ("300 rows", "12 of 300 rows" when filtered), what
   * the sorted column adds up to when it is money or a quantity ("$77.3M value at stake"), and how it is sorted
   * ("sorted by Value at stake, highest first"). The footer then no longer shows the count. `false` leaves it out; a
   * grid with `rawNames` (a tool whose reader writes SQL) has none unless `true` is given.
   */
  summary?: boolean;
  /**
   * While more columns lie out of view, the footer (or, with `footer={false}`, a slim row of its own) says how many and
   * has buttons that scroll a page of columns into view. `false` leaves them out; the edge cue and `aria-colcount` stay.
   */
  moreColumns?: boolean;
  /**
   * Headings are the author's `columns.labels`, else the column's name written as words ("Customer name" for
   * `customer_name`); the name stays in the heading's tooltip, menus, sorts and filters. `true` shows the column names as
   * they are, for a tool whose reader writes SQL (`QueryResult`, a workbench).
   */
  rawNames?: boolean;
  /** Adds how long the query took ("16 ms") to the footer. For a tool whose reader ran the query; off by default, and `onInfo` and traces carry it. */
  timing?: boolean;
  /** Row height in px. Defaults to the theme's density. */
  rowHeight?: number;
  /**
   * Told what the author of this grid should know (a rule that marks every row, dates that are all the first of a month)
   * when there is any and whenever it changes. Never drawn for a reader.
   */
  onAdvice?(notes: GridNote[]): void;
  /** Called when the row count, executed SQL, notices, columns or error change. */
  onInfo?(info: DataGridInfo): void;
  /** Called with the row's values when a row is clicked (or Enter is pressed on it). */
  onRowClick?(row: Record<string, unknown>, index: number): void;
  /** The column that names a row, such as an id. With `onSelectedKeyChange` it makes rows selectable. */
  rowKey?: string;
  /** The `rowKey` value of the chosen row, as text; the row is drawn selected. The host holds it, so it is controlled. */
  selectedKey?: string | null;
  /**
   * Called with the row's `rowKey` value (as text) when a person presses a row, or with `null` when they press the
   * chosen row again. The same click or Enter that calls `onRowClick`; this is called first.
   */
  onSelectedKeyChange?(key: string | null, row: Record<string, unknown>, index: number): void;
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
 * A table whose `height` would cut off no more than this many of its rows, all of them loaded, is drawn whole: a table
 * that looks finished but hides its last row or two under the edge is read as having fewer rows than it has.
 */
const SPARE_ROWS = 3;
/** A table given a `height` shows at least this many rows (all of them when there are fewer), and never a row cut through by its bottom edge. */
const MIN_VISIBLE_ROWS = 6;
const OVERSCAN_ROWS = 6;
const OVERSCAN_PX = 240;
const MIN_COLUMN = 60;
const MAX_COLUMN = 1200;
/** The line a pinned column ends in (CSS `border-inline-end`), which is inside the cell and takes from its text, in px. */
const PIN_EDGE = 2;
/**
 * How the columns are sized from the first block of rows (up to `SAMPLE_SCAN`), read once for a query (its SQL, sort,
 * filters, formats and columns), so a column does not change width as blocks come and go: the `SAMPLE_SHAPES` longest
 * values, so one long value among two hundred is not missed.
 */
const SAMPLE_SCAN = 200;
const SAMPLE_SHAPES = 40;
/** A rule that marks every row of at least this many sampled rows says nothing: it is drawn as a plain emphasis. */
const RULE_ALL_MIN_ROWS = 6;
const count = { format: (n: number | bigint) => numberFormat().format(n) };

/** What a block of rows says about one column: the texts to measure and what kind of cells they are. */
interface SampleColumn {
  texts: string[];
  /** For a badge column: the tone and colour slot each text is drawn with, which set the badge's frame. */
  tones: Record<string, { tone?: string; slot?: number | string }>;
  badge: boolean;
  numeric: boolean;
  /** How the column is written: the author's format, with whole units for money and numbers that reach 1,000 when no `decimals` were given. */
  format: ColumnFormat | undefined;
  /** Every value is one word: an identifier (a part number, an order code), sized to its content and never cut or wrapped. */
  code: boolean;
  /** The longest word, for a column that wraps. */
  word: string;
  /** The longest text, in characters of average width: the estimate where nothing can be measured. */
  chars: number;
}
interface Sample {
  key: string;
  ready: boolean;
  columns: Record<string, SampleColumn>;
  /** Per rule: whether it marks every sampled row, and so says nothing. */
  allRule: boolean[];
  notes: GridNote[];
}

/** Whether a column hugs its content (a number, date, flag or badge) rather than taking text's share. */
function hugs(field: Field, format: ColumnFormat | undefined, badge: boolean, numeric: boolean): boolean {
  return (format !== undefined && format.kind !== "text") || badge || numeric || isNumeric(field.type) || DataType.isBool(field.type) || DataType.isDate(field.type) || DataType.isTimestamp(field.type);
}

const safeJson = (value: unknown) => JSON.stringify(value, (_, v) => (typeof v === "bigint" ? v.toString() : v));

/** "2026-04" when the value is the first instant of a month (UTC), as a date, a timestamp or ISO text; null for any other. */
function monthStart(raw: unknown, type: DataType): string | null {
  if (raw == null) return null;
  if (DataType.isTimestamp(type) || DataType.isDate(type)) {
    const at = new Date(Number(raw));
    return Number.isNaN(at.getTime()) || at.getUTCDate() !== 1 || at.getUTCHours() + at.getUTCMinutes() + at.getUTCSeconds() + at.getUTCMilliseconds() !== 0 ? null : at.toISOString().slice(0, 7);
  }
  const match = typeof raw === "string" ? /^(\d{4}-\d{2})-01(?:[T ]00:00(?::00(?:\.0+)?)?(?:Z|[+-]00:?00)?)?$/.exec(raw.trim()) : null;
  return match ? match[1]! : null;
}

/** Reads the first block of rows for what sizes the columns and for what the grid's author should be told. */
function readSample(key: string, fields: Field[], total: number | undefined, rows: { isLoaded(row: number): boolean; getCell(row: number, column: number): unknown }, formats: Record<string, ColumnFormat> | undefined, rules: GridRule[] | undefined): Sample {
  const count = Math.min(total ?? SAMPLE_SCAN, SAMPLE_SCAN);
  let read = 0;
  while (read < count && rows.isLoaded(read)) read++;
  const columns: Sample["columns"] = {};
  const notes: GridNote[] = [];
  fields.forEach((field, c) => {
    const own = formats?.[field.name];
    let largest = 0;
    if (own?.kind === "currency" || own?.kind === "number") for (let r = 0; r < read; r++) largest = Math.max(largest, Math.abs(numericValue(rows.getCell(r, c), field.type) ?? 0));
    const format = sizedFormat(own, largest);
    // Digits are one width (tabular figures), so values of one shape ("May 24, 2025", "Dec 9, 2026") are measured once, as the
    // widest digits draw: the longest shapes of the block, so the widest date, number or name is not missed.
    const shapes = new Set<string>();
    const tones: SampleColumn["tones"] = {};
    const months = new Set<string>();
    let badge = false;
    let numeric = false;
    let word = "";
    let firsts = 0;
    let filled = 0;
    for (let r = 0; r < read; r++) {
      const value = rows.getCell(r, c);
      const cell = displayCell(value, field.type, format);
      const shape = cell.text.replace(/\d/g, "8");
      shapes.add(shape);
      if (cell.badge !== undefined) {
        badge = true;
        tones[shape] = { tone: cell.badge, slot: cell.slot };
      }
      if (cell.numeric && !cell.isNull) numeric = true;
      const month = cell.isNull ? undefined : monthStart(value, field.type);
      if (!cell.isNull) filled++;
      if (month) {
        firsts++;
        months.add(month);
      }
      for (const part of cell.text.split(/\s+/)) if (part.length > word.length) word = part;
    }
    if (rules?.some((rule) => rule.column === field.name && badgeRule(rule, field.type))) badge = true;
    const texts = [...shapes].sort((a, b) => visualLength(b) - visualLength(a)).slice(0, SAMPLE_SHAPES);
    columns[field.name] = { texts, tones, badge, numeric, format, code: texts.every((t) => !/\s/.test(t)), word, chars: Math.max(0, ...texts.map((t) => visualLength(t))) };
    if (own?.kind === "date" && filled > 0 && firsts === filled && months.size >= 2) {
      const day = formatCellAs(rows.getCell(0, c), field.type, { kind: "date" }).text;
      const month = formatCellAs(rows.getCell(0, c), field.type, { kind: "month" }).text;
      notes.push({ rule: "month-grain-date", message: `${field.name} holds only firsts of the month, and "date" prints "${day}".`, instead: `Format it as "month": it prints "${month}".` });
    }
  });
  const allRule = (rules ?? []).map((rule) => {
    const c = fields.findIndex((f) => f.name === rule.column);
    if (c < 0 || read < RULE_ALL_MIN_ROWS) return false;
    for (let r = 0; r < read; r++) if (!ruleMatches(rule, rows.getCell(r, c), fields[c]!.type)) return false;
    return true;
  });
  (rules ?? []).forEach((rule, index) => {
    if (allRule[index]) notes.push({ rule: "rule-marks-every-row", message: `The rule on ${rule.column} marks every row.`, instead: "Give it a threshold that separates rows, or remove it." });
  });
  return { key, ready: true, columns, allRule, notes };
}

/**
 * A table that scales with the data, not the browser: rows are fetched in
 * blocks as they scroll into view, only visible rows and columns are in the
 * DOM, and sorting sends a new query instead of sorting loaded rows.
 */
export function DataGrid(props: DataGridProps) {
  const { sourceId, sql, filters, parameters, timeTravel, mode = "scroll", pageSize = 50, label } = props;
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
  // The rows there are before any filter: remembered when the grid is drawn unfiltered, so "12 of 300" needs no second count.
  const everything = useRef({ key: "", total: 0 });
  const everythingKey = `${sourceId}\n${sql}`;
  if (everything.current.key !== everythingKey || (!filters?.length && total !== undefined)) everything.current = { key: everythingKey, total: filters?.length ? 0 : (total ?? 0) };
  // A long list says what it holds above its rows; the sorted column's total is the engine's, one more query, asked only for a column that adds up to something.
  const summarised = (props.summary ?? !props.rawNames) && props.footer !== false && total !== undefined && Math.max(total, everything.current.total) >= SUMMARY_FROM;
  const sortedField = fields.find((field) => field.name === sorts[0]?.column);
  const sortedTotal = useColumnTotal(dataSource, { sourceId, sql, filters, timeTravel, notBefore: props.notBefore }, summarised && sortedField && summable(sortedField, props.formats?.[sortedField.name]) ? sortedField.name : undefined, sortedField?.type);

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
      elapsedMs: window.elapsedMs,
      cancel: window.cancel,
    });
  }, [window.total, window.executedSql, window.notices, window.fields, window.status, window.error, window.errorInfo, window.stored, window.refresh, window.cancel, window.elapsedMs]);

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
  const gone = new Set(props.leftOut ?? []);
  // What a person can see and move: the columns the page leaves out are not among them.
  const offered = names.filter((name) => !gone.has(name));
  const personHidden = (layout.hidden ?? []).filter((name) => !gone.has(name));
  const arranged = arrangeColumns(offered, layout).map((name) => ({ field: fields[names.indexOf(name)]!, source: names.indexOf(name) }));
  // Set once a person moves a column: from then on their order is kept as it is.
  const ownOrder = useRef(false);
  const sizes = layout.widths ?? {};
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
  // The scroll area's size, measured below. jsdom and hidden containers report 0.
  const [viewport, setViewport] = useState({ width: 0, height: 0 });
  // What the first block of rows says about its columns, read once for a query, so a column does not change width as
  // blocks come and go: texts to measure, whether each column holds badges or numbers, the rules that mark every row
  // and the advice that follows (for the grid's author, never its readers).
  const sample = useRef<Sample>({ key: "", ready: false, columns: {}, allRule: [], notes: [] });
  const sampleKey = [queryKey, safeJson(filters ?? null), safeJson(parameters ?? null), safeJson(props.formats ?? null), safeJson(props.rules ?? null), names.join()].join("\n");
  if (sample.current.key !== sampleKey) sample.current = { key: sampleKey, ready: false, columns: {}, allRule: [], notes: [] };
  if (!sample.current.ready && fields.length > 0 && window.isLoaded(0)) sample.current = readSample(sampleKey, fields, total, window, props.formats, props.rules);
  const allRule = sample.current.allRule;
  // Columns that hold a rule's mark (a rule that marks every row draws none).
  const markedColumns = new Set((props.rules ?? []).flatMap((rule, index) => (allRule[index] ? [] : [rule.column])));
  const wrapNames = new Set(layout.wrap ?? []);
  const formatOf = (name: string) => sample.current.columns[name]?.format ?? props.formats?.[name];
  const kindOf = (field: Field): "hug" | "text" => {
    const column = sample.current.columns[field.name];
    return hugs(field, props.formats?.[field.name], column?.badge ?? false, column?.numeric ?? false) ? "hug" : "text";
  };

  // Headings and values are measured by drawing them, out of sight, once the rows are in and again when the fonts, the
  // headings, the wrapping or the rules change (not on every block): exact widths, not estimates from character counts.
  const [measured, setMeasured] = useState<{ key: string; data: Measured } | null>(null);
  const [fontTick, setFontTick] = useState(0);
  useEffect(() => {
    const fonts = typeof document === "undefined" ? undefined : document.fonts;
    if (!fonts) return;
    const bump = () => setFontTick((tick) => tick + 1);
    fonts.addEventListener?.("loadingdone", bump);
    return () => fonts.removeEventListener?.("loadingdone", bump);
  }, []);
  // Rows that open something set their first column in the medium weight, which takes more room than the regular.
  const opens = (props.rowKey !== undefined && props.onSelectedKeyChange !== undefined) || props.onRowClick !== undefined;
  const probeKey = [opens, arranged[0]?.field.name, arranged.at(-1)?.field.name, sampleKey, fields.map((f) => headerOf(f.name)).join("\u0001"), [...markedColumns].join(), sorts.length > 1, viewport.width > 0, fontTick, rowHeight].join("\n");
  useLayoutEffect(() => {
    if (!sample.current.ready || !scroller.current) return;
    const probes: ProbeColumn[] = fields.map((field) => {
      const column = sample.current.columns[field.name];
      return { name: field.name, head: headerOf(field.name), values: column?.texts ?? [], tones: column?.tones, badge: column?.badge ?? false, marked: markedColumns.has(field.name), word: kindOf(field) === "text" ? column?.word : undefined, strong: opens && field.name === arranged[0]?.field.name, arrow: opens && field.name === arranged.at(-1)?.field.name };
    });
    const data = measureColumns(scroller.current, probes, sorts.length > 1);
    setMeasured(data ? { key: probeKey, data } : null);
  }, [probeKey, sample.current.ready]); // eslint-disable-line react-hooks/exhaustive-deps
  const current = measured && measured.key === probeKey ? measured.data : null;

  const onAdvice = useRef(props.onAdvice);
  onAdvice.current = props.onAdvice;
  const told = useRef("[]");
  const notesKey = JSON.stringify(sample.current.notes);
  useEffect(() => {
    if (notesKey === told.current) return;
    told.current = notesKey;
    if (sample.current.notes.length > 0) onAdvice.current?.(sample.current.notes);
  }, [notesKey]);

  // Every column is given what it holds; text gives way first when the table is wider than the grid, then it scrolls.
  const padding = current?.padding ?? CELL_PADDING;
  // The least a heading is given when it breaks onto two lines: the longer line of its best split, in the text's own
  // proportions, with the arrow and handle beside it. A one-word heading, or one not yet measured, keeps its width.
  const headTwoLines = (name: string, whole: number): number => {
    const words = headerOf(name).split(" ").filter(Boolean);
    const label = current?.name[name];
    if (words.length < 2 || !label) return whole;
    const chars = words.join(" ").length;
    let best = chars;
    for (let at = 1; at < words.length; at++) best = Math.min(best, Math.max(words.slice(0, at).join(" ").length, words.slice(at).join(" ").length));
    // A sorted heading is heavier than the measured one, so a line has a character's width to spare: "Day s…" says nothing.
    return Math.min(whole, whole - label + Math.ceil((label * best) / chars) + 12);
  };
  // Before a column goes behind a scroll, in this order: headings break onto two lines; cells give up a third of their
  // padding and long text (not an identifier, not a width the author or a person set) wraps to two lines; text drops one
  // step in size. A table that fits as it is keeps none of them.
  const needsFor = (level: 0 | 1 | 2 | 3): ColumnNeed[] => {
    const tight = level >= 2;
    const give = tight ? Math.round(padding / 3) : 0;
    const keep = level === 3 ? (current?.small ?? 1) : 1;
    // Values take less room at the smaller size, the padding stays; headings are already set at it.
    const scaled = (width: number, pad: number) => (keep < 1 ? Math.ceil((width - pad) * keep) + pad : width);
    return arranged.map(({ field }, index) => {
      const name = field.name;
      // A pinned column (the first, which a table that scrolls pins) ends in a 2px line, inside the cell.
      const edge = (layout.pinned ?? (index === 0 ? [name] : [])).includes(name) ? PIN_EDGE : 0;
      const column = sample.current.columns[name];
      const kind = kindOf(field);
      const estimated = textWidth((column?.chars ?? 12) + (column?.badge ? BADGE_CHARS : 0));
      const code = kind === "text" && column?.code === true;
      const whole = current?.head[name] ?? textWidth(headerOf(name).length, HEAD_PADDING);
      const head = level >= 1 ? headTwoLines(name, whole) : whole;
      return {
        head: head + edge - Math.round(give / 2),
        headFull: whole + edge - Math.round(give / 2),
        // The last cell of a row that opens keeps the end padding it has room for the arrow in: it gives up only its start.
        body: scaled(current ? (current.body[name] ?? 0) : estimated, padding) + edge - (opens && field.name === arranged.at(-1)?.field.name ? Math.round(give / 2) : give),
        kind,
        fixed: sizes[name],
        wrap: kind === "text" && (wrapNames.has(name) || (tight && !code)),
        word: current?.word[name] ?? (column ? scaled(textWidth(column.word.length), padding) : undefined),
        headWord: headerOf(name).includes(" ") ? undefined : head + edge,
        locked: layout.pinned?.includes(name),
        code,
      };
    });
  };
  const fit = (level: 0 | 1 | 2 | 3) => {
    const needs = needsFor(level);
    const room = level >= 2 ? padding - Math.round(padding / 3) : padding;
    const allocation = allocateWidths(needs, viewport.width, room);
    return { needs, allocation, cuts: cutsText(needs, allocation, room) };
  };
  let level: 0 | 1 | 2 | 3 = 0;
  let tried = fit(0);
  while (tried.cuts && level < 3) {
    const next = fit((level + 1) as 1 | 2 | 3);
    // The smaller text is for a table it saves from scrolling; one that scrolls anyway keeps the size it had.
    if (level === 2 && next.allocation.scrolls) break;
    tried = next;
    level++;
  }
  const needsOf = tried.needs;
  const fitted = tried.allocation;
  const compact = level >= 2;
  const small = level === 3;
  const { scrolls } = fitted;
  // A table that has to scroll keeps what it is read by in view: the first column, pinned and sorted columns, then the
  // status columns, come before the others that would be cut off, which go behind the scroll. A person's own order stays.
  const asked = new Set(((props.filters ?? []) as { column?: string }[]).map((one) => one.column));
  const rank = arranged.map(({ field }, index) => {
    const name = field.name;
    if (index === 0 || layout.pinned?.includes(name) || sorts.some((sort) => sort.column === name)) return 0;
    const format = props.formats?.[name];
    if (sample.current.columns[name]?.badge || DataType.isBool(field.type) || format?.values || format?.labels || props.rules?.some((rule) => rule.column === name) || asked.has(name)) return 1;
    // Long free text and wide identifiers take the most room and tell the least at a glance: they go behind the scroll before a number or a date.
    return kindOf(field) === "text" && needsOf[index]!.body >= STRETCH_FROM ? 3 : 2;
  });
  const perm = scrolls && !ownOrder.current ? keysInView(fitted.widths, rank, viewport.width) : arranged.map((_, index) => index);
  const shown = perm.map((index) => arranged[index]!);
  const needs = perm.map((index) => needsOf[index]!);
  const widths = perm.map((index) => fitted.widths[index]!);
  // Columns behind the scroll start where the last whole one ends, so none shows half drawn: the room left over is shared by the columns in view.
  if (scrolls && viewport.width > 0) {
    let edge = 0;
    let inView = 0;
    while (inView < widths.length && edge + widths[inView]! <= viewport.width + 1) edge += widths[inView++]!;
    const left = viewport.width - edge;
    // Only columns whose width nobody set take the room.
    const open = perm.slice(0, inView).map((index, at) => (needsOf[index]!.fixed === undefined ? at : -1)).filter((at) => at >= 0);
    if (inView < widths.length && left > 0 && open.length > 0) for (const at of open) widths[at]! += left / open.length | 0;
  }
  const moveShown = (name: string, before: string | undefined) => {
    ownOrder.current = true;
    setColumns(moveColumn(offered, { ...layout, order: shown.map(({ field }) => field.name) }, name, before));
  };
  // Every row is two lines tall while any wrapping column is narrower than its longest value; when they all fit on one line
  // the rows keep their height, and a value later in the table that is longer is cut with an ellipsis like any other.
  const tall = needs.some((need, index) => need.wrap && widths[index]! < need.body);
  const wrapping = new Set(tall ? shown.filter((_, index) => needs[index]!.wrap).map(({ field }) => field.name) : []);
  // A rule that marks every row is a plain emphasis of its column; the others draw a mark, and the legend says what each means.
  const drawnRules = props.rules?.filter((_, index) => !allRule[index]);
  const emphasisRules = props.rules?.filter((_, index) => allRule[index]);
  const shownNames = new Set(shown.map(({ field }) => field.name));
  const legend: { tone: string; text: string }[] = [];
  for (const [index, rule] of (props.rules ?? []).entries()) {
    if (allRule[index] || !shownNames.has(rule.column) || badgeRule(rule, fields.find((f) => f.name === rule.column)?.type)) continue;
    const words = rule.label || `${headerOf(rule.column)} ${ruleWords(rule)}`;
    if (!legend.some((entry) => entry.tone === rule.tone && entry.text === words)) legend.push({ tone: rule.tone, text: words });
  }
  // A tall row is the row height and one more line of text. So is the heading row while a heading is cut on one line: it wraps to two.
  const line = current?.lineHeight || Math.round(rowHeight * 0.6);
  const bodyRow = tall ? rowHeight + line : rowHeight;
  const headRow = needs.some((need, index) => widths[index]! < (need.headFull ?? need.head)) ? rowHeight + line : rowHeight;
  // Without a `height`, a page of rows is drawn whole (the header, the rows and the footer; the room it holds before
  // it has rows is up to 2000px), so a page never scrolls inside itself; a grid that scrolls is 420px at most.
  const height = props.height ?? (mode === "pages" ? Math.min(2000, Math.max(420, pageSize * bodyRow + headRow + 56)) : 420);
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
  const viewHeight = Math.max(0, (viewport.height || (typeof height === "number" ? height - 40 : 380)) - headRow);
  const viewWidth = viewport.width || 960;

  // Pinned columns lead the shown ones. They stay put while the rest scroll, unless they would leave too little
  // room for the rest (a phone): then the last of them scroll like any other.
  // A table that must scroll sideways keeps its first column in view, so a row can still be read, unless the author or a
  // person pinned columns (or pinned none: `pinned: []`).
  const pinnedList = layout.pinned ?? (scrolls && shown.length > 1 ? [shown[0]!.field.name] : []);
  const pinnedNames = new Set(pinnedList);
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
  const fullHeight = rowCount * bodyRow;
  const bodyHeight = Math.min(fullHeight, MAX_BODY_HEIGHT);
  const scaled = fullHeight > MAX_BODY_HEIGHT;
  const visibleRows = Math.ceil(viewHeight / bodyRow) + 1;
  let firstRow: number;
  let rowTop: (index: number) => number;
  if (scaled) {
    const range = Math.max(1, bodyHeight - viewHeight);
    const lead = Math.round((Math.min(scroll.top, range) / range) * Math.max(0, rowCount - visibleRows + 1));
    firstRow = lead;
    rowTop = (index) => scroll.top + (index - lead) * bodyRow;
  } else {
    firstRow = Math.max(0, Math.floor(scroll.top / bodyRow) - OVERSCAN_ROWS);
    rowTop = (index) => index * bodyRow;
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
      const top = row * bodyRow;
      if (top < element.scrollTop) element.scrollTop = top;
      else if (top + bodyRow > element.scrollTop + viewHeight) element.scrollTop = top + bodyRow - viewHeight;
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
  // Rows a person can choose: the host names the column that tells rows apart and holds the choice.
  const keyColumn = props.rowKey === undefined ? -1 : names.indexOf(props.rowKey);
  const selectable = keyColumn >= 0 && props.onSelectedKeyChange !== undefined;
  const activatable = selectable || props.onRowClick !== undefined;
  const keyOf = (absolute: number): string | undefined => {
    if (keyColumn < 0 || !window.isLoaded(absolute)) return undefined;
    const value = window.getCell(absolute, keyColumn);
    return value == null ? undefined : String(value);
  };
  // A click or Enter on a row: choose it (or clear it, if it is the chosen one), then tell the host it was opened.
  const activate = (absolute: number) => {
    if (!window.isLoaded(absolute)) return;
    const row = rowObject(absolute);
    const key = keyOf(absolute);
    if (selectable && key !== undefined) props.onSelectedKeyChange?.(props.selectedKey === key ? null : key, row, absolute);
    props.onRowClick?.(row, absolute);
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
    const page = Math.max(1, Math.floor(viewHeight / bodyRow) - 1);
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
    // The first column may be pinned, which `reveal` leaves alone: Home takes the scroll back to the start itself.
    if (event.key === "Home") {
      if (scroller.current) scroller.current.scrollLeft = 0;
      return done(mod ? 0 : at.row, 0);
    }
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
    if (event.key === "Enter" && activatable && window.isLoaded(rowBase + at.row)) {
      event.preventDefault();
      activate(rowBase + at.row);
    }
  };

  const quoted = (name: string) => (/^[A-Za-z_]\w*$/.test(name) ? name : `"${name.replace(/"/g, '""')}"`);
  const useSql = (statement: string) => (props.onUseSql ? props.onUseSql(statement) : copy(statement, text("grid.copiedSql")));
  const headerMenu = (name: string, index: number): MenuItem[] => {
    const all = arrangeColumns(offered, { ...layout, hidden: [] });
    const hidden = personHidden;
    const pinned = pinnedList;
    const isPinned = pinned.includes(name);
    const from = `(${sql.trim().replace(/;\s*$/, "")}) AS t`;
    return [
      { label: text("grid.sortAscending"), onSelect: () => setSorts([{ column: name, desc: false }]) },
      { label: text("grid.sortDescending"), onSelect: () => setSorts([{ column: name, desc: true }]) },
      { label: text("grid.clearSorting"), disabled: sorts.length === 0, onSelect: () => setSorts([]) },
      { separator: true },
      { label: text("grid.moveLeft"), hint: "Alt ←", disabled: index === 0, onSelect: () => moveShown(name, shown[index - 1]?.field.name) },
      { label: text("grid.moveRight"), hint: "Alt →", disabled: index >= shown.length - 1, onSelect: () => moveShown(name, shown[index + 2]?.field.name) },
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
      { label: text("grid.resetLayout"), disabled: all.join() === offered.join() && hidden.length === 0 && (layout.pinned ?? []).length === 0 && Object.keys(sizes).length === 0, onSelect: () => setColumns({}) },
      { separator: true },
      { label: text("grid.copyColumnName"), onSelect: () => copy(name, text("grid.copiedColumnName")) },
      { label: text("grid.sqlCountValues"), onSelect: () => useSql(`SELECT ${quoted(name)}, COUNT(*) AS row_count\nFROM ${from}\nGROUP BY ${quoted(name)}\nORDER BY row_count DESC`) },
      { label: text("grid.sqlRange"), onSelect: () => useSql(`SELECT MIN(${quoted(name)}) AS lowest, MAX(${quoted(name)}) AS highest, COUNT(*) - COUNT(${quoted(name)}) AS missing\nFROM ${from}`) },
    ];
  };
  const cellMenu = (row: number, column: number): MenuItem[] => {
    const at = shown[column];
    if (!at || !window.isLoaded(rowBase + row)) return [];
    const value = window.getCell(rowBase + row, at.source);
    const json = () => JSON.stringify(rowObject(rowBase + row, true), (_, v) => (typeof v === "bigint" ? v.toString() : v), 2);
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
      moveShown(name, shown[step < 0 ? target : target + 1]?.field.name);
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
    moveShown(name, after ? shown[index + 1]?.field.name : target);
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
  // Pinned cells are drawn after the others, so the first and last cell of a row are named by column, not by place in the row.
  const pinMarks = (index: number) => ({ "data-pinned": index < pinnedCount || undefined, "data-pin-edge": (pinnedCount > 0 && index === pinnedCount - 1) || undefined, "data-first": index === 0 || undefined, "data-last": index === shown.length - 1 || undefined });
  const rowObject = (row: number, visibleOnly = false) => Object.fromEntries(fields.flatMap((f, c) => (visibleOnly && gone.has(f.name) ? [] : [[f.name, window.getCell(row, c)]])));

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
      fields: arrangeColumns(offered, { ...layout, hidden: [] }).map((name) => {
        const c = names.indexOf(name);
        const cell = displayCell(window.getCell(rowBase + row, c), fields[c]!.type, formatOf(name));
        return { name: headerOf(name), text: cell.raw !== undefined ? `${cell.text} (${cell.raw})` : cell.text, isNull: cell.isNull };
      }),
      json: JSON.stringify(rowObject(rowBase + row, true), (_, v) => (typeof v === "bigint" ? v.toString() : v), 2),
    });
  }
  const valueOf = (absolute: number) => (name: string) => {
    const c = names.indexOf(name);
    return c < 0 ? undefined : { value: window.getCell(absolute, c), type: fields[c]!.type };
  };

  // What a cell cut short says on hover: its whole text, after what a rule's mark says. Text that surely fits is left out.
  // A cell whose words stand for a value (labels) always says the value: "Failed (FAILED)".
  const cellTitle = (marked: string | undefined, cell: { text: string; isNull: boolean; badge?: string; raw?: string }, width: number) =>
    [marked, cell.raw !== undefined ? `${cell.text} (${cell.raw})`.slice(0, 600) : !cell.isNull && likelyCut(cell.text.length + (cell.badge ? BADGE_CHARS : 0), width) ? cell.text.slice(0, 600) : undefined].filter(Boolean).join(" · ") || undefined;

  // A header's hover text: the column's name when the header shows another or cuts it short, and its type.
  const headerTitle = (field: Field, index: number) => {
    const header = headerOf(field.name);
    const cut = likelyCut(header.length, widths[index]!, 48);
    return [cut && header !== field.name ? header : undefined, header !== field.name || cut ? field.name : undefined, String(field.type)].filter(Boolean).join(" · ");
  };

  const rows = [];
  for (let index = firstRow; index < lastRow; index++) {
    const absolute = rowBase + index;
    const loaded = window.isLoaded(absolute);
    const chosen = selectable && loaded && props.selectedKey != null && keyOf(absolute) === props.selectedKey;
    rows.push(
      <div
        key={absolute}
        role="row"
        aria-rowindex={absolute + 2}
        className="sf-grid-row"
        data-odd={absolute % 2 === 1 || undefined}
        data-clickable={activatable ? true : undefined}
        data-selected={chosen || undefined}
        aria-selected={selectable && loaded ? chosen : undefined}
        style={{ top: rowTop(index), height: bodyRow, width: totalWidth }}
        onClick={activatable && loaded ? () => activate(absolute) : undefined}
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
          const cell = displayCell(raw, field.type, formatOf(field.name));
          const rule = cellRule(drawnRules, field.name, valueOf(absolute));
          const emphasis = !rule && emphasisRules?.length ? cellRule(emphasisRules, field.name, valueOf(absolute)) !== undefined : false;
          // A rule on the row tints every cell; its mark and its words sit on the cell it tests.
          const worded = rule !== undefined && rule.column === field.name && cell.badge === undefined && badgeRule(rule, field.type);
          const marked = rule && rule.column === field.name && !worded ? ruleMeaning(rule) : undefined;
          const wraps = wrapping.has(field.name);
          const bar = props.bars?.find((b) => b.column === field.name);
          // A bar behind a badge would run under its words, so a badge column draws none.
          const share = bar && cell.badge === undefined ? barShare(bar, raw, field.type) : undefined;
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
              data-tone={worded ? undefined : rule?.tone}
              data-marked={marked !== undefined || undefined}
              data-emphasis={emphasis || undefined}
              data-wrap={wraps || undefined}
              title={cellTitle(marked, cell, widths[column]!)}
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
              {cell.badge !== undefined || worded ? (
                <span className="sf-status sf-grid-badge" data-tone={cell.badge ?? rule?.tone} data-slot={cell.slot} style={cell.slot ? ({ "--sf-badge-slot": `var(${typeof cell.slot === "number" ? "--sf-series-" : "--sf-hue-"}${cell.slot}, currentColor)` } as CSSProperties) : undefined}>
                  <span className="sf-status-mark" aria-hidden="true" />
                  {cell.text}
                </span>
              ) : share !== undefined ? (
                <span className="sf-grid-value">{cell.text}</span>
              ) : wraps ? (
                <span className="sf-grid-wrap">{cell.text}</span>
              ) : (
                cell.text
              )}
              {marked !== undefined && <span className="sf-visually-hidden">, {marked}</span>}
            </div>
          );
        })}
      </div>,
    );
  }

  const [refreshing, setRefreshing] = useState(false);
  const refreshButton = useRef<HTMLButtonElement>(null);
  const status =
    window.status === "error"
      ? text("grid.failed")
      : total === undefined || (refreshing && window.status === "loading")
        ? text("grid.loading")
        : text(total === 1 ? "grid.rowsOne" : "grid.rows", { count: count.format(total) });

  // The refresh button of a kept result stays while it runs again, and when the rows are live it is gone: focus
  // then goes to the grid, so it is never dropped onto the page.
  const heldFocus = useRef(false);
  const sawLoading = useRef(false);
  const refresh = () => {
    if (refreshing) return;
    heldFocus.current = document.activeElement === refreshButton.current;
    sawLoading.current = false;
    setRefreshing(true);
    window.refresh();
  };
  useEffect(() => {
    if (!refreshing) return;
    if (window.status === "loading") {
      sawLoading.current = true;
      return;
    }
    if (!sawLoading.current) return;
    setRefreshing(false);
    if (heldFocus.current && !window.stored && window.status === "ready") scroller.current?.focus({ preventScroll: true });
    heldFocus.current = false;
  }, [refreshing, window.status, window.stored]);
  const keptTime = window.stored
    ? (() => {
        const at = new Date(window.stored.createdAt);
        const old = Date.now() - at.getTime() > 24 * 3600 * 1000;
        return dateFormat(old ? { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" } : { hour: "numeric", minute: "2-digit" }).format(at);
      })()
    : undefined;
  // A small table that shows every row and has no filters cannot change under the reader: no refresh, and no footer of its own.
  const still = total !== undefined && total <= (mode === "pages" ? pageSize : 12) && !props.filters?.length;
  const showRefresh = ((window.stored !== undefined && window.status === "ready") || refreshing) && !still;
  // In "pages" mode the range says how many rows there are, so the count is only announced.
  const ranged = mode === "pages" && total !== undefined && window.status !== "error" && !refreshing;

  // A grid is as tall as its rows when they need less than `height`; before it has rows, or when it has none or
  // fails, it is `height` tall so its message has room. While a new result loads it keeps the height it had.
  const root = useRef<HTMLDivElement>(null);
  const settled = useRef(0);
  const fits = typeof height === "number" && window.status === "ready" && total !== undefined && total > 0 && !scaled;
  useLayoutEffect(() => {
    if (fits && root.current) settled.current = root.current.offsetHeight;
  });
  // The room the summary, footer and scrollbar take, measured once there are rows: a `height` is for the whole grid, so it
  // is raised to show `MIN_VISIBLE_ROWS` rows and trimmed to a whole number of rows, never cutting one through.
  const [chrome, setChrome] = useState(0);
  useLayoutEffect(() => {
    const frame = root.current;
    const element = scroller.current;
    if (frame && element) setChrome(Math.max(0, frame.offsetHeight - element.clientHeight));
  });
  // A table that would cut off no more than `SPARE_ROWS` rows, all loaded, is drawn whole.
  const room = Math.max(MIN_VISIBLE_ROWS, ((((height as number) - chrome - headRow) / bodyRow) | 0));
  const base = fits && chrome > 0 ? chrome + headRow + (rowCount - room <= SPARE_ROWS ? rowCount : room) * bodyRow : height;
  const more = moreToSide(scroll.left, viewport.width, totalWidth);
  // Columns out of view, said in words and given buttons. Whether the cue is there depends on the widths, never on where the scroll is, so a scroll never moves the layout.
  const beyond = columnsBeyond(widths, scroll.left, viewport.width, pinnedCount);
  const cueOn = props.moreColumns !== false && shown.length > 1 && viewport.width > 0 && totalWidth > viewport.width + 1;
  const [moved, setMoved] = useState("");
  const startButton = useRef<HTMLButtonElement>(null);
  const endButton = useRef<HTMLButtonElement>(null);
  const refocus = useRef<"start" | "end" | undefined>(undefined);
  const pageColumns = (side: "start" | "end") => {
    const element = scroller.current;
    if (!element) return;
    const left = columnPage(side, widths, element.scrollLeft, viewport.width, pinnedCount);
    element.scrollLeft = left;
    const now = columnsBeyond(widths, left, viewport.width, pinnedCount);
    setMoved(text("grid.columnsInView", { from: count.format(pinnedCount + now.start + 1), to: count.format(shown.length - now.end), total: count.format(shown.length) }));
    // The button pressed goes quiet when nothing is left that way: focus moves on rather than into nothing.
    if (now[side] === 0) refocus.current = side;
  };
  useEffect(() => {
    const side = refocus.current;
    if (!side || beyond[side] !== 0) return;
    refocus.current = undefined;
    const other = side === "end" ? startButton.current : endButton.current;
    (beyond[side === "end" ? "start" : "end"] > 0 && other ? other : scroller.current)?.focus();
  }, [beyond.start, beyond.end]); // eslint-disable-line react-hooks/exhaustive-deps
  const cueButton = (side: "start" | "end", ref: RefObject<HTMLButtonElement | null>) => {
    const n = beyond[side];
    const [many, one] = side === "start" ? (["grid.showEarlier", "grid.showEarlierOne"] as const) : (["grid.showMore", "grid.showMoreOne"] as const);
    return (
      <button ref={ref} type="button" className="sf-button sf-grid-more-button" data-side={side} data-variant="quiet" data-size="sm" data-idle={n === 0 || undefined} disabled={n === 0} aria-hidden={n === 0 || undefined} aria-label={text(n === 1 ? one : many, { count: count.format(n) })} onClick={() => pageColumns(side)}>
        {count.format(n || shown.length - pinnedCount)} <span className="sf-grid-more-lead">{text(side === "start" ? "grid.earlierWord" : "grid.moreWord")}</span> <span className="sf-grid-more-word">{text(n === 1 ? "grid.columnWord" : "grid.columnsWord")}</span>
      </button>
    );
  };
  const columnCue = cueOn ? (
    <span className="sf-grid-more">
      {cueButton("start", startButton)}
      <span role="status" className="sf-visually-hidden">
        {moved}
      </span>
      {cueButton("end", endButton)}
    </span>
  ) : null;
  const rootStyle: CSSProperties =
    typeof height !== "number"
      ? { height }
      : fits
        ? // A page of rows with no `height` of its own is as tall as the page, whatever the footer takes on a narrow screen.
          props.height === undefined && mode === "pages"
          ? {}
          : { maxHeight: `${base}px` }
        : window.status === "loading" && settled.current > 0
          ? { maxHeight: `${height}px`, minHeight: `${Math.min(height, settled.current)}px` }
          : { height: `${height}px` };
  const pagerOnly = props.footer === false && mode === "pages";

  return (
    <div ref={root} className={["sf-grid", props.className].filter(Boolean).join(" ")} data-compact={compact || undefined} data-small={small || undefined} data-tall-head={headRow > rowHeight || undefined} style={{ ...rootStyle, "--sf-grid-row-height": `${bodyRow}px` } as CSSProperties}>
      {summarised && window.status === "ready" && (
        <p className="sf-grid-summary">
          {[
            text(everything.current.total > total! ? "grid.rowsOf" : total === 1 ? "grid.rowsOne" : "grid.rows", { count: count.format(total!), total: count.format(everything.current.total) }),
            sortedTotal !== undefined && sortedField ? `${totalWords(sortedTotal, formatOf(sortedField.name))} ${lowerWords(headerOf(sortedField.name))}` : undefined,
            sortedField && shownNames.has(sortedField.name) ? text("grid.sortedBy", { name: headerOf(sortedField.name), order: sortWords(sortedField, sorts[0]!.desc) }) : undefined,
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
      )}
      <div className="sf-grid-frame" data-more-start={more.start || undefined} data-more-end={more.end || undefined}>
      <div
        ref={scroller}
        className="sf-grid-scroll"
        role="grid"
        aria-label={label ?? text("grid.label")}
        aria-rowcount={total === undefined ? -1 : total + 1}
        aria-colcount={shown.length}
        aria-describedby={legend.length > 0 ? `${gridId}-marks` : undefined}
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
        <div role="row" aria-rowindex={1} className="sf-grid-header" style={{ width: totalWidth, height: headRow }}>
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
                  title={headerTitle(field, index)}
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
          <p className="sf-grid-message" role="alert" data-error={window.error}>
            {props.errorMessage ?? window.error}
            <ReportError error={window.error} onError={props.onError} />
          </p>
        )}
        {window.status === "ready" && total === 0 && <p className="sf-grid-message">{props.emptyMessage ?? text("grid.noRows")}</p>}
      </div>
      </div>
      {legend.length > 0 && window.status === "ready" && total !== undefined && total > 0 && (
        <ul id={`${gridId}-marks`} className="sf-grid-legend" aria-label={text("grid.marks")}>
          {legend.map((entry) => (
            <li key={`${entry.tone}|${entry.text}`} data-tone={entry.tone}>
              <span className="sf-grid-mark" aria-hidden="true" />
              {entry.text}
            </li>
          ))}
        </ul>
      )}
      {(props.footer === false && mode !== "pages") || (still && props.footer === undefined && window.status === "ready" && personHidden.length === 0 && !cueOn) ? (
        cueOn ? (
          <div className="sf-grid-footer" data-cue-only>
            <span className="sf-visually-hidden" aria-live="polite">
              {status}
            </span>
            {columnCue}
          </div>
        ) : (
          <span className="sf-visually-hidden" aria-live="polite">
            {status}
          </span>
        )
      ) : (
        <div className="sf-grid-footer" data-pager-only={pagerOnly || undefined}>
          <span aria-live="polite" className={pagerOnly || ranged || (summarised && window.status === "ready") ? "sf-visually-hidden" : undefined}>
            {status}
          </span>
          {!pagerOnly && showRefresh && keptTime && (
            <Tooltip text={text("grid.refreshTip", { time: keptTime })}>
              <button
                ref={refreshButton}
                type="button"
                className="sf-button sf-grid-refresh"
                aria-label={text(refreshing ? "grid.refreshing" : "grid.refresh", { time: keptTime })}
                aria-busy={refreshing || undefined}
                aria-disabled={refreshing || undefined}
                onClick={refresh}
              >
                <OutlineIcon className="sf-grid-refresh-icon" drawing={refreshIcon} />
                <span className="sf-grid-refresh-time">{text("grid.asOf", { time: keptTime })}</span>
              </button>
            </Tooltip>
          )}
          {!pagerOnly && personHidden.length > 0 && (
            <button type="button" className="sf-button" onClick={() => setColumns({ ...layout, hidden: [] })}>
              {text(personHidden.length === 1 ? "grid.showHiddenOne" : "grid.showHidden", { count: count.format(personHidden.length) })}
            </button>
          )}
          {!pagerOnly && (
            <span className="sf-grid-note" role="status">
              {note}
            </span>
          )}
          {!pagerOnly && props.timing && window.elapsedMs !== undefined && window.status === "ready" && <span>{text("grid.elapsed", { ms: window.elapsedMs })}</span>}
          {columnCue}
          {mode === "pages" && total !== undefined && (
            <span className="sf-grid-pager">
              <button type="button" className="sf-button" disabled={page === 0} onClick={() => setPage(page - 1)}>
                {text("grid.previous")}
              </button>
              <span>
                {text("grid.range", { from: count.format(rowCount === 0 ? 0 : rowBase + 1), to: count.format(rowBase + rowCount), total: count.format(total) })}
              </span>
              <button type="button" className="sf-button" disabled={page + 1 >= pages} onClick={() => setPage(page + 1)}>
                {text("grid.next")}
              </button>
            </span>
          )}
        </div>
      )}
      <DataNotes notes={dataNotes(window.notices, layout.labels)} />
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

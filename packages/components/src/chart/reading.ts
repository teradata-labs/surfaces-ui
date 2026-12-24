import { dateFormat, label as text, numberFormat } from "../locale/locale.js";
import { columnWords, columnWordsInSentence } from "../data/words.js";
import { RAW_SPLIT, RAW_X, isBlank, isNoValue, noValueName, tooltipFormatter } from "./option.js";
import { funnelReading } from "./funnel.js";
import { type EmphasisFact, type EmphasisRule, emphasisCell, emphasisFacts, emphasisSentence, isBeyond, periodThings } from "./emphasis.js";
import { chartTakeaway } from "./takeaway.js";
import { timeLabel } from "./timeAxis.js";

/** The most rows and series the table for assistive technology lists; what lies past them is counted, not listed. */
export const TABLE_ROWS = 50;
export const TABLE_COLUMNS = 12;

/** What a chart says in words: the sentence that names its shape, and the data behind it as a table. */
export interface ChartReading {
  summary: string;
  /** The kind the summary opens with ("Bar chart") and the phrase after it ("Revenue by region"); `chartName` says the title once when it is that phrase. */
  kind: string;
  phrase: string;
  table: ChartTable;
  /** What each reference line that asks for emphasis found: how many marks are beyond it, of how many, and which. */
  emphasis: EmphasisFact[];
  /** The short factual line under the chart, when `ReadingInput.takeaway` asked for it; empty when there is nothing to say. */
  takeaway: string;
}

export interface ChartTable {
  /** Names the table, says what it is a sample of, and states its bounds. */
  caption: string;
  /** The heading of the first column: what the rows are (the x axis's title). */
  corner: string;
  columns: { name: string }[];
  rows: { header: string; cells: string[]; pick?: ChartPick }[];
  /** Rows (and series) past the bounds, which are counted and not listed. */
  moreRows: number;
  moreColumns: number;
  /** The sentence for the row that says how many rows are not listed. */
  moreText: string;
}

/** What choosing a row does: the same point a click on its bar reports. */
export interface ChartPick {
  x: string | number;
  series: string;
  value: number | null;
}

export interface ReadingInput {
  /** The option the chart draws (`buildChartOption`'s), the one place the chart's rows are read from. */
  option: Record<string, unknown>;
  type: string;
  stacked?: boolean;
  /** The x column, its title and its time grain. */
  x: string;
  xTitle?: string;
  xGrain?: string;
  splitBy?: string;
  /** Names of the measures, which a split chart's series (named by the split value) no longer say. */
  measures: string[];
  /** The chart's own title. */
  title: string;
  /** How the rows were cut, and at what limit: the table says so when it is only a sample. */
  cut?: "first" | "sample";
  sorted?: "value" | "x";
  limit?: number;
  /** The reference lines that ask for emphasis (`emphasisRules`): the reading says which marks are beyond each. One unsplit, unstacked measure only. */
  emphasis?: EmphasisRule[];
  /** Write the factual line printed under the chart (`chartTakeaway`). */
  takeaway?: boolean;
}

type Row = Record<string, unknown>;
type Series = { name?: string; type?: string; silent?: boolean; datasetIndex?: number; encode?: { x?: string; y?: string }; tooltip?: { valueFormatter?: (value: unknown) => string }; data?: unknown[]; links?: { source: string; target: string; value: number }[]; sort?: string };
type Axis = { type?: string; data?: unknown[] };

export interface Grid {
  /** `missing`: the row is the category with no value, drawn last as such; it is not counted among the categories. */
  rows: { name: string; key?: string | number; order: number; missing?: boolean }[];
  cols: { name: string; raw: string; write: (value: unknown) => string; values: (number | null)[] }[];
  /** Rows are points in order (a time or a number), not categories. */
  ordered: boolean;
  flows?: boolean;
}

const list = <T>(value: unknown): T[] => (Array.isArray(value) ? (value as T[]) : value == null ? [] : [value as T]);
const humanize = columnWordsInSentence;
const finite = (value: unknown): number | null => (value == null || value === "" || !Number.isFinite(Number(value)) ? null : Number(value));

/** A point in time as a person reads it, in the grain it was bucketed by (the engine's buckets are UTC). */
function when(value: unknown, grain: string | undefined, yearless = false): string {
  const at = typeof value === "number" ? value : Date.parse(String(value));
  return Number.isFinite(at) ? timeLabel(at, grain, yearless) : String(value);
}

/** The rows and series a chart with axes draws, read from the option: the same rows, after the chart's own sorting, stacking and filling. */
function axisGrid(input: ReadingInput): Grid {
  const { option } = input;
  const sets = list<{ source?: Row[] }>(option.dataset);
  const yAxis = !Array.isArray(option.yAxis) ? (option.yAxis as Axis | undefined) : undefined;
  // Bars on their side have the categories on the y axis; every other chart has a value axis there.
  const sideways = yAxis !== undefined && yAxis.type !== "value";
  const along = (sideways ? yAxis : list<Axis>(option.xAxis)[0]) ?? {};
  const ordered = along.type !== undefined && along.type !== "category";
  const named = (value: unknown) => (along.type === "time" ? when(value, input.xGrain, (along as { sfYearless?: boolean }).sfYearless) : along.type === "value" ? numberFormat({ maximumFractionDigits: 2 }).format(Number(value)) : isBlank(value) ? noValueName() : String(value));
  // A category axis the chart ordered itself (by size, or by a map) says its order; otherwise the rows' own order stands.
  const axisOrder = along.type === "category" ? list<unknown>(along.data).map(String) : [];
  const rows = new Map<string, Grid["rows"][number]>();
  const drawn: { name: string; raw: string; write: (value: unknown) => string; found: Map<string, number | null> }[] = [];
  for (const one of list<Series>(option.series)) {
    if (one.silent || !one.encode) continue;
    const source = sets[one.datasetIndex ?? 0]?.source ?? [];
    const [category, value] = sideways ? [one.encode.y, one.encode.x] : [one.encode.x, one.encode.y];
    if (!category || !value) continue;
    const found = new Map<string, number | null>();
    for (const row of source) {
      const at = row[category];
      const key = String(at ?? "null");
      if (!rows.has(key)) rows.set(key, { name: named(at), ...(!ordered && isNoValue(String(at ?? "null")) ? { missing: true } : {}), key: (row[RAW_X] ?? at ?? "null") as string | number, order: ordered ? (typeof at === "number" ? at : Date.parse(String(at))) : axisOrder.includes(key) ? axisOrder.indexOf(key) : axisOrder.length + rows.size });
      if (!found.has(key)) found.set(key, finite(row[value]));
    }
    // A split chart's series name is its words; the click reports the value, so a pick does the same.
    const first = source[0];
    const words = input.splitBy && first ? String(first[input.splitBy]) : "";
    const raw = first && RAW_SPLIT in first && one.name?.startsWith(words) ? String(first[RAW_SPLIT]) + one.name.slice(words.length) : (one.name ?? "");
    drawn.push({ name: one.name ?? "", raw, write: one.tooltip?.valueFormatter ?? tooltipFormatter(undefined), found });
  }
  const ranked = [...rows.entries()];
  if (ordered || axisOrder.length > 0) ranked.sort((a, b) => a[1].order - b[1].order);
  return {
    rows: ranked.map(([, row]) => row),
    cols: drawn.map(({ found, ...col }) => ({ ...col, values: ranked.map(([key]) => found.get(key) ?? null) })),
    ordered,
  };
}

/** The rows and series a chart without axes draws: its parts, stages, cells or flows. */
function wholeGrid(input: ReadingInput): Grid | undefined {
  const { option, type } = input;
  const one = list<Series & { sfMark?: string }>(option.series).find((each) => each.sfMark !== "pad");
  if (!one) return undefined;
  const write = (option.tooltip as { valueFormatter?: (value: unknown) => string } | undefined)?.valueFormatter ?? tooltipFormatter(undefined);
  const name = one.name ?? "";
  const single = (items: { name: string; value: number | null }[]): Grid => ({ rows: items.map((item, order) => ({ name: item.name, order })), cols: [{ name, raw: name, write, values: items.map((item) => item.value) }], ordered: false });
  if (type === "heatmap") {
    const across = list<unknown>(list<Axis>(option.xAxis)[0]?.data).map(String);
    const down = list<unknown>(list<Axis>(option.yAxis)[0]?.data).map(String);
    const values = down.map(() => across.map(() => null as number | null));
    for (const cell of (one.data ?? []) as unknown[][]) {
      const column = values[Number(cell[1])];
      if (column) column[Number(cell[0])] = finite(cell[2]);
    }
    return { rows: across.map((label, order) => ({ name: label, order })), cols: down.map((label, d) => ({ name: label, raw: label, write, values: values[d] ?? [] })), ordered: false };
  }
  if (type === "sankey") {
    const links = [...(one.links ?? [])].sort((a, b) => b.value - a.value);
    return { ...single(links.map((link) => ({ name: `${link.source} → ${link.target}`, value: link.value }))), flows: true };
  }
  const items = (data: unknown[], group?: string): { name: string; value: number | null }[] =>
    data.flatMap((item) => {
      const part = item as { name?: string; value?: unknown; children?: unknown[] };
      return part.children ? items(part.children, part.name) : [{ name: group ? `${group} › ${part.name ?? ""}` : String(part.name ?? ""), value: finite(part.value) }];
    });
  const parts = items(one.data ?? []);
  return single(one.sort === "descending" ? parts.sort((a, b) => (b.value ?? -Infinity) - (a.value ?? -Infinity)) : parts);
}

/** A chart's name for itself, its kind and its measures. */
function leadParts(input: ReadingInput): { kind: string; phrase: string } {
  const type = input.type.toLowerCase();
  const kind = input.stacked ? text("chart.reading.stackedKind", { type }) : text("chart.reading.kind", { type: type.charAt(0).toUpperCase() + type.slice(1) });
  const split = input.splitBy ? text("chart.reading.split", { by: humanize(input.splitBy) }) : "";
  return { kind, phrase: text("chart.reading.phrase", { measures: input.measures.join(", "), x: input.xTitle ?? input.xGrain ?? humanize(input.x), split }) };
}

function lead(input: ReadingInput): string {
  return text("chart.reading.lead", leadParts(input));
}

const plain = (words: string) => words.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/**
 * What the chart is called to assistive technology: its title and its reading. A title that only says what the lead
 * says ("Revenue by region" over "Bar chart of Revenue by region.") is said once: "Revenue by region: bar chart, 4 categories."
 */
export function chartName(title: string | undefined, reading: Pick<ChartReading, "summary" | "kind" | "phrase">): string {
  if (!title) return reading.summary;
  const opening = text("chart.reading.lead", { kind: reading.kind, phrase: reading.phrase });
  if (plain(title) !== plain(reading.phrase) || !reading.summary.startsWith(opening)) return `${title}. ${reading.summary}`;
  const rest = reading.summary.slice(opening.length).trim();
  title = title.replace(/[\s.:;!]+$/, "");
  return rest ? `${title}: ${reading.kind.charAt(0).toLowerCase()}${reading.kind.slice(1)}, ${rest.charAt(0).toLowerCase()}${rest.slice(1)}` : `${title}: ${reading.kind.charAt(0).toLowerCase()}${reading.kind.slice(1)}.`;
}

/** The chart in one or two sentences: its shape, how much it holds, which way a series went, and its highest and lowest. */
function summarise(input: ReadingInput, grid: Grid, facts: EmphasisFact[]): string {
  const { rows, cols } = grid;
  const parts = [lead(input)];
  if (rows.length === 0) return parts[0]!;
  const first = rows[0]!;
  const last = rows[rows.length - 1]!;
  // The category with no value is drawn but is not one of the categories, and never the highest or lowest.
  const counted = rows.filter((row) => !row.missing).length;
  parts.push(
    grid.ordered && rows.length > 1
      ? text("chart.reading.span", { count: rows.length, from: first.name, to: last.name })
      : text(grid.flows ? "chart.reading.flows" : counted === 1 ? "chart.reading.categoriesOne" : "chart.reading.categories", { count: counted }),
  );
  if (cols.length > 1) {
    const names = cols.map((col) => col.name);
    parts.push(text("chart.reading.series", { count: cols.length, names: names.slice(0, 6).join(", ") + (names.length > 6 ? `, ${text("chart.reading.more", { count: names.length - 6 })}` : "") }));
  }
  const only = cols[0];
  const ends = only && cols.length === 1 ? only.values.filter((value): value is number => value !== null) : [];
  if (grid.ordered && only && ends.length > 1) {
    const [a, b] = [ends[0]!, ends[ends.length - 1]!];
    parts.push(text(b > a ? "chart.reading.rose" : b < a ? "chart.reading.fell" : "chart.reading.level", { measure: input.measures[0] ?? only.name, first: only.write(a), last: only.write(b) }));
  }
  // A stack reads by what each category adds up to; any other chart by its single highest and lowest point.
  const totals = input.stacked && cols.length > 1;
  const cells = totals
    ? rows.flatMap((row, r) => (row.missing ? [] : [{ name: row.name, value: cols.reduce((sum, col) => sum + (col.values[r] ?? 0), 0), write: cols[0]!.write }]))
    : cols.flatMap((col) => rows.flatMap((row, r) => (col.values[r] == null || row.missing ? [] : [{ name: cols.length > 1 ? `${row.name}, ${col.name}` : row.name, value: col.values[r]!, write: col.write }])));
  if (cells.length > 1) {
    const high = cells.reduce((a, b) => (b.value > a.value ? b : a));
    const low = cells.reduce((a, b) => (b.value < a.value ? b : a));
    parts.push(text(totals ? "chart.reading.extremesTotal" : "chart.reading.extremes", { high: `${high.name}, ${high.write(high.value)}`, low: `${low.name}, ${low.write(low.value)}` }));
  }
  for (const fact of facts) parts.push(emphasisSentence(fact, cols[0]?.write ? (value) => cols[0]!.write(value) : undefined));
  return parts.join(" ");
}

/**
 * What a chart says to someone who cannot see it: one summary sentence and a table of the rows it draws, read from
 * the option it draws. The table is bounded (`TABLE_ROWS` rows, `TABLE_COLUMNS` series) and says so in its caption and
 * in a last row. Pure: the same option and chart give the same words. `undefined` when nothing is drawn.
 */
export function readChart(input: ReadingInput): ChartReading | undefined {
  const whole = input.type === "pie" || input.type === "heatmap" || input.type === "funnel" || input.type === "treemap" || input.type === "sankey";
  const grid = whole ? wholeGrid(input) : axisGrid(input);
  if (!grid || grid.rows.length === 0 || grid.cols.length === 0) return undefined;
  const moreRows = Math.max(0, grid.rows.length - TABLE_ROWS);
  const moreColumns = Math.max(0, grid.cols.length - TABLE_COLUMNS);
  const cols = grid.cols.slice(0, TABLE_COLUMNS);
  // A click on a bar, a slice or a stage reports its category; a heatmap cell or a flow has none to report.
  const pickable = input.type !== "heatmap" && input.type !== "sankey";
  // Emphasis reads every measure (a stack, its totals): a row beyond a line says so in the cell of the value that is.
  const reads = input.emphasis && input.emphasis.length > 0 ? (input.stacked && grid.cols.length > 1 ? [{ name: "", write: grid.cols[0]!.write, values: grid.rows.map((_, r) => grid.cols.reduce((sum, col) => sum + (col.values[r] ?? 0), 0)) }] : grid.cols) : [];
  const flat = reads.flatMap((col) => grid.rows.map((row, r) => ({ name: reads.length > 1 ? `${row.name}, ${col.name}` : row.name, value: col.values[r] ?? null, ...(row.missing ? { missing: true } : {}) })));
  const facts = reads.length > 0 ? emphasisFacts(flat, flat.map((cell) => cell.value), input.emphasis!, input.splitBy || reads.length > 1 ? undefined : periodThings(input.xGrain)) : [];
  const writeFirst = (value: number) => grid.cols[0]!.write(value);
  const beyond = (c: number, r: number) => (reads.length === grid.cols.length ? facts.filter((fact) => isBeyond(grid.cols[c]!.values[r], fact.rule)).map((fact) => emphasisCell(fact.rule, writeFirst)) : []);
  const rows = grid.rows.slice(0, TABLE_ROWS).map((row, r) => ({
    header: row.name,
    cells: cols.map((col, c) => (col.values[r] == null ? "–" : facts.length > 0 ? [col.write(col.values[r]), ...beyond(c, r)].join(" ") : col.write(col.values[r]))),
    ...(pickable ? { pick: { x: row.key ?? row.name, series: cols[0]?.raw ?? "", value: cols[0]?.values[r] ?? null } } : {}),
  }));
  const number = (n: number) => numberFormat().format(n);
  const caption = [
    text("chart.table.caption", { title: input.title }),
    moreRows > 0 ? text("chart.table.rows", { shown: TABLE_ROWS, total: number(grid.rows.length) }) : "",
    moreColumns > 0 ? text("chart.table.series", { shown: TABLE_COLUMNS, total: number(grid.cols.length) }) : "",
    input.cut === "sample" ? text("chart.sampleNote", { count: number(input.limit ?? 0) }) : input.cut === "first" ? text(input.sorted === "value" ? "chart.largestNote" : "chart.firstNote", { count: number(input.limit ?? 0) }) : "",
  ]
    .filter(Boolean)
    .join(" ");
  // A funnel's table says what share of the stage before each stage kept, and the summary names its biggest drop.
  const shares = input.type === "funnel" ? funnelReading(rows) : undefined;
  const { kind, phrase } = leadParts(input);
  return {
    kind,
    phrase,
    summary: [summarise(input, grid, facts), shares?.sentence].filter(Boolean).join(" "),
    emphasis: facts,
    takeaway: input.takeaway ? chartTakeaway(input, grid, facts) : "",
    table: { caption, corner: input.xTitle ?? input.xGrain ?? columnWords(input.x), columns: cols.map((col) => ({ name: col.name })), rows: shares?.rows ?? rows, moreRows, moreColumns, moreText: moreRows > 0 ? text("chart.table.more", { count: number(moreRows) }) : "" },
  };
}

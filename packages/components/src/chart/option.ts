import { DataType, type Field } from "apache-arrow";
import { colorDistance, contrast, mixOklab } from "@surfaces-ui/tokens";
import { label as words, numberFormat } from "../locale/locale.js";
import { flowDepths, orderFlow } from "./flowOrder.js";
import { calendarCategory } from "./calendar.js";

/**
 * The basic chart types, which answer most questions and come first: bars for amounts across categories, a line or
 * an area for change over time, scatter for two measures, and a pie for a few parts of a whole.
 */
export const BASIC_CHART_TYPES = ["bar", "line", "area", "scatter", "pie"] as const;
/**
 * The other chart types, for a question a basic one cannot show: a heatmap for a measure across two dimensions, a
 * funnel for how much is left at each stage, a treemap for many parts of a whole, a sankey for flows from one set of
 * values to another. Each draws one measure, from the same query a basic chart sends.
 */
/** The id of the series that writes a funnel's stage names, which `fitToWidth` gives the room they need. */
export const FUNNEL_NAMES = "sf-funnel-names";
export const OTHER_CHART_TYPES = ["heatmap", "funnel", "treemap", "sankey"] as const;
export type ChartType = (typeof BASIC_CHART_TYPES)[number] | (typeof OTHER_CHART_TYPES)[number];
/** How one series is drawn. A chart whose series differ is a compound chart. */
export type SeriesType = "bar" | "line" | "area" | "scatter";
/** A chart drawn without x and y axes: its rows are parts, stages, cells or flows of one measure. */
export const isWholeChart = (type: ChartType): boolean => type !== "bar" && type !== "line" && type !== "area" && type !== "scatter";
export type LegendPlacement = "top" | "bottom" | "right" | "none";

export interface ChartSpecSeries {
  /** Output column holding the values. */
  column: string;
  /** Name shown in the legend and tooltip. */
  label: string;
  /** Draw this series as something other than the chart's type, e.g. a line over bars. */
  type?: SeriesType;
  /** The y axis this series is measured on. Defaults to "left". */
  axis?: "left" | "right";
  /** Series with the same stack name are stacked on each other. */
  stack?: string;
  /** Draw this series in this colour instead of the next one in the theme's order. */
  color?: string;
  /** A sum or a count: where a split has no rows for a point on the x axis, the amount there is 0, not unknown. */
  additive?: boolean;
}

export interface ChartOptionInput {
  type: ChartType;
  /** Column for the x axis (or the slice names of a pie). */
  x: string;
  series: ChartSpecSeries[];
  /** Column whose distinct values split each measure into separate series. */
  splitBy?: string;
  fields: Field[];
  /** Rows as plain chart values, keyed by column. */
  rows: Record<string, string | number | null>[];
  /** Where the legend goes. Defaults to "top" when there is more than one series, otherwise "none". */
  legend?: LegendPlacement;
  /** Stack every series that has no stack name of its own. */
  stacked?: boolean;
  /** Colours for particular values of the split column, by value. */
  splitColors?: Record<string, string>;
  /** Axis titles. */
  xTitle?: string;
  yTitle?: string;
  yRightTitle?: string;
  /** How the left axis writes its numbers. Changes the labels only, never the values. */
  yFormat?: AxisFormat;
  /**
   * "value" puts categories in order of size, largest first, unless x is a
   * date or number, whose own order is kept. "x" keeps the rows as given.
   */
  sort?: "value" | "x";
  /**
   * True when the author gave `sort` (rather than it being the default for the chart's type). A category that is a place in
   * the calendar (months) keeps calendar order unless the author asked for it by size.
   */
  sortGiven?: boolean;
  /** The rows came in an order the author gave (`orderBy`), which is kept whatever the categories look like. */
  ordered?: boolean;
  /**
   * The size of the buckets on a time axis. Ticks are then no finer than a
   * bucket: without it the axis marked days under monthly points, and hours
   * under one bucket alone.
   */
  xGrain?: keyof typeof GRAIN_MS;
  /**
   * The colour of the outline drawn round a chosen bar or slice (the theme's text colour). Given, bars and slices
   * can be marked as chosen (`chosenPoints`): the outline says so without resting on colour alone.
   */
  chosenOutline?: string;
  /**
   * Bars run across instead of up: the categories go down the left side,
   * largest at the top, and the values along the bottom. Applies only when
   * every series is a bar on one scale; otherwise it is ignored.
   */
  horizontal?: boolean;
  /** The theme's sequential colours, faint to strong, for a heatmap's cells. */
  ramp?: string[];
  /** Lines drawn across the plot at fixed values: a target, a limit, the day something changed. Charts with axes only. */
  references?: ChartReference[];
  /** The range the first measure was expected to stay in, drawn behind it; its points outside are ringed. */
  band?: ChartBandColumns;
  /** The colour of the reference lines and their labels (the theme's text colour). */
  referenceColor?: string;
  /** The colour of the ground the chart is drawn on, for a patch behind a line's name and as a colour a cell's number may take. */
  groundColor?: string;
  /** The colour of a bar or point past a flagged reference line: the theme's danger colour. */
  flagColor?: string;
  /** What the legend calls that colour for a flagged line: "Over target". Defaults to the line's label. */
  flagName?: (reference: ChartReference) => string;
  /** `false` leaves the amounts off bars, which a few bars otherwise carry. */
  valueLabels?: boolean;
  /** A column of the rows written after each bar's amount ("$599K · 49.7%"), where the bars are one series. */
  besideLabel?: { column: string; format?: AxisFormat };
  /** The theme's series colours in order: a funnel's and a flow's one colour, and what a longer palette is stepped from. */
  seriesColors?: string[];
}

/** The output columns holding an expected range, and what it is called. */
export interface ChartBandColumns {
  lower: string;
  upper: string;
  /** What the range is: "Forecast", "Usual range". */
  label: string;
  /** What a point outside it is called in the legend and to a screen reader. */
  outsideLabel: string;
}

/** The column the band's height is kept in: the stack draws it on top of the lower edge. */
const BAND_SPAN = "sf_band_span";

/** A chart shape a band can be drawn on: one unsplit, unstacked measure along x, upright. */
export function canDrawBand(input: Pick<ChartOptionInput, "type" | "splitBy" | "stacked" | "horizontal" | "series">): boolean {
  return !isWholeChart(input.type) && !input.splitBy && !input.stacked && !input.horizontal && input.series.length > 0 && !input.series[0]!.stack;
}

/** The rows whose value lies outside the range expected for them. A row with no value, or no range, is not outside it. */
export function outsideBand(rows: ChartOptionInput["rows"], column: string, band: Pick<ChartBandColumns, "lower" | "upper">): ChartOptionInput["rows"] {
  return rows.filter((row) => {
    const value = row[column];
    const lower = row[band.lower];
    const upper = row[band.upper];
    return typeof value === "number" && typeof lower === "number" && typeof upper === "number" && (value < lower || value > upper);
  });
}

/** One line across a chart at a fixed value, with a few words on it: "Target", "Price change". */
export interface ChartReference {
  /** Where the line sits: a number on the value axis, or with `axis: "x"` a category, a date or a number on the x axis. */
  value: number | string;
  /** Which axis `value` is read on. Defaults to "y", the measure's. */
  axis?: "y" | "x";
  /** What the line is. Defaults to its value. */
  label?: string;
  /**
   * Marks what passes the line: `above` for a limit that should not be passed, `below` for a floor. Those bars and
   * points are drawn in the danger colour, a line's flagged points carry their amounts, and the chart's note names them.
   */
  flag?: "above" | "below";
}

/** One bar or point past a flagged reference line. */
export interface FlaggedMark {
  /** The category, with its series when there are several: "Mar", "Mar, H1 2026". */
  name: string;
  amount: number;
}

const flagsOf = (references: ChartReference[] | undefined) =>
  (references ?? []).filter((r): r is ChartReference & { value: number; flag: "above" | "below" } => (r.axis ?? "y") === "y" && typeof r.value === "number" && r.flag !== undefined);

const pastAny = (flags: { value: number; flag: "above" | "below" }[], amount: number) => flags.some((r) => (r.flag === "above" ? amount > r.value : amount < r.value));

/**
 * What a flagged reference line marks, for the chart's note: every bar or point past it, in the rows' order. The
 * note is what says it in words, so the colour never carries it alone.
 */
export function flaggedMarks(rows: Record<string, unknown>[], x: string, xField: Field | undefined, columns: { column: string; label?: string }[], splitBy: string | undefined, reference: ChartReference): FlaggedMark[] {
  const flags = flagsOf([reference]);
  if (flags.length === 0) return [];
  const whole = rows.map((row) => categoryName((row[x] ?? null) as string | number | null, xField));
  // Months from more than one year are named with their year ("Jul 2025"): in a sentence "Jul, Feb, Mar" says nothing
  // of which year each is in, where along an axis the year stands under January.
  const months = whole.length > 0 && whole.every((name) => /^\d{4}-\d{2}-01$/.test(name)) && new Set(whole.map((name) => name.slice(0, 4))).size > 1;
  const monthYear = new Intl.DateTimeFormat("en", { month: "short", year: "numeric", timeZone: "UTC" });
  const names = months ? whole.map((name) => monthYear.format(new Date(`${name}T00:00:00Z`))) : shortDates(whole);
  const marks: FlaggedMark[] = [];
  rows.forEach((row, index) => {
    for (const { column, label } of columns) {
      const cell = row[column];
      if (cell == null || !Number.isFinite(Number(cell)) || !pastAny(flags, Number(cell))) continue;
      const of = splitBy !== undefined && row[splitBy] != null ? String(row[splitBy]) : columns.length > 1 ? label : undefined;
      marks.push({ name: of ? `${names[index]}, ${of}` : names[index]!, amount: Number(cell) });
    }
  });
  return marks;
}

/**
 * Adds the reference lines to a chart with axes: dashed, in the text colour, each named at its end. A line past the
 * data stretches the value axis to reach it, so a target above every bar is still on the chart.
 */
/**
 * Which end of a level reference line has more room for its name over labelled bars: the end whose two outermost
 * categories keep their amounts further from the line. Undefined when there is no level line or nothing to compare.
 */
export function clearerEnd(rows: Record<string, unknown>[], columns: string[], references: ChartReference[] | undefined): "start" | "end" | undefined {
  const levels = (references ?? []).filter((r) => (r.axis ?? "y") === "y" && typeof r.value === "number").map((r) => r.value as number);
  if (levels.length === 0 || rows.length < 4) return undefined;
  const gap = (some: Record<string, unknown>[]) => {
    let least = Infinity;
    for (const row of some) for (const column of columns) for (const level of levels) {
      const cell = row[column];
      if (cell != null && Number.isFinite(Number(cell))) least = Math.min(least, Math.abs(Number(cell) - level));
    }
    return least;
  };
  return gap(rows.slice(0, 2)) > gap(rows.slice(-2)) ? "start" : "end";
}

function withReferences(option: Record<string, unknown>, references: ChartReference[] | undefined, sideways: boolean, color: string | undefined, on = 0, clear?: "start" | "end", ground?: string): Record<string, unknown> {
  const series = option.series as Record<string, unknown>[] | undefined;
  if (!references || references.length === 0 || !series || series.length === 0) return option;
  // The measure's axis is the y axis, unless the bars run across.
  const valueKey = sideways ? "xAxis" : "yAxis";
  const otherKey = sideways ? "yAxis" : "xAxis";
  const onMeasure = (reference: ChartReference) => (reference.axis ?? "y") === "y";
  // A line across the measure is named above its end; one that stands on the x axis is named over its top, level, so
  // its words never lie along a bar.
  // Upright on the page: a line on the x axis, or a line on the measure when the bars run across. Before, the second
  // had its words laid along it, sideways over the bars (round 18's landing page, an average over ranked causes).
  const upright = (reference: ChartReference) => onMeasure(reference) === sideways;
  const data = references.map((reference) => ({
    [onMeasure(reference) ? valueKey : otherKey]: reference.value,
    name: reference.label ?? String(reference.value),
    // A chart on its side lists its bars from the top down, so there the line's start is its top.
    ...(upright(reference) ? { label: { position: sideways ? "start" : "end" } } : {}),
  }));
  const standing = references.some(upright);
  const gridNow = option.grid as { top?: number; right?: number } | undefined;
  // Over bars that carry their amounts a level line is named past its end, in the margin: inside the plot its name
  // sat on an amount in round after round ("turning 790 into '90'"), at whichever end it was put.
  const outside = clear !== undefined && !standing && gridNow !== undefined && (gridNow.right ?? 0) < 120;
  const onValue = references.filter((reference) => (reference.axis ?? "y") === "y" && typeof reference.value === "number").map((reference) => reference.value as number);
  const markLine = { silent: true, symbol: "none", animation: false, lineStyle: { type: "dashed", width: 1, ...(color ? { color } : {}) }, label: outside ? { formatter: "{b}", position: "end", width: 84, overflow: "break", lineHeight: 15, ...(color ? { color } : {}) } : { formatter: "{b}", position: clear === "start" ? "insideStartTop" : "insideEndTop", ...(color ? { color } : {}), ...(clear && ground ? { backgroundColor: ground, padding: [1, 4] } : {}) }, data };
  const stretch = (axis: unknown) =>
    onValue.length === 0 || typeof axis !== "object" || axis === null
      ? axis
      : { ...axis, max: (extent: { max: number }) => (Math.max(...onValue) > extent.max ? Math.max(...onValue) * 1.05 : null), min: (extent: { min: number }) => (Math.min(...onValue) < extent.min ? Math.min(...onValue) - Math.abs(Math.min(...onValue)) * 0.05 : null) };
  const axes = option[valueKey];
  const grid = gridNow;
  return { ...option, ...(standing && grid ? { grid: { ...grid, top: (grid.top ?? 0) + 16 } } : outside && grid ? { grid: { ...grid, right: Math.max(grid.right ?? 0, 100) } } : {}), [valueKey]: Array.isArray(axes) ? [stretch(axes[0]), ...axes.slice(1)] : stretch(axes), series: series.map((one, index) => (index === on ? { ...one, markLine } : one)) };
}

/**
 * An axis title sits a fixed gap beyond the tick labels, wherever they end. A gap measured from the axis line
 * suits one width of label only: beside two-digit ticks the title ran off the chart's edge.
 */
const TITLE_CLEAR = { nameGap: 8, nameMoveOverlap: true } as const;

/** True when a chart of this shape can be turned on its side: bars only, on one scale. */
export function canTurnSideways(type: ChartType, series: { type?: SeriesType; axis?: "left" | "right" }[]): boolean {
  return series.length > 0 && series.every((s) => (s.type ?? type) === "bar" && s.axis !== "right");
}

/** True when a column's values have an order of their own: dates, times and numbers. */
export function isOrdered(field: Field | undefined): boolean {
  if (!field) return false;
  return DataType.isTimestamp(field.type) || DataType.isDate(field.type) || DataType.isInt(field.type) || DataType.isFloat(field.type) || DataType.isDecimal(field.type);
}

/** What a category with no value is called on a chart: "No value", never the engine's "null". Empty text counts as no value. */
export const noValueName = (): string => words("chart.noValue");
const isBlank = (value: unknown): boolean => value == null || (typeof value === "string" && value.trim() === "");

/**
 * The order categories are drawn in when sorted by size: by the total of the
 * first measure across every series, largest first. Sorting by the total
 * keeps a stacked or grouped chart in one order for all its series.
 */
export function categoriesBySize(rows: Record<string, string | number | null>[], x: string, measure: string): string[] {
  const totals = new Map<string, number>();
  for (const row of rows) {
    const key = String(row[x] ?? noValueName());
    totals.set(key, (totals.get(key) ?? 0) + (Number(row[measure]) || 0));
  }
  // A category with no value goes last whatever its size: it is not one of the things being ranked.
  const none = noValueName();
  return [...totals.entries()].sort((a, b) => Number(a[0] === none) - Number(b[0] === none) || b[1] - a[1]).map(([key]) => key);
}

/** The shortest a bucket of each grain can be, in milliseconds: the least gap between ticks on its axis. */
const DAY_MS = 86_400_000;
const GRAIN_MS = { minute: 60_000, hour: 3_600_000, day: DAY_MS, week: 7 * DAY_MS, month: 28 * DAY_MS, quarter: 89 * DAY_MS, year: 365 * DAY_MS };

type AxisType = "category" | "time" | "value";

function axisType(field: Field | undefined, scatter: boolean): AxisType {
  if (!field) return "category";
  if (DataType.isTimestamp(field.type) || DataType.isDate(field.type)) return "time";
  const numeric = DataType.isInt(field.type) || DataType.isFloat(field.type) || DataType.isDecimal(field.type);
  return numeric && scatter ? "value" : "category";
}

const compact = () => numberFormat({ notation: "compact", maximumFractionDigits: 1 });
const fraction = () => numberFormat({ maximumSignificantDigits: 2 });
/**
 * A number on an axis: 12K, 1.5M, in full under ten thousand (1,200, which bars labelled "1,205" sit beside; "1.2K"
 * there read as two ways of writing one number), and for a value under one enough digits to tell the ticks apart.
 */
/** An axis whose ticks reach ten thousand writes every tick short (3K, 6K, 9K, 12K): "9,000" under "12K" was two ways of writing on one axis. `fitToWidth` swaps it in once the axis's range is known. */
export const axisNumberShort = (value: number) => (value !== 0 && Math.abs(value) < 1 ? fraction().format(value) : compact().format(value));
export const axisNumber = (value: number) =>
  value !== 0 && Math.abs(value) < 1 ? fraction().format(value) : Math.abs(value) < 10_000 ? numberFormat({ maximumFractionDigits: 1 }).format(value) : compact().format(value);

export type AxisFormat = "number" | "compact" | "currency" | "percent";
const percent = () => numberFormat({ style: "percent", maximumSignificantDigits: 2 });
const money = () => numberFormat({ style: "currency", currency: "USD", notation: "compact", maximumSignificantDigits: 3 });
/** A number on an axis in a measure's own format: 6% rather than 0.06, $1.2M rather than 1.2M. */
export const axisFormatter = (format: AxisFormat | undefined): ((value: number) => string) =>
  format === "percent" ? (value) => percent().format(value) : format === "currency" ? (value) => money().format(value) : axisNumber;

const exactPercent = () => numberFormat({ style: "percent", maximumFractionDigits: 1 });
const exactMoney = () => numberFormat({ style: "currency", currency: "USD", maximumFractionDigits: 2 });
const exact = () => numberFormat({ maximumFractionDigits: 2 });
/**
 * A value in a tooltip, where a person reads one number closely: in full rather than compact, rounded to what can be
 * told apart (6.1%, $1,234.50, 1,234.57, 0.0123), in the measure's own format. Changes the text only, never the value.
 */
export const tooltipFormatter =
  (format: AxisFormat | undefined) =>
  (value: unknown): string => {
    const n = typeof value === "number" ? value : Number(value);
    if (value == null || value === "" || !Number.isFinite(n)) return value == null ? "–" : String(value);
    if (format === "percent") return exactPercent().format(n);
    if (format === "currency") return exactMoney().format(n);
    return n !== 0 && Math.abs(n) < 1 ? fraction().format(n) : exact().format(n);
  };

/**
 * Amounts written on a chart's bars, all to the same number of decimals: "16.87, 17.8, 5.14" over three bars read as
 * careless. Whole numbers stay whole; otherwise one decimal from ten up and two below it. Money and shares keep the
 * tooltip's form.
 */
export function evenFormatter(format: AxisFormat | undefined, amounts: number[]): (value: unknown) => string {
  if (format === "percent") return tooltipFormatter(format);
  const finite = amounts.filter((n) => Number.isFinite(n));
  if (format === "currency") {
    // Money from a thousand up is written to the dollar: "$598,864.00" over a bar ran off the chart's edge.
    if (finite.length === 0 || Math.max(...finite.map((n) => Math.abs(n))) < 1000) return tooltipFormatter(format);
    const dollars = numberFormat({ style: "currency", currency: "USD", maximumFractionDigits: 0 });
    return (value) => {
      const n = typeof value === "number" ? value : Number(value);
      return value == null || value === "" || !Number.isFinite(n) ? "" : dollars.format(n);
    };
  }
  if (finite.length === 0 || finite.every((n) => Number.isInteger(n))) return tooltipFormatter(format);
  const top = Math.max(...finite.map((n) => Math.abs(n)));
  const digits = top >= 1000 ? 0 : top >= 10 ? 1 : 2;
  const even = numberFormat({ minimumFractionDigits: digits, maximumFractionDigits: digits });
  return (value) => {
    const n = typeof value === "number" ? value : Number(value);
    return value == null || value === "" || !Number.isFinite(n) ? "" : even.format(n);
  };
}

function legendOption(placement: LegendPlacement): Record<string, unknown> {
  if (placement === "none") return { show: false };
  if (placement === "right") return { type: "scroll", orient: "vertical", right: 0, top: "middle" };
  return { type: "scroll", [placement]: 0 };
}

/**
 * True when the last points of every series are far enough apart for a label
 * at each end to be read. Lines that finish close together keep the legend.
 */
function endsApart(series: Record<string, unknown>[], dataset: unknown, rows: Record<string, string | number | null>[]): boolean {
  const sets = Array.isArray(dataset) ? (dataset as { source?: Record<string, string | number | null>[] }[]) : undefined;
  const ends: number[] = [];
  let low = Infinity;
  let high = -Infinity;
  for (const item of series) {
    const column = (item.encode as { y: string }).y;
    const source = sets ? (sets[item.datasetIndex as number]?.source ?? []) : rows;
    const values = source.map((row) => Number(row[column])).filter((v) => Number.isFinite(v));
    if (values.length === 0) return false;
    ends.push(values.at(-1)!);
    low = Math.min(low, ...values);
    high = Math.max(high, ...values);
  }
  const room = (high - Math.min(low, 0)) * 0.08;
  const sorted = [...ends].sort((a, b) => a - b);
  return sorted.every((value, i) => i === 0 || value - sorted[i - 1]! >= room);
}

/**
 * The rows a chart cannot place: those with no x, on a time or number axis. (A category axis draws them under
 * "null".) They are left out of the option whole, since a point that is not drawn must not size the y axis:
 * a count of the rows with no date would otherwise flatten the line of every week that has one.
 */
export function rowsWithoutX(input: Pick<ChartOptionInput, "type" | "x" | "series" | "fields" | "rows">): ChartOptionInput["rows"] {
  if (isWholeChart(input.type)) return [];
  const kinds = input.series.map((s) => s.type ?? input.type);
  const xType = axisType(input.fields.find((f) => f.name === input.x), kinds.every((k) => k === "scatter"));
  return xType === "category" ? [] : input.rows.filter((row) => row[input.x] == null);
}

/**
 * Builds an ECharts option from query rows. Pure, so it can be tested and
 * reused on a server or by an agent. Colours and fonts come from the theme
 * passed to `echarts.init`, not from here.
 */
export function buildChartOption(given: ChartOptionInput): Record<string, unknown> {
  const unplaced = rowsWithoutX(given);
  const placed = unplaced.length > 0 ? { ...given, rows: given.rows.filter((row) => row[given.x] != null) } : given;
  const { type, x, splitBy } = placed;
  const xField = placed.fields.find((f) => f.name === x);
  // Months are not sized: a category that is a place in the calendar ("03", "2025-03", "Mar") keeps calendar order, unless the author asked for size.
  const calendar = !placed.ordered && !isWholeChart(type) && type !== "scatter" && axisType(xField, false) === "category" ? calendarCategory(placed.rows.map((row) => row[x] ?? null), x) : undefined;
  const calendarOrder = !!calendar && !(placed.sortGiven && placed.sort === "value");
  const input = calendarOrder ? { ...placed, sort: "x" as const } : placed;
  // A date or number axis is drawn in its own order, whatever order the rows arrived in.
  const byX = !isWholeChart(type) && isOrdered(xField) && input.sort === "value";
  // A missing category is drawn under its own name rather than dropped from the axis.
  const named = !isWholeChart(type) && type !== "scatter" && !isOrdered(xField) && axisType(xField, false) === "category" ? input.rows.map((row) => (isBlank(row[x]) ? { ...row, [x]: noValueName() } : row)) : input.rows;
  let rows = byX ? [...input.rows].sort((a, b) => (typeof a[x] === "number" && typeof b[x] === "number" ? a[x] - b[x] : String(a[x]).localeCompare(String(b[x])))) : named;
  // A calendar category is in calendar order whatever order the rows came in; a category with no value goes last.
  if (calendar && calendarOrder) {
    const place = (row: Record<string, string | number | null>) => (row[x] == null || row[x] === noValueName() ? Number.MAX_SAFE_INTEGER : calendar.order(row[x]!));
    rows = rows.map((row, at) => [row, at] as const).sort((a, b) => (place(a[0]) < place(b[0]) ? -1 : place(a[0]) > place(b[0]) ? 1 : a[1] - b[1])).map(([row]) => row);
  }

  if (type === "heatmap" || type === "funnel" || type === "treemap" || type === "sankey") return otherChartOption({ ...input, type, rows });

  if (type === "pie") {
    const measure = input.series[0];
    return {
      tooltip: { trigger: "item", valueFormatter: tooltipFormatter(input.yFormat) },
      legend: legendOption(input.legend ?? "bottom"),
      series: [
        {
          type: "pie",
          name: measure?.label ?? "",
          radius: ["45%", "72%"],
          center: ["50%", "45%"],
          label: { show: rows.length <= 8 },
          data: measure ? rows.map((row) => ({ name: String(row[x] ?? noValueName()), value: row[measure.column] })) : [],
        },
      ],
    };
  }

  const kinds = input.series.map((s) => s.type ?? type);
  const xType = axisType(xField, kinds.every((k) => k === "scatter"));
  const sideways = !!input.horizontal && canTurnSideways(type, input.series);
  // On its side, the category axis is the vertical one and the value axis the horizontal one.
  const at = (category: string, value: string) => (sideways ? { x: value, y: category } : { x: category, y: value });
  const large = rows.length > 2000 ? { large: true, sampling: "lttb", showSymbol: false } : {};
  const hasRight = input.series.some((s) => s.axis === "right");
  const shape = (measure: ChartSpecSeries): Record<string, unknown> => {
    const kind = measure.type ?? type;
    const stack = measure.stack ?? (input.stacked && kind !== "scatter" ? `stack-${measure.axis ?? "left"}-${kind}` : undefined);
    return {
      type: kind === "area" ? "line" : kind,
      ...(kind === "area" ? { areaStyle: { opacity: 0.18 }, showSymbol: false } : {}),
      ...(stack ? { stack } : {}),
      ...(hasRight ? { yAxisIndex: measure.axis === "right" ? 1 : 0 } : {}),
      tooltip: { valueFormatter: tooltipFormatter(measure.axis === "right" ? undefined : input.yFormat) },
      ...large,
    };
  };
  const painted = (color: string | undefined) => (color ? { itemStyle: { color }, lineStyle: { color } } : {});
  // A chosen bar keeps its colour and gains an outline in the text colour. `selectedMode` only makes the state
  // available: which bars are chosen is the page's to say (`chosenPoints`), not the chart's.
  const choosable = (kind: string) => (input.chosenOutline && kind === "bar" ? { selectedMode: "multiple", select: { itemStyle: { borderColor: input.chosenOutline, borderWidth: 2 } } } : {});

  let series: Record<string, unknown>[];
  let dataset: Record<string, unknown> | Record<string, unknown>[];
  if (splitBy) {
    // One dataset per distinct value of the split column, one series per (value, measure).
    const groups = new Map<string, Record<string, string | number | null>[]>();
    for (const row of rows) {
      const key = String(row[splitBy] ?? noValueName());
      const group = groups.get(key);
      if (group) group.push(row);
      else groups.set(key, [row]);
    }
    const keys = [...groups.keys()];
    dataset = keys.map((key) => ({ source: groups.get(key) }));
    series = keys.flatMap((key, datasetIndex) =>
      input.series.map((measure) => ({
        ...shape(measure),
        ...choosable(measure.type ?? type),
        ...painted(input.splitColors?.[key]),
        name: input.series.length > 1 ? `${key} · ${measure.label}` : key,
        datasetIndex,
        encode: at(x, measure.column),
      })),
    );
    // A line joins the points it has, so a group with no rows on some days drew a slope across them ("invents a
    // slope across days with no data"). Each group gets every point the others have: 0 for a sum or a count, and a
    // break in the line for anything else.
    const points = [...new Set(rows.map((row) => row[x]))];
    if (keys.length > 1 && kinds.every((k) => k === "line" || k === "area")) {
      // Names stay in the order the rows gave them; days and numbers are put in their own order.
      if (xType !== "category") points.sort((a, b) => (typeof a === "number" && typeof b === "number" ? a - b : String(a) < String(b) ? -1 : 1));
      const order = new Map(points.map((point, i) => [point, i]));
      const blank = Object.fromEntries(input.series.map((measure) => [measure.column, measure.additive ? 0 : null]));
      dataset = keys.map((key) => {
        const own = groups.get(key)!;
        const had = new Set(own.map((row) => row[x]));
        if (had.size === points.length) return { source: own };
        return { source: [...own, ...points.filter((point) => !had.has(point)).map((point) => ({ ...blank, [x]: point, [splitBy]: key }))].sort((a, b) => order.get(a[x] ?? null)! - order.get(b[x] ?? null)!) };
      });
    }
  } else {
    dataset = { source: rows };
    series = input.series.map((measure) => ({ ...shape(measure), ...choosable(measure.type ?? type), ...painted(measure.color), name: measure.label, encode: at(x, measure.column) }));
  }

  // Up to four lines are named at their ends, where the eye already is, instead of in a legend.
  const direct =
    input.legend === undefined && series.length >= 2 && series.length <= 4 && kinds.every((k) => k === "line") && !input.stacked && !hasRight && endsApart(series, dataset, rows);
  // A few bars carry their amounts, so a reader gets the number and not only the height (reviewers marked down charts
  // that could be read only off the axis). Stacked bars and crowded charts are left to the axis and the table.
  const valueColumn = (s: Record<string, unknown>) => (s.encode as { x: string; y: string })[sideways ? "x" : "y"];
  let labelled = false;
  // A few stacked bars carry each segment's amount inside it: a single bar of shares otherwise sent the reader to a
  // sentence underneath for its numbers. A segment too small for its number goes without.
  const labels = input.valueLabels !== false;
  if (labels && xType === "category" && series.length > 1 && series.length <= 5 && series.every((s) => s.type === "bar" && s.stack) && rows.length <= 6) {
    const written = tooltipFormatter(input.yFormat);
    series = series.map((s) => ({
      ...s,
      label: {
        show: true,
        position: "inside",
        formatter: (p: { data?: unknown; value?: unknown }) => {
          const row = (p.data ?? p.value) as Record<string, unknown> | null;
          const cell = row !== null && typeof row === "object" ? row[valueColumn(s)] : null;
          const amount = cell == null ? Number.NaN : Number(cell);
          return Number.isFinite(amount) && amount !== 0 ? written(amount) : "";
        },
      },
      labelLayout: { hideOverlap: true },
    }));
  }
  if (labels && xType === "category" && series.length > 0 && series.every((s) => s.type === "bar" && !s.stack) && rows.length <= 24) {
    // Whole amounts, not the axis's short ones: "1.2K" over the tallest bar hid the figure that mattered most.
    const written = evenFormatter(input.yFormat, series.flatMap((s) => rows.map((row) => (row[valueColumn(s)] == null ? Number.NaN : Number(row[valueColumn(s)])))));
    labelled = true;
    // A second figure for each bar, from a column no series draws: a rate beside the amount it is a rate of.
    const beside = input.besideLabel && series.length === 1 ? input.besideLabel : undefined;
    const also = beside ? tooltipFormatter(beside.format) : undefined;
    const short = axisFormatter(input.yFormat);
    series = series.map((s) => ({
      ...s,
      label: {
        show: true,
        position: sideways ? "right" : "top",
        ...(input.referenceColor ? { color: input.referenceColor } : {}),
        formatter: (p: { data?: unknown; value?: unknown }) => {
          const row = (p.data ?? p.value) as Record<string, unknown> | null;
          const cell = row !== null && typeof row === "object" ? row[valueColumn(s)] : null;
          const amount = cell == null ? Number.NaN : Number(cell);
          if (!Number.isFinite(amount)) return "";
          const more = beside && also && row !== null && typeof row === "object" && row[beside.column] != null && Number.isFinite(Number(row[beside.column])) ? ` \u00B7 ${also(Number(row[beside.column]))}` : "";
          // Beside a second figure the amount is written short, as the axis writes it, so the two fit over a bar.
          return more ? `${short(amount)}${more}` : written(amount);
        },
      },
      labelLayout: { hideOverlap: true },
    }));
  }
  if (direct) series = series.map((s) => ({ ...s, endLabel: { show: true, formatter: "{a}", distance: 6 }, labelLayout: { moveOverlap: "shiftY" } }));
  const legend = input.legend ?? (direct ? "none" : series.length > 1 ? "top" : "none");
  const band = input.band && canDrawBand(input) && !Array.isArray(dataset) ? input.band : undefined;
  const measured = series.map((one) => String(one.name));
  if (band) {
    const first = input.series[0]!;
    // The range is a filled strip between two edges: the lower edge is drawn with no ink and the strip stacked on it.
    // `stackStrategy: "all"` keeps that true below zero, where the default would stack the two apart.
    dataset = { source: rows.map((row) => ({ ...row, [BAND_SPAN]: typeof row[band.lower] === "number" && typeof row[band.upper] === "number" ? (row[band.upper] as number) - (row[band.lower] as number) : null })) };
    const edge = { type: "line", stack: "sf-band", stackStrategy: "all", symbol: "none", silent: true, animation: false, lineStyle: { opacity: 0 }, z: 1, ...(input.referenceColor ? { itemStyle: { color: input.referenceColor } } : {}) };
    const strip = { ...edge, areaStyle: { opacity: 0.14, ...(input.referenceColor ? { color: input.referenceColor } : {}) } };
    const write = { valueFormatter: tooltipFormatter(input.yFormat) };
    series = [
      { ...edge, name: `${band.label} (low)`, encode: at(x, band.lower), tooltip: write },
      // The tooltip gives the upper edge, not the strip's height.
      { ...strip, name: `${band.label} (high)`, encode: { ...at(x, BAND_SPAN), tooltip: band.upper }, tooltip: write },
      ...series,
      // A ring round each point outside the range: a shape, so it does not rest on colour.
      {
        type: "scatter",
        name: band.outsideLabel,
        silent: true,
        animation: false,
        tooltip: { show: false },
        symbol: "circle",
        symbolSize: 16,
        z: 5,
        itemStyle: { color: "transparent", borderWidth: 2, ...(input.referenceColor ? { borderColor: input.referenceColor } : {}) },
        data: outsideBand(rows, first.column, band).map((row) => [row[x], row[first.column]]),
      },
    ];
  }
  const categories = input.sort === "value" && !isOrdered(xField) && input.series[0] ? categoriesBySize(rows, x, input.series[0].column) : calendarOrder && !isOrdered(xField) ? [...new Set(rows.map((row) => String(row[x] ?? noValueName())))] : undefined;
  // A zoom bar earns its space only when there are too many points to read at once.
  const zoom = new Set(rows.map((row) => row[x])).size > 60;
  const valueAxis = (name: string | undefined, right: boolean) => ({
    type: "value",
    name,
    nameLocation: "middle",
    ...TITLE_CLEAR,
    position: right ? "right" : "left",
    // A second axis has its own scale, so its grid lines would not line up with the first.
    splitLine: { show: !right },
    // Numbers along the bottom of bars on their side sit in one row: one that would touch the next is left out.
    axisLabel: { formatter: right ? axisNumber : axisFormatter(input.yFormat), hideOverlap: true },
  });
  // What passes a flagged line is drawn in the danger colour, and the legend names that colour.
  const flags = flagsOf(input.references);
  // A colour worked out for each mark hides the series' own colour from the legend, so the legend is told it.
  const legendColors: Record<string, unknown>[] = [];
  if (flags.length > 0 && input.flagColor) {
    const flagColor = input.flagColor;
    const amountOf = (one: Record<string, unknown>, p: { data?: unknown; value?: unknown }) => {
      const row = (p.data ?? p.value) as Record<string, unknown> | null;
      const cell = row !== null && typeof row === "object" ? row[valueColumn(one)] : null;
      return cell == null ? Number.NaN : Number(cell);
    };
    const whole = tooltipFormatter(input.yFormat);
    const drawnMarks = series.filter((one) => one.type === "bar" || one.type === "line");
    // One series has no other use for colour, so its marks past the line take the danger colour. With several, only
    // the last one's do (the current period, listed last): the others keep the colour that says whose mark it is.
    const flagged = drawnMarks[drawnMarks.length - 1];
    // A series is never drawn in the flag colour or one a reader would take for it, or every mark would look past the line.
    const mistaken = (color: string) => {
      try {
        return color.toLowerCase() === flagColor.toLowerCase() || colorDistance(color, flagColor) < 15;
      } catch {
        return false;
      }
    };
    const palette = (input.seriesColors ?? []).filter((color) => !mistaken(color));
    series = series.map((one, index) => {
      if (one.type !== "bar" && one.type !== "line") return one;
      const given = (one.itemStyle as { color?: unknown } | undefined)?.color;
      const own = typeof given === "string" && !mistaken(given) ? given : palette.length > 0 ? palette[index % palette.length] : undefined;
      if (own && typeof one.name === "string") legendColors.push({ name: one.name, itemStyle: { color: own } });
      const painted = own ? { itemStyle: { ...(one.itemStyle as object | undefined), color: own }, ...(one.type === "line" ? { lineStyle: { ...(one.lineStyle as object | undefined), color: own } } : {}) } : {};
      if (one !== flagged) return { ...one, ...painted };
      const shown = (one.label as { show?: boolean } | undefined)?.show === true;
      // The amounts past the line are written heavier in the flag colour; a line's flagged points carry theirs too.
      const written = (p: { data?: unknown; value?: unknown }) => {
        const amount = amountOf(one, p);
        if (!Number.isFinite(amount)) return "";
        return pastAny(flags, amount) ? `{past|${whole(amount)}}` : shown ? whole(amount) : "";
      };
      const label = input.valueLabels === false && one.type === "bar" ? {} : { label: { ...(one.label as object | undefined), show: true, position: (one.label as { position?: string } | undefined)?.position ?? "top", ...(input.referenceColor ? { color: input.referenceColor } : {}), formatter: written, rich: { past: { color: flagColor, fontWeight: 700 } } }, labelLayout: { hideOverlap: true } };
      const color = (p: { data?: unknown; value?: unknown }) => (pastAny(flags, amountOf(one, p)) ? flagColor : own);
      return { ...one, ...painted, ...(one.type === "line" ? { showSymbol: true } : {}), itemStyle: { ...(one.itemStyle as object | undefined), color }, ...label };
    });
    // The flag colour gets a legend entry of its own, or a reader meets a colour the legend does not name.
    for (const reference of flags) {
      const said = input.flagName?.(reference) ?? reference.label ?? String(reference.value);
      // With several series the entry says whose marks it colours: "H1 2026, over target 800 days".
      const name = drawnMarks.length > 1 && typeof flagged?.name === "string" ? `${flagged.name}, ${said.charAt(0).toLowerCase()}${said.slice(1)}` : said;
      series = [...series, { type: "line", name, data: [], showSymbol: false, itemStyle: { color: flagColor }, lineStyle: { color: flagColor, width: 0 } }];
      legendColors.push({ name, itemStyle: { color: flagColor }, icon: "roundRect" });
    }
  }
  // Over labelled bars a line's name goes to the end where the bars' own numbers are further from it, and onto a
  // patch of the ground, so it is never printed through a bar's amount.
  const clear = labelled && !sideways ? clearerEnd(rows, series.filter((one) => one.encode !== undefined).map(valueColumn), input.references) : undefined;
  const drawn = cartesian();
  const drawnLegend = drawn.legend as Record<string, unknown> | undefined;
  // A flagged chart always has its legend: the flag colour is named there.
  const told = legendColors.length > 0 && drawnLegend && !Array.isArray(drawnLegend) ? { ...drawn, legend: { ...legendOption("top"), ...(drawnLegend.show === false ? {} : drawnLegend), data: legendColors }, grid: { ...(drawn.grid as object), top: Math.max(36, (drawn.grid as { top?: number }).top ?? 0) } } : drawn;
  return withReferences(told, input.references, sideways, input.referenceColor, band ? 2 : 0, clear, input.groundColor);
  function cartesian(): Record<string, unknown> {
   const long = longPalette(input.seriesColors ?? [], input.groundColor, input.referenceColor, series.length);
   return {
    // Times come from the engine in UTC (a month bucket is midnight UTC on the 1st). Drawn in the
    // viewer's own zone they would land on the last day of the month before.
    useUTC: true,
    dataset,
    // The margins are what is left around the plot, its tick labels and its axis titles together: the plot shrinks
    // until all three fit, however wide the tick labels turn out to be.
    grid: {
      left: 8,
      // Bars on their side carry their amounts past their ends: the longest bar's needs room inside the chart.
      // A line named at its end needs room for the whole name: "investigated: not" was a name cut at the chart's edge.
      right: legend === "right" ? 140 : direct ? Math.min(260, Math.max(64, 16 + 7 * Math.max(...series.map((one) => String(one.name ?? "").length)))) : sideways && labelled ? 48 : 16,
      top: legend === "top" ? 36 : 16,
      bottom: (zoom && !sideways ? 40 : 8) + (legend === "bottom" ? 28 : 0),
      outerBoundsMode: "same",
      outerBoundsContain: "all",
    },
    ...(long.length > (input.seriesColors?.length ?? 0) ? { color: long } : {}),
    tooltip: { trigger: kinds.every((k) => k === "scatter") ? "item" : "axis" },
    // With a band, the legend names the measures only: the band is explained beneath the chart.
    legend: band ? { ...legendOption(legend), data: measured } : legendOption(legend),
    ...(sideways
      ? {
          // The largest bar at the top, where reading starts; the values along the bottom from zero.
          yAxis: { type: xType, ...(xType === "category" && categories ? { data: categories } : {}), inverse: true, name: input.xTitle, nameLocation: "start", nameGap: 8, axisLabel: { hideOverlap: true, ...(xType === "category" ? { interval: 0 } : {}) } },
          xAxis: { ...valueAxis(input.yTitle, false), position: "bottom" },
        }
      : {
          xAxis: {
            type: xType,
            ...(xType === "category" && categories ? { data: categories } : {}),
            ...(xType === "time" && input.xGrain ? { minInterval: GRAIN_MS[input.xGrain] } : {}),
            name: input.xTitle ?? (xType === "value" ? x : undefined),
            nameLocation: "middle",
            ...TITLE_CLEAR,
            // A category axis tries every label (ECharts otherwise skips some on a guess) and hides only those that collide.
            axisLabel: { hideOverlap: true, ...(xType === "category" ? { interval: 0 } : {}) },
          },
          yAxis: hasRight ? [valueAxis(input.yTitle, false), valueAxis(input.yRightTitle, true)] : valueAxis(input.yTitle, false),
        }),
    dataZoom: !zoom ? [] : sideways ? [{ type: "inside", yAxisIndex: 0 }, { type: "slider", yAxisIndex: 0, width: 18, right: 8 }] : [{ type: "inside" }, { type: "slider", height: 18, bottom: legend === "bottom" ? 32 : 8 }],
    series,
   };
  }
}

/** A value on a category axis, as a person reads it: a date for a time (the engine's buckets are UTC), else its text. */
export function categoryName(value: string | number | null, field: Field | undefined, grain?: keyof typeof GRAIN_MS): string {
  if (value == null) return noValueName();
  // A time arrives as ISO text: a day is named by its date, and a bucket by as much of it as its grain keeps ("2026-03" for a month).
  if (typeof value === "string" && field && (DataType.isTimestamp(field.type) || DataType.isDate(field.type)) && /^\d{4}-\d{2}-\d{2}T/.test(value)) {
    if (grain === "year") return value.slice(0, 4);
    if (grain === "month" || grain === "quarter") return value.slice(0, 7);
    return /T00:00:00(\.0+)?Z?$/.test(value) || grain === "day" || grain === "week" ? value.slice(0, 10) : value;
  }
  if (typeof value === "number" && field && (DataType.isTimestamp(field.type) || DataType.isDate(field.type))) return new Date(value).toISOString().slice(0, 10);
  return String(value);
}

/**
 * The distinct values of a column: in their own order when they have one (dates, numbers), largest first by the
 * measure when `measure` is given, and otherwise in the order the rows give them (which the engine sorted).
 */
function valuesOf(rows: ChartOptionInput["rows"], column: string, field: Field | undefined, measure: string | undefined): (string | number | null)[] {
  const seen = [...new Map(rows.map((row) => [row[column] ?? null, row[column] ?? null])).values()];
  if (isOrdered(field)) return seen.sort((a, b) => (typeof a === "number" && typeof b === "number" ? a - b : String(a).localeCompare(String(b))));
  if (!measure) return seen;
  const order = categoriesBySize(rows, column, measure);
  return seen.sort((a, b) => order.indexOf(String(a ?? noValueName())) - order.indexOf(String(b ?? noValueName())));
}

/**
 * The colour a heat map's number is written in over its own cell: whichever of the ramp's two ends, the text colour
 * and the ground stands out most from the cell's colour. Taking the ramp's far end alone left the numbers in the
 * middle of the ramp close to unreadable, on a light ground and on a dark one.
 */
export function cellInk(ramp: string[], share: number, others: (string | undefined)[] = []): string | undefined {
  const first = ramp[0];
  const last = ramp[ramp.length - 1];
  if (first === undefined || last === undefined) return undefined;
  const far = share < 0.5 ? last : first;
  try {
    const at = Math.min(Math.max(share, 0), 1) * (ramp.length - 1);
    const from = ramp[Math.floor(at)]!;
    const cell = mixOklab(from, ramp[Math.min(ramp.length - 1, Math.floor(at) + 1)]!, at - Math.floor(at));
    let best = far;
    for (const ink of [first, last, ...others]) if (ink && contrast(ink, cell) > contrast(best, cell)) best = ink;
    return best;
  } catch {
    // A colour that is not a hex value cannot be measured; the far end is the old answer.
    return far;
  }
}

/**
 * Dates along a heat map, no longer than they need to be: months as `2026-03` when every one is the first of its
 * month, years as `2026` when every one is the first of January. Whole dates under narrow columns ran into each other.
 */
export function shortDates(names: string[]): string[] {
  if (names.length === 0 || !names.every((name) => /^\d{4}-\d{2}-\d{2}$/.test(name))) return names;
  if (names.every((name) => name.endsWith("-01-01"))) return names.map((name) => name.slice(0, 4));
  if (names.every((name) => name.endsWith("-01"))) {
    // More than a year of months reads as months under their years ("Jan" over "2025"), not as a run of codes.
    const years = new Set(names.map((name) => name.slice(0, 4)));
    if (names.length <= 12 && years.size === 1) return names.map((name) => name.slice(0, 7));
    const month = new Intl.DateTimeFormat("en", { month: "short", timeZone: "UTC" });
    return names.map((name, index) => {
      const short = month.format(new Date(`${name}T00:00:00Z`));
      return index === 0 || name.slice(5, 7) === "01" ? `${short}\n${name.slice(0, 4)}` : short;
    });
  }
  return names;
}

/**
 * The option for a chart drawn without axes, from one measure (the first series): a heatmap (x across, `splitBy`
 * down, the measure as colour on the theme's sequential ramp), a funnel (x as stages), a treemap (x as parts, grouped
 * by `splitBy` when given) or a sankey (flows from x to `splitBy`, which it needs).
 */
function otherChartOption(input: ChartOptionInput & { type: "heatmap" | "funnel" | "treemap" | "sankey" }): Record<string, unknown> {
  const { type, x, splitBy, rows } = input;
  const measure = input.series[0];
  const format = tooltipFormatter(input.yFormat);
  const xField = input.fields.find((f) => f.name === x);
  const splitField = splitBy ? input.fields.find((f) => f.name === splitBy) : undefined;
  const value = (row: Record<string, string | number | null>) => (measure ? row[measure.column] : null);
  const name = measure?.label ?? "";
  if (!measure) return { series: [] };

  if (type === "heatmap") {
    // Weekdays, hours and the like keep the order the rows give them; by size only when asked for.
    const bySize = input.sort === "value" ? measure.column : undefined;
    const across = valuesOf(rows, x, xField, bySize);
    const down = splitBy ? valuesOf(rows, splitBy, splitField, bySize) : [null];
    const at = (list: (string | number | null)[], v: string | number | null) => list.findIndex((item) => item === (v ?? null));
    const data = rows.map((row) => [at(across, row[x] ?? null), splitBy ? at(down, row[splitBy] ?? null) : 0, value(row)]);
    const numbers = rows.map((row) => Number(value(row))).filter((n) => Number.isFinite(n));
    const cells = across.length * down.length;
    const low = numbers.length ? Math.min(0, ...numbers) : 0;
    const high = numbers.length ? Math.max(...numbers) : 1;
    const cellText = axisFormatter(input.yFormat);
    const filled = new Set(data.filter((cell) => cell[2] != null).map((cell) => `${cell[0]},${cell[1]}`));
    const empty = across.flatMap((_, column) => down.map((_, row) => [column, row])).filter(([column, row]) => !filled.has(`${column},${row}`));
    // A cell's number is written in the ramp's far end, so it reads on a faint cell and on a strong one.
    const ink = (v: unknown) => {
      const ramp = input.ramp;
      if (!ramp?.length || !Number.isFinite(Number(v)) || high === low) return undefined;
      return cellInk(ramp, (Number(v) - low) / (high - low), [input.referenceColor, input.groundColor]);
    };
    return {
      useUTC: true,
      tooltip: { trigger: "item", valueFormatter: format },
      grid: { left: 8, right: 16, top: 16, bottom: 56, outerBoundsMode: "same", outerBoundsContain: "all" },
      xAxis: { type: "category", data: shortDates(across.map((v) => categoryName(v, xField))), name: input.xTitle, nameLocation: "middle", ...TITLE_CLEAR, splitArea: { show: false },
        // Every column is named where its name fits: left to itself the axis named every other month of 21, and a
        // reader counted cells to find one (round 40). Names that would touch are still hidden.
        axisLabel: { interval: 0, hideOverlap: true } },
      yAxis: { type: "category", data: down.map((v) => (splitBy ? categoryName(v, splitField) : name)), inverse: true, name: input.yTitle, nameLocation: "middle", ...TITLE_CLEAR, axisLabel: { hideOverlap: true } },
      visualMap: {
        type: "continuous",
        seriesIndex: 0,
        min: low,
        max: high,
        // The scale's two ends in figures, so the colours can be read as amounts.
        text: [cellText(high), cellText(low)],
        orient: "horizontal",
        left: "center",
        bottom: 0,
        itemHeight: 120,
        calculable: false,
        formatter: (v: number) => axisFormatter(input.yFormat)(v),
        ...(input.ramp?.length ? { inRange: { color: input.ramp } } : {}),
      },
      series: [
        {
          type: "heatmap",
          name,
          data: data.map((cell) => {
            const color = ink(cell[2]);
            return color ? { value: cell, label: { color } } : cell;
          }),
          // Shown at once on a small grid; `fitCellLabels` decides for the rest once the cells' width is known.
          label: { show: cells <= 48, formatter: (p: { value: unknown[] }) => (p.value[2] == null ? "" : cellText(Number(p.value[2]))) },
          emphasis: { itemStyle: { borderWidth: 1 } },
        },
        // A cell with no row is marked with a dash, so a blank reads as "nothing that month" and not as a fault.
        ...(empty.length > 0 && cells <= 400
          ? [{ type: "scatter", silent: true, symbolSize: 0, tooltip: { show: false }, data: empty, label: { show: true, formatter: "–", ...(input.referenceColor ? { color: input.referenceColor } : {}) } }]
          : []),
      ],
    };
  }

  if (type === "funnel") {
    // Drawn as bars centred on one another, each as long as its amount: the stepped outline of a funnel with nothing
    // sloped. A funnel's own trapezoids slope from one stage to the next and end in a point, and reviewers in every
    // round read the slope and the point as falls the numbers did not hold.
    const all = rows.map((row) => ({ name: categoryName(row[x] ?? null, xField), amount: Number(value(row)) })).filter((one) => Number.isFinite(one.amount));
    // Largest at the top, as stages narrow; "x" keeps the stages in the order the rows give them.
    const stages = input.sort === "x" ? all : [...all].sort((a, b) => b.amount - a.amount);
    const most = stages.length ? Math.max(...stages.map((one) => one.amount)) : 0;
    // Each stage is named beside itself with its amount and its share of the largest: a shape alone gives no number.
    const stage = (p: { name: string; value: unknown }) => {
      const amount = Number(p.value);
      if (!Number.isFinite(amount)) return p.name;
      const share = most > 0 && amount !== most ? ` (${Math.round((amount / most) * 100)}%)` : "";
      return `${p.name}: ${format(amount)}${share}`;
    };
    // One measure, so one colour: a colour per stage would only decorate.
    const fill = measure?.color ?? input.seriesColors?.[0];
    return {
      tooltip: { trigger: "item", valueFormatter: format },
      legend: { show: false },
      // Room on the right for the labels, which stand beside their bars in the text colour.
      grid: { left: 8, right: "34%", top: 8, bottom: 8 },
      xAxis: { type: "value", show: false, min: 0, max: most > 0 ? most : 1 },
      yAxis: { type: "category", show: false, inverse: true, data: stages.map((one) => one.name) },
      series: [
        // What holds each bar at the centre: half of what the largest stage has over it, with no ink.
        { type: "bar", stack: "funnel", silent: true, tooltip: { show: false }, emphasis: { disabled: true }, barMaxWidth: 96, itemStyle: { color: "transparent", borderColor: "transparent", borderWidth: 0 }, data: stages.map((one) => Math.max(0, (most - one.amount) / 2)) },
        {
          type: "bar",
          name,
          stack: "funnel",
          barCategoryGap: "8%",
          // Stages fill the chart's height (the theme caps a bar at 40 px, for bars over an axis), with square ends.
          barMaxWidth: 96,
          itemStyle: { borderRadius: 0, borderWidth: 0, ...(fill ? { color: fill } : {}) },
          data: stages.map((one) => ({ name: one.name, value: Math.max(0, one.amount) })),
        },
        // The other half of the pad, which carries the stage's name and amount at its end: every label then starts
        // in one column right of the widest bar, where beside each bar they trailed off at ragged places.
        {
          type: "bar",
          id: FUNNEL_NAMES,
          stack: "funnel",
          silent: true,
          tooltip: { show: false },
          emphasis: { disabled: true },
          barMaxWidth: 96,
          itemStyle: { color: "transparent", borderColor: "transparent", borderWidth: 0 },
          label: { show: true, position: "right", formatter: (p: { dataIndex: number }) => (stages[p.dataIndex] ? stage({ name: stages[p.dataIndex]!.name, value: stages[p.dataIndex]!.amount }) : ""), ...(input.referenceColor ? { color: input.referenceColor } : {}) },
          data: stages.map((one) => Math.max(0, (most - one.amount) / 2)),
        },
      ],
    };
  }

  if (type === "treemap") {
    const leaf = (row: Record<string, string | number | null>) => ({ name: categoryName(row[x] ?? null, xField), value: value(row) });
    const data = splitBy
      ? valuesOf(rows, splitBy, splitField, measure.column).map((group) => ({ name: categoryName(group, splitField), children: rows.filter((row) => (row[splitBy] ?? null) === group).map(leaf) }))
      : rows.map(leaf);
    return {
      tooltip: { trigger: "item", valueFormatter: format },
      series: [
        {
          type: "treemap",
          name,
          roam: false,
          nodeClick: false,
          breadcrumb: { show: false },
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          label: { show: true, formatter: "{b}" },
          upperLabel: { show: !!splitBy, height: 20 },
          data,
        },
      ],
    };
  }

  // A sankey: each row a flow from its x to its split value. Without a split there is nothing to flow to.
  if (!splitBy) return { series: [] };
  const links = rows
    .map((row) => ({ source: categoryName(row[x] ?? null, xField), target: categoryName(row[splitBy] ?? null, splitField), value: Number(value(row)) }))
    // A flow from a value to itself, or of nothing, cannot be drawn.
    .filter((link) => link.source !== link.target && Number.isFinite(link.value) && link.value > 0);
  // One colour for the flows and a quiet one for the nodes: a hue for each of a dozen nodes says nothing a label does not. Each node is named with its amount, in the page's text colour.
  const quiet = (() => {
    // Halfway from the text colour to the ground: a node is a quiet block that the ribbons and the labels stand out from.
    try {
      return input.referenceColor && input.groundColor ? mixOklab(input.referenceColor, input.groundColor, 0.5) : input.referenceColor;
    } catch {
      return input.referenceColor;
    }
  })();
  const amount = (node: string) => Math.max(...["source", "target"].map((end) => links.reduce((sum, link) => sum + (link[end as "source" | "target"] === node ? link.value : 0), 0)));
  const written = (node: string) => `${node}  ${format(amount(node))}`;
  // Each column's nodes in the order that crosses the fewest ribbons, so a ribbon runs to its neighbour and not across the chart.
  const depths = flowDepths(links);
  const keys = [...depths.keys()];
  const place = orderFlow(keys.map((key) => ({ key, depth: depths.get(key)!, value: amount(key) })), links);
  const nodes = keys.sort((a, b) => depths.get(a)! - depths.get(b)! || place.get(a)! - place.get(b)!).map((n) => ({ name: n, ...(quiet ? { itemStyle: { color: quiet } } : {}) }));
  const flow = input.seriesColors?.[0];
  return {
    tooltip: { trigger: "item", valueFormatter: format },
    series: [
      {
        type: "sankey",
        name,
        left: 8,
        right: Math.min(260, Math.max(96, 16 + 7 * Math.max(0, ...nodes.map((node) => written(node.name).length)))),
        top: 8,
        bottom: 8,
        nodeGap: 10,
        // Enough passes to centre the nodes; their order in each column is the one given.
        layoutIterations: 32,
        emphasis: { focus: "adjacency" },
        lineStyle: { color: flow ?? "gradient", curveness: 0.5, opacity: flow ? 0.3 : 0.4 },
        label: { show: true, formatter: (p: { name: string }) => written(p.name), textBorderWidth: 0, ...(input.referenceColor ? { color: input.referenceColor } : {}) },
        data: nodes,
        links,
      },
    ],
  };
}

/** How far a tint must be from every colour before it, and from the ground, to be told apart in a stack. */
const TINT_APART = 7;

/**
 * A palette long enough for `count` series: when the theme's colours run out, each comes again a step toward the
 * ground and then a step toward the text colour, so no two series of a stack share a colour.
 */
export function longPalette(colors: string[], ground: string | undefined, text: string | undefined, count: number): string[] {
  if (!ground || colors.length === 0 || count <= colors.length) return colors;
  const out = [...colors];
  // A tint of one colour can land on another already there (half of a near-black toward white is the set's own middle
  // grey, so two causes of a stack shared a colour): such a tint is moved further, or left out.
  const add = (color: string, toward: string, amounts: number[]) => {
    const tint = amounts.map((amount) => mixOklab(color, toward, amount)).find((one) => out.every((earlier) => colorDistance(earlier, one) >= TINT_APART) && colorDistance(one, ground) >= TINT_APART);
    if (tint) out.push(tint);
  };
  for (const color of colors) add(color, ground, [0.5, 0.65, 0.35]);
  if (count > out.length && text) for (const color of colors) add(color, text, [0.4, 0.6, 0.25]);
  return out;
}

/** A round bin width that splits [min, max] into about `bins` bins. */
export function niceBinWidth(min: number, max: number, bins: number): number {
  const span = max - min;
  if (!(span > 0) || !(bins > 0)) return 1;
  const rough = span / bins;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].find((m) => m * power >= rough) ?? 10;
  return step * power;
}

/**
 * Where the chosen x values are drawn in an option from `buildChartOption`: each series and the index of each of
 * its points whose x is one of `chosen`, compared as text. What `Chart` marks after it draws.
 */
export function chosenPoints(option: Record<string, unknown>, x: string, chosen: readonly (string | number | boolean)[]): { seriesIndex: number; dataIndex: number[] }[] {
  if (chosen.length === 0) return [];
  const wanted = new Set(chosen.map(String));
  const datasets = (Array.isArray(option.dataset) ? option.dataset : [option.dataset]) as ({ source?: Record<string, unknown>[] } | undefined)[];
  const series = (Array.isArray(option.series) ? option.series : []) as { datasetIndex?: number; selectedMode?: unknown }[];
  return series.flatMap((one, seriesIndex) => {
    if (!one.selectedMode) return [];
    const rows = datasets[one.datasetIndex ?? 0]?.source ?? [];
    const dataIndex = rows.flatMap((row, index) => (wanted.has(String(row[x])) ? [index] : []));
    return dataIndex.length > 0 ? [{ seriesIndex, dataIndex }] : [];
  });
}

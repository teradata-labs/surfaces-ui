import { DataType, type Field } from "apache-arrow";
import { label as text, numberFormat } from "../locale/locale.js";
import { type ChartValues, chartWords } from "../data/values.js";
import { wordsOf } from "../data/words.js";
import { type MarkSettings, barMaxWidth, labelNumber, labelScale, withUnit } from "./marks.js";
import { withBarMarks, withoutHidden } from "./bars.js";
import { emptyCells, emptySeries, heatLabel, heatLegend } from "./heat.js";
import { funnelPad, funnelSeries, funnelStages, FUNNEL_LABEL_SHARE } from "./funnel.js";
import { flowNodes, flowSeries, foldSmallNodes } from "./flow.js";
import { type EmphasisDirection, type EmphasisPaint, type EmphasisTone, canEmphasise, emphasisRules, referenceName, withEmphasis } from "./emphasis.js";
import { type TimeAxisGrain, isYearOverYear, periodParts, timeAxisOptions, timeExtent } from "./timeAxis.js";
import { calendarCategory } from "./calendar.js";
import { earlierSeries } from "./hues.js";

/** The column that keeps a category's own value in the rows, when `values` has put its words in the x column. */
export const RAW_X = "sf_raw_x";
/** The same for the split column. */
export const RAW_SPLIT = "sf_raw_split";
/**
 * The columns a chart draws from rows that carry a value's own text beside its words: every one but those, so the
 * chart's text reading and tooltip say the words and never the code. (A click still reads the row as it was.)
 */
const drawnColumns = (rows: Record<string, unknown>[]): string[] => Object.keys(rows[0] ?? {}).filter((name) => name !== RAW_X && name !== RAW_SPLIT);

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
  /** The theme colours the marks beyond an emphasised reference line are drawn in (`emphasis.ts`). Without it nothing is emphasised. */
  emphasis?: EmphasisPaint;
  /**
   * "category" gives each bar of a one-measure bar chart over a category x its own colour from `palette`, with no
   * legend (the axis already names each bar). Anything else, or a chart that is not that shape, keeps one colour.
   */
  colorBy?: "series" | "category";
  /** The theme's categorical colours, in order: what a stacked area's bands and `colorBy: "category"` take. */
  palette?: string[];
  /** The theme's neutral grey: the earlier of two periods compared (two years, "Previous"), which is then drawn first and quietly. */
  neutral?: string;
  /** Words after every value a mark, a tooltip or the text reading writes: "days", "orders". */
  unit?: string;
  /** Values printed on marks (`valueLabels`, `unit`) and the theme's colours for the text that carries them. */
  marks?: MarkSettings;
  /** The theme's surface colour: the thin line between the bands of a stacked area. */
  surface?: string;
  /**
   * How the values of one column are shown (`ChartValues`, from a `values` map): the split column's when the chart is
   * split, else a category x's. Their words are the series names and axis labels, their colours the series' and bars'
   * (a value keeps its colour whatever the sort or the filters), and their order the stack, legend and axis order.
   */
  values?: ChartValues;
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
  /** Marks beyond the line (a number on the value axis) stand out: "above" or "below": the part of a bar past it, a diamond on a line. Bars, lines or points on the left scale, split or not; stacked bars by their totals. A value on the line is not beyond it. */
  emphasize?: EmphasisDirection;
  /** The theme colour of the marks `emphasize` picks out. Defaults to "danger"; "success" where beyond the line is good. */
  tone?: EmphasisTone;
}

/**
 * Adds the reference lines to a chart with axes: dashed, in the text colour, each named at its end. A line past the
 * data stretches the value axis to reach it, so a target above every bar is still on the chart.
 */
function withReferences(option: Record<string, unknown>, references: ChartReference[] | undefined, sideways: boolean, color: string | undefined, on = 0, room: { right: boolean; halo?: string } = { right: false }, titles: ReadonlyMap<number, string> = new Map()): Record<string, unknown> {
  const series = option.series as Record<string, unknown>[] | undefined;
  if (!references || references.length === 0 || !series || series.length === 0) return option;
  // The measure's axis is the y axis, unless the bars run across.
  const valueKey = sideways ? "xAxis" : "yAxis";
  const otherKey = sideways ? "yAxis" : "xAxis";
  const onMeasure = (reference: ChartReference) => (reference.axis ?? "y") === "y";
  // A line across the measure is named above its end; one that stands on the x axis is named over its top, level, so
  // its words never lie along a bar.
  // What a line is called on the chart: its own words, or "Limit 900" where it asks for emphasis (`titles`), so the gutter made for the name is as wide as the name.
  const title = (reference: ChartReference, index: number) => titles.get(index) ?? reference.label ?? String(reference.value);
  const data = references.map((reference, index) => ({
    [onMeasure(reference) ? valueKey : otherKey]: reference.value,
    name: title(reference, index),
    ...(onMeasure(reference) || sideways ? {} : { label: { position: "end" } }),
  }));
  const standing = !sideways && references.some((reference) => !onMeasure(reference));
  const onValue = references.filter((reference) => (reference.axis ?? "y") === "y" && typeof reference.value === "number").map((reference) => reference.value as number);
  // A line across the measure is named where no mark is. Where the right side is free the name goes past the plot's
  // right edge, in a gutter made for it once the chart is laid out and the name measured (`fitReferences`): on one line,
  // and only if the gutter stays within `REFERENCE_GUTTER`; else above the line at its end, right-aligned, on a halo of the
  // surface colour (`insideEndTop`; at the start over bars, whose last values it would lie on). Before it is laid out, and
  // where text cannot be measured, the name is above the line. Where a right legend or line-end names take that side, it is above the line at its start.
  // A line with no words to show (an empty `label`) asks for no gutter: the strip it would leave past the plot would stay empty.
  const named = references.map((reference, index) => (onMeasure(reference) && !sideways ? title(reference, index) : "")).filter((name) => name !== "");
  const bars = series.some((one) => one.type === "bar");
  const outside = room.right && named.length > 0;
  // The last values of each line, so a name set above the line's end can be kept off the data (`fitReferences`).
  const source = (option.dataset as { source?: Record<string, unknown>[] } | undefined)?.source;
  const columns = series.map((one) => (one.encode as { y?: unknown } | undefined)?.y).filter((column): column is string => typeof column === "string");
  const tail = !bars && outside && Array.isArray(source) ? { sfCount: source.length, sfTail: columns.map((column) => source.slice(-40).map((row) => (typeof row[column] === "number" ? (row[column] as number) : null))) } : {};
  const halo = room.halo ? { textBorderColor: room.halo, textBorderWidth: 3 } : {};
  const labelFor = outside
    ? { position: bars ? "insideStartTop" : "insideEndTop", ...halo }
    : named.length > 0
      ? { position: "insideStartTop", ...halo }
      : sideways && onValue.length > 0
        ? { position: "start" }
        : { position: "insideEndTop" };
  const markLine = {
    silent: true,
    symbol: "none",
    animation: false,
    lineStyle: { type: "dashed", width: 1, ...(color ? { color } : {}) },
    label: { formatter: "{b}", ...labelFor, ...(color ? { color } : {}) },
    // What `fitReferences` needs to place the names once the chart is laid out.
    ...(outside ? { sfNames: named, sfBars: bars, ...tail } : {}),
    data,
  };
  // Bars start at zero: a line below every bar does not move the scale's start up to itself.
  const stretch = (axis: unknown) =>
    onValue.length === 0 || typeof axis !== "object" || axis === null
      ? axis
      : { ...axis, max: (extent: { max: number }) => (Math.max(...onValue) > extent.max ? Math.max(...onValue) * 1.05 : null), min: (extent: { min: number }) => (Math.min(...onValue) < (bars ? Math.min(extent.min, 0) : extent.min) ? Math.min(...onValue) - Math.abs(Math.min(...onValue)) * 0.05 : null) };
  const axes = option[valueKey];
  const grid = option.grid as { top?: number; right?: number | string } | undefined;
  const margin = (grid ? { ...(standing || (sideways && onValue.length > 0) ? { top: (grid.top ?? 0) + 16 } : {}) } : {}) as Record<string, number>;
  return { ...option, ...(grid && Object.keys(margin).length > 0 ? { grid: { ...grid, ...margin } } : {}), [valueKey]: Array.isArray(axes) ? [stretch(axes[0]), ...axes.slice(1)] : stretch(axes), series: series.map((one, index) => (index === on ? { ...one, markLine } : one)) };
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

/**
 * True when `colorBy: "category"` applies: one measure drawn as bars over a category x (not a date or a split column).
 * Elsewhere it is ignored, and `chartAdvice` says so.
 */
export function canColorByCategory(input: Pick<ChartOptionInput, "type" | "x" | "series" | "splitBy" | "fields">): boolean {
  if (input.type !== "bar" || input.splitBy || input.series.length !== 1 || (input.series[0]!.type ?? "bar") !== "bar") return false;
  return axisType(input.fields.find((f) => f.name === input.x), false) === "category";
}

/** A value that says nothing: no value, or text with nothing but spaces in it. */
export const isBlank = (value: unknown): boolean => value == null || (typeof value === "string" && value.trim() === "");

/** What a category with no value is called on a chart: in words, never "null". */
export const noValueName = (): string => text("chart.noValue");

/** Whether a category name is the one for no value (the key a missing value has inside the chart, or the words it is drawn in). */
const pieName = (value: unknown): string => (isBlank(value) ? noValueName() : String(value));
export const isNoValue = (name: string): boolean => name === "null" || name === noValueName();

/**
 * The natural order of the values of a column: numbers (and number-like text) ascending, other text by `localeCompare`,
 * an empty value last. A year or a month in text sorts as it reads (2025 before 2026), whatever order the rows arrive in.
 */
export function naturalOrder(a: string, b: string): number {
  if (a === b) return 0;
  if (isNoValue(a)) return 1;
  if (isNoValue(b)) return -1;
  const x = Number(a);
  const y = Number(b);
  if (a.trim() !== "" && b.trim() !== "" && Number.isFinite(x) && Number.isFinite(y) && x !== y) return x - y;
  return a.localeCompare(b, undefined, { numeric: true });
}

/**
 * A colour for each category value, by its place among the sorted values rather than its place in the chart: two
 * charts that show the same values colour them alike, however each sorts its bars. Undefined when there are more
 * values than colours, where a colour per bar would repeat and mean nothing.
 */
export function categoryColors(values: readonly string[], palette: readonly string[], fixed: Record<string, string> = {}): Map<string, string> | undefined {
  const sorted = [...new Set(values)].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  if (palette.length === 0 || sorted.length > palette.length) return undefined;
  // A value the page pinned to a colour (`splitSlots`) keeps it; the others take the colours left, in sorted order.
  const pinned = new Set(sorted.filter((value) => fixed[value]).map((value) => fixed[value]!));
  const free = palette.filter((colour) => !pinned.has(colour));
  let next = 0;
  return new Map(sorted.map((value) => [value, fixed[value] ?? free[next++] ?? palette[0]!]));
}

/** True when a column holds dates or times. */
export function isTimeField(field: Field | undefined): boolean {
  return !!field && (DataType.isTimestamp(field.type) || DataType.isDate(field.type));
}

/** True when a column's values have an order of their own: dates, times and numbers. */
export function isOrdered(field: Field | undefined): boolean {
  if (!field) return false;
  return DataType.isTimestamp(field.type) || DataType.isDate(field.type) || DataType.isInt(field.type) || DataType.isFloat(field.type) || DataType.isDecimal(field.type);
}

/**
 * The order categories are drawn in when sorted by size: by the total of the
 * first measure across every series, largest first. Sorting by the total
 * keeps a stacked or grouped chart in one order for all its series.
 */
export function categoriesBySize(rows: Record<string, string | number | null>[], x: string, measure: string): string[] {
  const totals = new Map<string, number>();
  for (const row of rows) {
    const key = String(row[x] ?? "null");
    totals.set(key, (totals.get(key) ?? 0) + (Number(row[measure]) || 0));
  }
  // The category with no value is the last, whatever it adds up to.
  return [...totals.entries()].sort((a, b) => Number(isNoValue(a[0])) - Number(isNoValue(b[0])) || b[1] - a[1]).map(([key]) => key);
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
const whole = () => numberFormat({ maximumFractionDigits: 2 });
/** A number on an axis: 12K, 1.5M, and for a value under one enough digits to tell the ticks apart (0.02, not 0). */
export const axisNumber = (value: number) => (value !== 0 && Math.abs(value) < 1 ? fraction().format(value) : compact().format(value));
/** From here an axis writes its numbers compact; below it they are written in full (1,200), as the value labels of a chart's marks are. */
export const AXIS_COMPACT_FROM = 10_000;
/** A number on an axis written in full, with a decimal only where the ticks need one. */
const axisWhole = (value: number) => (value !== 0 && Math.abs(value) < 1 ? fraction().format(value) : whole().format(value));

export type AxisFormat = "number" | "compact" | "currency" | "percent";
const percent = () => numberFormat({ style: "percent", maximumSignificantDigits: 2 });
const money = () => numberFormat({ style: "currency", currency: "USD", notation: "compact", maximumSignificantDigits: 3 });
const moneyWhole = () => numberFormat({ style: "currency", currency: "USD", minimumFractionDigits: 0, maximumFractionDigits: 2 });
/**
 * A number on an axis in a measure's own format: 6% rather than 0.06, $1.2M rather than 1.2M. Numbers are written in full
 * (1,200) until the largest reaches `AXIS_COMPACT_FROM`, and compact (12K) from there, or always with the format `compact`:
 * a chart whose bars say 1,205 does not give its axis 1.2K. `reach` is the largest number the axis will show.
 */
export const axisFormatter = (format: AxisFormat | undefined, reach = Infinity): ((value: number) => string) => {
  const short = format === "compact" || reach >= AXIS_COMPACT_FROM;
  return format === "percent" ? (value) => percent().format(value) : format === "currency" ? (value) => (short ? money() : moneyWhole()).format(value) : short ? axisNumber : axisWhole;
};

/** The largest number the value axis will show for the measures on one scale: the largest value, or the largest stack, or a reference line past them. */
function axisReach(rows: Record<string, string | number | null>[], measures: ChartSpecSeries[], x: string, stacked: boolean, references: ChartReference[] | undefined): number {
  const sums = new Map<string, number>();
  let reach = 0;
  for (const row of rows) {
    for (const measure of measures) {
      const value = Math.abs(Number(row[measure.column]));
      if (!Number.isFinite(value)) continue;
      const place = String(row[x] ?? "null");
      const total = stacked || measure.stack ? (sums.get(place) ?? 0) + value : value;
      if (stacked || measure.stack) sums.set(place, total);
      reach = Math.max(reach, total);
    }
  }
  for (const reference of references ?? []) if ((reference.axis ?? "y") === "y" && typeof reference.value === "number") reach = Math.max(reach, Math.abs(reference.value));
  return reach;
}

const exactPercent = () => numberFormat({ style: "percent", maximumFractionDigits: 1 });
const exactMoney = () => numberFormat({ style: "currency", currency: "USD", maximumFractionDigits: 2 });
const exact = () => numberFormat({ maximumFractionDigits: 2 });
/**
 * A value in a tooltip, where a person reads one number closely: in full rather than compact, rounded to what can be
 * told apart (6.1%, $1,234.50, 1,234.57, 0.0123), in the measure's own format. Changes the text only, never the value.
 */
export const tooltipFormatter = (format: AxisFormat | undefined, unit?: string): ((value: unknown) => string) =>
  withUnit((value: unknown): string => {
    const n = typeof value === "number" ? value : Number(value);
    if (value == null || value === "" || !Number.isFinite(n)) return value == null ? "–" : String(value);
    if (format === "percent") return exactPercent().format(n);
    if (format === "currency") return exactMoney().format(n);
    return n !== 0 && Math.abs(n) < 1 ? fraction().format(n) : exact().format(n);
  }, unit);

/**
 * How the areas of a chart are drawn. Stacked, the bands are nearly opaque in the theme's colours with a thin line of
 * the surface colour between them and no point symbols, so each band reads on its own. Unstacked, one area keeps a
 * faint fill under its line, but several are plain lines: translucent areas laid over each other turn to grey.
 */
function areaSeries(series: Record<string, unknown>[], palette: string[] | undefined, surface: string | undefined): Record<string, unknown>[] {
  const loose = series.filter((one) => one.areaStyle !== undefined && !one.stack).length;
  return series.map((one, index) => {
    if (one.areaStyle === undefined) return one;
    if (!one.stack) {
      if (loose < 2) return one;
      const line = { ...one };
      delete line.areaStyle;
      return line;
    }
    const itemStyle = one.itemStyle as { color?: string } | undefined;
    const color = itemStyle?.color ?? palette?.[index % (palette.length || 1)];
    return {
      ...one,
      symbol: "none",
      showSymbol: false,
      areaStyle: { opacity: 0.9, ...(color ? { color } : {}) },
      ...(color ? { itemStyle: { ...itemStyle, color } } : {}),
      lineStyle: { width: 1, ...(surface ? { color: surface } : color ? { color } : {}) },
    };
  });
}

const escapeText = (text: unknown): string => String(text).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/**
 * The tooltip of a stacked chart: the bands from the top down, as they are drawn, then the total. ECharts lists them
 * from the bottom, which reads upside down.
 */
function stackedTooltip(series: Record<string, unknown>[], write: (value: unknown) => string) {
  const columns = series.map((one) => (one.encode as { y?: unknown } | undefined)?.y);
  type Point = { seriesIndex: number; seriesName?: string; marker?: string; axisValueLabel?: string; data?: Record<string, unknown> };
  return (given: Point | Point[]): string => {
    const points = Array.isArray(given) ? given : [given];
    const amount = (point: Point) => {
      const column = columns[point.seriesIndex];
      const number = Number(typeof column === "string" ? point.data?.[column] : undefined);
      return Number.isFinite(number) ? number : undefined;
    };
    const rows = [...points].sort((a, b) => b.seriesIndex - a.seriesIndex);
    const total = rows.reduce((sum, point) => sum + (series[point.seriesIndex]?.stack ? (amount(point) ?? 0) : 0), 0);
    const line = (name: string, value: string, marker = "") => `<div style="display:flex;align-items:center;justify-content:space-between;gap:1.5em">${marker}<span style="flex:1">${name}</span><b>${value}</b></div>`;
    const stacked = rows.filter((point) => series[point.seriesIndex]?.stack);
    return [
      `<div>${escapeText(points[0]?.axisValueLabel ?? "")}</div>`,
      ...rows.map((point) => line(escapeText(point.seriesName ?? ""), amount(point) === undefined ? "–" : escapeText(write(amount(point))), point.marker ?? "")),
      ...(stacked.length > 1 ? [line(escapeText(text("chart.total")), escapeText(write(total)))] : []),
    ].join("");
  };
}

function legendOption(placement: LegendPlacement): Record<string, unknown> {
  if (placement === "none") return { show: false };
  if (placement === "right") return { type: "scroll", orient: "vertical", right: 0, top: "middle" };
  // Along the top or bottom the entries wrap onto a second row where one does not hold them, and the plot makes room (`fitLegend`); a paged legend hides half of itself.
  return { type: "plain", [placement]: 0 };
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
 * The rows a chart cannot place: those with no x (or no `splitBy`, down a heat map) where the values have an order of their own
 * (a time, a number, or a place in the calendar such as a month's name), since a missing value has no place in an order. A
 * category with no order draws them last as "No value" (`noValueName`) instead. They are left out of the option whole, since a
 * point that is not drawn must not size the y axis: a count of the rows with no date would otherwise flatten the line of every week
 * that has one. `Chart` says beneath itself how much they held.
 */
export function rowsWithoutX(input: Pick<ChartOptionInput, "type" | "x" | "splitBy" | "series" | "fields" | "rows">): ChartOptionInput["rows"] {
  const kinds = input.series.map((s) => s.type ?? input.type);
  // Whether a column's values go in an order of their own: dates, times and numbers, or months and periods written as text.
  const ordinal = (column: string, scatter: boolean) => {
    const field = input.fields.find((f) => f.name === column);
    return axisType(field, scatter) !== "category" || isOrdered(field) || !!calendarCategory(input.rows.map((row) => (isBlank(row[column]) ? null : row[column]!)), column);
  };
  if (input.type === "heatmap") {
    const columns = [input.x, ...(input.splitBy ? [input.splitBy] : [])].filter((column) => ordinal(column, false));
    return input.rows.filter((row) => columns.some((column) => isBlank(row[column])));
  }
  if (isWholeChart(input.type)) return [];
  return ordinal(input.x, kinds.every((k) => k === "scatter")) ? input.rows.filter((row) => isBlank(row[input.x])) : [];
}

/**
 * Builds an ECharts option from query rows. Pure, so it can be tested and
 * reused on a server or by an agent. Colours and fonts come from the theme
 * passed to `echarts.init`, not from here.
 */
export function buildChartOption(given: ChartOptionInput): Record<string, unknown> {
  const blank = (column: string | undefined) => !!column && given.rows.some((row) => typeof row[column] === "string" && isBlank(row[column]));
  // Text with nothing in it says nothing, like a missing value.
  const clean = blank(given.x) || blank(given.splitBy) ? { ...given, rows: given.rows.map((row) => ({ ...row, ...(blank(given.x) && isBlank(row[given.x]) ? { [given.x]: null } : {}), ...(given.splitBy && isBlank(row[given.splitBy]) ? { [given.splitBy]: null } : {}) })) } : given;
  const unplaced = new Set(rowsWithoutX(clean));
  const placed = unplaced.size > 0 ? { ...clean, rows: clean.rows.filter((row) => !unplaced.has(row)) } : clean;
  const { type, x, splitBy } = placed;
  const xField = placed.fields.find((f) => f.name === x);
  // Months are not sized: a category that is a place in the calendar ("03", "2025-03", "Mar") keeps calendar order, unless the author asked for size.
  const calendar = !isWholeChart(type) && type !== "scatter" && axisType(xField, false) === "category" ? calendarCategory(placed.rows.map((row) => row[x] ?? null), x) : undefined;
  const calendarOrder = !!calendar && !(placed.sortGiven && placed.sort === "value");
  const input = calendarOrder ? { ...placed, sort: "x" as const } : placed;
  // A date or number axis is drawn in its own order, whatever order the rows arrived in.
  const byX = !isWholeChart(type) && isOrdered(xField) && input.sort === "value";
  // A missing category is drawn under its own name rather than dropped from the axis.
  const nameless = !isWholeChart(type) && type !== "scatter" && !isOrdered(xField) && axisType(xField, false) === "category" ? input.rows.map((row) => (row[x] == null ? { ...row, [x]: noValueName() } : row)) : input.rows;
  // ... and last, whatever order the rows came in.
  const named = nameless.some((row) => row[x] === noValueName()) ? [...nameless.filter((row) => row[x] !== noValueName()), ...nameless.filter((row) => row[x] === noValueName())] : nameless;
  let rows = byX ? [...input.rows].sort((a, b) => (typeof a[x] === "number" && typeof b[x] === "number" ? a[x] - b[x] : String(a[x]).localeCompare(String(b[x])))) : named;

  if (type === "heatmap" || type === "funnel" || type === "treemap" || type === "sankey") return otherChartOption({ ...input, type, rows });

  if (type === "pie") {
    const measure = input.series[0];
    // Slices the page gave colours to are drawn in them; the others take what is left, so no two slices share one.
    const sliceColors = input.palette && input.splitColors ? categoryColors(rows.map((row) => pieName(row[x])), input.palette, input.splitColors) : undefined;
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
          data: measure ? rows.map((row) => ({ name: pieName(row[x]), value: row[measure.column], ...(sliceColors?.get(pieName(row[x])) ? { itemStyle: { color: sliceColors.get(pieName(row[x])) } } : {}) })) : [],
        },
      ],
    };
  }

  const kinds = input.series.map((s) => s.type ?? type);
  const xType = axisType(xField, kinds.every((k) => k === "scatter"));
  // The words and order of a category x: its words go into the rows (so the axis, the tooltip and the text reading all say them), its own value stays in `RAW_X`.
  const xValues = !splitBy && xType === "category" ? input.values : undefined;
  if (xValues) rows = rows.map((row) => ({ ...row, [RAW_X]: row[x] ?? null, [x]: chartWords(xValues, String(row[x] ?? "null")) ?? row[x] ?? null }));
  // A split chart names its series by `values`; with `words` its category x is worded as well, its own value kept in `RAW_X`.
  if (splitBy && input.values?.words && xType === "category") rows = rows.map((row) => ({ ...row, [RAW_X]: row[x] ?? null, [x]: typeof row[x] === "string" ? (wordsOf(row[x]) ?? row[x]) : (row[x] ?? null) }));
  // A calendar category is in calendar order whatever order the rows came in, and a month of the year in a number is written as its name (its own value stays in `RAW_X`).
  if (calendar && !xValues && !(splitBy && input.values?.words)) {
    const place = (row: Record<string, string | number | null>) => (row[x] == null || row[x] === "null" ? Number.MAX_SAFE_INTEGER : calendar.order(row[x]!));
    if (calendarOrder) rows = rows.map((row, at) => [row, at] as const).sort((a, b) => (place(a[0]) < place(b[0]) ? -1 : place(a[0]) > place(b[0]) ? 1 : a[1] - b[1])).map(([row]) => row);
    if (calendar.name) rows = rows.map((row) => (row[x] == null ? row : { ...row, [RAW_X]: row[x]!, [x]: calendar.name!(row[x]!) }));
  }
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
      ...(kind === "bar" ? { barMaxWidth: barMaxWidth(sideways, !stack && (!!splitBy || input.series.length > 1)) } : {}),
      ...(hasRight ? { yAxisIndex: measure.axis === "right" ? 1 : 0 } : {}),
      tooltip: { valueFormatter: tooltipFormatter(measure.axis === "right" ? undefined : input.yFormat, measure.axis === "right" ? undefined : input.unit) },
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
    // Past five parts a stack is unreadable: the smallest beyond the fifth are one "Other" part (unless a `values` map names the parts).
    if (input.stacked && !input.values?.order.length && kinds.every((k) => k === "bar" || k === "area")) rows = groupSmallParts(rows, x, splitBy, input.series.map((measure) => measure.column), text("chart.other"));
    // One dataset per distinct value of the split column, one series per (value, measure).
    const groups = new Map<string, Record<string, string | number | null>[]>();
    for (const row of rows) {
      const key = String(row[splitBy] ?? "null");
      const group = groups.get(key);
      if (group) group.push(row);
      else groups.set(key, [row]);
    }
    // The series, the legend and the colours follow the values' natural order, never the order the rows arrive in (the engine
    // gives no order within one x): 2025 before 2026, a before b. A series takes the palette colour at its place in that order,
    // so two charts that split by the same column colour a value alike, and a bar chart and a band of the same rows agree.
    const keys = [...groups.keys()].sort(naturalOrder);
    const arrival = new Map(keys.map((key, place) => [key, place]));
    // Parts of a stack, bars or areas, stack in a fixed order, the largest total at the foot, so the order does not follow the rows
    // and a stacked bar and a stacked area of the same rows agree.
    const first = input.series[0];
    const stackedParts = !!input.stacked && !!first && (kinds.includes("area") || kinds.includes("bar"));
    if (stackedParts && first) {
      const total = (key: string) => groups.get(key)!.reduce((sum, row) => sum + (Number(row[first.column]) || 0), 0);
      keys.sort((a, b) => Number(isNoValue(a)) - Number(isNoValue(b)) || total(b) - total(a) || (a < b ? -1 : a > b ? 1 : 0));
    }
    // A map says the order itself, from the foot up: its values first, in its order, then the others as they were.
    const split = input.values;
    if (split) keys.splice(0, keys.length, ...split.order.filter((key) => groups.has(key)), ...keys.filter((key) => !split.order.includes(key)));
    // A value the map does not list takes one of the colours it leaves, the same one whatever else is drawn: by its place among the sorted unlisted values.
    // (A `split` that only words the codes lists none, and colours as a chart with no map does.)
    const listed = split && split.order.length > 0 ? split : undefined;
    const free = listed && input.palette ? input.palette.filter((colour) => !Object.values(listed.colors).includes(colour)) : [];
    const unlisted = new Map([...keys].filter((key) => !listed?.order.includes(key)).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)).map((key, place) => [key, free.length ? free[place % free.length] : undefined]));
    // A value the page pinned (`splitColors`) keeps its colour, and the others take the palette colours it leaves, in the same order.
    const pinnedHere = new Set(keys.map((key) => input.splitColors?.[key]).filter(Boolean));
    const left = input.palette?.filter((colour) => !pinnedHere.has(colour)) ?? [];
    const unpinned = new Map(keys.filter((key) => !input.splitColors?.[key]).map((key, place) => [key, left.length ? left[place % left.length] : undefined]));
    // Of two periods compared (two years, a "Previous" series) the earlier is grey and drawn first, behind the current one in the lead colour.
    const compare = !listed && input.neutral ? earlierSeries(keys) : undefined;
    if (compare) keys.splice(0, keys.length, compare, ...keys.filter((key) => key !== compare));
    const colourOf = (key: string): string | undefined =>
      (key === "null" ? input.neutral : undefined) ?? input.splitColors?.[key] ?? listed?.colors[key] ?? (compare ? (key === compare ? input.neutral : input.palette?.[0]) : listed ? unlisted.get(key) : pinnedHere.size ? unpinned.get(key) : input.palette?.length ? input.palette[arrival.get(key)! % input.palette.length] : undefined);
    // Bars and areas stack by position, not by x, so a part with no row at some x must hold a zero there or every part after it slips.
    if (input.stacked && (kinds.includes("area") || kinds.includes("bar"))) {
      const seen = [...new Set(rows.map((row) => row[x]))];
      const xs = isOrdered(xField) ? seen.sort((a, b) => (typeof a === "number" && typeof b === "number" ? a - b : String(a).localeCompare(String(b)))) : seen;
      const columns = input.series.map((measure) => measure.column);
      // A part with no row at some x holds a zero there, and keeps that x's own value where `words` wrote it as words.
      const rawOfX = new Map(rows.flatMap((row) => (row[RAW_X] !== undefined ? [[row[x], row[RAW_X]] as const] : [])));
      for (const key of keys) {
        const have = new Map(groups.get(key)!.map((row) => [row[x], row]));
        groups.set(key, xs.map((at) => have.get(at) ?? { [x]: at as string | number, ...(rawOfX.has(at) ? { [RAW_X]: rawOfX.get(at)! } : {}), [splitBy]: key === "null" ? null : key, ...Object.fromEntries(columns.map((column) => [column, 0])) }));
      }
    }
    // With words for the split column's values, they go into the rows too (the text reading and the tooltip read the rows), and the value stays in `RAW_SPLIT`.
    const nameOf = (key: string): string => (split && chartWords(split, key)) ?? (key === "null" ? noValueName() : key);
    const worded = (key: string, group: Record<string, string | number | null>[]) => (nameOf(key) === key ? group : group.map((row) => ({ ...row, [RAW_SPLIT]: row[splitBy] ?? null, [splitBy]: nameOf(key) })));
    dataset = keys.map((key) => {
      const source = worded(key, groups.get(key)!);
      return split ? { dimensions: drawnColumns(source), source } : { source };
    });
    series = keys.flatMap((key, datasetIndex) =>
      input.series.map((measure) => ({
        ...shape(measure),
        ...choosable(measure.type ?? type),
        ...painted(colourOf(key)),
        name: input.series.length > 1 ? `${nameOf(key)} · ${measure.label}` : nameOf(key),
        datasetIndex,
        encode: at(x, measure.column),
      })),
    );
  } else {
    dataset = xValues ? { dimensions: drawnColumns(rows), source: rows } : { source: rows };
    // Measures nobody coloured take the theme's colours in order (the series that read as the alert colour left out), never one the chart picked by itself.
    const lead = (index: number) => (input.series.length > 1 && input.palette?.length ? input.palette[index % input.palette.length] : undefined);
    series = input.series.map((measure, index) => ({ ...shape(measure), ...choosable(measure.type ?? type), ...painted(measure.color ?? lead(index)), name: measure.label, encode: at(x, measure.column) }));
  }

  series = areaSeries(series, input.palette, input.surface);
  // Up to four lines are named at their ends, where the eye already is, instead of in a legend.
  const direct =
    input.legend === undefined && series.length >= 2 && series.length <= 4 && kinds.every((k) => k === "line") && !input.stacked && !hasRight && endsApart(series, dataset, rows);
  if (direct) series = series.map((s) => ({ ...s, endLabel: { show: true, formatter: "{a}", distance: 6 }, labelLayout: { moveOverlap: "shiftY" } }));
  const byCategory = input.colorBy === "category" && canColorByCategory(input);
  // A value the map colours keeps its colour; the others take what is left.
  const mapped = xValues ? Object.fromEntries(Object.entries(xValues.colors).map(([value, colour]) => [chartWords(xValues, value) ?? value, colour])) : undefined;
  const colorOf = byCategory && input.palette ? categoryColors(rows.map((row) => String(row[x] ?? "null")), input.palette, { ...input.splitColors, ...mapped }) : undefined;
  if (colorOf) {
    // Each bar takes its category's colour. A function, since the chart's own order of bars is not the rows' order.
    series = series.map((one) => ({ ...one, itemStyle: { color: (point: { data?: Record<string, unknown> }) => colorOf.get(String(point.data?.[x] ?? "null")) ?? input.palette![0] } }));
  }
  // Parts of a stack read the same in bars and areas: the tooltip from the top band down with the total, the legend likewise at the side.
  const stackedArea = series.some((one) => one.stack && (one.areaStyle !== undefined || (one.type === "bar" && !sideways)));
  // A bar's own axis label names it, so a legend of colours would only say it again.
  const legend = colorOf ? "none" : (input.legend ?? (direct ? "none" : series.length > 1 ? "top" : "none"));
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
  const categories = xValues && input.sort !== "value" ? inMapOrder(rows, x, xValues) : input.sort === "value" && !isOrdered(xField) && input.series[0] ? categoriesBySize(rows, x, input.series[0].column) : calendarOrder && !isOrdered(xField) ? [...new Set(rows.map((row) => String(row[x] ?? "null")))] : undefined;
  // Values printed on the bars (and a stack's total), once the chart is laid out (`fitBarMarks`): the series are given their labels here, off.
  // The lines that ask for emphasis, for a chart that can show it: the bars past them are drawn and labelled in the line's tone (`emphasis.ts`).
  const rules = input.emphasis && canEmphasise({ type, splitBy, stacked: input.stacked, series: input.series }) ? emphasisRules(input.references) : [];
  const marked = withBarMarks({ series, eligible: !!input.marks && type === "bar" && kinds.every((k) => k === "bar") && !hasRight && !band, sideways, categories, x, dataset, yFormat: input.yFormat, marks: input.marks, ...(rules.length > 0 && input.emphasis ? { emphasis: { rules, paint: input.emphasis } } : {}) });
  series = marked.series;
  // A zoom bar earns its space only when there are too many points to read at once.
  const zoom = new Set(rows.map((row) => row[x])).size > 60;
  const stackedUp = !!input.stacked || input.series.some((s) => s.stack !== undefined);
  const reachLeft = axisReach(rows, input.series.filter((s) => s.axis !== "right"), x, stackedUp, input.references);
  const reachRight = axisReach(rows, input.series.filter((s) => s.axis === "right"), x, stackedUp, undefined);
  const valueAxis = (name: string | undefined, right: boolean) => ({
    type: "value",
    name,
    nameLocation: "middle",
    ...TITLE_CLEAR,
    position: right ? "right" : "left",
    // A second axis has its own scale, so its grid lines would not line up with the first.
    splitLine: { show: !right },
    axisLabel: { formatter: right ? axisFormatter("number", reachRight) : axisFormatter(input.yFormat, reachLeft) },
  });
  // A time axis writes its own ticks: a year start reads "Jan 2026", never the bare year (`timeAxis.ts`).
  const extent = timeExtent(rows.map((row) => row[x]));
  const yearless = !!splitBy && isYearOverYear(extent, rows.map((row) => row[splitBy]));
  const timeAxis = xType === "time" && !sideways ? timeAxisOptions({ grain: input.xGrain as TimeAxisGrain | undefined, ...extent, ...(yearless ? { yearless } : {}) }) : undefined;
  const lined = withReferences(cartesian(), input.references, sideways, input.referenceColor, band ? 2 : 0, { right: legend !== "right" && !direct, halo: input.marks?.ink?.surface }, new Map(rules.map((rule) => [rule.index, referenceName(rule, tooltipFormatter(input.yFormat))])));
  return rules.length > 0 ? withEmphasis(lined, rules, input.emphasis, tooltipFormatter(input.yFormat), sideways) : lined;
  function cartesian(): Record<string, unknown> {
   return {
    // Times come from the engine in UTC (a month bucket is midnight UTC on the 1st). Drawn in the
    // viewer's own zone they would land on the last day of the month before.
    useUTC: true,
    dataset,
    // The margins are what is left around the plot, its tick labels and its axis titles together: the plot shrinks
    // until all three fit, however wide the tick labels turn out to be.
    grid: {
      left: 8,
      right: legend === "right" ? 140 : direct ? 96 : 16,
      top: legend === "top" ? 36 : 16,
      bottom: (zoom && !sideways ? 40 : 8) + (legend === "bottom" ? 28 : 0),
      outerBoundsMode: "same",
      outerBoundsContain: "all",
    },
    tooltip: { trigger: kinds.every((k) => k === "scatter") ? "item" : "axis", ...(stackedArea ? { formatter: stackedTooltip(series, tooltipFormatter(input.yFormat, input.unit)) } : {}) },
    // With a band, the legend names the measures only: the band is explained beneath the chart.
    // A stacked area's legend reads as the bands do: from the top band down at the side, and from the foot along the top or bottom.
    legend: withoutHidden(band ? { ...legendOption(legend), data: measured } : stackedArea && legend === "right" ? { ...legendOption(legend), data: [...measured].reverse() } : legendOption(legend), series, marked.hidden),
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
            axisLabel: { hideOverlap: true, ...(xType === "category" ? { interval: 0 } : {}), ...(timeAxis?.axisLabel ?? {}) },
            ...(timeAxis ? { axisPointer: timeAxis.axisPointer } : {}),
            ...(yearless ? { sfYearless: true } : {}),
          },
          yAxis: hasRight ? [valueAxis(input.yTitle, false), valueAxis(input.yRightTitle, true)] : valueAxis(input.yTitle, false),
        }),
    dataZoom: !zoom ? [] : sideways ? [{ type: "inside", yAxisIndex: 0 }, { type: "slider", yAxisIndex: 0, width: 18, right: 8 }] : [{ type: "inside" }, { type: "slider", height: 18, bottom: legend === "bottom" ? 32 : 8 }],
    series,
   };
  }
}

/** The categories of a chart whose x has a `values` map, as the axis draws them: the map's values first, in its order, then the others as the rows bring them. */
function inMapOrder(rows: ChartOptionInput["rows"], x: string, values: ChartValues): string[] {
  const seen = [...new Set(rows.map((row) => String(row[x] ?? "null")))];
  const listed = values.order.map((value) => chartWords(values, value) ?? value).filter((name) => seen.includes(name));
  return [...new Set([...listed, ...seen])];
}

/** A value on a category axis, as a person reads it: a date for a time (the engine's buckets are UTC), else its text. */
export function categoryName(value: string | number | null, field: Field | undefined, grain?: keyof typeof GRAIN_MS): string {
  if (isBlank(value)) return noValueName();
  // A time arrives as ISO text: a day is named by its date, and a bucket by as much of it as its grain keeps ("2026-03" for a month).
  if (typeof value === "string" && field && (DataType.isTimestamp(field.type) || DataType.isDate(field.type)) && /^\d{4}-\d{2}-\d{2}T/.test(value)) {
    if (grain === "year") return value.slice(0, 4);
    if (grain === "month" || grain === "quarter") return value.slice(0, 7);
    return /T00:00:00(\.0+)?Z?$/.test(value) || grain === "day" || grain === "week" ? value.slice(0, 10) : value;
  }
  if (typeof value === "number" && field && (DataType.isTimestamp(field.type) || DataType.isDate(field.type))) return new Date(value).toISOString().slice(0, 10);
  return String(value);
}

/** Months and dates written as codes ("2025-01"), all of them, written as words ("Jan 2025"): for an axis that cannot lay its labels out itself. */
function spelled(names: string[]): string[] {
  const parts = names.map((name) => periodParts(name, true));
  return names.length > 1 && parts.every(Boolean) ? parts.map((part) => `${part!.name} ${part!.year}`) : names;
}

/** Dates that all fall on the 1st are months, and are written as months ("2025-01"), which an axis then writes as "Jan 2025" (`layoutCategoryLabels`). */
function monthStarts(names: string[]): string[] {
  return names.length > 1 && names.every((name) => /^\d{4}-\d{2}-01(T00:00:00(\.0+)?Z?)?$/.test(name)) ? names.map((name) => name.slice(0, 7)) : names;
}

/**
 * The distinct values of a column: in their own order when they have one (dates, numbers), largest first by the
 * measure when `measure` is given, and otherwise in the order the rows give them (which the engine sorted).
 */
function valuesOf(rows: ChartOptionInput["rows"], column: string, field: Field | undefined, measure: string | undefined): (string | number | null)[] {
  const known = [...new Map(rows.map((row) => [row[column] ?? null, row[column] ?? null])).values()];
  // A value that is missing comes last.
  const seen = [...known.filter((value) => value !== null), ...known.filter((value) => value === null)];
  if (isOrdered(field)) return seen.sort((a, b) => (typeof a === "number" && typeof b === "number" ? a - b : String(a).localeCompare(String(b))));
  if (!measure) return seen;
  const order = categoriesBySize(rows, column, measure);
  return seen.sort((a, b) => order.indexOf(String(a ?? "null")) - order.indexOf(String(b ?? "null")));
}

/**
 * The option for a chart drawn without axes, from one measure (the first series): a heatmap (x across, `splitBy`
 * down, the measure as colour on the theme's sequential ramp), a funnel (x as stages), a treemap (x as parts, grouped
 * by `splitBy` when given) or a sankey (flows from x to `splitBy`, which it needs).
 */
function otherChartOption(input: ChartOptionInput & { type: "heatmap" | "funnel" | "treemap" | "sankey" }): Record<string, unknown> {
  const { type, x, splitBy, rows } = input;
  const measure = input.series[0];
  const format = tooltipFormatter(input.yFormat, input.unit);
  const xField = input.fields.find((f) => f.name === x);
  const splitField = splitBy ? input.fields.find((f) => f.name === splitBy) : undefined;
  const value = (row: Record<string, string | number | null>) => (measure ? row[measure.column] : null);
  const name = measure?.label ?? "";
  if (!measure) return { series: [] };

  if (type === "heatmap") {
    // Weekdays, hours and the like keep the order the rows give them; by size only when asked for.
    const bySize = input.sort === "value" ? measure.column : undefined;
    // A place in the calendar ("Mar", "2025-03", a month number under a column named month) keeps calendar order and is written as words, like the categories of any other chart.
    const calendarOf = (column: string, list: (string | number | null)[]) => (bySize ? undefined : calendarCategory(list, column));
    const inCalendar = (list: (string | number | null)[], calendar: ReturnType<typeof calendarCategory>) => (calendar ? [...list].sort((a, b) => calendar.order(a ?? "") - calendar.order(b ?? "")) : list);
    const acrossRaw = valuesOf(rows, x, xField, bySize);
    const acrossCalendar = calendarOf(x, acrossRaw);
    const across = inCalendar(acrossRaw, acrossCalendar);
    // The rows of a heat map are in a fixed order whichever way the engine returns its groups: by size when asked, else the column's natural order (names sorted, numbers and dates ascending).
    const downRaw = splitBy ? valuesOf(rows, splitBy, splitField, bySize) : [null];
    const downCalendar = splitBy ? calendarOf(splitBy, downRaw) : undefined;
    const down = splitBy ? (downCalendar ? inCalendar(downRaw, downCalendar) : bySize || isOrdered(splitField) ? downRaw : downRaw.sort((a, b) => naturalOrder(String(a ?? "null"), String(b ?? "null")))) : [null];
    const axisWords = (list: (string | number | null)[], field: Field | undefined, calendar: ReturnType<typeof calendarCategory>) => monthStarts(list.map((v) => (calendar?.name && v !== null ? calendar.name(v) : categoryName(v, field))));
    const at = (list: (string | number | null)[], v: string | number | null) => list.findIndex((item) => item === (v ?? null));
    const filled = rows.map((row) => [at(across, row[x] ?? null), splitBy ? at(down, row[splitBy] ?? null) : 0, value(row)]);
    const data = filled;
    const numbers = rows.map((row) => Number(value(row))).filter((n) => Number.isFinite(n));
    const low = numbers.length ? Math.min(0, ...numbers) : 0;
    const high = numbers.length ? Math.max(...numbers) : 1;
    return {
      useUTC: true,
      tooltip: { trigger: "item", valueFormatter: format },
      grid: { left: 8, right: 16, top: 16, bottom: 56, outerBoundsMode: "same", outerBoundsContain: "all" },
      xAxis: { type: "category", data: axisWords(across, xField, acrossCalendar), name: input.xTitle, nameLocation: "middle", ...TITLE_CLEAR, splitArea: { show: false }, axisLabel: { hideOverlap: true, interval: 0, fontSize: 11, margin: 6 } },
      yAxis: { type: "category", data: splitBy ? spelled(axisWords(down, splitField, downCalendar)) : [name], inverse: true, name: input.yTitle, nameLocation: "middle", ...TITLE_CLEAR, axisLabel: { hideOverlap: true } },
      // The legend names its two ends and which is more (`heatLegend`); the cells' own numbers are printed where they fit (`fitHeat`).
      visualMap: heatLegend({ min: low, max: high, ramp: input.ramp, yFormat: input.yFormat, settings: input.marks, scale: labelScale(filled.map((cell) => (cell[2] === null ? null : Number(cell[2]))), input.marks?.compact) }),
      // A place no row fills is drawn on a neutral ground with a dash (`emptySeries`), never as the faintest colour of the ramp.
      series: [{ type: "heatmap", name, data, label: heatLabel({ data: filled, ramp: input.ramp, min: low, max: high, yFormat: input.yFormat, settings: input.marks }), ...(input.surface ? { itemStyle: { borderColor: input.surface, borderWidth: 2 } } : {}), emphasis: { itemStyle: { borderWidth: 1 } } }, emptySeries(emptyCells(across.length, down.length, filled, low - (high - low || 1)), input.marks)],
    };
  }

  if (type === "funnel") {
    // Stages in the order of the map when `values` gives one, else as the rows come (largest first, from the query): never sorted here.
    const named = rows.map((row) => ({ raw: String(row[x] ?? "null"), name: categoryName(row[x] ?? null, xField), amount: value(row) }));
    const listed = input.values?.order ?? [];
    const ordered = [...listed.flatMap((key) => named.filter((stage) => stage.raw === key)), ...named.filter((stage) => !listed.includes(stage.raw))];
    const stages = funnelStages(ordered.map((stage) => ({ name: (input.values && chartWords(input.values, stage.raw)) ?? stage.name, value: Number.isFinite(Number(stage.amount)) && stage.amount !== null ? Number(stage.amount) : null })));
    const write = labelNumber(input.yFormat, input.marks && "unit" in input.marks ? input.marks.unit : input.unit, labelScale(stages.map((stage) => stage.value), input.marks?.compact));
    const largest = Math.max(0, ...stages.map((stage) => stage.value ?? 0));
    return {
      tooltip: { trigger: "item", valueFormatter: format },
      legend: { show: false },
      // The stage names may take up to two fifths of the chart (`layoutSideLabels`); the grid's own limit on its outer bounds is a quarter.
      grid: { left: 8, right: 16, top: 8, bottom: 8, outerBoundsMode: "same", outerBoundsContain: "all", outerBoundsClampWidth: "45%" },
      // Bars from zero, one row per stage, the first at the top; the value scale is hidden (every bar says its value) and ends where the longest bar's label begins.
      xAxis: { type: "value", min: 0, max: largest > 0 ? largest / (1 - FUNNEL_LABEL_SHARE) : undefined, show: false },
      yAxis: { type: "category", data: stages.map((stage) => stage.name), inverse: true, axisLine: { show: false }, axisTick: { show: false }, axisLabel: { interval: 0, hideOverlap: false } },
      series: [funnelPad(stages), funnelSeries({ name, stages, write, settings: input.marks })],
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
  // A node a `values` map lists is named and coloured by it, and its ribbons take the colour; the others are neutral. The smallest of each column are gathered into one "Other" (`groupSmallNodes`).
  const { links: wanted, folded } = foldSmallNodes(links, text("chart.other"), (key) => !!(input.values?.colors[key] ?? input.splitColors?.[key]));
  const nodes = flowNodes(wanted, input.values, input.splitColors);
  const nameOf = new Map(nodes.map((node) => [node.key, node.name]));
  return {
    tooltip: { trigger: "item", valueFormatter: format },
    series: [flowSeries({ name, nodes, links: wanted.map((link) => ({ source: nameOf.get(link.source)!, target: nameOf.get(link.target)!, value: link.value })), yFormat: input.yFormat, settings: input.marks, palette: input.palette, surface: input.surface, folded })],
  };
}

/** The most parts a stack keeps by name; the smallest beyond that are gathered into one. */
export const STACK_PARTS = 5;

/**
 * The rows of a stack with its smallest parts (by the sum of the first measure) beyond the `STACK_PARTS`th added up under
 * one name, per x. Rows come back as they were when there are no more parts than the stack keeps, or just one would be gathered.
 */
export function groupSmallParts(rows: Record<string, string | number | null>[], x: string, splitBy: string, columns: string[], other: string): Record<string, string | number | null>[] {
  const totals = new Map<string, number>();
  for (const row of rows) totals.set(String(row[splitBy] ?? "null"), (totals.get(String(row[splitBy] ?? "null")) ?? 0) + (Number(row[columns[0]!]) || 0));
  if (totals.size <= STACK_PARTS + 1) return rows;
  const small = new Set([...totals].sort((a, b) => b[1] - a[1] || naturalOrder(a[0], b[0])).slice(STACK_PARTS).map(([key]) => key));
  const merged = new Map<string, Record<string, string | number | null>>();
  const out: Record<string, string | number | null>[] = [];
  for (const row of rows) {
    if (!small.has(String(row[splitBy] ?? "null"))) {
      out.push(row);
      continue;
    }
    const at = String(row[x] ?? "null");
    const have = merged.get(at);
    if (have) for (const column of columns) have[column] = (Number(have[column]) || 0) + (Number(row[column]) || 0);
    else {
      const first = { ...row, [splitBy]: other };
      merged.set(at, first);
      out.push(first);
    }
  }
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
    const dataIndex = rows.flatMap((row, index) => (wanted.has(String(row[RAW_X] ?? row[x])) ? [index] : []));
    return dataIndex.length > 0 ? [{ seriesIndex, dataIndex }] : [];
  });
}

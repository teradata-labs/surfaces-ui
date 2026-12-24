import { label as text } from "../locale/locale.js";
import { type AxisFormat } from "./option.js";
import { type EmphasisPaint, type EmphasisRule, emphasisLabel, emphasisRich } from "./emphasis.js";
import { BAR_GAP, barThickness } from "./thickness.js";
import { GAP, LABEL_FONT, MAX_LABELLED_ALL, LABEL_LINE, type MarkChart, type MarkSettings, labelNumber, labelScale, measureWith, pixelOf, planBars, planStacks, plotRect } from "./marks.js";

type Series = Record<string, unknown>;
type Row = Record<string, unknown>;

/** What a series is for the marks: a bar measure of a plain or grouped bar chart, a part of a stack, or the stack's total. */
export type BarMark = "single" | "part" | "total";
/** The most series a grouped bar chart labels: past it the bars are too many and too thin to carry a number each. */
export const MAX_GROUPED_SERIES = 3;
/** The most bars a grouped chart labels by default: three series over eight groups. */
export const MAX_GROUPED_LABELLED = 24;
/** Where `sfMark` is kept on a series: ECharts ignores it, and `Chart` and `fitMarks` read it. */
const MARK = "sfMark";
/** Where a grouped chart keeps which of its bars carry a label, when not every one does: a set of row places, read when the label is drawn. */
const SHOW = "sfShow";
/** Where a series keeps the bars whose label is lifted clear of a reference line: row place to pixels. */
const LIFTS = "sfLifts";
/** Where the stack's total series keeps whether its labels carry the unit; the unit goes where it does not fit. */
const UNIT = "sfUnit";

/** Which of a series' bars a chart labels, by their place in its rows; everything when `only` is not set. */
export interface Wanted {
  only?: Set<number>;
}

export interface BarMarkInput {
  series: Series[];
  /** Whether the chart is one the marks apply to: only bars, all on the left scale, and no band behind them. */
  eligible: boolean;
  sideways: boolean;
  /** The order the axis draws its categories in, when the chart set it; else the order the first series' rows give. */
  categories?: string[];
  /** The x column. */
  x: string;
  dataset: unknown;
  yFormat?: AxisFormat;
  marks?: MarkSettings;
  /** Lines that ask for emphasis: a value beyond one is written in its tone, bold (a stack's total is what is compared). */
  emphasis?: { rules: readonly EmphasisRule[]; paint: EmphasisPaint };
}

const list = <T>(value: unknown): T[] => (Array.isArray(value) ? (value as T[]) : value == null ? [] : [value as T]);
const mark = (one: Series): BarMark | undefined => one[MARK] as BarMark | undefined;

/** The column a bar series reads its value from. */
const valueColumn = (one: Series, sideways: boolean): string | undefined => {
  const encode = one.encode as { x?: string; y?: string } | undefined;
  return sideways ? encode?.x : encode?.y;
};

/**
 * Gives the bars of a chart their value labels, off until the chart is laid out (`fitBarMarks` turns them on where they
 * fit). A chart of one bar measure labels each bar; stacked bars label each part and add a hidden series that carries
 * each stack's total. Returns the series, and the names that are not the reader's (the total series), which the legend
 * leaves out. A chart that is anything else, or has `valueLabels: "none"`, comes back as it was.
 */
export function withBarMarks(input: BarMarkInput): { series: Series[]; hidden: string[] } {
  const { series, sideways } = input;
  const settings = input.marks;
  const bars = series.filter((one) => one.type === "bar" && !one.silent);
  if (!input.eligible || settings?.valueLabels === "none" || bars.length === 0 || bars.length !== series.length) return { series, hidden: [] };
  const sets = list<{ source?: Row[] }>(input.dataset);
  const rowsOf = (one: Series) => sets[(one.datasetIndex as number | undefined) ?? 0]?.source ?? [];
  const stacks = new Set(bars.map((one) => one.stack));
  const stacked = bars.length >= 2 && bars.every((one) => typeof one.stack === "string") && stacks.size === 1;
  const single = !stacked && bars.length === 1 && !bars[0]!.stack;
  // Bars side by side, one series for each value of the split column, each bar carrying its own number.
  const grouped = !stacked && bars.length >= 2 && bars.length <= MAX_GROUPED_SERIES && bars.every((one) => !one.stack);
  if (!stacked && !single && !grouped) return { series, hidden: [] };
  // The stacks' categories and what each stack adds up to.
  const xs = stacked ? (input.categories ?? [...new Set(rowsOf(bars[0]!).map((row) => String(row[input.x] ?? "null")))]) : [];
  const totals = xs.map((name) => {
    let sum = 0;
    for (const one of bars) {
      const column = valueColumn(one, sideways);
      const found = rowsOf(one).find((row) => String(row[input.x] ?? "null") === name);
      const value = column && found ? Number(found[column]) : 0;
      if (Number.isFinite(value)) sum += value;
    }
    return sum;
  });
  // The numbers of the chart share one scale (all compact if any is large), whichever mark writes them.
  const every = bars.flatMap((one) => {
    const column = valueColumn(one, sideways);
    return column ? rowsOf(one).map((row) => (row[column] == null ? null : Number(row[column]))) : [];
  });
  const write = labelNumber(input.yFormat, settings?.unit, labelScale([...every, ...totals], settings?.compact));
  const ink = settings?.ink?.text;
  const rules = input.emphasis?.rules ?? [];
  const label = (show: boolean, extra: Record<string, unknown>) => ({ show, fontSize: LABEL_FONT, distance: GAP, ...(ink ? { color: ink } : {}), ...(input.emphasis && rules.length > 0 ? { rich: emphasisRich(rules, input.emphasis.paint, LABEL_FONT) } : {}), ...extra });
  // A bar's number, in the tone of the line it is beyond when there is one.
  const worded = (value: unknown) => (value == null ? "" : emphasisLabel(rules, write(Number(value)), value));
  // A part of a stack is written bare: the unit is in the title, on the axis and in the total.
  const bare = labelNumber(input.yFormat, undefined, labelScale([...every, ...totals], settings?.compact));
  const marked = (value: unknown) => rules.length > 0 && value != null && emphasisLabel(rules, "0", value) !== "0";
  if (single) {
    const column = valueColumn(bars[0]!, sideways);
    if (!column) return { series, hidden: [] };
    const lifts = new Map<number, number>();
    return {
      series: [{ ...bars[0]!, [MARK]: "single", [LIFTS]: lifts, label: label(false, { position: sideways ? "right" : "top", formatter: (point: { data?: Row; dataIndex?: number }) => lifted(worded(point.data?.[column]), lifts, point.dataIndex) }) }],
      hidden: [],
    };
  }

  if (grouped) {
    return {
      series: series.map((one) => {
        const column = valueColumn(one, sideways);
        const wanted: Wanted = {};
        const lifts = new Map<number, number>();
        const shown = (point: { data?: Row; dataIndex?: number }) => (!wanted.only || wanted.only.has(point.dataIndex ?? -1) || marked(point.data?.[column!]) ? lifted(worded(point.data?.[column!]), lifts, point.dataIndex) : "");
        return column ? { ...one, [MARK]: "single", [SHOW]: wanted, [LIFTS]: lifts, label: label(false, { position: sideways ? "right" : "top", formatter: shown }) } : one;
      }),
      hidden: [],
    };
  }

  // A stack: each part carries its own value inside it (decided once the sizes are known), and one hidden series with nothing in it
  // carries the total, which ECharts has no label for. Its bars have no height, so it sits on the end of the stack.
  const parts = bars.map((one) => {
    const column = valueColumn(one, sideways)!;
    return { ...one, [MARK]: "part", label: label(false, { position: "inside", formatter: (point: { data?: Row }) => (point.data?.[column] == null ? "" : bare(Number(point.data[column]))) }) };
  });
  const name = text("chart.total");
  const unitOn = { on: true };
  const barTotal = (value: number) => (unitOn.on ? write(value) : bare(value));
  const total: Series = {
    [UNIT]: unitOn,
    type: "bar",
    name,
    [MARK]: "total",
    stack: bars[0]!.stack,
    silent: true,
    animation: false,
    tooltip: { show: false },
    emphasis: { disabled: true },
    itemStyle: { color: "transparent", borderWidth: 0 },
    // Pairs, so the points sit on the categories the rows already made: a plain list of zeros would add categories of its own.
    data: xs.map((category) => (sideways ? [0, category] : [category, 0])),
    label: label(false, { position: sideways ? "right" : "top", formatter: (point: { dataIndex: number }) => emphasisLabel(rules, barTotal(totals[point.dataIndex] ?? 0), totals[point.dataIndex] ?? 0) }),
  };
  return { series: [...parts, total], hidden: [name] };
}

/** A bar's label lifted by `lifts` pixels (a rich-text style of `fitBarMarks`), so it clears a reference line it would sit on. */
const lifted = (words: string, lifts: Map<number, number>, place: number | undefined): string => {
  const by = place === undefined ? undefined : lifts.get(place);
  return by && words && !words.startsWith("{") ? `{up${by}|${words}}` : words;
};

/** The legend, leaving out the names that are not the reader's. Anything else comes back as it was. */
export function withoutHidden(legend: Record<string, unknown>, series: Series[], hidden: string[]): Record<string, unknown> {
  if (hidden.length === 0) return legend;
  const names = list<string>(legend.data).length > 0 ? list<string>(legend.data) : series.map((one) => String(one.name));
  return { ...legend, data: names.filter((name) => !hidden.includes(name)) };
}

/** The series that are the reader's own: not the hidden one that carries a stack's total. */
export const readerSeries = (series: unknown[]): unknown[] => series.filter((one) => (one as Series)[MARK] !== "total");

// ---------------------------------------------------------------------------------------------------------------
// Fitting, once the chart is laid out.
// ---------------------------------------------------------------------------------------------------------------

export interface FitContext {
  settings: MarkSettings;
  yFormat?: AxisFormat;
  /** Measures a string in the label font; a stand-in for tests. */
  measure?: (text: string) => number;
}

interface DrawnOption {
  textStyle?: { fontFamily?: string } | { fontFamily?: string }[];
  dataset?: unknown;
  series?: Series[];
  xAxis?: Record<string, unknown> | Record<string, unknown>[];
  yAxis?: Record<string, unknown> | Record<string, unknown>[];
}

/** What a pass wrote last on each chart, so a pass that changes nothing ends the loop. */
const applied = new WeakMap<object, string>();
/** The end given to a chart's value scale for headroom, kept between passes so the second pass does not take it back. */
const extended = new WeakMap<object, number>();

/**
 * Prints the values of bars where they fit, once the chart is laid out and after every resize (the widths are known only
 * then). One measure: each bar's value past its end, with the value scale given the headroom the longest needs. When every
 * bar is labelled the value axis's numbers and lines say nothing the labels do not, so they go (the baseline and the title
 * stay), unless reference lines are drawn against them. A stack: the total past the end of each stack, and each part's value
 * inside it where the part is big enough for the text with a theme text colour that reads on its fill at 4.5:1. Nothing that
 * does not fit is drawn, so nothing overlaps (`planBars`, `planStacks`). Returns what it wrote, to tell a pass that changes nothing.
 */
export function fitBarMarks(chart: MarkChart, built: Record<string, unknown>, context: FitContext): string | undefined {
  const settings = context.settings;
  const ink = settings.ink;
  const option = built as DrawnOption;
  const series = option.series ?? [];
  const singles = series.filter((one) => mark(one) === "single").length;
  const kind = singles > 1 ? "group" : singles === 1 ? "single" : series.some((one) => mark(one) === "part") ? "stack" : undefined;
  if (!kind || !ink || settings.valueLabels === "none") return undefined;
  const mode = settings.valueLabels === "all" ? "all" : "auto";
  const yAxis = Array.isArray(option.yAxis) ? option.yAxis[0] : option.yAxis;
  const xAxis = Array.isArray(option.xAxis) ? option.xAxis[0] : option.xAxis;
  const sideways = yAxis?.type === "category";
  const rect = plotRect(chart);
  const width = chart.getWidth?.();
  const height = chart.getHeight?.();
  const textStyle = Array.isArray(option.textStyle) ? option.textStyle[0] : option.textStyle;
  const drawn = chart.getOption() as DrawnOption | undefined;
  const drawnStyle = Array.isArray(drawn?.textStyle) ? drawn.textStyle[0] : drawn?.textStyle;
  const measure = context.measure ?? measureWith(`${LABEL_FONT}px ${drawnStyle?.fontFamily ?? textStyle?.fontFamily ?? "sans-serif"}`);
  if (!rect || !width || !height || !measure) return undefined;

  const valueAxis = sideways ? "x" : "y";
  const categoryAxis = sideways ? "y" : "x";
  const valueSpec = sideways ? xAxis : yAxis;
  const at = (value: number) => pixelOf(chart, valueAxis, value);
  // On a time axis the categories are the distinct moments drawn, and a bar's band is the least gap between neighbours.
  const timed = !sideways && xAxis?.type === "time";
  const sets = (Array.isArray(option.dataset) ? option.dataset : [option.dataset]) as ({ source?: Row[] } | undefined)[];
  const x = (series.find((one) => mark(one) !== "total")?.encode as { x?: string; y?: string } | undefined)?.[sideways ? "y" : "x"];
  // The engine's times arrive as ISO text or as milliseconds; both are the same moment.
  const keyOf = (value: unknown): string => (timed ? String(typeof value === "number" ? value : Date.parse(String(value))) : String(value ?? "null"));
  const moments = timed
    ? [...new Set((sets[(series[0]?.datasetIndex as number | undefined) ?? 0]?.source ?? []).map((row) => Number(keyOf(row[x ?? ""]))).filter(Number.isFinite))].sort((a, b) => a - b)
    : undefined;
  const band = moments
    ? moments.length > 1
      ? Math.min(...moments.slice(1).map((moment, place) => Math.abs(pixelOf(chart, "x", moment) - pixelOf(chart, "x", moments[place]!))))
      : rect.width
    : Math.abs(pixelOf(chart, categoryAxis, 1) - pixelOf(chart, categoryAxis, 0));
  if (!Number.isFinite(band) || band <= GAP) return undefined;
  const base = at(0);
  // The chart's margin past the plot is where labels may reach, less a margin of air; a legend or a title takes the rest.
  const slack = Math.min(12, sideways ? width - (rect.x + rect.width) : rect.y);
  const order = moments?.map(String) ?? (Array.isArray(((sideways ? yAxis : xAxis) as { data?: unknown[] } | undefined)?.data) ? ((sideways ? yAxis : xAxis) as { data: unknown[] }).data.map(String) : undefined) ?? [...new Set((sets[(series[0]?.datasetIndex as number | undefined) ?? 0]?.source ?? []).map((row) => String(row[x ?? ""] ?? "null")))];
  const index = new Map(order.map((name, place) => [name, place]));
  const originalMax = valueSpec?.max;

  // The values of each part, by category, from the rows the chart draws.
  const parts = series.filter((one) => mark(one) === "single" || mark(one) === "part");
  const cells = parts.map((one) => {
    const column = valueColumn(one, sideways);
    const byCategory: (number | null)[] = order.map(() => null);
    for (const row of sets[(one.datasetIndex as number | undefined) ?? 0]?.source ?? []) {
      const place = index.get(keyOf(row[x ?? ""]));
      const value = column ? row[column] : null;
      if (place !== undefined && value != null && Number.isFinite(Number(value))) byCategory[place] = Number(value);
    }
    return byCategory;
  });
  // What the chart's numbers share, as when its labels were built.
  const sums = order.map((_, place) => cells.reduce((sum, values) => sum + (values[place] ?? 0), 0));
  const scale = labelScale(kind === "stack" ? [...cells.flat(), ...sums] : cells.flat(), settings.compact);
  const write = labelNumber(context.yFormat, settings.unit, scale);
  // A part of a stack is written bare, and a total keeps the unit only where it fits.
  const bare = labelNumber(context.yFormat, undefined, scale);
  const valueKey = sideways ? "xAxis" : "yAxis";
  // Back as it was built: labels off, the scale's numbers and lines on, its own end.
  const leave = (why: string): string => {
    if (applied.has(chart) && !applied.get(chart)!.startsWith("off")) {
      chart.setOption({ series: series.map((one) => (mark(one) ? { label: { show: false } } : {})), [valueKey]: { axisLabel: { show: true, showMaxLabel: null }, splitLine: { show: true }, max: originalMax ?? null } });
    }
    for (const one of series) if ((one[SHOW] as Wanted | undefined)?.only) delete (one[SHOW] as Wanted).only;
    applied.set(chart, `off:${why}`);
    extended.delete(chart);
    return `off:${why}`;
  };

  const negative = cells.some((values) => values.some((value) => value !== null && value < 0));
  if (negative) return leave("negative");

  const totals = sums;
  const ends = kind === "group" ? cells.flat() : kind === "single" ? cells[0]!.map((value) => value) : totals.map((value, place) => (cells.some((values) => values[place] !== null) ? value : null));
  const reach = Math.max(0, ...ends.map((value) => value ?? 0));
  const labels = ends.map((value) => (value === null ? "" : write(value)));
  const widest = Math.max(0, ...labels.map(measure));
  // Headroom: the largest end must leave room for its label before the edge of the chart. A value axis from zero, which is what bars have.
  const along = sideways ? rect.width : rect.height;
  const need = (sideways ? widest : LABEL_LINE) + GAP - slack;
  const roomNow = sideways ? rect.x + rect.width - at(reach) : at(reach) - rect.y;
  let nextMax: number | undefined = extended.get(chart);
  if (reach > 0 && roomNow < need && along > 2 * need + 24) nextMax = (reach * along) / (along - need);
  if (nextMax !== undefined) extended.set(chart, nextMax);
  // Where a value's end falls on the scale, as it will be once the headroom is given.
  const endPixel = (value: number) => (nextMax ? (sideways ? base + (value / nextMax) * along : base - (value / nextMax) * along) : at(value));
  const room = (value: number) => (sideways ? rect.x + rect.width - endPixel(value) : endPixel(value) - rect.y) + slack;
  const cases = ends.flatMap((value) => (value === null ? [] : [{ text: write(value), room: room(value) }]));
  // Side by side, a bar's label has the room from its centre to the next bar's, which is the bar and the gap ECharts leaves (20% of a bar, bars no thicker than `barThickness`).
  const pitch = (1 + BAR_GAP) * barThickness(band, parts.length, sideways);
  const plan = planBars({ sideways, mode, band: kind === "group" ? pitch : band, bars: cases, ...(kind === "group" ? { max: mode === "all" ? MAX_LABELLED_ALL : MAX_GROUPED_LABELLED } : {}), measure });
  // Side by side and too close to carry a number each: the highest, the lowest and any bar a line marks are labelled, where none touches another.
  let chosen: Set<number>[] | undefined;
  if (kind === "group" && !plan.show && (plan.why === "band" || plan.why === "count") && !sideways) {
    chosen = pickGrouped(parts, cells, sets, index, keyOf, x, sideways, band, pitch, measure, write);
    if (chosen.every((one) => one.size === 0)) return leave(plan.why ?? "room");
  } else if (kind !== "stack" && !plan.show) return leave(plan.why ?? "room");
  if (kind === "group") parts.forEach((one, s) => { const wanted = one[SHOW] as Wanted | undefined; if (wanted) { if (chosen) wanted.only = chosen[s]; else delete wanted.only; } });

  const patch: Record<string, unknown>[] = series.map(() => ({}));
  let key: string;
  if (kind !== "stack") {
    // A label above a bar that would sit on a reference line is lifted to just above the line.
    const lines = sideways ? [] : list<{ yAxis?: number }>((series.find((one) => one.markLine)?.markLine as { data?: unknown } | undefined)?.data).flatMap((one) => (typeof one.yAxis === "number" ? [endPixel(one.yAxis)] : []));
    const rich: Record<string, unknown> = {};
    let liftKey = "";
    parts.forEach((one) => {
      const lifts = one[LIFTS] as Map<number, number> | undefined;
      const column = valueColumn(one, sideways);
      lifts?.clear();
      if (!lifts || !column || lines.length === 0) return;
      const format = (one.label as { formatter?: (point: { data?: Row; dataIndex: number }) => string } | undefined)?.formatter;
      (sets[(one.datasetIndex as number | undefined) ?? 0]?.source ?? []).forEach((row, rowIndex) => {
        const value = row[column];
        if (value == null || !Number.isFinite(Number(value)) || format?.({ data: row, dataIndex: rowIndex }).startsWith("{")) return;
        const top = endPixel(Number(value));
        for (const line of lines) {
          const gap = top - line;
          if (gap >= GAP - 2 && gap <= GAP + LABEL_LINE + 2) {
            const by = Math.ceil(gap - GAP + 3);
            lifts.set(rowIndex, by);
            rich[`up${by}`] = { fontSize: LABEL_FONT, color: ink.text, padding: [0, 0, by, 0] };
            liftKey += `${rowIndex}:${by},`;
          }
        }
      });
    });
    for (const one of parts) patch[series.indexOf(one)] = { label: { show: true, formatter: (one.label as { formatter?: unknown }).formatter, rich } };
    // With every bar labelled the scale's numbers and lines repeat them; reference lines are read against the scale, so it stays then.
    const referenced = series.some((s) => s.markLine !== undefined);
    const quiet = !referenced;
    key = `${kind}|${quiet ? "q" : "v"}|${liftKey}|${nextMax ? Math.round(nextMax * 1000) : 0}|${chosen ? chosen.map((one) => [...one].join(".")).join(",") : "*"}`;
    chart.setOption({
      series: patch,
      [valueKey]: { axisLabel: { show: !quiet, showMaxLabel: nextMax === undefined }, splitLine: { show: !quiet }, max: nextMax ?? originalMax ?? null },
    });
  } else {
    // Stacks: the totals past each stack's end, the parts inside where they fit.
    const barSize = barThickness(band, 1, sideways);
    const unitState = (series.find((one) => mark(one) === "total")?.[UNIT] ?? { on: true }) as { on: boolean };
    const stackCases = order.map((_, place) => ({
      total: write(totals[place]!),
      room: room(totals[place]!),
      parts: parts.map((_, s) => {
        const value = cells[s]![place];
        if (value === null || value === undefined) return { text: "", thickness: 0 };
        const before = cells.slice(0, s).reduce((sum, values) => sum + (values[place] ?? 0), 0);
        return { text: bare(value), thickness: Math.abs(endPixel(before + value) - endPixel(before)), share: reach > 0 ? value / reach : undefined };
      }),
    }));
    const fills = parts.map((one) => fillOf(one, series.indexOf(one), ink.series));
    let plan2 = planStacks({ sideways, mode, band, barSize, stacks: stackCases, fills, measure, inks: [ink.text, ink.surface] });
    unitState.on = true;
    if (!plan2.totals && settings.unit) {
      const plain = planStacks({ sideways, mode, band, barSize, stacks: stackCases.map((one, place) => ({ ...one, total: bare(totals[place]!) })), fills, measure, inks: [ink.text, ink.surface] });
      if (plain.totals) {
        plan2 = plain;
        unitState.on = false;
      }
    }
    const shownParts = plan2.parts.some((part) => part.show.some(Boolean));
    if (!plan2.totals && !shownParts) return leave("nothing");
    parts.forEach((one, s) => {
      const plan3 = plan2.parts[s]!;
      const column = valueColumn(one, sideways);
      const rows = sets[(one.datasetIndex as number | undefined) ?? 0]?.source ?? [];
      const wanted = new Set<number>();
      rows.forEach((row, rowIndex) => {
        const place = index.get(keyOf(row[x ?? ""]));
        if (place !== undefined && plan3.show[place]) wanted.add(rowIndex);
      });
      patch[series.indexOf(one)] = {
        label: { show: plan3.color !== undefined && wanted.size > 0, color: plan3.color, formatter: (point: { data?: Row; dataIndex: number }) => (wanted.has(point.dataIndex) && column && point.data?.[column] != null ? bare(Number(point.data[column])) : "") },
      };
    });
    const totalSeries = series.find((one) => mark(one) === "total");
    if (totalSeries) patch[series.indexOf(totalSeries)] = { label: { show: plan2.totals, formatter: (totalSeries.label as { formatter?: unknown } | undefined)?.formatter } };
    key = `stack|${plan2.totals ? (unitState.on ? "t" : "b") : "-"}|${plan2.parts.map((part) => part.show.map((on) => (on ? 1 : 0)).join("")).join(",")}|${nextMax ? Math.round(nextMax * 1000) : 0}`;
    chart.setOption({ series: patch, [valueKey]: { axisLabel: { show: true, showMaxLabel: nextMax === undefined }, splitLine: { show: true }, max: nextMax ?? originalMax ?? null } });
  }
  applied.set(chart, key);
  return key;
}

/** The fill a bar series is drawn in: its own colour, else the theme's by its place. */
function fillOf(one: Series, index: number, palette: readonly string[]): string | undefined {
  const style = one.itemStyle as { color?: unknown } | undefined;
  if (typeof style?.color === "string") return style.color;
  return palette.length ? palette[index % palette.length] : undefined;
}

/**
 * Which bars of a grouped chart carry a number when they cannot all: the marked ones (their label is written in a tone), the
 * highest and the lowest, each only where it touches no other label. Returns, for each series, the places of its rows.
 */
function pickGrouped(parts: Series[], cells: (number | null)[][], sets: ({ source?: Row[] } | undefined)[], index: Map<string, number>, keyOf: (value: unknown) => string, x: string | undefined, sideways: boolean, band: number, pitch: number, measure: (text: string) => number, write: (value: number) => string): Set<number>[] {
  type Candidate = { s: number; place: number; value: number; row: number; rank: number };
  const found: Candidate[] = [];
  const values = cells.flat().filter((value): value is number => value !== null);
  const high = Math.max(...values);
  const low = Math.min(...values);
  parts.forEach((one, s) => {
    const column = valueColumn(one, sideways);
    const format = (one.label as { formatter?: (point: { data?: Row; dataIndex: number }) => string } | undefined)?.formatter;
    (sets[(one.datasetIndex as number | undefined) ?? 0]?.source ?? []).forEach((row, rowIndex) => {
      const place = index.get(keyOf(row[x ?? ""]));
      const value = column ? row[column] : null;
      if (place === undefined || value == null || !Number.isFinite(Number(value))) return;
      const marked = format?.({ data: row, dataIndex: rowIndex }).startsWith("{") === true;
      const rank = marked ? 0 : Number(value) === high ? 1 : Number(value) === low ? 2 : 3;
      if (rank < 3) found.push({ s, place, value: Number(value), row: rowIndex, rank });
    });
  });
  const chosen = parts.map(() => new Set<number>());
  const taken: Candidate[] = [];
  for (const candidate of found.sort((a, b) => a.rank - b.rank)) {
    const wide = measure(write(candidate.value)) + 2 * GAP;
    const clear = taken.every((other) => Math.abs((candidate.place - other.place) * band + (candidate.s - other.s) * pitch) >= Math.max(wide, measure(write(other.value)) + 2 * GAP));
    if (clear && wide <= band) {
      taken.push(candidate);
      chosen[candidate.s]!.add(candidate.row);
    }
  }
  return chosen;
}

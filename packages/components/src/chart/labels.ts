import { periodParts } from "./timeAxis.js";

/** Air between one label and the next. */
const GAP = 8;

/**
 * A label broken onto lines no wider than `width`, at its spaces and nowhere
 * else. A label with a word wider than the width is returned as it is: a word
 * cut in the middle ("Ger", "man", "y") reads worse than a label left out,
 * which is what the axis does with one that collides.
 */
export function wrapLabel(text: string, width: number, measure: (text: string) => number): string {
  if (measure(text) <= width) return text;
  const words = text.split(" ").filter((word) => word !== "");
  if (words.length < 2 || words.some((word) => measure(word) > width)) return text;
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    const longer = line === "" ? word : `${line} ${word}`;
    if (line !== "" && measure(longer) > width) {
      lines.push(line);
      line = word;
    } else line = longer;
  }
  lines.push(line);
  return lines.join("\n");
}

/** The text cut to `width` with an ellipsis, or whole when it fits. The full text stays in the tooltip and the chart's reading. */
export function truncateLabel(text: string, width: number, measure: (text: string) => number): string {
  if (measure(text) <= width) return text;
  const fits = (n: number) => measure(`${text.slice(0, n).trimEnd()}…`) <= width;
  let low = 0;
  let high = text.length;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    if (fits(mid)) low = mid;
    else high = mid - 1;
  }
  return low === 0 ? "…" : `${text.slice(0, low).trimEnd()}…`;
}

/** Past this many categories a label that does not fit is thinned, not turned on its side. */
export const MAX_ROTATED_LABELS = 40;
/** The least air between two labels drawn as they are. */
const TIGHT = 4;
/** How tall a line of label is, as a share of its font size. */
const LINE = 1.2;
/** The most a label may be turned: 45 degrees. */
const TILT = Math.SQRT1_2;

/** How a category axis writes its labels, from what was measured. */
export interface LabelLayout {
  /**
   * What was done, in the order tried: "fit" (as they are), "wrap" (two lines at word breaks), "rotate" (tilted 45
   * degrees), "truncate" (cut with an ellipsis, wrapped or tilted) and "thin" (every label that does not collide).
   */
  strategy: "fit" | "wrap" | "rotate" | "truncate" | "thin";
  /** ECharts' `axisLabel.interval`: 0 shows every label, n skips n between shown ones. */
  interval: number;
  /** Degrees; 0 or 45. */
  rotate: 0 | 45;
  /** The most pixels one line of a label may take. */
  width: number;
  /** "break" where labels are wrapped, "truncate" where cut, "none" otherwise. */
  overflow: "none" | "break" | "truncate";
  /** Pixels the labels take across the axis (down a bottom axis, along a side one): the margin they ask for. */
  reserve: number;
  /** The label as drawn (`index` is its place on the axis, which a period label reads to tell where the year changes). */
  format(label: string, index?: number): string;
}

export interface LabelLayoutInput {
  labels: string[];
  /** Pixels from one tick to the next along the axis. */
  band: number;
  measure: (text: string) => number;
  fontSize?: number;
  /** The most the labels may take across the axis, so they never squeeze the plot. */
  limit?: number;
  /** Never tilt a label: it is cut or thinned instead (a heat map's columns). */
  flat?: boolean;
}

const GIVEN_WHOLE = (label: string) => label;

/**
 * How a category axis along the bottom should write its labels so every one shows, trying in order: as they are;
 * wrapped onto two lines at word breaks; tilted 45 degrees; the same cut short with an ellipsis where they would
 * take more than `limit` of the chart's height; and only where the bands are too narrow for a tilted label (or
 * there are more than `MAX_ROTATED_LABELS`) thinned, which keeps every nth. Pure: nothing here knows ECharts.
 */
export function layoutCategoryLabels(input: LabelLayoutInput): LabelLayout {
  const { labels, band, measure, fontSize = 12, limit = 108 } = input;
  const line = fontSize * LINE;
  const room = band - GAP;
  const widest = Math.max(0, ...labels.map(measure));
  const periods = labels.length > 1 ? layoutPeriods(input) : undefined;
  if (periods) return periods;
  // As they are, they need only a little air between them: short labels such as 1, 2, 3 sit closer than words do.
  if (widest <= band - TIGHT) return { strategy: "fit", interval: 0, rotate: 0, width: widest, overflow: "none", reserve: line, format: GIVEN_WHOLE };
  const wrapped = (label: string) => wrapLabel(label, room, measure);
  if (input.flat) {
    // Not tilted: as many as touch nothing, each whole, the first and then every nth.
    // Every nth label, the least n at which no two shown labels touch (a label of two lines is as wide as its longer line).
    const lineWidths = labels.map((label) => Math.max(...label.split("\n").map(measure)));
    let interval = 0;
    while (interval < labels.length && !lineWidths.filter((_, place) => place % (interval + 1) === 0).every((wide, at, shown) => at === 0 || (wide + shown[at - 1]!) / 2 + TIGHT <= (interval + 1) * band)) interval += 1;
    const twice = labels.every((label) => wrapped(label).split("\n").length <= 2 && wrapped(label).split("\n").every((one) => measure(one) <= room));
    if (twice && 2 * line <= limit) return { strategy: "wrap", interval: 0, rotate: 0, width: room, overflow: "break", reserve: 2 * line, format: wrapped };
    return { strategy: "thin", interval, rotate: 0, width: widest, overflow: "none", reserve: line, format: GIVEN_WHOLE };
  }
  const twoLines = labels.every((label) => {
    const lines = wrapped(label).split("\n");
    return lines.length <= 2 && lines.every((one) => measure(one) <= room);
  });
  if (twoLines && 2 * line <= limit) return { strategy: "wrap", interval: 0, rotate: 0, width: room, overflow: "break", reserve: 2 * line, format: wrapped };
  // A tilted label needs a band as wide as its height seen from the side.
  const tilted = line / TILT;
  // The text a tilted label may have: what is left of `limit` once its own height is taken.
  const text = Math.max(measure("…"), (limit - line * TILT) / TILT);
  const cut = (label: string) => truncateLabel(label, text, measure);
  const cutAny = widest > text;
  const reserve = (Math.min(widest, text) + line) * TILT;
  if (band >= tilted && labels.length <= MAX_ROTATED_LABELS) {
    return { strategy: cutAny ? "truncate" : "rotate", interval: 0, rotate: 45, width: Math.min(widest, text), overflow: cutAny ? "truncate" : "none", reserve, format: cutAny ? cut : GIVEN_WHOLE };
  }
  const interval = Math.max(0, Math.ceil(tilted / Math.max(band, 1)) - 1, Math.ceil(labels.length / MAX_ROTATED_LABELS) - 1);
  return { strategy: "thin", interval, rotate: 45, width: Math.min(widest, text), overflow: cutAny ? "truncate" : "none", reserve, format: cutAny ? cut : GIVEN_WHOLE };
}

/**
 * Month and quarter codes ("2025-01") written as months ("Jan 2025"). Where they do not fit whole, a label is the month
 * alone with the year under the first label and under each January, and where even those touch, every nth is drawn, with
 * the year under the first of each year that shows: never tilted, since a short readable label can always be thinned.
 * Undefined unless every label is a period.
 */
function layoutPeriods(input: LabelLayoutInput): LabelLayout | undefined {
  const { labels, band, measure, fontSize = 12 } = input;
  const parts = labels.map((label) => periodParts(label, true));
  if (!parts.every(Boolean)) return undefined;
  const line = fontSize * LINE;
  const whole = (at: number) => `${parts[at]!.name} ${parts[at]!.year}`;
  const index = new Map(labels.map((label, at) => [label, at]));
  const base = { rotate: 0 as const, width: band };
  if (Math.max(...parts.map((_, at) => measure(whole(at)))) <= band - TIGHT) return { ...base, strategy: "fit", interval: 0, overflow: "none", reserve: line, format: (label) => whole(index.get(label) ?? 0) };
  // Every nth label when the labels touch: a label is as wide as its month, or its year where it carries one (the first and each January).
  const yearsFor = (interval: number) => {
    const at = new Set<number>();
    const seen = new Set<string>();
    parts.forEach((part, place) => {
      if (place % (interval + 1) === 0 && !seen.has(part!.year)) {
        seen.add(part!.year);
        at.add(place);
      }
    });
    return at;
  };
  const roomy = (interval: number, years: Set<number>) => {
    const shown = parts.map((_, place) => place).filter((place) => place % (interval + 1) === 0);
    const wide = (place: number) => Math.max(measure(parts[place]!.name), years.has(place) ? measure(parts[place]!.year) : 0);
    return shown.every((place, at) => at === 0 || (wide(place) + wide(shown[at - 1]!)) / 2 + 2 <= (place - shown[at - 1]!) * band);
  };
  let interval = 0;
  while (interval < labels.length && !roomy(interval, yearsFor(interval))) interval += 1;
  const yearAt = yearsFor(interval);
  const format = (label: string, at = index.get(label) ?? 0) => (yearAt.has(at) ? `${parts[at]!.name}\n${parts[at]!.year}` : parts[at]!.name);
  return { ...base, strategy: interval > 0 ? "thin" : "wrap", interval, overflow: "none", reserve: 2 * line, format: (label, at) => format(label, at) };
}

export interface SideLabelInput extends LabelLayoutInput {
  /** The chart's width: the labels beside horizontal bars may take a share of it, and no more. */
  chartWidth: number;
}

/**
 * How the category axis down the left of horizontal bars should write its labels. The margin grows to hold the
 * longest label, up to about two fifths of the chart; past that a label wraps onto two lines if its band is tall
 * enough, and is otherwise cut with an ellipsis. Rows closer together than a line of text are thinned.
 */
export function layoutSideLabels(input: SideLabelInput): LabelLayout {
  const { labels, band, measure, fontSize = 12, chartWidth } = input;
  const line = fontSize * LINE;
  const bound = Math.max(64, chartWidth * 0.4);
  // Months and dates written as codes ("2025-01") read as the words an axis would give them ("Jan 2025").
  const parts = labels.map((label) => periodParts(label, true));
  const periods = parts.length > 1 && parts.every(Boolean);
  const named = periods ? labels.map((_, at) => `${parts[at]!.name} ${parts[at]!.year}`) : labels;
  const widest = Math.max(0, ...named.map(measure));
  const interval = band >= line ? 0 : Math.ceil(line / Math.max(band, 1)) - 1;
  const base = { interval, rotate: 0 as const };
  if (periods) return { ...base, strategy: interval > 0 ? "thin" : "fit", width: widest, overflow: "none", reserve: widest, format: (label) => named[labels.indexOf(label)] ?? label };
  if (widest <= bound) return { ...base, strategy: interval > 0 ? "thin" : "fit", width: widest, overflow: "none", reserve: widest, format: GIVEN_WHOLE };
  const lines = (label: string) => {
    const parts = wrapLabel(label, bound, measure).split("\n");
    if (parts.length <= 2) return parts;
    return [parts[0]!, parts.slice(1).join(" ")];
  };
  if (band >= 2 * line + 2) {
    const format = (label: string) => lines(label).map((one) => truncateLabel(one, bound, measure)).join("\n");
    const clipped = labels.some((label) => lines(label).some((one) => measure(one) > bound));
    return { ...base, strategy: clipped ? "truncate" : "wrap", width: bound, overflow: clipped ? "truncate" : "break", reserve: bound, format };
  }
  return { ...base, strategy: "truncate", width: bound, overflow: "truncate", reserve: bound, format: (label) => truncateLabel(label, bound, measure) };
}

/** The part of an ECharts instance this needs, so it can be tested without a canvas. */
export interface LabelChart {
  getOption(): unknown;
  convertToPixel(finder: { xAxisIndex: number } | { yAxisIndex: number }, value: number): number | number[];
  setOption(option: unknown): void;
  resize?(): void;
  getWidth?(): number;
  getHeight?(): number;
}

/** Marks the formatter this file sets, to tell it from one a caller gave through `option`. */
const OURS = Symbol("surfaces category label wrap");

interface DrawnAxis {
  type?: string;
  data?: unknown[];
  axisLabel?: { formatter?: unknown; fontSize?: number; fontFamily?: string };
}

interface DrawnOption {
  textStyle?: { fontFamily?: string } | { fontFamily?: string }[];
  dataZoom?: unknown[];
  dataset?: { source?: Record<string, unknown>[] }[];
  series?: { type?: string; datasetIndex?: number; encode?: Record<string, unknown> }[];
  xAxis?: DrawnAxis[];
  yAxis?: DrawnAxis[];
}

/** Measures text as the axis draws it, or nothing where there is no canvas to measure with. */
function canvasMeasure(font: string): ((text: string) => number) | undefined {
  if (typeof document === "undefined") return undefined;
  let context: CanvasRenderingContext2D | null = null;
  try {
    context = document.createElement("canvas").getContext("2d");
  } catch {
    return undefined;
  }
  if (!context) return undefined;
  context.font = font;
  const drawing = context;
  return (text) => drawing.measureText(text).width;
}

/** The category names an axis will draw, in order: its own data, or else the values of the column its series encode. */
function categoryNames(option: DrawnOption, axis: DrawnAxis, key: "x" | "y"): string[] {
  if (Array.isArray(axis.data) && axis.data.length > 0) {
    return axis.data.map((item) => (item !== null && typeof item === "object" ? String((item as { value?: unknown; name?: unknown }).value ?? (item as { name?: unknown }).name) : String(item)));
  }
  const seen = new Set<string>();
  for (const one of option.series ?? []) {
    const column = one.encode?.[key];
    const source = option.dataset?.[one.datasetIndex ?? 0]?.source;
    if (typeof column !== "string" || !Array.isArray(source)) continue;
    for (const row of source) seen.add(String(row[column] ?? "null"));
  }
  return [...seen];
}

/**
 * Lays out the labels of a category axis so each one shows: wrapped, tilted or cut by `layoutCategoryLabels` along
 * the bottom, and by `layoutSideLabels` down the left of horizontal bars. Without it a label wider than its band is
 * hidden where it would touch its neighbour (seen: "3 products" missing between "2 products" and "4 products" in a
 * narrow card; five of seven menu categories named). The width of a band is known only once the chart is laid out,
 * so this runs after the option is set and after each resize.
 */
export function fitCategoryLabels(chart: LabelChart, measure?: (text: string) => number): void {
  // The bands are measured on the layout the chart has, and the labels written change that layout (a tilted label
  // takes more room below and can move the plot's edges), so a band read at the first pass can differ by a pixel from
  // the one read after it, and sit either side of the width a wrapped label needs. Lay out again until the same
  // layout is chosen twice in a row, and lay the chart out afresh each time a layout is changed: ECharts keeps a
  // tilted axis tilted otherwise, though its option says 0, which drew labels wrapped and tilted on the axis line.
  for (let pass = 0; pass < MAX_PASSES; pass++) {
    const before = applied.get(chart);
    const now = fitOnce(chart, measure);
    if (now === undefined) return;
    applied.set(chart, now);
    // Without a way to lay the chart out again there is nothing new to measure.
    if (now === before || !chart.resize) return;
    chart.resize();
  }
}

/** The layout last written to each chart (its strategy, tilt and thinning), to tell a pass that changes nothing. */
const applied = new WeakMap<object, string>();

/** Whether the category labels of a laid-out chart are tilted: the last layout written for it needed to turn them. */
export const labelsTilted = (chart: object): boolean => Number((applied.get(chart) ?? "").split("|")[1] ?? 0) !== 0;
/** The most layouts tried in a row before the last one stands. */
const MAX_PASSES = 3;

/** One layout of the labels of a chart's category axis; the key of what it wrote, or nothing where it wrote nothing. */
function fitOnce(chart: LabelChart, measure?: (text: string) => number): string | undefined {
  const option = chart.getOption() as DrawnOption | undefined;
  const across = option?.xAxis?.[0];
  const down = option?.yAxis?.[0];
  // Horizontal bars have their categories down the side, and values along the bottom.
  const side = across?.type !== "category" && down?.type === "category";
  const axis = side ? down : across;
  if (!axis || axis.type !== "category") return undefined;
  // Past 60 points the zoom bar shows and the bands are too narrow for words.
  if ((option?.dataZoom?.length ?? 0) > 0) return undefined;
  // A formatter the caller gave through `option` is theirs to keep.
  const given = axis.axisLabel?.formatter;
  if (given !== undefined && given !== null && !(typeof given === "function" && OURS in given)) return undefined;
  const textStyle = Array.isArray(option?.textStyle) ? option.textStyle[0] : option?.textStyle;
  const fontSize = axis.axisLabel?.fontSize ?? 12;
  const measured = measure ?? canvasMeasure(`${fontSize}px ${axis.axisLabel?.fontFamily ?? textStyle?.fontFamily ?? "sans-serif"}`);
  if (!measured) return undefined;
  const at = (index: number) => {
    const pixel = chart.convertToPixel(side ? { yAxisIndex: 0 } : { xAxisIndex: 0 }, index);
    return Array.isArray(pixel) ? pixel[0]! : pixel;
  };
  const band = Math.abs(at(1) - at(0));
  if (!Number.isFinite(band) || band <= GAP) return undefined;
  const key = side ? "yAxis" : "xAxis";
  const labels = option ? categoryNames(option, axis, side ? "y" : "x") : [];
  if (labels.length === 0) {
    // Nothing to measure ahead of time: wrap each label to its band as it is drawn.
    const width = band - GAP;
    const formatter = Object.assign((value: unknown) => wrapLabel(String(value), width, measured), { [OURS]: true });
    chart.setOption({ [key]: { axisLabel: { formatter } } });
    return "plain";
  }
  const height = chart.getHeight?.();
  const layout = side
    ? layoutSideLabels({ labels, band, measure: measured, fontSize, chartWidth: chart.getWidth?.() ?? 480 })
    : layoutCategoryLabels({ labels, band, measure: measured, fontSize, flat: option?.series?.[0]?.type === "heatmap", ...(height ? { limit: Math.max(48, Math.min(120, height * 0.36)) } : {}) });
  const formatter = Object.assign((value: unknown, at?: number) => layout.format(String(value), at), { [OURS]: true });
  // Every label is drawn unless the layout thinned them: hiding is for labels that collide, and these were made not to.
  chart.setOption({ [key]: { axisLabel: side ? { formatter, interval: layout.interval } : { formatter, interval: layout.interval, rotate: layout.rotate, hideOverlap: layout.interval > 0 } } });
  return `${layout.strategy}|${layout.rotate}|${layout.interval}`;
}

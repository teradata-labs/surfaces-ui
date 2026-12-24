import { numberFormat } from "../locale/locale.js";
import { inkOn } from "./contrast.js";
import type { AxisFormat } from "./option.js";

/**
 * Values printed on the marks of a chart: a bar's value at its end, a stack's total above it, a cell's number in the
 * cell. `auto` (the default) prints them where every one fits without touching its neighbour or the edge; `all` lifts
 * the limit on how many marks may carry one (but never lets labels overlap); `none` prints none.
 */
export type ValueLabels = "auto" | "none" | "all";

/** The theme's colours for marks that carry text. Tokens only: nothing here is written as a colour. */
export interface MarkInk {
  /** The text colour: a label outside a mark, and the dark text on a light fill. */
  text: string;
  /** Secondary text: what a funnel says second, a legend's words. */
  muted: string;
  /** The surface colour: the light text on a dark fill. */
  surface: string;
  /** A neutral ground for what has no value (an empty heat-map cell), and the quiet outline that marks it as empty. */
  empty: string;
  edge: string;
  /** The theme's categorical colours, in order: what a bar takes when its colour is not given. */
  series: string[];
}

/** What `buildChartOption` is told about marks: set by `Chart`, and read again by `fitMarks` once the chart is laid out. */
export interface MarkSettings {
  valueLabels?: ValueLabels;
  /** Words after every number: "days", "orders". */
  unit?: string;
  /** Numbers are written compact (16.8K) whatever their size: another chart of the page, of the same unit, needs them so. */
  compact?: boolean;
  ink?: MarkInk;
}

/** The most marks (bars, stacks) that carry a value by default, and with `all`. More than this and the labels would only be read as noise. */
export const MAX_LABELLED = 16;
export const MAX_LABELLED_ALL = 40;
/** Air between a label and the mark it names, and between a label and the edge of the chart. */
export const GAP = 4;
/** The size of a label's text, and how tall a line of it is. */
export const LABEL_FONT = 13;
export const LABEL_LINE = Math.ceil(LABEL_FONT * 1.25);
/**
 * The thickest a bar is drawn (`barMaxWidth` of its series, which the fits of grouped bars lay their labels against): a bar in a
 * wide card is no wider than it needs to be, and bars that run across are thinner than upright ones, so a few of them are not a wall of ink. Bars side by side keep room for their numbers.
 */
export const barMaxWidth = (sideways: boolean, grouped = false): number => (sideways ? 22 : grouped ? 40 : 32);

/**
 * Whether a unit ("days", "orders") is already said where a reader looks first: the chart's title, an axis title or a measure's
 * label. A long unit then is not written after every number; a short one (%, $, ms) always is. Singular or plural.
 */
export function unitStated(unit: string | undefined, said: readonly (string | undefined)[]): boolean {
  const word = unit?.trim().toLowerCase().replace(/s$/, "");
  if (!word || word.length < 3) return false;
  return said.some((text) => text !== undefined && text.toLowerCase().split(/[^\p{L}\p{N}]+/u).some((part) => part === word || part === `${word}s`));
}

/** What the numbers of one chart share, so its labels read as one set: all compact when any is large, all with a decimal when any has one. */
export interface LabelScale {
  compact: boolean;
  fraction: boolean;
}

/** The scale of a set of values: compact from ten thousand up, and a decimal for every number under a hundred when one of them has a decimal. */
export function labelScale(values: readonly (number | null | undefined)[], compact = false): LabelScale {
  const numbers = values.filter((value): value is number => typeof value === "number" && Number.isFinite(value));
  return {
    compact: compact || numbers.some((value) => Math.abs(value) >= 10_000),
    fraction: numbers.some((value) => Math.abs(value) >= 1 && Math.abs(value) < 100 && Math.round(Math.abs(value) * 10) % 10 !== 0),
  };
}

/**
 * A number as a mark's label: short, so it fits, and in the measure's own format. Under ten thousand it is written in
 * full (1,240; 16.9) so two bars that differ are not both "1.2K"; where any of the chart's numbers reaches ten thousand they
 * are all compact (16.8K, 1.6K, 928), so a chart never mixes the two. A rate is a percentage and money has its symbol. With
 * `unit` the words follow: "16.9 days". `scale` is what the chart's numbers share (`labelScale`).
 */
export function labelNumber(format: AxisFormat | undefined, unit?: string, scale?: LabelScale): (value: number) => string {
  const write = (value: number): string => {
    if (!Number.isFinite(value)) return "–";
    const size = Math.abs(value);
    const compact = size >= 10_000 || scale?.compact === true;
    if (format === "percent") return numberFormat({ style: "percent", maximumFractionDigits: size < 0.1 ? 1 : 0 }).format(value);
    if (format === "currency") {
      return compact
        ? numberFormat({ style: "currency", currency: "USD", notation: "compact", maximumSignificantDigits: 3 }).format(value)
        : numberFormat({ style: "currency", currency: "USD", maximumFractionDigits: size < 100 ? 2 : 0 }).format(value);
    }
    if (compact) return numberFormat({ notation: "compact", maximumFractionDigits: 1 }).format(value);
    if (size >= 100) return numberFormat({ maximumFractionDigits: 0 }).format(value);
    if (size >= 1 || value === 0) return numberFormat(scale?.fraction && size >= 1 ? { minimumFractionDigits: 1, maximumFractionDigits: 1 } : { maximumFractionDigits: 1 }).format(value);
    return numberFormat({ maximumSignificantDigits: 2 }).format(value);
  };
  return unit ? (value) => `${write(value)} ${unit}` : write;
}

/** A formatter that writes a unit after what another wrote (null stays a dash). */
export function withUnit(write: (value: unknown) => string, unit: string | undefined): (value: unknown) => string {
  return unit ? (value) => (value == null || value === "" ? write(value) : `${write(value)} ${unit}`) : write;
}

// ---------------------------------------------------------------------------------------------------------------
// The rule for bars: what fits, and where it goes. Pure, so it is tested without a chart.
// ---------------------------------------------------------------------------------------------------------------

/** One bar, as the rule sees it: what it says and the room its label has past the bar's end, in pixels. */
export interface BarCase {
  /** The label. */
  text: string;
  /** How far past the end of the bar the label may reach (to the edge of the chart, less a margin). */
  room: number;
}

export interface BarsInput {
  /** Bars run across (categories down the side): a label is as long as its text is wide. Upright, as it is tall. */
  sideways: boolean;
  mode: Exclude<ValueLabels, "none">;
  /** Pixels from one bar's centre to the next. */
  band: number;
  bars: BarCase[];
  /** The most bars that carry a label; the default is `MAX_LABELLED` (`MAX_LABELLED_ALL` with `all`). */
  max?: number;
  measure: (text: string) => number;
}

export interface BarPlan {
  /** Every label fits, so every bar carries one. All or none: never a few. */
  show: boolean;
  /** Why not: more bars than the limit, labels wider than their band (or rows closer than a line), or no room past a bar's end. */
  why?: "count" | "band" | "room";
}

/** How far past a bar's end its label needs: a line of text upright, the text's own width across. */
const ROOM_SLACK = 0.5;
export const roomFor = (sideways: boolean, text: string, measure: (text: string) => number): number => (sideways ? measure(text) : LABEL_LINE) + GAP;

/**
 * Whether the values of bars can all be printed at the bars' ends. They can when there are no more bars than
 * `MAX_LABELLED` (`MAX_LABELLED_ALL` with `all`), no label is wider than its band (upright) and no two rows are closer than a
 * line of text (across), and every label has room past its bar's end before the edge of the chart. If any does not, none is
 * printed: a chart where some bars are labelled and some are not asks the reader to guess which. (`fitBarMarks` first gives the
 * longest bar the headroom it needs, so a chart whose tallest bar reaches the top of its scale still fits.)
 */
export function planBars(input: BarsInput): BarPlan {
  const { bars, band, measure, sideways } = input;
  if (bars.length === 0 || bars.length > (input.max ?? (input.mode === "all" ? MAX_LABELLED_ALL : MAX_LABELLED))) return { show: false, why: "count" };
  const widest = Math.max(0, ...bars.map((bar) => measure(bar.text)));
  if (sideways ? band < LABEL_LINE + 2 : widest + 2 * GAP > band) return { show: false, why: "band" };
  // Half a pixel of tolerance: the tallest bar is given exactly the room its label needs, which a rounding error must not take away.
  if (bars.some((bar) => bar.room + ROOM_SLACK < roomFor(sideways, bar.text, measure))) return { show: false, why: "room" };
  return { show: true };
}

/** One stack, as the rule sees it. */
export interface StackCase {
  total: string;
  /** How far past the end of the stack the total may reach. */
  room: number;
  /** Each part's label and how thick it is along the value axis, in pixels. */
  parts: { text: string; thickness: number; /** The part as a share of the tallest stack: a thin sliver is left bare however much room its number has. */ share?: number }[];
}

export interface StacksInput {
  sideways: boolean;
  mode: Exclude<ValueLabels, "none">;
  band: number;
  /** How thick a bar is across (its width upright, its height across). */
  barSize: number;
  stacks: StackCase[];
  /** The fill of each part, by its place in the stack. */
  fills: (string | undefined)[];
  measure: (text: string) => number;
  inks: readonly string[];
}

export interface StackPlan {
  /** A total at the end of every stack, or none. */
  totals: boolean;
  /** For each part (by place in the stack), whether each stack's part carries its value inside it; and the colour that reads there. */
  parts: { show: boolean[]; color: string | undefined }[];
}

/** The least share of the tallest stack a part has to be for its number to be printed in it. */
export const MIN_PART_SHARE = 0.12;

/**
 * The totals and the part labels of stacked bars. Totals follow the rule for bars: past the end of each stack, all or none.
 * A part's value goes inside it only where the part is thick enough for its text, the bar wide enough across, and a theme
 * text colour reads on its fill at 4.5:1: a part that is too small is left bare, never labelled where it cannot be read.
 */
export function planStacks(input: StacksInput): StackPlan {
  const { stacks, band, barSize, measure, sideways } = input;
  const places = input.fills.map((fill) => ({ show: stacks.map(() => false), color: inkOn(fill, input.inks) }));
  const empty: StackPlan = { totals: false, parts: places };
  if (stacks.length === 0 || stacks.length > (input.mode === "all" ? MAX_LABELLED_ALL : MAX_LABELLED)) return empty;
  const widest = Math.max(0, ...stacks.map((stack) => measure(stack.total)));
  const totals = (sideways ? band >= LABEL_LINE + 2 : widest + 2 * GAP <= band) && stacks.every((stack) => stack.room + ROOM_SLACK >= (sideways ? measure(stack.total) : LABEL_LINE) + GAP);
  const parts = places.map((place, s) => ({
    color: place.color,
    show: stacks.map((stack) => {
      const part = stack.parts[s];
      if (!part || !place.color || part.text === "" || (part.share !== undefined && part.share < MIN_PART_SHARE)) return false;
      const along = sideways ? measure(part.text) + 2 * GAP : LABEL_LINE + 2;
      const across = sideways ? LABEL_LINE + 2 : measure(part.text) + 2 * GAP;
      return part.thickness >= along && barSize >= across;
    }),
  }));
  return { totals, parts };
}

// ---------------------------------------------------------------------------------------------------------------
// Text and geometry of a laid-out chart, shared by the fits of every mark (`fit.ts`).
// ---------------------------------------------------------------------------------------------------------------

/** Measures text as the chart draws it, or nothing where there is no canvas to measure with (jsdom). */
export function measureWith(font: string): ((text: string) => number) | undefined {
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

/** The part of an ECharts instance the fits need, so they can be tested with a stand-in. */
export interface MarkChart {
  getOption(): unknown;
  convertToPixel(finder: { xAxisIndex: number } | { yAxisIndex: number }, value: number | string): number | number[];
  setOption(option: unknown): void;
  getWidth?(): number;
  getHeight?(): number;
  getModel?(): unknown;
}

/** The plot area in pixels: where the bars are drawn, inside the axes. `undefined` where the chart cannot say. */
export function plotRect(chart: MarkChart): { x: number; y: number; width: number; height: number } | undefined {
  try {
    const model = chart.getModel?.() as { getComponent(name: string, index: number): { coordinateSystem?: { getRect(): { x: number; y: number; width: number; height: number } } } | undefined } | undefined;
    const rect = model?.getComponent("grid", 0)?.coordinateSystem?.getRect();
    return rect && Number.isFinite(rect.width) && Number.isFinite(rect.height) ? rect : undefined;
  } catch {
    return undefined;
  }
}

/** One axis's pixel for a value. */
export function pixelOf(chart: MarkChart, axis: "x" | "y", value: number | string): number {
  const pixel = chart.convertToPixel(axis === "x" ? { xAxisIndex: 0 } : { yAxisIndex: 0 }, value);
  return Array.isArray(pixel) ? pixel[0]! : pixel;
}

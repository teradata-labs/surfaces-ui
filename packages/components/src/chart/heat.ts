import { label as text } from "../locale/locale.js";
import { mix } from "@surfaces-ui/tokens";
import { inkOn } from "./contrast.js";
import { GAP, LABEL_FONT, LABEL_LINE, type MarkChart, type MarkSettings, labelNumber, labelScale, measureWith, plotRect } from "./marks.js";
import type { LabelScale } from "./marks.js";
import type { AxisFormat } from "./option.js";

/**
 * The colour a value takes on the theme's ramp: the ramp's stops spread evenly over the scale and mixed between, which is
 * how ECharts' visual map draws them. Used to choose the text colour that reads on a cell, so it must agree with the cell.
 */
export function rampAt(ramp: readonly string[], value: number, min: number, max: number): string | undefined {
  if (ramp.length === 0) return undefined;
  if (ramp.length === 1) return ramp[0];
  const t = max > min ? Math.max(0, Math.min(1, (value - min) / (max - min))) : 0;
  const at = t * (ramp.length - 1);
  const lower = Math.min(ramp.length - 2, Math.floor(at));
  return mix(ramp[lower]!, ramp[lower + 1]!, at - lower);
}

/**
 * The cells of a grid no row fills, as `[column, row, below]`, `below` being a value under the scale's least, which the legend's library paints in its out-of-range colour (the neutral ground). They are drawn as a series of their own (`emptySeries`) on a neutral
 * ground with a dashed edge and a dash, so a gap is never mistaken for the faintest colour of the ramp. A cell whose row has no
 * number (null) is as empty as one with no row.
 */
export function emptyCells(columns: number, rows: number, present: ArrayLike<readonly unknown[]>, below: number): [number, number, number][] {
  const have = new Set(Array.from(present).filter((cell) => cell[2] !== null && cell[2] !== undefined && Number.isFinite(Number(cell[2]))).map((cell) => `${cell[0]},${cell[1]}`));
  const out: [number, number, number][] = [];
  for (let row = 0; row < rows; row++) for (let column = 0; column < columns; column++) if (!have.has(`${column},${row}`)) out.push([column, row, below]);
  return out;
}

/** The series that draws the empty cells: silent, hatched, with a dashed edge and a dash. */
export function emptySeries(data: [number, number, number][], settings?: MarkSettings): Record<string, unknown> {
  const ink = settings?.ink;
  return {
    type: "heatmap",
    name: "",
    silent: true,
    tooltip: { show: false },
    data,
    // Hatched, edged and dashed in the quiet text colour: three cues that do not rest on how close the neutral ground is to the ramp's faintest step.
    sfMark: "empty",
    itemStyle: { ...(ink ? { color: ink.empty, borderColor: ink.muted, borderType: "dashed", borderWidth: 1, decal: { symbol: "rect", color: ink.muted, dashArrayX: [1, 0], dashArrayY: [1, 4], rotation: Math.PI / 4 } } : {}) },
    label: { show: false, fontSize: LABEL_FONT - 1, formatter: "–", ...(ink ? { color: ink.muted } : {}) },
  };
}

/** The AA bar for a number on a cell. The ramp is mixed here as the legend's library mixes it (`rampAt`), so the fill the text is chosen for is the fill drawn. */
const CELL_CONTRAST = 4.5;

/**
 * The label of every cell, off until the chart is laid out (`fitHeat` turns them on where they fit): each present cell's
 * number in the theme's text colour or its surface colour, whichever reads on that cell's fill at 4.5:1 (a cell neither
 * reads on has none), and an empty cell's dash in the quiet text colour.
 */
export function heatLabel(input: { data: readonly (readonly unknown[])[]; ramp?: readonly string[]; min: number; max: number; yFormat?: AxisFormat; settings?: MarkSettings }): Record<string, unknown> {
  const ink = input.settings?.ink;
  // A cell carries the bare number: the unit is said once, in the legend.
  const scale = labelScale(input.data.map((cell) => (cell[2] === null ? null : Number(cell[2]))), input.settings?.compact);
  const write = labelNumber(input.yFormat, undefined, scale);
  // The colour each cell's number takes, by place; each distinct colour is a rich-text style of its own (`c0`, `c1`).
  const choice = new Map<string, string>();
  const styles: string[] = [];
  if (ink && input.ramp?.length) {
    for (const cell of input.data) {
      const value = Number(cell[2]);
      if (cell[2] === null || !Number.isFinite(value)) continue;
      const picked = inkOn(rampAt(input.ramp, value, input.min, input.max), [ink.text, ink.surface], CELL_CONTRAST);
      if (!picked) continue;
      if (!styles.includes(picked)) styles.push(picked);
      choice.set(`${cell[0]},${cell[1]}`, `c${styles.indexOf(picked)}`);
    }
  }
  // The text of a cell in a way of writing numbers: the full one, or the compact one `fitHeat` falls back on where only that fits.
  const formatter = (words: (value: number) => string) => (point: { value: unknown[] }) => {
    const cell = point.value;
    if (cell[2] === null || cell[2] === undefined || !Number.isFinite(Number(cell[2]))) return ink ? "{m|–}" : "–";
    const text = words(Number(cell[2]));
    const picked = choice.get(`${cell[0]},${cell[1]}`);
    // With no theme colours to choose from the text is left to the chart's own.
    return !ink ? text : picked ? `{${picked}|${text}}` : "";
  };
  return {
    show: false,
    fontSize: LABEL_FONT - 1,
    ...(ink ? { rich: { ...Object.fromEntries(styles.map((color, place) => [`c${place}`, { color, fontSize: LABEL_FONT - 1 }])), m: { color: ink.muted, fontSize: LABEL_FONT - 1 } } } : {}),
    formatter: formatter(write),
    sfCompact: formatter(labelNumber(input.yFormat, undefined, { ...scale, compact: true })),
  };
}

/** The legend of a heat map: its darkest end and its faintest, with the number each stands for and which way is more. */
export function heatLegend(input: { min: number; max: number; ramp?: readonly string[]; yFormat?: AxisFormat; settings?: MarkSettings; scale?: LabelScale }): Record<string, unknown> {
  const write = labelNumber(input.yFormat, input.settings?.unit, input.scale);
  const ink = input.settings?.ink;
  return {
    type: "continuous",
    min: input.min,
    max: input.max,
    orient: "horizontal",
    left: "center",
    bottom: 0,
    itemWidth: 14,
    itemHeight: 160,
    calculable: false,
    // The words say which end is more, so the legend never rests on colour alone: "Less: 0" at the faint end, "More: 532" at the strong one.
    text: [text("chart.heat.more", { value: write(input.max) }), text("chart.heat.less", { value: write(input.min) })],
    textGap: 10,
    textStyle: { fontSize: LABEL_FONT, ...(ink ? { color: ink.muted } : {}) },
    formatter: (value: number) => write(value),
    ...(input.ramp?.length ? { inRange: { color: [...input.ramp] } } : {}),
    // An empty cell is not a number; it keeps the neutral ground.
    ...(ink ? { outOfRange: { color: [ink.empty] } } : {}),
  };
}

const applied = new WeakMap<object, string>();
/** Whether a heat map's cells carry their numbers after the last pass (`false` where they were too small, or asked for none: never when none were asked). */
const heatShown = new WeakMap<object, boolean>();
export const heatValuesShown = (chart: object): boolean => heatShown.get(chart) ?? true;
/** The smallest a cell's number is written, where the usual size does not fit. */
const HEAT_SMALL = 11;

/**
 * Turns the cells' labels on where they fit, once the chart is laid out and after each resize: every cell's number needs
 * its text's width and one line of height inside the cell, else none is drawn (a cell too small to read says nothing;
 * the tooltip and the table still carry it). With `valueLabels: "none"` there are none.
 */
export function fitHeat(chart: MarkChart, built: Record<string, unknown>, context: { settings: MarkSettings; yFormat?: AxisFormat; measure?: (text: string) => number }): string | undefined {
  const series = (built.series as { data?: unknown[][]; label?: { sfCompact?: unknown; formatter?: unknown; rich?: Record<string, unknown> } }[] | undefined)?.[0];
  const rect = plotRect(chart);
  const measure = context.measure ?? measureWith(`${LABEL_FONT - 1}px sans-serif`);
  if (!series?.data || !rect || !measure) return undefined;
  const across = (built.xAxis as { data?: unknown[] } | undefined)?.data?.length;
  const down = (built.yAxis as { data?: unknown[] } | undefined)?.data?.length;
  const columns = Math.max(1, across ?? 1);
  const rows = Math.max(1, down ?? 1);
  const scale = labelScale(series.data.map((cell) => (cell[2] === null ? null : Number(cell[2]))), context.settings.compact);
  const write = labelNumber(context.yFormat, context.settings.unit, scale);
  // A cell carries the bare number, in full where it fits and compact (1.2K) where only that does; the legend says the unit.
  const bare = labelNumber(context.yFormat, undefined, scale);
  const shorter = labelNumber(context.yFormat, undefined, { ...scale, compact: true });
  const present = series.data.filter((cell) => cell[2] !== null && Number.isFinite(Number(cell[2])));
  const widthOf = (format: (value: number) => string) => Math.max(0, ...present.map((cell) => measure(format(Number(cell[2])))));
  // In order: the full number, then the compact one, each at the usual size and then a size smaller (never under 11px).
  const fits = (format: (value: number) => string, size: number) => widest(format, size) + 2 * (size < LABEL_FONT - 1 ? 2 : GAP) <= rect.width / columns;
  const widest = (format: (value: number) => string, size: number) => Math.max(0, ...present.map((cell) => measureAt(format(Number(cell[2])), size)));
  const measureAt = (words: string, size: number) => measure(words) * (size / (LABEL_FONT - 1));
  const tries: [boolean, number][] = [[false, LABEL_FONT - 1], [true, LABEL_FONT - 1], [false, HEAT_SMALL], [true, HEAT_SMALL]];
  const chosen = tries.find(([compact, size]) => fits(compact ? shorter : bare, size));
  const compactCells = !!chosen?.[0];
  const size = chosen?.[1] ?? LABEL_FONT - 1;
  const show = context.settings.valueLabels !== "none" && !!chosen && size + 4 <= rect.height / rows;
  heatShown.set(chart, show || context.settings.valueLabels === "none");
  // The legend fits the chart: the bar gives up length first, then the unit leaves the two numbers.
  const range = built.visualMap as { min: number; max: number } | undefined;
  const width = chart.getWidth?.() ?? 0;
  let legend: Record<string, unknown> | undefined;
  if (range && width > 0) {
    // The words are drawn a little wider than they are measured, and the legend has its own padding.
    const room = (words: string[]) => width - 1.15 * words.reduce((sum, word) => sum + measure(word), 0) - 2 * 10 - 40;
    const withUnit = [text("chart.heat.less", { value: write(range.min) }), text("chart.heat.more", { value: write(range.max) })];
    const plain = labelNumber(context.yFormat, undefined, scale);
    const without = [text("chart.heat.less", { value: plain(range.min) }), text("chart.heat.more", { value: plain(range.max) })];
    const words = room(withUnit) >= 48 ? withUnit : without;
    legend = { itemHeight: Math.max(24, Math.min(160, room(words))), text: [words[1], words[0]] };
  }
  const key = `${show ? "on" : "off"}|${compactCells ? "compact" : "full"}|${size}|${legend ? JSON.stringify(legend) : ""}`;
  if (applied.get(chart) === key) return key;
  applied.set(chart, key);
  // `animation: false`: a label that fades in is drawn faint for most of a second, and a reader (or a screenshot) taking the page in then sees numbers that do not read.
  // Compact cells are written by a formatter of their own, over the colours `heatLabel` chose for each cell.
  const compactFormatter = series.label?.sfCompact;
  const cell = compactFormatter ? { formatter: compactCells ? compactFormatter : series.label?.formatter } : {};
  const sized = { fontSize: size, rich: Object.fromEntries(Object.keys(series.label?.rich ?? {}).map((name) => [name, { fontSize: size }])) };
  chart.setOption({ series: [{ label: { show, ...sized, ...cell }, animation: false }, { label: { show, fontSize: size }, animation: false }], ...(legend ? { visualMap: legend } : {}) });
  return key;
}

import { truncateLabel, wrapLabel } from "./labels.js";
import { GAP, LABEL_FONT, LABEL_LINE, type MarkChart, type MarkSettings, measureWith, pixelOf, plotRect } from "./marks.js";

/** The most of the chart's width a reference line's name may take as a gutter past the plot: more and the plot would shrink for words. */
export const REFERENCE_GUTTER = 0.16;
/** What bars give up for a name in the gutter, wrapped to as many as `REFERENCE_GUTTER_LINES` lines: above the line it would be drawn over the bars and the numbers on them. */
export const REFERENCE_GUTTER_BARS = 0.18;
const REFERENCE_GUTTER_LINES = 3;
/** The most lines a name takes where it is set above its line. */
export const REFERENCE_LINES = 2;
/** The widest a name above its line may be, as a share of the plot (it wraps to a second line past this). */
const ABOVE_SHARE = 0.45;
/** From this chart width a name that fits on one line above its line is set there, so the plot keeps the width a gutter would take. */
export const ABOVE_FROM_WIDTH = 600;
/** Where ECharts sets an end label from the line's end. */
const END_DISTANCE = 5;

export interface ReferenceLabelPlan {
  /** `gutter`: one line past the plot's right edge, in a margin of `gutter` pixels. `above`: over the line at its end (its start over bars), at most two lines, on a halo. */
  place: "gutter" | "above";
  /** The right margin the plot gives up for `gutter`. */
  gutter?: number;
  /** The names as drawn, each with its line breaks. */
  names: string[];
}

/** A name on at most two lines no wider than `width`: broken at its spaces, the rest cut with an ellipsis. */
export function twoLines(text: string, width: number, measure: (text: string) => number): string {
  const lines = wrapLabel(text, width, measure).split("\n");
  if (lines.length === 1) return truncateLabel(lines[0]!, width, measure);
  if (lines.length <= REFERENCE_LINES) return lines.map((line) => truncateLabel(line, width, measure)).join("\n");
  return `${lines[0]}\n${truncateLabel(lines.slice(1).join(" "), width, measure)}`;
}

/**
 * Where the names of a chart's reference lines go, from the chart's size and the names' measured width. Above the line on one line when the chart is at least `ABOVE_FROM_WIDTH` wide and the name fits there (not over bars); else past the plot, on
 * one line, when the gutter that takes stays within `REFERENCE_GUTTER` of the chart's width (the plot never gives up more);
 * otherwise above the line, which costs the plot nothing. Pure, so it is tested without a chart.
 */
export function planReferenceLabels(input: { names: readonly string[]; chartWidth: number; plotWidth: number; baseRight: number; measure: (text: string) => number; bars?: boolean; /** A mark lies where a name above the line's end would be: it goes in the gutter instead. */ blocked?: boolean }): ReferenceLabelPlan {
  const { names, chartWidth, measure } = input;
  const widest = Math.max(0, ...names.map((name) => measure(name)));
  const needed = Math.ceil(widest) + END_DISTANCE + GAP;
  // A wide chart whose name fits on one line above the line (never over bars) keeps the whole plot.
  if (!input.bars && !input.blocked && chartWidth >= ABOVE_FROM_WIDTH && widest <= input.plotWidth * ABOVE_SHARE && !names.some((name) => name.includes("\n"))) return { place: "above", names: [...names] };
  // What the plot gives up is the gutter beyond the margin it already had.
  if (needed - input.baseRight <= REFERENCE_GUTTER * chartWidth && !names.some((name) => name.includes("\n"))) return { place: "gutter", gutter: Math.max(needed, input.baseRight), names: [...names] };
  if (input.bars && !names.some((name) => name.includes("\n"))) {
    // Bars cross the line, so a name set above it is drawn over them: it takes a wider gutter, on more than one line where it has to.
    const room = REFERENCE_GUTTER_BARS * chartWidth + input.baseRight - END_DISTANCE - GAP;
    const lines = names.map((name) => wrapLabel(name, room, measure));
    const longest = Math.max(0, ...lines.flatMap((one) => one.split("\n").map((line) => measure(line))));
    if (lines.every((one) => one.split("\n").length <= REFERENCE_GUTTER_LINES) && longest <= room) return { place: "gutter", gutter: Math.max(Math.ceil(longest) + END_DISTANCE + GAP, input.baseRight), names: lines };
  }
  const width = Math.max(40, input.plotWidth * ABOVE_SHARE);
  return { place: "above", names: names.map((name) => twoLines(name, width, measure)) };
}

/** Whether any of a line chart's last points, under a name `nameWidth` wide at the plot's right edge, is on or above a line across the measure. */
function lineEndBlocked(chart: MarkChart, line: { sfCount?: number; sfTail?: (number | null)[][]; data?: { yAxis?: number }[] }, nameWidth: number, plotWidth: number): boolean {
  if (!line.sfTail || !line.sfCount) return false;
  const under = Math.min(line.sfCount, Math.ceil((nameWidth / plotWidth) * line.sfCount) + 1);
  try {
    for (const at of (line.data ?? []).map((one) => one.yAxis).filter((value): value is number => typeof value === "number")) {
      const level = pixelOf(chart, "y", at);
      for (const values of line.sfTail) for (const value of values.slice(-under)) if (value !== null && pixelOf(chart, "y", value) < level + 4) return true;
    }
  } catch {
    return false;
  }
  return false;
}

/** What a pass wrote last on each chart, so a pass that changes nothing ends the loop. */
const applied = new WeakMap<object, string>();

interface Drawn {
  grid?: { right?: number | string } | { right?: number | string }[];
  series?: { markLine?: { sfNames?: string[]; sfBars?: boolean; sfCount?: number; sfTail?: (number | null)[][]; data?: { yAxis?: number }[] } }[];
  textStyle?: { fontFamily?: string } | { fontFamily?: string }[];
}

/**
 * Places the names of the reference lines once the chart is laid out and after every resize: in a gutter past the plot on
 * one line where that costs the plot at most `REFERENCE_GUTTER` of the chart's width, else above the line at its end on a
 * halo of the surface colour, never more than two lines. Returns what it wrote, `undefined` where the chart has no such line
 * or cannot be measured (no canvas).
 */
export function fitReferences(chart: MarkChart, built: Record<string, unknown>, context: { settings: MarkSettings; measure?: (text: string) => number }): string | undefined {
  const option = built as Drawn;
  const at = (option.series ?? []).findIndex((one) => Array.isArray(one.markLine?.sfNames));
  if (at < 0) return undefined;
  const line = option.series![at]!.markLine!;
  const names = line.sfNames!;
  const rect = plotRect(chart);
  const width = chart.getWidth?.();
  // The font the chart draws in (the theme's, which the built option does not carry), else the text would be measured narrower than it is drawn.
  const drawn = chart.getOption() as Drawn | undefined;
  const drawnStyle = Array.isArray(drawn?.textStyle) ? drawn.textStyle[0] : drawn?.textStyle;
  const style = Array.isArray(option.textStyle) ? option.textStyle[0] : option.textStyle;
  const font = measureWith(`${LABEL_FONT}px ${drawnStyle?.fontFamily ?? style?.fontFamily ?? "sans-serif"}`);
  // A little wider than measured: the end label is drawn with its own padding, and a name cut at the chart's edge is worse than one set above its line.
  const measure = context.measure ?? (font ? (text: string) => 1.06 * font(text) : undefined);
  if (!rect || !width || !measure) return undefined;
  const grid = Array.isArray(option.grid) ? option.grid[0] : option.grid;
  const baseRight = typeof grid?.right === "number" ? grid.right : 0;
  // Where the data runs under the end of the line (within the width of the widest name) a name above it would lie on the data.
  const blocked = lineEndBlocked(chart, line, Math.max(0, ...names.map((name) => measure(name))), rect.width);
  const plan = planReferenceLabels({ names, chartWidth: width, plotWidth: rect.width, baseRight, measure, bars: line.sfBars === true, blocked });
  const halo = context.settings.ink?.surface;
  const above = { position: line.sfBars ? "insideStartTop" : "insideEndTop", ...(halo ? { textBorderColor: halo, textBorderWidth: 3 } : {}), lineHeight: LABEL_LINE };
  const label = plan.place === "gutter" ? { position: "end", align: "left", verticalAlign: "middle", textBorderWidth: 0, lineHeight: LABEL_LINE, formatter: (point: { name?: string }) => plan.names[names.indexOf(point.name ?? "")] ?? point.name ?? "" } : { ...above, formatter: (point: { name?: string }) => plan.names[names.indexOf(point.name ?? "")] ?? point.name ?? "" };
  // The plan's names are all the formatter needs; the key tells a pass that changes nothing.
  const key = `${plan.place}|${plan.gutter ?? ""}|${plan.names.join("/")}`;
  if (applied.get(chart) === key) return key;
  applied.set(chart, key);
  chart.setOption({
    ...(plan.place === "gutter" ? { grid: { right: plan.gutter } } : { grid: { right: baseRight } }),
    series: (option.series ?? []).map((_, index) => (index === at ? { markLine: { label } } : {})),
  });
  return key;
}

import { label as text, numberFormat } from "../locale/locale.js";
import { type MarkChart, type MarkSettings, GAP, LABEL_FONT, LABEL_LINE, labelNumber, labelScale, measureWith, plotRect } from "./marks.js";
import type { AxisFormat } from "./option.js";

/**
 * A funnel is drawn as bars, one per stage in order, starting at zero: the same thing a funnel's trapezoids say, with
 * lengths that can be compared instead of areas that cannot. Each stage says its value, its share of the stage before
 * (and the drop that is) and, quieter, its share of the first. A stage larger than the one before shows over 100%.
 */
export interface FunnelStage {
  name: string;
  /** The first stage: there is no stage before it to take a share of. */
  first: boolean;
  value: number | null;
  /** This stage as a share of the one before; the first has none, and neither has one that follows a zero or a gap. */
  ofPrevious: number | null;
  /** This stage as a share of the first. */
  ofFirst: number | null;
  /** What changed from the stage before, as a share of it: -0.38 is a 38% drop. */
  change: number | null;
}

/** The stages' shares, from their values in order. Pure. */
export function funnelStages(items: { name: string; value: number | null }[]): FunnelStage[] {
  const first = items[0]?.value ?? null;
  return items.map((item, place) => {
    const before = place > 0 ? items[place - 1]!.value : null;
    const ofPrevious = item.value !== null && before !== null && before !== 0 ? item.value / before : null;
    return { name: item.name, first: place === 0, value: item.value, ofPrevious, ofFirst: place > 0 && item.value !== null && first !== null && first !== 0 ? item.value / first : null, change: ofPrevious === null ? null : ofPrevious - 1 };
  });
}

/** A share as a person reads it: 62%, 5.4%, 125%. Under one in a thousand it is "<0.1%", never a rounded zero for a stage that kept some. */
export function percentText(ratio: number): string {
  const size = Math.abs(ratio);
  if (size > 0 && size < 0.001) return `<${numberFormat({ style: "percent", maximumFractionDigits: 1 }).format(0.001)}`;
  return numberFormat({ style: "percent", maximumFractionDigits: size < 0.1 ? 1 : 0 }).format(ratio);
}

/** A change as a signed share with a real minus sign: −38%, +25%, 0%. */
export function changeText(change: number): string {
  const digits = percentText(Math.abs(change));
  return change < 0 ? `−${digits}` : change > 0 ? `+${digits}` : digits;
}

/** The last-resort change: an arrow and the size of the move from the stage before, "↓59%" ("41%" alone does not say of what). */
export function changeArrow(change: number): string {
  const digits = percentText(Math.abs(change));
  return change < 0 ? `↓${digits}` : change > 0 ? `↑${digits}` : `→${digits}`;
}

/**
 * How much a stage's label says, most first: everything (its share of the first stage, its share of the one before and the
 * drop); the share of the one before in words; the same in fewer words ("of prev."); or the value and the arrow of its move from the stage before on one line ("5,100  ↓59%").
 */
export type FunnelDetail = "full" | "short" | "compact" | "minimal";
/** What each detail asks of the chart: its lines of text. */
export const FUNNEL_LINES: Record<FunnelDetail, number> = { full: 2, short: 2, compact: 2, minimal: 1 };
export const FUNNEL_DETAILS: FunnelDetail[] = ["full", "short", "compact", "minimal"];

/** The lines of a stage's label, as plain text and as ECharts rich text (`v` the value, `m` the quiet words). */
export function funnelLines(stage: FunnelStage, detail: FunnelDetail, write: (value: number) => string): { plain: string[]; rich: string[] } {
  const value = stage.value === null ? "–" : write(stage.value);
  const first = stage.ofFirst === null ? "" : text("chart.funnel.ofFirst", { percent: percentText(stage.ofFirst) });
  const previous = stage.first ? text("chart.funnel.start") : stage.ofPrevious === null ? "" : text(detail === "compact" ? "chart.funnel.ofPreviousShort" : "chart.funnel.ofPrevious", { percent: percentText(stage.ofPrevious) });
  const drop = stage.change === null ? "" : changeText(stage.change);
  // Where a stage's share of the first and of the one before are the same number (the second stage's always are), it is said once, beside the drop.
  const once = stage.ofFirst !== null && stage.ofFirst === stage.ofPrevious;
  const pairs: [string, string][] =
    detail === "full"
      ? once
        ? [
            [value, ""],
            [first, drop],
          ]
        : [
            [value, first],
            [previous, drop],
          ]
      : detail === "short" || detail === "compact"
        ? [[value, ""], [previous, ""]]
        : [[value, stage.change === null ? "" : changeArrow(stage.change)]];
  const plain = pairs.map(([a, b], line) => [a, b].filter(Boolean).join(detail !== "minimal" && line === 1 ? " · " : "  "));
  const rich = pairs.map(([a, b], line) => {
    const quiet = detail !== "minimal" && line === 1;
    return [a && (quiet ? `{m|${a}}` : `{v|${a}}`), b && `{m|${b}}`].filter(Boolean).join(quiet && b ? " {m|·} " : "  ");
  });
  return { plain: plain.filter((line) => line !== ""), rich: rich.filter((line) => line !== "") };
}

/** What a funnel's bars leave for their labels, as a share of the plot: the longest bar takes the rest. */
export const FUNNEL_LABEL_SHARE = 0.46;

/** The label formatter for a funnel at one level of detail: each bar's own lines of rich text. */
export function funnelFormatter(stages: FunnelStage[], detail: FunnelDetail, write: (value: number) => string): (point: { dataIndex: number }) => string {
  const lines = stages.map((stage) => funnelLines(stage, detail, write).rich.join("\n"));
  return (point) => lines[point.dataIndex] ?? "";
}

/** The series of a funnel drawn as bars. The value scale ends so the longest bar leaves room for its label. */
export function funnelSeries(input: { name: string; stages: FunnelStage[]; write: (value: number) => string; settings?: MarkSettings }): Record<string, unknown> {
  const ink = input.settings?.ink;
  const rich = {
    v: { fontSize: LABEL_FONT, fontWeight: 600, lineHeight: LABEL_LINE, ...(ink ? { color: ink.text } : {}) },
    m: { fontSize: LABEL_FONT - 1, lineHeight: LABEL_LINE, ...(ink ? { color: ink.muted } : {}) },
  };
  return {
    type: "bar",
    name: input.name,
    stack: FUNNEL_STACK,
    // Every stage the same colour: one measure, and stage names on the axis already tell the bars apart.
    barCategoryGap: "32%",
    data: input.stages.map((stage) => ({ name: stage.name, value: stage.value })),
    label: { show: input.settings?.valueLabels !== "none", position: "right", distance: GAP + 2, rich, formatter: funnelFormatter(input.stages, "full", input.write) },
    emphasis: { focus: "self" },
  };
}

/** The stack a funnel's bars and their padding share. */
const FUNNEL_STACK = "sf-funnel";

/**
 * The invisible bars before each stage that centre it on one axis, so the steps taper evenly on both sides: half of what the
 * largest stage has over this one. Silent, never in the legend or the reading (`sfMark: "pad"`), and drawn before the stages it offsets.
 */
export function funnelPad(stages: FunnelStage[]): Record<string, unknown> {
  const largest = Math.max(0, ...stages.map((stage) => stage.value ?? 0));
  return {
    type: "bar",
    name: "",
    stack: FUNNEL_STACK,
    sfMark: "pad",
    silent: true,
    animation: false,
    tooltip: { show: false },
    emphasis: { disabled: true },
    barCategoryGap: "32%",
    itemStyle: { color: "transparent", borderWidth: 0 },
    data: stages.map((stage) => (stage.value === null ? 0 : (largest - stage.value) / 2)),
  };
}

interface DrawnFunnel {
  series?: { sfMark?: string; data?: { name?: string; value?: number | null }[]; label?: { rich?: unknown } }[];
  xAxis?: Record<string, unknown>;
}

/** What a pass wrote last on each chart. */
const applied = new WeakMap<object, string>();

/**
 * Chooses how much each stage says from the room it has, once the chart is laid out and after each resize: the most
 * detail whose longest line fits in the share of the plot the labels may take and, for two lines, whose rows are tall
 * enough; and it gives the value scale the end that leaves exactly that room, so the longest bar and its label sit in the
 * plot together. Labels are never cut: at the least a stage says its value and its share of the one before.
 */
export function fitFunnel(chart: MarkChart, built: Record<string, unknown>, context: { settings: MarkSettings; yFormat?: AxisFormat; measure?: (text: string) => number }): string | undefined {
  const option = built as DrawnFunnel;
  const series = option.series?.find((one) => one.sfMark !== "pad");
  const rect = plotRect(chart);
  const measure = context.measure ?? measureWith(`${LABEL_FONT}px sans-serif`);
  if (!series?.data || !rect || !measure || context.settings.valueLabels === "none") return undefined;
  const stages = funnelStages(series.data.map((item) => ({ name: String(item.name ?? ""), value: typeof item.value === "number" ? item.value : null })));
  const write = labelNumber(context.yFormat, context.settings.unit, labelScale(stages.map((stage) => stage.value), context.settings.compact));
  const band = rect.height / Math.max(1, stages.length);
  const largest = Math.max(0, ...stages.map((stage) => stage.value ?? 0));
  // Text widths are measured at the plain weight; the value is semibold, so a margin is added.
  const wide = (detail: FunnelDetail) => 1.08 * Math.max(0, ...stages.flatMap((stage) => funnelLines(stage, detail, write).plain.map(measure)));
  const detail = FUNNEL_DETAILS.find((one) => (FUNNEL_LINES[one] === 1 || band >= 2 * LABEL_LINE + 6) && wide(one) + GAP + 2 <= FUNNEL_LABEL_SHARE * rect.width) ?? "minimal";
  const label = wide(detail) + GAP + 2;
  // The longest bar and its label fill the plot; with nothing to draw the scale is left alone.
  const max = largest > 0 ? (largest * rect.width) / Math.max(rect.width * 0.35, rect.width - label) : undefined;
  const key = `${detail}|${Math.round(max ?? 0)}`;
  if (applied.get(chart) === key) return key;
  applied.set(chart, key);
  chart.setOption({ series: [{}, { label: { formatter: funnelFormatter(stages, detail, write) } }], ...(max ? { xAxis: { max } } : {}) });
  return key;
}

/** What a stage reads as in the table for assistive technology: its value and what share of the stages before it is left. */
export function funnelCell(cell: string, stage: FunnelStage): string {
  if (stage.value === null) return cell;
  // The same share of the first and of the one before is said once, as the bars say it.
  const once = stage.ofFirst !== null && stage.ofFirst === stage.ofPrevious;
  const parts = [
    stage.first ? text("chart.funnel.start") : stage.ofPrevious === null || once ? "" : text("chart.funnel.ofPrevious", { percent: percentText(stage.ofPrevious) }),
    stage.first || stage.ofFirst === null ? "" : text("chart.funnel.ofFirst", { percent: percentText(stage.ofFirst) }),
  ].filter(Boolean);
  return parts.length === 0 ? cell : text("chart.funnel.cell", { value: cell, parts: parts.join(", ") });
}

/** The funnel's table rows with each stage's shares written into its value, and one sentence for its biggest drop. Rows are the reading's own (`header`, `cells`, `pick`). */
export function funnelReading<Row extends { header: string; cells: string[]; pick?: { value: number | null } }>(rows: Row[]): { rows: Row[]; sentence: string } {
  const stages = funnelStages(rows.map((row) => ({ name: row.header, value: row.pick?.value ?? null })));
  const written = rows.map((row, place) => ({ ...row, cells: [funnelCell(row.cells[0] ?? "–", stages[place]!), ...row.cells.slice(1)] }));
  let worst = -1;
  stages.forEach((stage, place) => {
    if (place > 0 && stage.change !== null && stage.change < 0 && (worst < 0 || stage.change < stages[worst]!.change!)) worst = place;
  });
  const sentence = worst < 1 ? "" : text("chart.funnel.biggestDrop", { from: stages[worst - 1]!.name, to: stages[worst]!.name, change: changeText(stages[worst]!.change!) });
  return { rows: written, sentence };
}

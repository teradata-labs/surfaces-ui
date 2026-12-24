import { type MarkChart, pixelOf, plotRect } from "./marks.js";


/** The share of a band the bars in it fill: one bar three fifths, bars side by side three quarters (with a fifth of a bar between them, as ECharts' own `barGap`). */
const ALONE = 0.6;
const SHARED = 0.75;
export const BAR_GAP = 0.2;

/**
 * How thick a bar is drawn in a band: a lone bar fills three fifths of it, bars side by side share three quarters with a small
 * gap between them. Never thicker than 96px upright or 36px across (a few bars in a wide chart are bars, not slabs), never
 * thinner than 3px: many bars (a month for years on end) shrink with their band.
 */
export function barThickness(band: number, beside: number, sideways: boolean): number {
  const count = Math.max(1, beside);
  return Math.max(3, Math.min(sideways ? 36 : 96, (count > 1 ? SHARED : ALONE) * band / (count + BAR_GAP * (count - 1))));
}

type Row = Record<string, unknown>;
type Series = Record<string, unknown>;

/**
 * Sets the thickness of the bars of a laid-out chart from the room each has (`barThickness`): the band of a category, or the
 * least gap between two moments on a time axis. Bars of one stack are one bar, and the hidden series that carries a stack's
 * total is set too (a stack is as thick as the last of its series says). Returns what it set, to tell a pass that changes nothing.
 */
export function fitBarThickness(chart: MarkChart, built: Record<string, unknown>): string | undefined {
  const series = (built.series ?? []) as Series[];
  const bars = series.filter((one) => one.type === "bar" && !one.silent && one.sfMark !== "total");
  if (bars.length === 0) return undefined;
  const first = (axis: unknown) => (Array.isArray(axis) ? axis[0] : axis) as Record<string, unknown> | undefined;
  const sideways = first(built.yAxis)?.type === "category";
  const categoryAxis = first(sideways ? built.yAxis : built.xAxis);
  const rect = plotRect(chart);
  if (!rect || !categoryAxis) return undefined;
  const sets = (Array.isArray(built.dataset) ? built.dataset : [built.dataset]) as ({ source?: Row[] } | undefined)[];
  let band: number;
  if (categoryAxis.type === "time") {
    const column = (bars[0]!.encode as { x?: string } | undefined)?.x ?? "";
    const stamp = (value: unknown) => (typeof value === "number" ? value : Date.parse(String(value)));
    const moments = [...new Set(bars.flatMap((one) => (sets[(one.datasetIndex as number | undefined) ?? 0]?.source ?? []).map((row) => stamp(row[column]))).filter(Number.isFinite))].sort((a, b) => a - b);
    band = moments.length > 1 ? Math.min(...moments.slice(1).map((moment, place) => Math.abs(pixelOf(chart, "x", moment) - pixelOf(chart, "x", moments[place]!)))) : rect.width;
  } else {
    band = Math.abs(pixelOf(chart, sideways ? "y" : "x", 1) - pixelOf(chart, sideways ? "y" : "x", 0));
  }
  if (!Number.isFinite(band) || band <= 0) return undefined;
  const beside = new Set(bars.map((one, place) => (one.stack === undefined ? `bar-${place}` : String(one.stack)))).size;
  const size = Math.round(barThickness(band, beside, sideways) * 2) / 2;
  chart.setOption({ series: series.map((one) => (one.type === "bar" ? { barWidth: size, barMaxWidth: size, barGap: `${BAR_GAP * 100}%` } : {})) });
  return `thick:${size}`;
}

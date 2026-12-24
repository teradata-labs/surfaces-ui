import { LABEL_FONT, type MarkChart, measureWith } from "./marks.js";

/** What ECharts gives each legend entry besides its words: the swatch and the gaps (`itemWidth`, the gap after it, `itemGap`). */
const ENTRY = 25 + 5;
const ITEM_GAP = 10;
/** How tall a row of the legend is, with the air between rows. */
const ROW = 22;
/** The margin the plot keeps from the chart's left and right edges. */
const SIDES = 16;

/** The most rows the names fit in when each row is `width` wide: entries fill a row, then the next. */
export function legendRows(widths: readonly number[], width: number): number {
  let rows = widths.length === 0 ? 0 : 1;
  let used = 0;
  for (const entry of widths) {
    const next = used === 0 ? entry : used + ITEM_GAP + entry;
    if (used > 0 && next > width) {
      rows += 1;
      used = entry;
    } else used = next;
  }
  return rows;
}

const applied = new WeakMap<object, string>();

/**
 * Gives a legend along the top or bottom the rows it needs. It is not paged ("1/2" with arrows, and half of it out of
 * sight): the entries wrap onto a second row, and the plot makes room for it. Known only once the chart is laid out, since the
 * rows depend on the width of the chart and of the names.
 */
export function fitLegend(chart: MarkChart, built: Record<string, unknown>, context: { measure?: (text: string) => number }): string | undefined {
  const legend = built.legend as { type?: string; show?: boolean; top?: unknown; bottom?: unknown; data?: unknown[] } | undefined;
  const grid = built.grid as { top?: number; bottom?: number } | undefined;
  const width = chart.getWidth?.();
  const measure = context.measure ?? measureWith(`${LABEL_FONT}px sans-serif`);
  if (!legend || legend.show === false || legend.type !== "plain" || !grid || !width || !measure) return undefined;
  const side = legend.bottom !== undefined ? "bottom" : "top";
  const series = (Array.isArray(built.series) ? built.series : []) as { name?: unknown; sfMark?: unknown }[];
  const names = (legend.data && legend.data.length > 0 ? legend.data.map(String) : series.filter((one) => one.sfMark !== "total").map((one) => String(one.name ?? ""))).filter((name) => name !== "");
  const rows = legendRows([...new Set(names)].map((name) => ENTRY + measure(name)), width - 2 * SIDES);
  const extra = Math.max(0, rows - 1) * ROW;
  const key = `${side}|${rows}`;
  if (applied.get(chart) === key) return key;
  applied.set(chart, key);
  chart.setOption({ grid: { [side]: (grid[side] ?? 0) + extra } });
  return key;
}

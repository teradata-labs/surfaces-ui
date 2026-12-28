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

/** The part of an ECharts instance this needs, so it can be tested without a canvas. */
export interface LabelChart {
  getOption(): unknown;
  getWidth?(): number;
  /** ECharts' own model, read for an axis's range only; absent in tests. */
  getModel?(): { getComponent(type: string, index: number): { axis?: { scale?: { getExtent?(): number[] } } } | undefined };
  convertToPixel(finder: { xAxisIndex: number } | { yAxisIndex: number }, value: number): number | number[];
  setOption(option: unknown): void;
}

/** Marks the formatter this file sets, to tell it from one a caller gave through `option`. */
const OURS = Symbol("surfaces category label wrap");

interface DrawnOption {
  textStyle?: { fontFamily?: string } | { fontFamily?: string }[];
  dataZoom?: unknown[];
  xAxis?: { type?: string; axisLabel?: { formatter?: unknown; fontSize?: number; fontFamily?: string } }[];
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

/**
 * Wraps the labels of a category x axis to the width of their bands, so each
 * one shows. Without it a label wider than its band is hidden where it would
 * touch its neighbour (seen: "3 products" missing between "2 products" and
 * "4 products" in a narrow card). The width is known only once the chart is
 * laid out, so this runs after the option is set and after each resize.
 */
export function fitCategoryLabels(chart: LabelChart, measure?: (text: string) => number): void {
  const option = chart.getOption() as DrawnOption | undefined;
  const axis = option?.xAxis?.[0];
  if (!axis || axis.type !== "category") return;
  // A heat map's columns are named by the axis's own overlap rule; its cells are `fitCellLabels`' to fill.
  if ((option as { series?: { type?: string }[] } | undefined)?.series?.[0]?.type === "heatmap") return;
  // Past 60 points the zoom bar shows and the bands are too narrow for words.
  if ((option?.dataZoom?.length ?? 0) > 0) return;
  // A formatter the caller gave through `option` is theirs to keep.
  const given = axis.axisLabel?.formatter;
  if (given !== undefined && given !== null && !(typeof given === "function" && OURS in given)) return;
  const textStyle = Array.isArray(option?.textStyle) ? option.textStyle[0] : option?.textStyle;
  const measured = measure ?? canvasMeasure(`${axis.axisLabel?.fontSize ?? 12}px ${axis.axisLabel?.fontFamily ?? textStyle?.fontFamily ?? "sans-serif"}`);
  if (!measured) return;
  const at = (index: number) => {
    const pixel = chart.convertToPixel({ xAxisIndex: 0 }, index);
    return Array.isArray(pixel) ? pixel[0]! : pixel;
  };
  const band = Math.abs(at(1) - at(0));
  if (!Number.isFinite(band) || band <= GAP) return;
  const width = band - GAP;
  const formatter = Object.assign((value: unknown) => wrapLabel(String(value), width, measured), { [OURS]: true });
  chart.setOption({ xAxis: { axisLabel: { formatter } } });
}

type HeatSeries = { type?: string; data?: unknown[]; label?: { show?: boolean; fontSize?: number; fontFamily?: string; formatter?: unknown } };

/** Room a cell's number needs on each side, and the least height a line of it needs, in pixels. */
const CELL_PAD = 4;
const CELL_LINE = 16;
/** The size a cell's number is written at, and the smaller one tried when it does not fit. */
const BASE_CELL_FONT = 12;
const SMALL = 10;

/**
 * Writes each cell's number in a heat map when every number fits its cell, and takes them out when one would not. A
 * heat map with no numbers gives only darker and lighter (seen: reviewers marked down a 6 by 21 grid that could not
 * be read as amounts, at a width where each cell had room for its figure). The cells' size is known only once the
 * chart is laid out, so this runs after the option is set and after each resize.
 */
export function fitCellLabels(chart: LabelChart, measure?: (text: string) => number): void {
  const option = chart.getOption() as (DrawnOption & { series?: HeatSeries[]; yAxis?: { type?: string }[] }) | undefined;
  const series = option?.series?.[0];
  if (!series || series.type !== "heatmap" || typeof series.label?.formatter !== "function") return;
  const textStyle = Array.isArray(option?.textStyle) ? option.textStyle[0] : option?.textStyle;
  const measured = measure ?? canvasMeasure(`${series.label.fontSize ?? 12}px ${series.label.fontFamily ?? textStyle?.fontFamily ?? "sans-serif"}`);
  if (!measured) return;
  const at = (axis: "xAxisIndex" | "yAxisIndex", index: number) => {
    const pixel = chart.convertToPixel(axis === "xAxisIndex" ? { xAxisIndex: 0 } : { yAxisIndex: 0 }, index);
    return Array.isArray(pixel) ? pixel[axis === "xAxisIndex" ? 0 : 1]! : pixel;
  };
  const wide = Math.abs(at("xAxisIndex", 1) - at("xAxisIndex", 0));
  const tall = Math.abs(at("yAxisIndex", 1) - at("yAxisIndex", 0));
  if (!Number.isFinite(wide)) return;
  const format = series.label.formatter as (p: { value: unknown[] }) => string;
  const widest = Math.max(0, ...(series.data ?? []).map((cell) => measured(format({ value: (Array.isArray(cell) ? cell : (cell as { value: unknown[] }).value) ?? [] }))));
  // One row has no second band to measure: its height is the plot's, which is enough.
  const roomy = !Number.isFinite(tall) || tall === 0 || tall >= CELL_LINE;
  const size = series.label.fontSize ?? 12;
  // A size smaller is tried before the numbers are given up: ten pixels still reads, and shade alone gives no amount.
  const scale = widest + CELL_PAD * 2 <= wide ? 1 : (widest * SMALL) / size + CELL_PAD * 2 <= wide ? SMALL / size : 0;
  const show = roomy && scale > 0;
  const fontSize = show && scale < 1 ? SMALL : BASE_CELL_FONT;
  if (show !== (series.label.show === true) || (show && fontSize !== size)) chart.setOption({ series: [{ label: { show, fontSize } }] });
}

const LEGEND_ITEM = 25 + 5; // the swatch and the gap before the name
const LEGEND_GAP = 10;
const LEGEND_LINE = 22;
const LEGEND_LINES = 3;

interface FitOption extends DrawnOption {
  grid?: { top?: number | string; right?: number | string; bottom?: number | string }[];
  legend?: ({ show?: boolean; type?: string; top?: number | string; bottom?: number | string; orient?: string; data?: (string | { name?: string })[]; width?: number } & Record<string, unknown>)[];
  series?: { id?: string; name?: string; type?: string; data?: unknown[]; label?: { formatter?: unknown; fontSize?: number; fontFamily?: string; width?: number } }[];
  yAxis?: { type?: string; axisLabel?: { formatter?: unknown } }[];
}

/**
 * Fits what an option cannot, because it does not know how wide the chart will be drawn (seen on pages a model wrote,
 * drawn 390 px wide): a funnel's stage names were cut at the chart's edge, a legend's last name was cut where its next
 * page began, and an axis wrote "9,000" under "12K". Runs once the chart is laid out and after each resize; what it
 * sets it also undoes when the chart is wide again.
 */
export function fitToWidth(chart: LabelChart, names: { funnel: string; full: (value: number) => string; short: (value: number) => string }, measure?: (text: string) => number): void {
  const option = chart.getOption() as FitOption | undefined;
  const wide = chart.getWidth?.();
  if (!option || !wide || !Number.isFinite(wide)) return;
  const textStyle = Array.isArray(option.textStyle) ? option.textStyle[0] : option.textStyle;
  const measured = measure ?? canvasMeasure(`12px ${textStyle?.fontFamily ?? "sans-serif"}`);
  if (!measured) return;
  const change: Record<string, unknown> = {};
  const grid = option.grid?.[0];

  // A funnel's names take the room their longest needs, up to three fifths of the chart, and wrap inside it.
  const stages = option.series?.find((one) => one.id === names.funnel);
  if (stages && typeof stages.label?.formatter === "function") {
    const format = stages.label.formatter as (p: { dataIndex: number }) => string;
    const longest = Math.max(0, ...(stages.data ?? []).map((_, dataIndex) => measured(format({ dataIndex }))));
    const right = Math.round(Math.min(longest + 20, wide * 0.6));
    const room = right - 12;
    if (grid?.right !== right || stages.label.width !== room) {
      change.grid = { right };
      change.series = [{ id: names.funnel, label: { width: room, overflow: "break" } }];
    }
  }

  // A legend along the top that does not fit one line takes up to three, with the plot moved down, before it pages.
  const legend = option.legend?.[0];
  if (legend && legend.show !== false && legend.orient !== "vertical" && legend.top === 0) {
    const shown = (legend.data?.length ? legend.data.map((one) => (typeof one === "string" ? one : (one.name ?? ""))) : (option.series ?? []).map((one) => one.name ?? "")).filter((name) => name !== "");
    const room = wide - 16;
    let lines = 1;
    let line = 0;
    for (const name of shown) {
      const item = LEGEND_ITEM + measured(name);
      if (line > 0 && line + LEGEND_GAP + item > room) {
        lines += 1;
        line = item;
      } else line += (line > 0 ? LEGEND_GAP : 0) + item;
    }
    const wrap = lines > 1 && lines <= LEGEND_LINES;
    const type = wrap ? "plain" : "scroll";
    const top = wrap ? 14 + LEGEND_LINE * lines : Math.max(36, typeof grid?.top === "number" && legend.type !== "plain" ? grid.top : 36);
    if (legend.type !== type || (wrap && (legend.width !== room || grid?.top !== top))) {
      // A legend of another kind is a new component to ECharts, so it is given whole.
      change.legend = { ...legend, type, ...(wrap ? { width: room } : { width: undefined }) };
      change.grid = { ...(change.grid as object | undefined), top };
    }
  }

  // An axis whose ticks reach ten thousand writes all of them short.
  for (const [key, axes] of [["xAxis", option.xAxis], ["yAxis", option.yAxis]] as const) {
    const next = (axes ?? []).map((axis, index) => {
      const formatter = axis.axisLabel?.formatter;
      if (axis.type !== "value" || (formatter !== names.full && formatter !== names.short)) return {};
      const extent = chart.getModel?.().getComponent(key, index)?.axis?.scale?.getExtent?.();
      if (!extent) return {};
      const wanted = Math.max(...extent.map(Math.abs)) >= 10_000 ? names.short : names.full;
      return wanted === formatter ? {} : { axisLabel: { formatter: wanted } };
    });
    if (next.some((one) => Object.keys(one).length > 0)) change[key] = next;
  }

  if (Object.keys(change).length > 0) chart.setOption(change);
}

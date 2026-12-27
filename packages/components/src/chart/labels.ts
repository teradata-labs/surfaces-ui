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

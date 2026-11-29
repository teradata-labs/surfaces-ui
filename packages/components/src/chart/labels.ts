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
  convertToPixel(finder: { xAxisIndex: number }, value: number): number | number[];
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

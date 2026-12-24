import { type ChartType, isWholeChart } from "./option.js";

/** What a chart is about to draw, in the terms the advice needs. */
export interface ChartShape {
  type: ChartType;
  /** Distinct values on the x axis (or slices of a pie). */
  categories?: number;
  /** Series drawn, after any split. */
  series?: number;
  stacked?: boolean;
  /** True when a measure is on a second y scale. */
  rightAxis?: boolean;
  /** True when x is a date, time or number, so its order means something. */
  orderedX?: boolean;
  /** True when the value axis has been told to start somewhere other than zero. */
  truncatedAxis?: boolean;
  /** True when x is a numeric column grouped into bins (a histogram). */
  binned?: boolean;
  /** Where the legend was asked for, when it was; left out, the chart chooses. */
  legend?: "top" | "bottom" | "right" | "none";
  /** True when a column splits the measure (the rows of a heatmap, where a sankey's flows go). */
  split?: boolean;
  /** `colorBy: "category"` was asked for: a colour for each bar of a one-measure bar chart. */
  colorBy?: "category";
  /** How many colours the theme has for categories, for `colorBy`. */
  colorSlots?: number;
  /** True when x is a date or time. */
  timeX?: boolean;
}

export interface ChartAdvice {
  rule: "pie-slices" | "two-scales" | "bar-baseline" | "line-order" | "too-many-lines" | "stack-depth" | "bar-crowding" | "overlapping-areas" | "bars-over-time" | "pie-in-order" | "one-series-legend" | "sankey-needs-split" | "funnel-in-time" | "funnel-stages" | "heatmap-one-row" | "stacked-area-few-periods" | "colour-by-ignored" | "colour-by-slots";
  message: string;
  /** What to draw instead. */
  instead: string;
}

/**
 * Checks a chart against the working rules of Edward Tufte and Stephen Few:
 * show the data honestly, compare like with like, and spend ink only on
 * data. It returns advice, not errors; a person or an agent decides.
 */
export function chartAdvice(shape: ChartShape): ChartAdvice[] {
  const advice: ChartAdvice[] = [];
  const { type, categories = 0, series = 1 } = shape;
  if (type === "pie" && categories > 5) {
    advice.push({ rule: "pie-slices", message: `${categories} slices are too many to compare by angle.`, instead: "A bar chart sorted by value." });
  }
  if (shape.rightAxis) {
    advice.push({
      rule: "two-scales",
      message: "Two y scales make heights look comparable when they are not.",
      instead: "Two charts stacked on the same x axis, or both measures indexed to a common start.",
    });
  }
  if (type === "bar" && shape.truncatedAxis) {
    advice.push({ rule: "bar-baseline", message: "A bar's length is its value, so the axis must start at zero.", instead: "Start at zero, or use a dot or line chart if the differences are small." });
  }
  if ((type === "line" || type === "area") && shape.orderedX === false) {
    advice.push({ rule: "line-order", message: "A line implies order between its points; these categories have none.", instead: "A bar chart." });
  }
  if (type === "line" && series > 5) {
    advice.push({ rule: "too-many-lines", message: `${series} lines cross too often to follow.`, instead: "Small multiples on one shared scale, or highlight one line and grey the rest." });
  }
  // An area stack hides its inner bands behind each other sooner than bars do.
  if (shape.stacked && series > (type === "area" ? 4 : 5)) {
    advice.push({ rule: "stack-depth", message: `Only the bottom of ${series} stacked segments can be compared across ${type === "area" ? "periods" : "bars"}.`, instead: "Keep the largest four and fold the rest into Other, or use small multiples." });
  }
  if (type === "area" && shape.stacked && categories > 0 && categories < 8) {
    advice.push({ rule: "stacked-area-few-periods", message: `A stacked area over ${categories} periods has too little shape to read, and parts are compared across periods more exactly by bar length.`, instead: "Stacked bars." });
  }
  if (type === "bar" && !shape.stacked && categories * series > 40) {
    advice.push({ rule: "bar-crowding", message: "Too many bars to read individually.", instead: "The top values sorted by size, or a table." });
  }
  if (type === "area" && !shape.stacked && series > 1) {
    advice.push({ rule: "overlapping-areas", message: "Unstacked areas hide each other, so these are drawn as lines.", instead: "A stacked area if the total matters, or small multiples." });
  }
  if (type === "bar" && shape.orderedX && !shape.binned && categories > 24) {
    advice.push({ rule: "bars-over-time", message: `${categories} bars in a row hide the trend they make.`, instead: "A line, with a time grain coarse enough for the decision." });
  }
  if (type === "pie" && shape.orderedX) {
    advice.push({ rule: "pie-in-order", message: "A pie puts its slices round a circle, so the order of these values is lost.", instead: "A line or bars, in the order of x." });
  }
  if (type === "sankey" && shape.split === false) {
    advice.push({ rule: "sankey-needs-split", message: "A sankey draws flows from x to splitBy, and has no splitBy to flow to.", instead: "Give splitBy the column the flows go to, or use bars." });
  }
  if (type === "funnel" && shape.orderedX) {
    advice.push({ rule: "funnel-in-time", message: "A funnel is for stages of a process; dates or numbers on x are a change over time.", instead: "A line with a time grain." });
  }
  if (type === "funnel" && categories > 8) {
    advice.push({ rule: "funnel-stages", message: `${categories} stages are too many to compare in a funnel.`, instead: "The main stages only, or bars sorted by size." });
  }
  if (type === "heatmap" && shape.split === false) {
    advice.push({ rule: "heatmap-one-row", message: "A heatmap of one row shows by colour what a bar or a line shows by length, which reads more exactly.", instead: "Bars, or a line for a time; or give splitBy a second dimension." });
  }
  if (shape.colorBy === "category") {
    if (type !== "bar" || series !== 1 || shape.split || shape.timeX) {
      advice.push({ rule: "colour-by-ignored", message: 'colorBy "category" colours the bars of one measure over a category x, and this chart is not that, so it is drawn in the usual colours.', instead: "Leave colorBy out, or split by a column to colour a second dimension." });
    } else if (shape.colorSlots !== undefined && categories > shape.colorSlots) {
      advice.push({ rule: "colour-by-slots", message: `${categories} categories are more than the theme's ${shape.colorSlots} colours, so the bars are drawn in one colour.`, instead: "Keep the largest few and fold the rest into Other, or leave colorBy out." });
    }
  }
  if (!isWholeChart(type) && series === 1 && shape.legend && shape.legend !== "none") {
    advice.push({ rule: "one-series-legend", message: "A legend for one series repeats what the title says.", instead: "Leave the legend out and name the measure in the title." });
  }
  return advice;
}

import { fitBarMarks } from "./bars.js";
import { fitFlow } from "./flow.js";
import { fitFunnel } from "./funnel.js";
import { fitHeat } from "./heat.js";
import { fitLegend } from "./legend.js";
import type { MarkChart, MarkSettings } from "./marks.js";
import { fitReferences } from "./references.js";
import { fitBarThickness } from "./thickness.js";
import type { AxisFormat, ChartType } from "./option.js";

export interface FitMarks {
  type: ChartType;
  settings: MarkSettings;
  yFormat?: AxisFormat;
  /** Measures a string in the label font; a stand-in for tests. */
  measure?: (text: string) => number;
}

/**
 * Prints the values on the marks of a laid-out chart where they fit: bars (and a stack's total and parts), a funnel's
 * stages, a heat map's cells, a sankey's nodes. Each reads the chart's size and the width of its text, so it runs after the
 * chart is laid out and after every resize. Returns what it wrote, to tell a pass that changes nothing; `undefined` where
 * the chart has nothing to print or cannot be measured (no canvas).
 */
export function fitMarks(chart: MarkChart, built: Record<string, unknown>, context: FitMarks): string | undefined {
  const given = { settings: context.settings, yFormat: context.yFormat, measure: context.measure };
  const thick = context.type === "bar" ? fitBarThickness(chart, built) : undefined;
  const marks =
    context.type === "bar" ? fitBarMarks(chart, built, given) : context.type === "funnel" ? fitFunnel(chart, built, given) : context.type === "heatmap" ? fitHeat(chart, built, given) : context.type === "sankey" ? fitFlow(chart, built, given) : undefined;
  // The names of reference lines are placed against the plot the marks left them (a gutter changes the plot, which can change the marks).
  const names = fitReferences(chart, built, given);
  const legend = fitLegend(chart, built, given);
  return marks === undefined && names === undefined && legend === undefined && thick === undefined ? undefined : `${thick ?? ""}#${marks ?? ""}#${names ?? ""}#${legend ?? ""}`;
}

/** The most passes of labels and marks before the last stands: a mark can change the plot (the value axis's numbers go), which changes the labels. */
const MAX_PASSES = 3;

/** Lays out the axis labels, then the marks, until a pass changes nothing. `fitLabels` is the category labels' own layout. */
export function fitChart(chart: MarkChart, built: Record<string, unknown>, context: FitMarks, fitLabels: () => void): void {
  let before: string | undefined;
  for (let pass = 0; pass < MAX_PASSES; pass++) {
    fitLabels();
    const now = fitMarks(chart, built, context);
    if (now === undefined || now === before) return;
    before = now;
  }
}

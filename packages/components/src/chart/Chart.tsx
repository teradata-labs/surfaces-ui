import { type DataSource, collect, liftAggregateCalls, measureNames, parseMeasureExpression, writeMeasure } from "@surfaces-ui/data";
import type { MessageInitShape } from "@bufbuild/protobuf";
import type { DataType } from "apache-arrow";
import { AggregateFunction, SortDirection, TimeGrain, type ViewQuerySchema } from "@surfaces-ui/proto";
import { defaultTheme, echartsTheme, resolveColors } from "@surfaces-ui/tokens";
import { BarChart, FunnelChart, HeatmapChart, LineChart, PieChart, SankeyChart, ScatterChart, TreemapChart } from "echarts/charts";
import {
  AriaComponent,
  DataZoomComponent,
  DatasetComponent,
  GridComponent,
  LegendComponent,
  MarkLineComponent,
  TooltipComponent,
  VisualMapComponent,
} from "echarts/components";
import * as echarts from "echarts/core";
import { CanvasRenderer } from "echarts/renderers";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { useDataSource } from "../data/DataSourceProvider.js";
import { dataNotes } from "../data/DataNotes.js";
import { type ValueMap, chartValues, chartWords, readValueMap } from "../data/values.js";
import { type DataMessages, ReportError } from "../data/messages.js";
import { chartValue, numericValue } from "../data/format.js";
import { label as text, numberFormat } from "../locale/locale.js";
import { type FilterInit, type TimeTravelInit, type ValueInit, messageOf } from "../data/useRowWindow.js";
import { useOptionalTheme } from "../theme/ThemeProvider.js";
import { type ChartShape, chartAdvice } from "./advice.js";
import { wheelScrollsThePage } from "./wheel.js";
import { tooltipFormatter } from "./option.js";
import { type ColorReport, usePageColors, usePageScale } from "./pageColors.js";
import { type AxisFormat, type ChartOptionInput, type ChartReference, canDrawBand, categoryName, outsideBand, type ChartType, type LegendPlacement, type SeriesType, RAW_SPLIT, RAW_X, buildChartOption, canColorByCategory, canTurnSideways, chosenPoints, isOrdered, isTimeField, isWholeChart, niceBinWidth, rowsWithoutX } from "./option.js";
import { type LabelChart, fitCategoryLabels, labelsTilted } from "./labels.js";
import { calmSeries, earlierSeries } from "./hues.js";
import { fitChart } from "./fit.js";
import { FLOW_ASPECT, FLOW_MAX_HEIGHT, flowMinHeight } from "./flow.js";
import { heatValuesShown } from "./heat.js";
import { type MarkChart, type ValueLabels, unitStated } from "./marks.js";
import { readerSeries } from "./bars.js";
import { ChartDataTable } from "./ChartTable.js";
import { chartName, readChart } from "./reading.js";
import { type EmphasisPaint, canEmphasise, emphasisKey, emphasisRules, referenceNote } from "./emphasis.js";
export { chartHeading } from "./title.js";

echarts.use([
  BarChart,
  LineChart,
  PieChart,
  ScatterChart,
  // The other chart types: each draws one measure without axes (a heatmap keeps two category axes).
  HeatmapChart,
  FunnelChart,
  TreemapChart,
  SankeyChart,
  VisualMapComponent,
  // Reference lines (`references`).
  MarkLineComponent,
  AriaComponent,
  DataZoomComponent,
  DatasetComponent,
  GridComponent,
  LegendComponent,
  TooltipComponent,
  CanvasRenderer,
]);

export type ChartAggregate =
  | "sum"
  | "avg"
  | "count"
  | "count_distinct"
  | "min"
  | "max"
  | "median"
  | "stddev"
  | "variance"
  | "percentile";

export type ChartGrain = "minute" | "hour" | "day" | "week" | "month" | "quarter" | "year";

export interface ChartMeasure {
  /** Column to plot. Optional only for `count`, which then counts rows. */
  column?: string;
  /**
   * Summarise the column per x value in the engine. Without it the chart
   * plots raw rows: all of them when the result is small, otherwise a random
   * sample.
   */
  aggregate?: ChartAggregate;
  /** For `percentile`: a fraction from 0 to 1. Defaults to 0.9. */
  percentile?: number;
  /**
   * A calculation instead of a column: arithmetic over the measures named in
   * `terms`, such as `refunded / revenue`. The engine works it out after
   * summarising, so it is right for any number of rows and can be sorted by.
   */
  expression?: string;
  /** The measures an `expression` names, by the name it uses for them. */
  terms?: Record<string, { column?: string; aggregate: ChartAggregate; percentile?: number }>;
  /** Name for the legend. Defaults to e.g. "sum of amount". */
  label?: string;
  /** Draw this series differently from the chart's `type`, e.g. a line over bars. */
  type?: SeriesType;
  /** The y axis this series is measured on. Use "right" for a measure on another scale. Defaults to "left". */
  axis?: "left" | "right";
  /** Series with the same stack name are stacked on each other. */
  stack?: string;
  /**
   * Which of the theme's series colours to use, counting from 1. Give a
   * measure the same slot wherever it appears and it keeps its colour across
   * charts. Without it, series take the theme's colours in order.
   */
  slot?: number;
}

/** An expected range for a chart's first measure, read from two columns of its query. */
export interface ChartBand {
  /** The column holding the least expected value at each x. */
  lower: string;
  /** The column holding the greatest expected value at each x. */
  upper: string;
  /**
   * How the two columns are summarised at each x when the chart's measures are. Defaults to "avg", which is the
   * value itself where there is one row for each x.
   */
  aggregate?: ChartAggregate;
  /** What the range is. Defaults to "Expected range". */
  label?: string;
}

/** A chart's measures followed by its band's two edges, which are asked for with them and drawn as the band. */
export function bandMeasures(y: ChartMeasure[], band: ChartBand | undefined): ChartMeasure[] {
  if (!band) return y;
  const aggregated = y.some((measure) => measure.aggregate || measure.expression);
  const edge = (column: string): ChartMeasure => ({ column, ...(aggregated ? { aggregate: band.aggregate ?? "avg" } : {}) });
  return [...y, edge(band.lower), edge(band.upper)];
}

/** Something for a chart's author, not its readers: advice on its shape (`chartAdvice`), or a part of it that could not be used. */
export interface ChartNote {
  rule: string;
  message: string;
  /** What to do instead. */
  instead?: string;
}

export interface ChartProps extends DataMessages {
  sourceId: string;
  /** The base SQL. Grouping and aggregation are applied around it by the backend. */
  sql: string;
  /**
   * How series are drawn unless a measure sets its own `type`. Most charts are a basic type (`BASIC_CHART_TYPES`);
   * the others (`OTHER_CHART_TYPES`: heatmap, funnel, treemap, sankey) draw the first measure for what a basic one
   * cannot show.
   */
  type: ChartType;
  /** Column for the x axis, the slices of a pie, the columns of a heatmap, the stages of a funnel, the parts of a treemap, or where a sankey's flows start. */
  x: string;
  /** Group a date or time x column into buckets of this size, so a time series has one point per bucket. */
  xGrain?: ChartGrain;
  /** Group a numeric x column into bins of this width (a histogram). */
  xBinWidth?: number;
  /** Group a numeric x column into about this many bins; the width is chosen from the column's range. */
  xBins?: number;
  /** One entry per series. */
  y: ChartMeasure[];
  /** Split each measure into one series per distinct value of this column; the rows of a heatmap, the groups of a treemap, or where a sankey's flows go. */
  splitBy?: string;
  /**
   * "category" gives each bar of a one-measure bar chart over a category x its own colour from the theme, with no
   * legend; "series" (the default) keeps one colour. Use "category" when the same categories are coloured the same
   * way elsewhere on the page. Colours follow the sorted category values, so charts that show the same values agree.
   * Up to as many categories as the theme has colours; past that, and on any other chart shape, it is ignored and
   * the chart says why.
   */
  colorBy?: "series" | "category";
  /**
   * The theme colour slot for particular values of `splitBy`, by value, e.g.
   * `{ Europe: 1, "Asia Pacific": 2 }`. A value then keeps its colour when a
   * filter removes other values.
   */
  splitSlots?: Record<string, number>;
  /** Stack the series. */
  stacked?: boolean;
  /**
   * The order of bars. "value" (the default for a bar chart over categories)
   * puts the largest first, and with a row limit keeps the largest. "x" keeps
   * the order of the x column. Dates, bins and numbers always keep their own order.
   */
  sort?: "value" | "x";
  /**
   * Advice is for whoever made the chart, not whoever reads it: when the chart's shape misleads or cannot be read, it
   * says how to draw it better. `true` shows it beneath the chart (a tool where the person is the author: the explorer,
   * the SQL workbench). Left out, nothing is shown, and nothing is read out, to a reader; `onAdvice` still gets it, for
   * the author or an agent. `false` turns it off altogether (a chart that is not there to be read, such as a colour
   * test card).
   */
  advice?: boolean;
  /**
   * Told the advice (and other notes for the chart's author, such as a `values` map that could not be read) when there
   * is any and whenever it changes, however `advice` is set unless it is `false`. A chart in a surface reports it to
   * the agent through this.
   */
  onAdvice?(notes: ChartNote[]): void;
  /**
   * How the values of the column that splits the chart (`splitBy`), or else of its category x, are shown: in words, in
   * a colour (a status tone or a slot of the theme's categorical colours) and in order, one map for every chart and
   * grid that shows the column, so a value looks the same everywhere. Clicks and filters still use the value itself.
   */
  values?: ValueMap;
  /**
   * Shows the codes of a category x and of the `splitBy` column as words where `values` does not word them: `IN_PROGRESS` as "In progress" on the axis, in the legend, the tooltip and the text reading. Display
   * only: a click, a filter and a sort keep the code, and an id with a digit (`CELL_R1_001`) is left as it is.
   */
  words?: boolean;
  /** Where the legend goes. Defaults to "top" when there is more than one series. */
  legend?: LegendPlacement;
  /** Axis titles. */
  xTitle?: string;
  yTitle?: string;
  yRightTitle?: string;
  /**
   * Turn the bars on their side: categories down the left, largest at the
   * top, values along the bottom. Easier to read with long category names or
   * many of them. Only for bars on one scale; ignored otherwise.
   */
  horizontal?: boolean;
  /** How the left axis writes its numbers: "percent" for a rate (6%, not 0.06), "currency" for money. Labels only; the values are untouched. */
  yFormat?: AxisFormat;
  /**
   * Words after each value the chart writes (its labels, tooltip and text reading): "days" makes "16.9 days". Labels only.
   */
  unit?: string;
  /**
   * Values printed on the marks: a bar's value at its end, a stack's total and the parts big enough for their number, a
   * funnel stage's value and shares, a heat map's cells, a sankey node's total. "auto" (the default) prints them where
   * every one fits without touching its neighbour; "all" lifts the limit on how many bars may carry one; "none" prints none.
   */
  valueLabels?: ValueLabels;
  filters?: FilterInit[];
  parameters?: ValueInit[];
  timeTravel?: TimeTravelInit;
  /** ISO 8601 time of the run this chart belongs to; see `RowWindowQuery.notBefore`. */
  notBefore?: string;
  /** Most points fetched. Defaults to 5,000; the chart says when it was cut off or sampled. */
  limit?: number;
  /** Height in px. Defaults to 320. */
  height?: number;
  /**
   * Called when a point, bar or slice is clicked, with its x value and
   * series name. Use it to filter other views (cross-filtering).
   */
  onPointClick?(point: { x: string | number | null; series: string; value: number | null }): void;
  /**
   * The x values chosen now, when the chart is a filter (`chosenValues(filters, x)`): their bars are outlined, and
   * the chart says beneath itself which are chosen. The host holds the choice; a click is still told through
   * `onPointClick`.
   */
  chosen?: readonly (string | number | boolean)[];
  /**
   * Lines across the plot at fixed values, each with a few words: a target, a limit, the day a price changed. For
   * charts with axes. They are named beneath the chart too, so the reading does not rest on the drawing.
   */
  references?: ChartReference[];
  /**
   * The range the first measure was expected to stay in (a forecast's interval, the usual range for the season),
   * drawn as a strip behind it, with each point outside it ringed and named beneath the chart. The range is the
   * data's own: two columns of the same query. Charts of one unsplit, unstacked measure only.
   */
  band?: ChartBand;
  /**
   * The chart's heading, drawn above it: what it shows, in a few words. Left out nothing is drawn (a surface draws a
   * heading derived from the columns for a chart with neither `title` nor `label`; `""` says none).
   */
  title?: string;
  /**
   * One line under the chart, in muted text: the point the chart makes. It is text on the page, associated with the
   * chart (`aria-describedby`), and an author's words, so say only what the data shows.
   */
  caption?: string;
  /**
   * Prints a short factual line under the chart, worked out from the rows it drew: the highest and lowest, how the
   * first and last points differ, how many marks are beyond an emphasised reference line, and when the chart holds
   * only a sample. No causes and no judgement. Off by default; an author's `caption` comes first.
   */
  summary?: boolean;
  /** Adjust the generated ECharts option before it is applied. */
  option?(option: Record<string, unknown>): Record<string, unknown>;
  /** Accessible description of what the chart shows. */
  label?: string;
  dataSource?: DataSource;
  className?: string;
}

/** The contract's function for each aggregate name. */
export const AGGREGATE_FUNCTIONS: Record<ChartAggregate, AggregateFunction> = {
  sum: AggregateFunction.SUM,
  avg: AggregateFunction.AVG,
  count: AggregateFunction.COUNT,
  count_distinct: AggregateFunction.COUNT_DISTINCT,
  min: AggregateFunction.MIN,
  max: AggregateFunction.MAX,
  median: AggregateFunction.MEDIAN,
  stddev: AggregateFunction.STDDEV,
  variance: AggregateFunction.VARIANCE,
  percentile: AggregateFunction.PERCENTILE,
};

/** The contract's grain for each grain name. */
export const TIME_GRAINS: Record<ChartGrain, TimeGrain> = {
  minute: TimeGrain.MINUTE,
  hour: TimeGrain.HOUR,
  day: TimeGrain.DAY,
  week: TimeGrain.WEEK,
  month: TimeGrain.MONTH,
  quarter: TimeGrain.QUARTER,
  year: TimeGrain.YEAR,
};

interface Loaded extends Pick<ChartOptionInput, "fields" | "rows"> {
  /** "first": more points existed than the limit. "sample": the rows are a random sample. */
  cut: "first" | "sample" | undefined;
  /** How the categories were ordered, so the drawing and the notes agree with the query. */
  sort: "value" | "x";
  /** What the chart was not filtered by, for its readers (see `DataNotes`). */
  notes: string[];
}

/** Output column and label for each measure. */
export function measureOutputs(y: ChartMeasure[]): { column: string; label: string; measure: ChartMeasure }[] {
  return y.map((measure, i) => {
    if (measure.expression) return { column: `calc_${i}`, label: measure.label ?? measure.expression, measure };
    if (!measure.aggregate) return { column: measure.column ?? "", label: measure.label ?? measure.column ?? "", measure };
    const subject = measure.column ?? "rows";
    const name =
      measure.aggregate === "percentile" ? `p${Math.round((measure.percentile ?? 0.9) * 100)}` : measure.aggregate.replace("_", " ");
    return {
      column: `${measure.aggregate}_${measure.column ?? "rows"}_${i}`.replace(/\W+/g, "_"),
      label: measure.label ?? (measure.aggregate === "count" && !measure.column ? "count" : `${name} of ${subject}`),
      measure,
    };
  });
}

/** A calculation with each name given a prefix, so its terms are its own. One that cannot be read is sent as it is, and the engine says why. */
function termExpression(expression: string, prefix: string): string {
  try {
    return writeMeasure(parseMeasureExpression(expression), { name: (name) => `${prefix}_${name}`, divide: (left, right) => `(${left} / ${right})` });
  } catch {
    return expression;
  }
}

/**
 * A calculation that gives no `terms` is read in the ways that have one meaning. One that writes its aggregates as calls
 * (`SUM(a) / SUM(b)`) is the same calculation with its terms named. One of bare column names with a `sum` or an `avg` beside
 * it (`a / b`, `aggregate: "avg"`) is a rate of those totals or averages, which is the same number for either: each name is
 * summarised that way. Any other (no aggregate, `min`, `max`...) is left, and the engine says why it cannot be worked out.
 */
function withTerms(measure: ChartMeasure): ChartMeasure {
  if (!measure.expression || (measure.terms && Object.keys(measure.terms).length > 0)) return measure;
  const lifted = liftAggregateCalls(measure.expression);
  if (lifted) return { ...measure, expression: lifted.expression, terms: lifted.terms as ChartMeasure["terms"] };
  if (measure.aggregate !== "sum" && measure.aggregate !== "avg") return measure;
  try {
    const names = measureNames(parseMeasureExpression(measure.expression));
    return names.length > 0 ? { ...measure, terms: Object.fromEntries(names.map((name) => [name, { column: name, aggregate: measure.aggregate! }])) } : measure;
  } catch {
    return measure;
  }
}

export type ChartQueryInput = Pick<ChartProps, "sql" | "type" | "x" | "xGrain" | "y" | "splitBy" | "filters" | "parameters" | "sort"> & {
  /** True when a `values` map orders the x categories (the chart is not split), so unless asked otherwise they are not sorted by size. */
  mapped?: boolean;
  /** Bin width for a numeric x, already resolved from `xBinWidth` or `xBins`. */
  binWidth?: number;
  limit: number;
};

/** The shape of a loaded chart, in the terms `chartAdvice` checks. Nothing drawn gives no advice. */
export function drawnShape(input: Pick<ChartProps, "type" | "x" | "y" | "stacked" | "legend" | "splitBy" | "colorBy"> & Pick<ChartOptionInput, "fields" | "rows"> & { seriesCount: number; binned: boolean; histogram?: boolean; colorSlots?: number }): ChartShape {
  if (input.rows.length === 0) return { type: input.type, categories: 0, series: 0 };
  return {
    type: input.type,
    categories: new Set(input.rows.map((row) => row[input.x])).size,
    series: isWholeChart(input.type) ? 1 : input.seriesCount,
    stacked: input.stacked,
    rightAxis: input.y.some((m) => m.axis === "right"),
    orderedX: input.binned || isOrdered(input.fields.find((f) => f.name === input.x)),
    ...(input.histogram ? { binned: true } : {}),
    ...(input.legend ? { legend: input.legend } : {}),
    ...(input.type === "sankey" || input.type === "heatmap" || input.colorBy === "category" ? { split: Boolean(input.splitBy) } : {}),
    ...(input.colorBy === "category" ? { colorBy: "category" as const, colorSlots: input.colorSlots, timeX: isTimeField(input.fields.find((f) => f.name === input.x)) } : {}),
  };
}

/** How a chart's categories are ordered when not told: bars by size, everything else along x. */
export function chartSort(input: Pick<ChartQueryInput, "type" | "xGrain" | "binWidth" | "sort" | "y" | "mapped">): "value" | "x" {
  if (input.xGrain || input.binWidth) return "x";
  // A `values` map for the categories is their order; `sort: "value"` still puts the largest first.
  if (input.mapped && input.sort === undefined) return "x";
  return input.sort ?? (input.type === "bar" && input.y.every((m) => (m.type ?? "bar") === "bar") ? "value" : "x");
}

/**
 * The query a chart sends. With aggregated measures the engine groups by x
 * (bucketed by time grain or bin width when asked) and by the split column;
 * otherwise it returns a random sample of raw rows.
 */
export function buildChartQuery(input: ChartQueryInput): MessageInitShape<typeof ViewQuerySchema> {
  const { sql, type, x, splitBy, filters, parameters, limit } = input;
  const y = input.y.map(withTerms);
  const outputs = measureOutputs(y);
  const aggregated = outputs.filter((o) => o.measure.aggregate || o.measure.expression);
  if (aggregated.length === 0) {
    const columns = [...new Set([x, ...(splitBy ? [splitBy] : []), ...outputs.map((o) => o.column)])];
    return { baseSql: sql, filters, parameters, columns, sample: { rows: limit } };
  }
  const bucket = input.xGrain
    ? { column: x, by: { case: "grain" as const, value: TIME_GRAINS[input.xGrain] } }
    : input.binWidth
      ? { column: x, by: { case: "binWidth" as const, value: input.binWidth } }
      : undefined;
  return {
    baseSql: sql,
    filters,
    parameters,
    groupBy: [...(bucket ? [] : [x]), ...(splitBy ? [splitBy] : [])],
    buckets: bucket ? [bucket] : [],
    aggregates: aggregated.flatMap((o) =>
      o.measure.expression
        ? // A calculation's terms are aggregates of their own, named after the calculation so two calculations cannot collide.
          Object.entries(o.measure.terms ?? {}).map(([name, term]) => ({
            function: AGGREGATE_FUNCTIONS[term.aggregate],
            column: term.column ?? "",
            alias: `${o.column}_${name}`,
            percentile: term.aggregate === "percentile" ? (term.percentile ?? 0.9) : 0,
          }))
        : [
            {
              function: AGGREGATE_FUNCTIONS[o.measure.aggregate!],
              column: o.measure.column ?? "",
              alias: o.column,
              percentile: o.measure.aggregate === "percentile" ? (o.measure.percentile ?? 0.9) : 0,
            },
          ],
    ),
    derived: aggregated.filter((o) => o.measure.expression).map((o) => ({ alias: o.column, expression: termExpression(o.measure.expression!, o.column) })),
    // By size, the engine keeps the largest when the limit cuts the result; a split chart is put in order from its totals afterwards.
    sorts:
      // A part of a whole, a stage or a flow: the largest are kept when the limit cuts the result. A heatmap goes along x.
      (isWholeChart(type) && type !== "heatmap") || (chartSort(input) === "value" && !splitBy)
        ? [{ column: aggregated[0]!.column, direction: SortDirection.DESC }]
        : [{ column: x, direction: SortDirection.ASC }],
    page: { limit },
  };
}

/**
 * An ECharts chart bound to a query. With aggregated measures the engine
 * groups the data, so the chart receives one row per point however large the
 * table is. Each measure is a series and can have its own type and y axis,
 * which makes compound charts (bars with a line, two scales). Colours, fonts
 * and radius follow the theme.
 */
/** The columns a range query returns, as Arrow gives them: each column's values and its type. */
interface RangeTable {
  schema: { fields: { name: string; type: DataType }[] };
  getChild(name: string): { get(index: number): unknown } | null;
}

/**
 * The bin width for `bins` bins over the lowest and highest values the engine
 * found (`lo` and `hi`). Read with the column's type: a DECIMAL arrives as its
 * digits without the point, and read as a plain number it widens the range a
 * hundredfold or more, putting every value in one bin.
 */
export function rangeBinWidth(table: RangeTable, bins: number): number {
  const read = (name: string) => {
    const field = table.schema.fields.find((f) => f.name === name);
    const value = table.getChild(name)?.get(0);
    return field ? numericValue(value, field.type) : null;
  };
  const lo = read("lo");
  const hi = read("hi");
  return lo === null || hi === null ? 1 : niceBinWidth(lo, hi, bins);
}

export function Chart(props: ChartProps) {
  const { sourceId, sql, type, x, xGrain, xBinWidth, xBins, y, splitBy, filters, parameters, timeTravel, notBefore, limit = 5000, height = 320 } = props;
  const dataSource = useDataSource(props.dataSource);
  const theme = useOptionalTheme();
  const element = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<{ loaded?: Loaded; error?: string; loading: boolean }>({ loading: true });

  const bandKey = JSON.stringify(props.band ?? null);
  const queried = useMemo(() => bandMeasures(y, props.band), [JSON.stringify(y), bandKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const allOutputs = useMemo(() => measureOutputs(queried), [queried]);
  // The measures drawn as series. The band's two edges come after them in the query and are drawn as the band.
  const outputs = useMemo(() => allOutputs.slice(0, y.length), [allOutputs, y.length]);
  const band = useMemo(
    () => (props.band && allOutputs.length === y.length + 2 ? { lower: allOutputs[y.length]!.column, upper: allOutputs[y.length + 1]!.column, label: props.band.label ?? text("chart.band"), outsideLabel: text("chart.bandOutsideName") } : undefined),
    [allOutputs, y.length, bandKey], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const read = useMemo(() => readValueMap(props.values), [JSON.stringify(props.values ?? null)]); // eslint-disable-line react-hooks/exhaustive-deps
  // A map orders the categories of an unsplit chart (it names the split column's values otherwise).
  const mapsX = read.map !== undefined && !splitBy && !isWholeChart(type);
  const key = JSON.stringify([sourceId, sql, type, x, xGrain, xBinWidth, xBins, queried, splitBy, filters, parameters, timeTravel, notBefore, limit, props.sort, mapsX], (_, v) =>
    typeof v === "bigint" ? `${v}n` : v,
  );

  useEffect(() => {
    const controller = new AbortController();
    const call = { signal: controller.signal };
    setState((previous) => ({ ...previous, loading: true, error: undefined }));
    const aggregated = outputs.some((o) => o.measure.aggregate || o.measure.expression);
    const load = async (): Promise<Loaded> => {
      let binWidth = xGrain ? undefined : xBinWidth;
      if (aggregated && !xGrain && !binWidth && xBins) {
        // The bin width comes from the column's range, which the engine works out.
        const range = await collect(
          dataSource.execute(
            {
              sourceId,
              timeTravel,
              notBefore,
              query: {
                baseSql: sql,
                filters,
                parameters,
                aggregates: [
                  { function: AggregateFunction.MIN, column: x, alias: "lo" },
                  { function: AggregateFunction.MAX, column: x, alias: "hi" },
                ],
              },
            },
            call,
          ),
        );
        binWidth = rangeBinWidth(range.table, xBins);
      }
      const sort = chartSort({ type, xGrain, binWidth, sort: props.sort, y, mapped: mapsX });
      const query = buildChartQuery({ sql, type, x, xGrain, binWidth, y: queried, splitBy, filters, parameters, limit, sort, mapped: mapsX });
      const result = await collect(dataSource.execute({ sourceId, timeTravel, notBefore, query }, call));
      const fields = result.table.schema.fields;
      const columns = fields.map((_, i) => result.table.getChildAt(i)!);
      const rows = Array.from({ length: result.table.numRows }, (_, r) =>
        Object.fromEntries(fields.map((f, c) => [f.name, chartValue(columns[c]!.get(r), f.type)])),
      );
      return { fields, rows, sort, cut: rows.length < limit ? undefined : aggregated ? "first" : "sample", notes: dataNotes(result.header.notices) };
    };
    load()
      .then((loaded) => {
        if (!controller.signal.aborted) setState({ loaded, loading: false });
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) setState({ error: messageOf(error), loading: false });
      });
    return () => controller.abort();
  }, [dataSource, key]); // eslint-disable-line react-hooks/exhaustive-deps

  const onPointClick = useRef(props.onPointClick);
  onPointClick.current = props.onPointClick;
  const mode = theme?.resolvedMode ?? "light";
  const themeDocument = theme?.theme ?? defaultTheme;
  const { stacked, legend, xTitle, yTitle, yRightTitle, yFormat, splitSlots, colorBy, unit, valueLabels } = props;
  // A plain bar chart over categories whose names would need turning is drawn on its side instead: bars that run across read in full.
  const [turned, setTurned] = useState(false);
  const [cellsBare, setCellsBare] = useState(false);
  const horizontal = props.horizontal || turned;
  const colors = useMemo(() => resolveColors(themeDocument[mode], themeDocument.charts?.[mode]), [themeDocument, mode]);
  // The theme's colours in order: what a `values` colour or a `splitSlots` slot counts in. A series nobody coloured takes `plain`, which leaves out the alert hue.
  const palette = colors.series;
  const plain = useMemo(() => calmSeries(colors.series, colors.danger), [colors]);
  const slotsKey = JSON.stringify(splitSlots ?? null);
  // A badge of a tone is drawn in the theme's colour for it (`.sf-status`), and a bar of that value in the same one.
  const drawnValues = useMemo(
    () => ((read.map || props.words) && (!isWholeChart(type) || type === "funnel" || type === "sankey") ? chartValues(read.map ?? {}, palette, { neutral: colors.muted, info: colors.accent, success: colors.success, warning: colors.warning, danger: colors.danger }, colors.hues, props.words) : undefined),
    [read.map, palette, colors.muted, colors.accent, colors.success, colors.warning, colors.danger, colors.hues, props.words, type],
  );
  // The theme's colours for text that sits on or beside marks (`fitMarks` reads them again when it lays the labels out).
  // A unit the title, an axis or a measure's label already says is not written after every number.
  const statedUnit = (type === "bar" || type === "funnel") && unitStated(unit, [props.title, xTitle, yTitle, yRightTitle, ...props.y.map((measure) => measure.label)]);
  const markUnit = statedUnit ? undefined : unit;
  // Whether this chart's numbers reach the size written compact, and whether any chart of the page with the same unit and format does.
  const ownCompact = useMemo(() => {
    const rows = state.loaded?.rows ?? [];
    const measures = isWholeChart(type) && type !== "pie" ? outputs.slice(0, 1) : outputs;
    if (stacked && measures.length > 1) return rows.some((row) => Math.abs(measures.reduce((sum, o) => sum + (Number(row[o.column]) || 0), 0)) >= 10_000);
    return rows.some((row) => measures.some((o) => Math.abs(Number(row[o.column]) || 0) >= 10_000));
  }, [state.loaded, type, outputs, stacked]);
  const compactNumbers = usePageScale(useId(), `${yFormat ?? "number"}|${unit ?? ""}`, ownCompact);
  const markSettings = useMemo(() => ({ valueLabels, unit: markUnit, ...(compactNumbers ? { compact: true } : {}), ink: { text: colors.text, muted: colors.muted, surface: colors.surface, empty: colors.fill[3], edge: colors.borderStrong, series: plain } }), [valueLabels, markUnit, compactNumbers, colors, plain]);
  const slotColor = (slot: number | undefined) => (slot === undefined ? undefined : palette[slot - 1]);
  // What this chart colours by value (series, slices, bars of a `colorBy`, nodes of a flow) is told to the page it is on, which
  // hands back the colours that agree with the other charts drawing the same values.
  const colorReport = useMemo<ColorReport | undefined>(() => {
    if (!state.loaded) return undefined;
    const rows = state.loaded.rows;
    const distinct = (column: string) => rows.map((row) => String(row[column] ?? "null"));
    const byValue = ["heatmap", "funnel", "treemap"].includes(type) ? false : type === "sankey" ? !!splitBy : type === "pie" || !!splitBy || (colorBy === "category" && canColorByCategory({ type, x, series: outputs.map((o) => ({ column: o.column, label: o.label, type: o.measure.type })), splitBy, fields: state.loaded.fields }));
    if (!byValue) return undefined;
    const keys = [...new Set(type === "sankey" ? [...distinct(x), ...distinct(splitBy!)] : type === "pie" || !splitBy ? distinct(x) : distinct(splitBy))];
    const own = { ...drawnValues?.colors, ...Object.fromEntries(Object.entries(splitSlots ?? {}).map(([value, slot]) => [value, slotColor(slot) ?? ""])) };
    // A flow draws every value it names in the page's colour for it when another chart draws the same value (a cause in the flow and in a stack
    // is one colour); a value only it draws is left to the flow, which colours one column and leaves the rest neutral.
    const named = keys;
    const pins = Object.fromEntries(named.filter((key) => own[key]).map((key) => [key, own[key]!]));
    // Of two periods compared the earlier is grey and the current one has the lead colour, on every chart of the page.
    const earlier = splitBy && type !== "sankey" && !drawnValues?.order.length ? earlierSeries(keys) : undefined;
    if (earlier) for (const key of keys) pins[key] ??= key === earlier ? colors.hues.gray : plain[0]!;
    return { keys: named, pins };
  }, [state.loaded, type, x, splitBy, colorBy, outputs, drawnValues, slotsKey, palette, plain, colors.hues]); // eslint-disable-line react-hooks/exhaustive-deps
  const pageColors = usePageColors(useId(), colorReport, plain);
  const pageKey = JSON.stringify(pageColors ?? null);
  const option = useMemo(() => {
    if (!state.loaded) return undefined;
    const base = buildChartOption({
      type,
      x,
      splitBy,
      series: outputs.map((o) => ({ column: o.column, label: o.label, type: o.measure.type, axis: o.measure.axis, stack: o.measure.stack, color: slotColor(o.measure.slot) })),
      splitColors: splitSlots || pageColors ? { ...pageColors, ...Object.fromEntries(Object.entries(splitSlots ?? {}).map(([value, slot]) => [value, slotColor(slot) ?? ""]).filter(([, color]) => color !== "")) } : undefined,
      fields: state.loaded.fields,
      rows: state.loaded.rows,
      sort: state.loaded.sort,
      sortGiven: props.sort !== undefined,
      xGrain,
      chosenOutline: props.chosen ? colors.text : undefined,
      stacked,
      legend,
      xTitle,
      yTitle,
      yRightTitle,
      yFormat,
      horizontal,
      colorBy,
      palette: plain,
      neutral: colors.hues.gray,
      values: drawnValues,
      surface: colors.surface,
      unit,
      marks: markSettings,
      ramp: colors.sequential,
      references: props.references,
      band,
      referenceColor: colors.text,
      emphasis: emphasisPaint(colors),
    });
    // People who ask for less motion get none: the chart appears in place.
    const still = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
    // ECharts' own text reading (raw codes, epoch times, the first ten points) would replace the chart's label: `readChart` gives the reading instead.
    const withAria = { aria: { enabled: false }, ...(still ? { animation: false } : {}), ...base };
    return props.option ? props.option(withAria) : withAria;
  }, [state.loaded, type, x, xGrain, props.chosen !== undefined, colors.text, splitBy, outputs, props.option, stacked, legend, xTitle, yTitle, yRightTitle, yFormat, horizontal, colorBy, plain, drawnValues, colors.surface, markSettings, slotsKey, pageKey, JSON.stringify(props.references ?? null), band]); // eslint-disable-line react-hooks/exhaustive-deps
  const drawn = useRef<{ dispatchAction(action: Record<string, unknown>): void } | null>(null);
  const chosenKey = JSON.stringify(props.chosen ?? []);
  // Marks the chosen bars: all are cleared, then the chosen ones outlined, so a bar the chart toggled itself on a
  // click ends as the page says.
  const markChosen = (chart: { dispatchAction(action: Record<string, unknown>): void }, drawnOption: Record<string, unknown>) => {
    const all = Array.isArray(drawnOption.series) ? (drawnOption.series as { selectedMode?: unknown }[]) : [];
    all.forEach((one, seriesIndex) => {
      if (one.selectedMode) chart.dispatchAction({ type: "unselect", seriesIndex, dataIndex: allIndexes(drawnOption, seriesIndex) });
    });
    for (const point of chosenPoints(drawnOption, x, JSON.parse(chosenKey) as (string | number | boolean)[])) chart.dispatchAction({ type: "select", ...point });
  };
  const seriesCount = !isWholeChart(type) && Array.isArray((option as { series?: unknown[] } | undefined)?.series) ? readerSeries((option as { series: unknown[] }).series).length : 0;
  // Series a `values` map gives a colour do not share the theme's: only the others can repeat one.
  const sharing = Math.max(0, seriesCount - (drawnValues ? Object.keys(drawnValues.colors).length : 0));

  useEffect(() => {
    if (!element.current || !option) return;
    const chart = echarts.init(element.current, echartsTheme(themeDocument, mode));
    chart.setOption(option);
    drawn.current = chart;
    markChosen(chart, option);
    chart.on("click", (event: { seriesName?: string; name?: string; data?: unknown; value?: unknown }) => {
      const row = event.data !== null && typeof event.data === "object" ? (event.data as Record<string, string | number | null>) : undefined;
      // Pie slices carry a name; other series carry the dataset row.
      const at = row && x in row ? (row[RAW_X] ?? row[x])! : (event.name ?? null);
      // A series named in words by `values` is reported by its own value, as a filter on the column needs it.
      const raw = row && splitBy && drawnValues && (row[RAW_SPLIT] ?? row[splitBy]) != null ? String(row[RAW_SPLIT] ?? row[splitBy]) : undefined;
      const words = raw !== undefined && drawnValues ? chartWords(drawnValues, raw) : undefined;
      const seriesName = raw !== undefined && words !== undefined && event.seriesName?.startsWith(words) ? raw + event.seriesName.slice(words.length) : (event.seriesName ?? "");
      const amount = row && typeof row.value === "number" ? row.value : typeof event.value === "number" ? event.value : null;
      onPointClick.current?.({ x: at, series: seriesName, value: amount });
      // The chart toggled the bar itself; put back what the page holds, which a host may not change.
      markChosen(chart, option);
    });
    // Category labels wrap to their bands, whose width is known only once the chart is laid out; so are the values printed on marks.
    const fitAll = () => {
      fitChart(chart as unknown as MarkChart, option, { type, settings: markSettings, yFormat }, () => fitCategoryLabels(chart as unknown as LabelChart));
      if (type === "heatmap") setCellsBare(!heatValuesShown(chart));
    };
    const turn = () => {
      // A chart with no width yet (hidden, or not laid out) tilts every label; that is no reason to turn it for good.
      if (!((element.current?.clientWidth ?? 0) > 0) || !(chart.getWidth() > 0)) return;
      const axis = (chart.getOption() as { xAxis?: { type?: string }[] }).xAxis?.[0];
      if (type === "bar" && !props.horizontal && axis?.type === "category" && labelsTilted(chart) && canTurnSideways(type, y)) setTurned(true);
    };
    fitAll();
    turn();
    const observer =
      typeof ResizeObserver === "undefined"
        ? undefined
        : new ResizeObserver(() => {
            chart.resize();
            fitAll();
            turn();
          });
    observer?.observe(element.current);
    const unwheel = wheelScrollsThePage(element.current);
    return () => {
      unwheel();
      observer?.disconnect();
      drawn.current = null;
      chart.dispose();
    };
  }, [option, themeDocument, mode]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (drawn.current && option) markChosen(drawn.current, option);
  }, [chosenKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // The reference lines that ask for emphasis, for a chart that can show it (one unsplit, unstacked measure).
  const referencesKey = JSON.stringify(props.references ?? null);
  const emphasised = useMemo(
    () => (canEmphasise({ type, splitBy, stacked, series: outputs.map((o) => ({ type: o.measure.type, axis: o.measure.axis, stack: o.measure.stack })) }) ? emphasisRules(props.references) : []),
    [referencesKey, type, splitBy, stacked, outputs], // eslint-disable-line react-hooks/exhaustive-deps
  );
  // Advice is worked out from what was actually drawn, so it follows filters and the data.
  const advice = props.advice === false || !state.loaded ? [] : chartAdvice(drawnShape({ type, x, y, stacked, legend, splitBy, colorBy, colorSlots: plain.length, seriesCount, binned: Boolean(xGrain || xBinWidth || xBins), histogram: Boolean(xBinWidth || xBins), fields: state.loaded.fields, rows: state.loaded.rows }));

  // What is for the chart's author is told to whoever asked (`onAdvice`), and shown only where `advice` says the person is the author.
  const notes: ChartNote[] = [
    ...advice,
    ...read.problems.map((message) => ({ rule: "values-unreadable", message, instead: "Give `values` a map like { \"FAILED\": { \"label\": \"Failed\", \"tone\": \"danger\" } }; the chart is drawn without what could not be read." })),
    // A reference that asks for emphasis on a chart that cannot show it (split, stacked, several measures, a line on the x axis, not a number).
    ...(state.loaded && (props.references ?? []).some((reference) => reference.emphasize) && emphasised.length < (props.references ?? []).filter((reference) => reference.emphasize).length ? [{ rule: "emphasis-ignored", message: text("chart.emphasisIgnored"), instead: text("chart.emphasisIgnoredInstead") }] : []),
    ...(sharing > plain.length ? [{ rule: "colours-repeat", message: text("chart.coloursRepeat", { count: sharing, colours: plain.length }), instead: text("chart.coloursRepeatInstead") }] : []),
  ];
  const notesKey = JSON.stringify(notes);
  const told = useRef("[]");
  const onAdvice = useRef(props.onAdvice);
  onAdvice.current = props.onAdvice;
  useEffect(() => {
    if (props.advice === false || notesKey === told.current) return;
    told.current = notesKey;
    if (notes.length > 0) onAdvice.current?.(notes);
  }, [notesKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // Rows a time or number axis cannot place are left out, and the chart says so with what they hold.
  const unplaced = state.loaded ? rowsWithoutX({ type, x, splitBy, series: outputs.map((o) => ({ column: o.column, label: o.label, type: o.measure.type })), fields: state.loaded.fields, rows: state.loaded.rows }) : [];
  // What they held, so nothing is dropped without being said: a measure that adds up (a sum or a count) by what the rows add to, any other by its value when one row has it.
  const unplacedDetail = (() => {
    const held = outputs.flatMap((o) => {
      const adds = !o.measure.aggregate || o.measure.aggregate === "sum" || o.measure.aggregate === "count";
      const value = adds ? unplaced.reduce((sum, row) => sum + (Number(row[o.column]) || 0), 0) : unplaced.length === 1 ? unplaced[0]![o.column] : undefined;
      return value === undefined || value === null ? [] : [`${o.label}: ${typeof value === "number" ? numberFormat().format(value) : String(value)}`];
    });
    return held.length > 0 ? ` (${held.join(", ")})` : "";
  })();
  // A flow with many nodes in a column grows taller rather than squeezing them.
  const drawnHeight = type === "sankey" && option ? Math.max(height, flowMinHeight(option)) : height;
  // The smallest nodes of a flow are gathered into one "Other" per column; the chart says so beneath itself.
  const flowFolded = type === "sankey" && option ? (((option as Record<string, unknown>).series as { sfGrouped?: number }[] | undefined)?.[0]?.sfGrouped ?? 0) : 0;
  const nothingDrawn = !!state.loaded && state.loaded.rows.length === unplaced.length;

  // The band is said in words too: what it is, and which points fell outside it, with the range each was expected in.
  const bandDrawn = band && state.loaded && !nothingDrawn && !state.error && canDrawBand({ type, splitBy, stacked, horizontal, series: outputs.map((o) => ({ column: o.column, label: o.label, stack: o.measure.stack })) });
  const bandNote = (() => {
    if (!bandDrawn || !band || !state.loaded) return undefined;
    const first = outputs[0]!;
    const outside = outsideBand(state.loaded.rows, first.column, band);
    if (outside.length === 0) return text("chart.bandInside", { band: band.label, measure: first.label });
    const xField = state.loaded.fields.find((f) => f.name === x);
    const write = (value: unknown) => (typeof value === "number" ? numberFormat({ maximumFractionDigits: 2 }).format(value) : String(value));
    const at = (value: string | number | null) => categoryName(value, xField, xGrain);
    const named = outside.slice(0, 5).map((row) => text("chart.bandPoint", { x: at(row[x] ?? null), value: write(row[first.column]), lower: write(row[band.lower]), upper: write(row[band.upper]) }));
    return text(outside.length > 5 ? "chart.bandOutsideMore" : "chart.bandOutside", { band: band.label, measure: first.label, count: outside.length, list: named.join("; "), more: outside.length - 5 });
  })();

  const description = props.label ?? props.title ?? text("chart.description", { type, measures: outputs.map((o) => o.label).join(", "), x });
  // What the chart says to assistive technology: a summary sentence after its title, and the rows it draws as a table.
  const reading = useMemo(
    () =>
      option && state.loaded && !state.error
        ? readChart({ option, type, stacked, x, xTitle, xGrain, splitBy, measures: outputs.map((o) => o.label), title: description, cut: state.loaded.cut, sorted: state.loaded.sort, limit, emphasis: emphasised, takeaway: props.summary === true })
        : undefined,
    [option, state.loaded, state.error, type, stacked, x, xTitle, xGrain, splitBy, outputs, description, limit, emphasised, props.summary],
  );
  const captionId = useId();
  // The reference lines the chart names on itself, in words for assistive technology; one a key beneath the chart already names is left out.
  const noted = useMemo(() => {
    const keyed = new Set((reading?.emphasis ?? []).map((fact) => fact.rule.index));
    return (props.references ?? []).flatMap((reference, index) => (keyed.has(index) ? [] : [referenceNote(reference, (value) => tooltipFormatter(yFormat)(value))]));
  }, [props.references, reading, yFormat]);
  // The cells of a heat map no row fills are hatched; the line beneath the chart says so and how many.
  const heatGaps = useMemo(() => {
    const drawn = type === "heatmap" && option ? (((option as Record<string, unknown>).series as { sfMark?: string; data?: unknown[] }[] | undefined) ?? []) : [];
    const empty = drawn.find((one) => one.sfMark === "empty")?.data?.length ?? 0;
    return empty > 0 ? { count: empty, total: empty + (drawn[0]?.data?.length ?? 0) } : undefined;
  }, [option, type]);
  return (
    <figure className={["sf-chart", props.className].filter(Boolean).join(" ")} aria-busy={state.loading} aria-describedby={props.caption || reading?.takeaway ? captionId : undefined}>
      {props.title && (
        <figcaption className="sf-chart-title">{props.title}</figcaption>
      )}
      {state.error ? (
        <p className="sf-chart-message" role="alert" data-error={state.error}>
          {props.errorMessage ?? state.error}
          <ReportError error={state.error} onError={props.onError} />
        </p>
      ) : nothingDrawn ? (
        <p className="sf-chart-message" style={{ minHeight: height }}>
          {props.emptyMessage ?? text("chart.empty")}
        </p>
      ) : (
        <div ref={element} className="sf-chart-canvas" role="img" aria-label={reading ? chartName(props.label || props.title, reading) : description} style={type === "sankey" ? { minHeight: drawnHeight, maxHeight: Math.max(drawnHeight, FLOW_MAX_HEIGHT), aspectRatio: FLOW_ASPECT } : { height: drawnHeight }} />
      )}
      {reading && !nothingDrawn && <ChartDataTable table={reading.table} chosen={props.chosen} onPick={props.onPointClick ? (point) => onPointClick.current?.(point) : undefined} />}
      {props.chosen && props.chosen.length > 0 && !nothingDrawn && !state.error && (
        <figcaption className="sf-chart-note" data-chosen>
          {text("chart.chosen", { x, values: props.chosen.map(String).join(", ") })}
        </figcaption>
      )}
      {/* The line names itself on the chart, and a line that asks for emphasis is named by its key beneath: this is the words for a reader who cannot see the chart, so it is not drawn. */}
      {noted.length > 0 && !nothingDrawn && !state.error && !isWholeChart(type) && (
        <figcaption className="sf-chart-note sf-visually-hidden" data-references>
          {text("chart.references", { list: noted.join(", ") })}
        </figcaption>
      )}
      {reading && !nothingDrawn && !state.error && reading.emphasis.map((fact) => (
        <figcaption key={fact.rule.index} className="sf-chart-note sf-chart-key" data-emphasis>
          <span className="sf-chart-key-swatch" data-shape={option && emphasisShape(option)} style={{ ["--sf-key-color" as string]: emphasisPaint(colors).tones[fact.rule.tone] }} aria-hidden="true" />
          {emphasisKey(fact, option && emphasisShape(option) === "bar" ? "bar" : "point", (value) => tooltipFormatter(yFormat)(value))}
        </figcaption>
      ))}
      {heatGaps && !nothingDrawn && !state.error && (
        <figcaption className="sf-chart-note sf-chart-key" data-empty-cells>
          <span className="sf-chart-key-swatch" data-shape="empty" aria-hidden="true" />
          {text("chart.heat.empty", { count: numberFormat().format(heatGaps.count), total: numberFormat().format(heatGaps.total) })}
        </figcaption>
      )}
      {cellsBare && type === "heatmap" && !nothingDrawn && !state.error && (
        <figcaption className="sf-chart-note" data-heat-values>
          {text("chart.heat.noValues")}
        </figcaption>
      )}
      {(props.caption || reading?.takeaway) && !nothingDrawn && !state.error && (
        <figcaption id={captionId} className="sf-chart-caption">
          {props.caption ?? reading?.takeaway}
          {/* The factual line is shown only where the author wrote no caption; it stays in the description for a reader who cannot see the chart. */}
          {props.caption && reading?.takeaway ? <span className="sf-visually-hidden"> {reading.takeaway}</span> : null}
        </figcaption>
      )}
      {bandNote && (
        <figcaption className="sf-chart-note" data-band>
          {bandNote}
        </figcaption>
      )}
      {flowFolded > 0 && <figcaption className="sf-chart-note">{text("chart.flowOther", { count: flowFolded, other: text("chart.other") })}</figcaption>}
      {unplaced.length > 0 && <figcaption className="sf-chart-note">{text("chart.missingX", { x: xTitle ?? x, detail: unplacedDetail })}</figcaption>}
      {sharing > plain.length && (
        <figcaption className="sf-chart-note">
          {text("chart.coloursRepeat", { count: sharing, colours: plain.length })}
        </figcaption>
      )}
      {props.advice === true && advice.map((item) => (
        <figcaption key={item.rule} className="sf-chart-note sf-chart-advice" role="note">
          {text("chart.advice", { message: item.message, instead: item.instead })}
        </figcaption>
      ))}
      {state.loaded && state.loaded.notes.length > 0 && (
        <figcaption className="sf-chart-note" role="note">
          {state.loaded.notes.join(" ")}
        </figcaption>
      )}
      {state.loaded?.cut && (
        <figcaption className="sf-chart-note">
          {state.loaded.cut === "sample"
            ? text("chart.sampleNote", { count: numberFormat().format(limit) })
            : text(state.loaded.sort === "value" ? "chart.largestNote" : "chart.firstNote", { count: numberFormat().format(limit) })}
        </figcaption>
      )}
    </figure>
  );
}

/** The theme's colours for the marks beyond an emphasised reference line: a tone each, the outline round points. */
function emphasisPaint(colors: ReturnType<typeof resolveColors>): EmphasisPaint {
  return { tones: { warning: colors.warning, danger: colors.danger, success: colors.success, info: colors.info }, outline: colors.text };
}

/** How emphasised marks are drawn in an option: bars with the part beyond the line in the tone, or diamond points. */
function emphasisShape(option: Record<string, unknown>): "bar" | "point" {
  const first = (Array.isArray(option.series) ? option.series : []).find((one: { silent?: boolean; encode?: unknown }) => !one.silent && one.encode) as { type?: string } | undefined;
  return first?.type === "bar" ? "bar" : "point";
}

/** Every point of one series of a drawn option, by index. */
function allIndexes(option: Record<string, unknown>, seriesIndex: number): number[] {
  const datasets = (Array.isArray(option.dataset) ? option.dataset : [option.dataset]) as ({ source?: unknown[] } | undefined)[];
  const one = (option.series as { datasetIndex?: number }[])[seriesIndex];
  return Array.from({ length: datasets[one?.datasetIndex ?? 0]?.source?.length ?? 0 }, (_, index) => index);
}

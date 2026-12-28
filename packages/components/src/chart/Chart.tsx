import { type DataSource, collect, liftAggregateCalls, parseMeasureExpression, writeMeasure } from "@surfaces-ui/data";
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
import { useEffect, useMemo, useRef, useState } from "react";
import { useDataSource } from "../data/DataSourceProvider.js";
import { dataNotes } from "../data/DataNotes.js";
import type { DataMessages } from "../data/messages.js";
import { QueryFailure } from "../data/QueryFailure.js";
import { chartValue, numericValue } from "../data/format.js";
import { label as text, numberFormat } from "../locale/locale.js";
import { type FilterInit, type TimeTravelInit, type ValueInit, messageOf } from "../data/useRowWindow.js";
import { useOptionalTheme } from "../theme/ThemeProvider.js";
import { columnWords } from "../data/words.js";
import { type ChartShape, chartAdvice } from "./advice.js";
import { wheelScrollsThePage } from "./wheel.js";
import { type AxisFormat, type ChartOptionInput, type ChartReference, canDrawBand, categoryName, outsideBand, type ChartType, type LegendPlacement, type SeriesType, FUNNEL_NAMES, axisNumber, axisNumberShort, buildChartOption, tooltipFormatter, flaggedMarks, chosenPoints, isOrdered, isWholeChart, longPalette, niceBinWidth, noValueName, rowsWithoutX } from "./option.js";
import { type LabelChart, fitCategoryLabels, fitCellLabels, fitToWidth } from "./labels.js";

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
   * `label` draws nothing for this measure: its amount is written beside the first measure's on each bar
   * ("$599K · 49.7%"), so a rate sits on the bar it belongs to. For bars of one measure, not split or stacked.
   */
  show?: "label";
  /** How a `show: "label"` measure's amount is written. */
  format?: AxisFormat;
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
   * A column that gives the categories their order: the stages of a process, months written as words, sizes from
   * small to large. Each category is placed by the least value this column holds for it. Without it text can only
   * be put in order of size or of the alphabet, and pages padded their labels ("01 Supplier production").
   */
  orderBy?: string;
  /**
   * Offer the numbers the chart draws as a table, folded under it ("Show as table"): the same rows the engine
   * summarised, so nothing more is asked of it. For a chart on a report or a page people read; leave it out where a
   * grid of the same rows is already beside the chart. Not offered past 200 rows.
   */
  table?: boolean;
  /** `"none"` leaves the amounts off bars, which a few bars otherwise carry. */
  valueLabels?: "auto" | "none";
  /**
   * Show advice when the chart's shape is one that misleads or cannot be read. On the page by default while an app is
   * being written and in the console once it is built for production; `true` always shows it and `"console"` always
   * writes it to the console: on a finished page it is a note to the author, and readers took it for a mistake.
   */
  advice?: boolean | "console";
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
 * A calculation that gives no `terms` but writes its aggregates as calls (`SUM(a) / SUM(b)`) is the same calculation
 * with its terms named, so it is asked for that way rather than refused for having no aggregates.
 */
function withTerms(measure: ChartMeasure): ChartMeasure {
  if (!measure.expression || (measure.terms && Object.keys(measure.terms).length > 0)) return measure;
  const lifted = liftAggregateCalls(measure.expression);
  return lifted ? { ...measure, expression: lifted.expression, terms: lifted.terms as ChartMeasure["terms"] } : measure;
}

export type ChartQueryInput = Pick<ChartProps, "sql" | "type" | "x" | "xGrain" | "y" | "splitBy" | "filters" | "parameters" | "sort" | "orderBy"> & {
  /** Bin width for a numeric x, already resolved from `xBinWidth` or `xBins`. */
  binWidth?: number;
  limit: number;
};

/** True in a production build (bundlers replace `process.env.NODE_ENV`); false where there is no such thing. */
declare const process: { env: { NODE_ENV?: string } };
const BUILT_FOR_READERS = (() => {
  try {
    return process.env.NODE_ENV === "production";
  } catch {
    return false;
  }
})();

/** The shape of a loaded chart, in the terms `chartAdvice` checks. Nothing drawn gives no advice. */
export function drawnShape(input: Pick<ChartProps, "type" | "x" | "y" | "stacked" | "legend" | "splitBy"> & Pick<ChartOptionInput, "fields" | "rows"> & { seriesCount: number; binned: boolean; histogram?: boolean }): ChartShape {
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
    ...(input.type === "sankey" || input.type === "heatmap" ? { split: Boolean(input.splitBy) } : {}),
  };
}

/** The output column that holds each category's place when the chart is given `orderBy`. */
const FIT_NAMES = { funnel: FUNNEL_NAMES, full: axisNumber, short: axisNumberShort };
export const ORDER_COLUMN = "sf_order";

/** How a chart's categories are ordered when not told: bars by size, everything else along x. */
export function chartSort(input: Pick<ChartQueryInput, "type" | "xGrain" | "binWidth" | "sort" | "y" | "orderBy">): "value" | "x" {
  if (input.xGrain || input.binWidth || input.orderBy) return "x";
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
  // A given order: each category is placed by the least value of the ordering column, which the engine works out.
  const ordered = input.orderBy && !bucket ? input.orderBy : undefined;
  return {
    baseSql: sql,
    filters,
    parameters,
    groupBy: [...(bucket ? [] : [x]), ...(splitBy ? [splitBy] : [])],
    buckets: bucket ? [bucket] : [],
    aggregates: [...(ordered ? [{ function: AGGREGATE_FUNCTIONS.min, column: ordered, alias: ORDER_COLUMN, percentile: 0 }] : []), ...aggregated.flatMap((o) =>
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
    )],
    derived: aggregated.filter((o) => o.measure.expression).map((o) => ({ alias: o.column, expression: termExpression(o.measure.expression!, o.column) })),
    // By size, the engine keeps the largest when the limit cuts the result; a split chart is put in order from its totals afterwards.
    sorts: [
      // A part of a whole, a stage or a flow: the largest are kept when the limit cuts the result. A heatmap goes along x.
      ...(ordered
        ? [{ column: ORDER_COLUMN, direction: SortDirection.ASC }]
        : (isWholeChart(type) && type !== "heatmap") || (chartSort(input) === "value" && !splitBy)
          ? [{ column: aggregated[0]!.column, direction: SortDirection.DESC }]
          : [{ column: x, direction: SortDirection.ASC }]),
      // Then by the split, so the series come in one order every time: an engine returns rows that tie in any order,
      // and the same page drew its series in another order and other colours from one load to the next.
      ...(splitBy && splitBy !== x ? [{ column: splitBy, direction: SortDirection.ASC }] : []),
    ],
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

/**
 * A chart's text at the size the page asks for: `--sf-chart-font-size` (px or rem) on or above the chart sets its
 * axis labels, legend and the amounts on its bars. Unset, the theme's own sizes stand (12 px, an application's size):
 * on a page set at reading size reviewers found a chart's text "too small and grey to read comfortably".
 */
export function sizedTheme<T extends object>(theme: T, element: Element): T {
  const raw = typeof getComputedStyle === "function" ? getComputedStyle(element).getPropertyValue("--sf-chart-font-size").trim() : "";
  const found = /^(\d+(?:\.\d+)?)(px|rem)?$/.exec(raw);
  if (!found) return theme;
  const root = found[2] === "rem" ? parseFloat(getComputedStyle(document.documentElement).fontSize) || 16 : 1;
  const size = Math.min(24, Math.max(10, Number(found[1]) * root));
  const base = theme as Record<string, Record<string, unknown> | undefined>;
  const sized = (part: Record<string, unknown> | undefined, key: string) => ({ ...part, [key]: { ...(part?.[key] as object | undefined), fontSize: size } });
  return {
    ...theme,
    textStyle: { ...base.textStyle, fontSize: size },
    legend: sized(base.legend, "textStyle"),
    categoryAxis: sized(base.categoryAxis, "axisLabel"),
    valueAxis: sized(base.valueAxis, "axisLabel"),
    timeAxis: sized(base.timeAxis, "axisLabel"),
    bar: sized(base.bar, "label"),
  } as T;
}

/** The rows a chart draws, as a table folded under it. Drawn by `Chart` when it is given `table`. */
export function ChartTable(props: {
  summary: string;
  rows: Record<string, string | number | null>[];
  fields: ChartOptionInput["fields"];
  x: string;
  xTitle?: string;
  xGrain?: ChartOptionInput["xGrain"];
  splitBy?: string;
  measures: { column: string; label?: string }[];
  yFormat?: AxisFormat;
}) {
  const xField = props.fields.find((f) => f.name === props.x);
  const write = tooltipFormatter(props.yFormat);
  return (
    <details className="sf-map-table sf-chart-table">
      <summary>{props.summary}</summary>
      <table>
        <thead>
          <tr>
            <th scope="col">{props.xTitle ?? columnWords(props.x)}</th>
            {props.splitBy && <th scope="col">{columnWords(props.splitBy)}</th>}
            {props.measures.map((m) => (
              <th key={m.column} scope="col" data-number>
                {m.label ?? m.column}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {props.rows.map((row, index) => (
            <tr key={index}>
              <th scope="row">{categoryName(row[props.x] ?? null, xField, props.xGrain)}</th>
              {props.splitBy && <td>{row[props.splitBy] == null ? "–" : String(row[props.splitBy])}</td>}
              {props.measures.map((m) => (
                <td key={m.column} data-number>
                  {row[m.column] == null ? "–" : write(row[m.column])}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  );
}

/** A line's label as it reads after "Over": "Target 800 days" becomes "target 800 days"; "QC limit" and "900" are left. */
const inSentence = (label: string) => (/^[A-Z][a-z]/.test(label) ? label.charAt(0).toLowerCase() + label.slice(1) : label);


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
  // A measure that is only written beside the bars is asked for with the rest and drawn as no series of its own.
  const plotted = useMemo(() => outputs.filter((o) => o.measure.show !== "label"), [outputs]);
  const beside = useMemo(() => outputs.find((o) => o.measure.show === "label"), [outputs]);
  const band = useMemo(
    () => (props.band && allOutputs.length === y.length + 2 ? { lower: allOutputs[y.length]!.column, upper: allOutputs[y.length + 1]!.column, label: props.band.label ?? text("chart.band"), outsideLabel: text("chart.bandOutsideName") } : undefined),
    [allOutputs, y.length, bandKey], // eslint-disable-line react-hooks/exhaustive-deps
  );
  // Counted up by "Try again" on a failure, so the same query is asked once more.
  const [attempt, setAttempt] = useState(0);
  const key = JSON.stringify([sourceId, sql, type, x, xGrain, xBinWidth, xBins, queried, splitBy, filters, parameters, timeTravel, notBefore, limit, props.sort, props.orderBy], (_, v) =>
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
      const sort = chartSort({ type, xGrain, binWidth, sort: props.sort, y, orderBy: props.orderBy });
      const query = buildChartQuery({ sql, type, x, xGrain, binWidth, y: queried, splitBy, filters, parameters, limit, sort, orderBy: props.orderBy });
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
  }, [dataSource, key, attempt]); // eslint-disable-line react-hooks/exhaustive-deps

  const onPointClick = useRef(props.onPointClick);
  onPointClick.current = props.onPointClick;
  const mode = theme?.resolvedMode ?? "light";
  const themeDocument = theme?.theme ?? defaultTheme;
  const { stacked, legend, xTitle, yTitle, yRightTitle, yFormat, splitSlots, horizontal } = props;
  const colors = useMemo(() => resolveColors(themeDocument[mode], themeDocument.charts?.[mode]), [themeDocument, mode]);
  const palette = colors.series;
  const flagColumns = useMemo(() => plotted.map((o) => ({ column: o.column, label: o.label })), [plotted]);
  const slotsKey = JSON.stringify(splitSlots ?? null);
  const option = useMemo(() => {
    if (!state.loaded) return undefined;
    // A slot past the theme's last colour takes a step of an earlier one, not whatever the rotation gives.
    const slotColor = (slot: number | undefined) => (slot === undefined ? undefined : longPalette(palette, colors.background, colors.text, 12)[slot - 1]);
    const base = buildChartOption({
      type,
      x,
      splitBy,
      ...(beside ? { besideLabel: { column: beside.column, ...(beside.measure.format ? { format: beside.measure.format } : {}) } } : {}),
      series: plotted.map((o) => ({ column: o.column, label: o.label, type: o.measure.type, axis: o.measure.axis, stack: o.measure.stack, color: slotColor(o.measure.slot), additive: o.measure.aggregate === "sum" || o.measure.aggregate === "count" })),
      splitColors: splitSlots ? Object.fromEntries(Object.entries(splitSlots).map(([value, slot]) => [value, slotColor(slot) ?? ""]).filter(([, color]) => color !== "")) : undefined,
      fields: state.loaded.fields,
      rows: state.loaded.rows,
      sort: state.loaded.sort,
      sortGiven: props.sort !== undefined,
      ordered: props.orderBy !== undefined,
      xGrain,
      chosenOutline: props.chosen ? colors.text : undefined,
      stacked,
      legend,
      xTitle,
      yTitle,
      yRightTitle,
      yFormat,
      horizontal,
      ramp: colors.sequential,
      references: props.references,
      band,
      referenceColor: colors.text,
      groundColor: colors.background,
      flagColor: colors.danger,
      flagName: (reference) => text(reference.flag === "below" ? "chart.underLine" : "chart.overLine", { line: inSentence(reference.label ?? String(reference.value)) }),
      valueLabels: props.valueLabels !== "none",
      seriesColors: palette,
    });
    // People who ask for less motion get none: the chart appears in place.
    const still = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
    const withAria = { aria: { enabled: true }, ...(still ? { animation: false } : {}), ...base };
    return props.option ? props.option(withAria) : withAria;
  }, [state.loaded, type, x, xGrain, props.chosen !== undefined, colors.text, splitBy, outputs, props.option, stacked, legend, xTitle, yTitle, yRightTitle, yFormat, horizontal, palette, slotsKey, JSON.stringify(props.references ?? null), band]); // eslint-disable-line react-hooks/exhaustive-deps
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
  const seriesCount = !isWholeChart(type) && Array.isArray((option as { series?: unknown[] } | undefined)?.series) ? (option as { series: { data?: unknown[] }[] }).series.filter((one) => !(Array.isArray(one.data) && one.data.length === 0)).length : 0; // a legend-only entry (the flag colour) is not a series

  useEffect(() => {
    if (!element.current || !option) return;
    const chart = echarts.init(element.current, sizedTheme(echartsTheme(themeDocument, mode), element.current));
    chart.setOption(option);
    drawn.current = chart;
    markChosen(chart, option);
    chart.on("click", (event: { seriesName?: string; name?: string; data?: unknown; value?: unknown }) => {
      const row = event.data !== null && typeof event.data === "object" ? (event.data as Record<string, string | number | null>) : undefined;
      // Pie slices carry a name; other series carry the dataset row.
      const named = row && x in row ? row[x]! : (event.name ?? null);
      // A category with no value is drawn under a name of ours; a click reports what the column holds, which is nothing.
      const at = named === noValueName() ? null : named;
      const amount = row && typeof row.value === "number" ? row.value : typeof event.value === "number" ? event.value : null;
      onPointClick.current?.({ x: at, series: event.seriesName ?? "", value: amount });
      // The chart toggled the bar itself; put back what the page holds, which a host may not change.
      markChosen(chart, option);
    });
    // Category labels wrap to their bands, whose width is known only once the chart is laid out.
    fitCategoryLabels(chart as unknown as LabelChart);
    fitCellLabels(chart as unknown as LabelChart);
    fitToWidth(chart as unknown as LabelChart, FIT_NAMES);
    const observer =
      typeof ResizeObserver === "undefined"
        ? undefined
        : new ResizeObserver(() => {
            chart.resize();
            fitCategoryLabels(chart as unknown as LabelChart);
            fitCellLabels(chart as unknown as LabelChart);
            fitToWidth(chart as unknown as LabelChart, FIT_NAMES);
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

  // Advice is worked out from what was actually drawn, so it follows filters and the data.
  // Advice is the author's: on the page while the app is being written, in the console once it is built for readers.
  const adviceTo = props.advice ?? (BUILT_FOR_READERS ? "console" : true);
  const advice = adviceTo === false || !state.loaded ? [] : chartAdvice(drawnShape({ type, x, y, stacked, legend, splitBy, seriesCount, binned: Boolean(xGrain || xBinWidth || xBins), histogram: Boolean(xBinWidth || xBins), fields: state.loaded.fields, rows: state.loaded.rows }));
  const adviceText = adviceTo === "console" ? advice.map((item) => item.message + " " + item.instead).join("\n") : "";
  useEffect(() => {
    if (adviceText) console.warn(adviceText);
  }, [adviceText]);

  // Rows a time or number axis cannot place are left out, and the chart says so with what they hold.
  const unplaced = state.loaded ? rowsWithoutX({ type, x, series: plotted.map((o) => ({ column: o.column, label: o.label, type: o.measure.type })), fields: state.loaded.fields, rows: state.loaded.rows }) : [];
  const unplacedDetail =
    unplaced.length === 1
      ? ` (${outputs.map((o) => `${o.label}: ${typeof unplaced[0]![o.column] === "number" ? numberFormat().format(unplaced[0]![o.column] as number) : String(unplaced[0]![o.column] ?? "–")}`).join(", ")})`
      : "";
  const nothingDrawn = !!state.loaded && state.loaded.rows.length === unplaced.length;

  // The band is said in words too: what it is, and which points fell outside it, with the range each was expected in.
  const bandDrawn = band && state.loaded && !nothingDrawn && !state.error && canDrawBand({ type, splitBy, stacked, horizontal, series: plotted.map((o) => ({ column: o.column, label: o.label, stack: o.measure.stack })) });
  const bandNote = (() => {
    if (!bandDrawn || !band || !state.loaded) return undefined;
    const first = plotted[0]!;
    const outside = outsideBand(state.loaded.rows, first.column, band);
    if (outside.length === 0) return text("chart.bandInside", { band: band.label, measure: first.label });
    const xField = state.loaded.fields.find((f) => f.name === x);
    const write = (value: unknown) => (typeof value === "number" ? numberFormat({ maximumFractionDigits: 2 }).format(value) : String(value));
    const at = (value: string | number | null) => categoryName(value, xField, xGrain);
    const named = outside.slice(0, 5).map((row) => text("chart.bandPoint", { x: at(row[x] ?? null), value: write(row[first.column]), lower: write(row[band.lower]), upper: write(row[band.upper]) }));
    return text(outside.length > 5 ? "chart.bandOutsideMore" : "chart.bandOutside", { band: band.label, measure: first.label, count: outside.length, list: named.join("; "), more: outside.length - 5 });
  })();

  const description = props.label ?? text("chart.description", { type, measures: outputs.map((o) => o.label).join(", "), x });
  return (
    <figure className={["sf-chart", props.className].filter(Boolean).join(" ")} aria-busy={state.loading}>
      {state.error ? (
        <QueryFailure error={state.error} message={props.errorMessage} onError={props.onError} onRetry={() => setAttempt((n) => n + 1)} style={{ minHeight: height }} />
      ) : nothingDrawn ? (
        <p className="sf-chart-message" style={{ minHeight: height }}>
          {props.emptyMessage ?? text("chart.empty")}
        </p>
      ) : (
        <div ref={element} className="sf-chart-canvas" role="img" aria-label={description} style={{ height }} />
      )}
      {props.chosen && props.chosen.length > 0 && !nothingDrawn && !state.error && (
        <figcaption className="sf-chart-note" data-chosen>
          {text("chart.chosen", { x, values: props.chosen.map(String).join(", ") })}
        </figcaption>
      )}
      {state.loaded && !nothingDrawn && !state.error && !isWholeChart(type) &&
        (props.references ?? []).map((reference, index) => {
          const marks = flaggedMarks(state.loaded!.rows, x, state.loaded!.fields.find((f) => f.name === x), flagColumns, splitBy, reference);
          if (!reference.flag || typeof reference.value !== "number") return null;
          const line = inSentence(reference.label ?? numberFormat().format(reference.value));
          // With several series the marks are gathered under each: "H1 2026: Feb (1,091), Mar (1,205); H1 2025: Mar (829)".
          // One flat list ("Feb, H1 2026 (1,091), Mar, H1 2025 (829)") read as machine output to reviewers.
          const amountOf = (m: { amount: number }) => numberFormat({ maximumFractionDigits: 1 }).format(m.amount);
          const shown = marks.slice(0, 12);
          const groups = new Map<string, string[]>();
          for (const m of shown) {
            const cut = m.name.lastIndexOf(", ");
            const [category, series] = cut < 0 ? [m.name, ""] : [m.name.slice(0, cut), m.name.slice(cut + 2)];
            groups.set(series, [...(groups.get(series) ?? []), `${category} (${amountOf(m)})`]);
          }
          const list = groups.size === 1 && groups.has("") ? groups.get("")!.join(", ") : [...groups].map(([series, items]) => `${items.join(", ")} in ${series}`).join("; ");
          return (
            <figcaption key={index} className="sf-chart-note" data-flagged={marks.length}>
              {marks.length === 0 ? text(reference.flag === "above" ? "chart.noneAbove" : "chart.noneBelow", { line }) : text(reference.flag === "above" ? "chart.above" : "chart.below", { line, count: marks.length, list: marks.length > 12 ? `${list}…` : list })}
            </figcaption>
          );
        })}
      {props.references && props.references.some((r) => !(r.flag && typeof r.value === "number")) && !nothingDrawn && !state.error && !isWholeChart(type) && (
        <figcaption className="sf-chart-note" data-references>
          {text("chart.references", { list: props.references.filter((r) => !(r.flag && typeof r.value === "number")).map((r) => (r.label ? `${r.label} (${typeof r.value === "number" ? numberFormat().format(r.value) : r.value})` : String(r.value))).join(", ") })}
        </figcaption>
      )}
      {bandNote && (
        <figcaption className="sf-chart-note" data-band>
          {bandNote}
        </figcaption>
      )}
      {unplaced.length > 0 && <figcaption className="sf-chart-note">{text("chart.missingX", { x, detail: unplacedDetail })}</figcaption>}
      {seriesCount > palette.length * 3 && (
        <figcaption className="sf-chart-note">
          {text("chart.coloursRepeat", { count: seriesCount, colours: palette.length * 3 })}
        </figcaption>
      )}
      {adviceTo !== "console" && advice.map((item) => (
        <figcaption key={item.rule} className="sf-chart-note sf-chart-advice" role="note">
          {text("chart.advice", { message: item.message, instead: item.instead })}
        </figcaption>
      ))}
      {state.loaded && state.loaded.notes.length > 0 && (
        <figcaption className="sf-chart-note" role="note">
          {state.loaded.notes.join(" ")}
        </figcaption>
      )}
      {props.table && state.loaded && !nothingDrawn && !state.error && state.loaded.rows.length <= 200 && (
        <ChartTable summary={text("map.asTable")} rows={state.loaded.rows} fields={state.loaded.fields} x={x} xTitle={xTitle} xGrain={xGrain} splitBy={splitBy} measures={outputs} yFormat={yFormat} />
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

/** Every point of one series of a drawn option, by index. */
function allIndexes(option: Record<string, unknown>, seriesIndex: number): number[] {
  const datasets = (Array.isArray(option.dataset) ? option.dataset : [option.dataset]) as ({ source?: unknown[] } | undefined)[];
  const one = (option.series as { datasetIndex?: number }[])[seriesIndex];
  return Array.from({ length: datasets[one?.datasetIndex ?? 0]?.source?.length ?? 0 }, (_, index) => index);
}

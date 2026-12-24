import { type DataType, Field, Float64, TimestampMillisecond, Utf8 } from "apache-arrow";
import { describe, expect, it } from "vitest";
import { AggregateFunction, TimeGrain } from "@surfaces-ui/proto";
import { bandMeasures, buildChartQuery, measureOutputs } from "./Chart.js";
import { axisFormatter, axisNumber, buildChartOption, canColorByCategory, canDrawBand, categoryColors, categoryName, chosenPoints, outsideBand, niceBinWidth, rowsWithoutX, tooltipFormatter } from "./option.js";

const fields = [new Field("region", new Utf8()), new Field("day", new TimestampMillisecond()), new Field("total", new Float64())];
const rows = [
  { region: "EU", day: "2026-01-01T00:00:00.000Z", total: 10 },
  { region: "NA", day: "2026-01-01T00:00:00.000Z", total: 30 },
  { region: "EU", day: "2026-01-02T00:00:00.000Z", total: 20 },
];
type Option = { xAxis: { type: string }; series: Record<string, unknown>[]; dataset: unknown; dataZoom: unknown[]; legend: { show?: boolean } };

describe("buildChartOption", () => {
  it("labels every category it has room for", () => {
    const option = buildChartOption({ type: "bar", x: "region", series: [{ column: "total", label: "Revenue" }], fields, rows }) as { xAxis: { axisLabel: Record<string, unknown> } };
    expect(option.xAxis.axisLabel).toMatchObject({ interval: 0, hideOverlap: true });
  });

  it("builds one series per measure over a category axis", () => {
    const option = buildChartOption({ type: "bar", x: "region", series: [{ column: "total", label: "Revenue" }], fields, rows }) as Option;
    expect(option.xAxis.type).toBe("category");
    expect(option.series).toEqual([{ type: "bar", barMaxWidth: 32, name: "Revenue", encode: { x: "region", y: "total" }, tooltip: { valueFormatter: expect.any(Function) } }]);
    expect(option.dataset).toEqual({ source: rows });
    expect(option.dataZoom).toEqual([]);
    expect(option.legend.show).toBe(false);
  });

  it("leaves a row with no x off a time axis, so a bucket that is not drawn does not size the y axis", () => {
    const withGap = [...rows, { region: "EU", day: null, total: 189 }];
    const input = { type: "line" as const, x: "day", series: [{ column: "total", label: "Revenue" }], fields, rows: withGap };
    expect(rowsWithoutX(input)).toEqual([{ region: "EU", day: null, total: 189 }]);
    const option = buildChartOption(input) as Option;
    expect((option.dataset as { source: { total: number }[] }).source.map((row) => row.total).sort()).toEqual([10, 20, 30]);
    // A category axis has a place for it, under its own name.
    const bars = { ...input, type: "bar" as const, x: "region", rows: [...rows, { region: null, day: null, total: 5 }] };
    expect(rowsWithoutX(bars)).toEqual([]);
    expect((buildChartOption(bars).dataset as { source: unknown[] }).source).toHaveLength(4);
  });

  it("keeps an axis title clear of its tick labels and inside the chart, whatever their width", () => {
    const option = buildChartOption({ type: "bar", x: "region", series: [{ column: "total", label: "Hours" }], fields, rows, yTitle: "Hours", xTitle: "Region" }) as unknown as {
      grid: Record<string, unknown>;
      yAxis: Record<string, unknown>;
      xAxis: Record<string, unknown>;
    };
    // The title is placed from the labels, not from the axis line, and the plot shrinks to hold both.
    expect(option.yAxis).toMatchObject({ name: "Hours", nameMoveOverlap: true });
    expect(option.xAxis).toMatchObject({ name: "Region", nameMoveOverlap: true });
    expect(option.grid).toMatchObject({ outerBoundsMode: "same", outerBoundsContain: "all" });
    expect(option.grid.containLabel).toBeUndefined();
  });

  it("lets bars be marked as chosen with an outline, and finds the chosen ones", () => {
    const bars = { type: "bar" as const, x: "region", series: [{ column: "total", label: "Revenue" }], fields, rows };
    const plain = buildChartOption(bars) as unknown as { series: { selectedMode?: string }[] };
    expect(plain.series[0]!.selectedMode).toBeUndefined();
    const option = buildChartOption({ ...bars, chosenOutline: "CanvasText" }) as unknown as Record<string, unknown> & { series: { selectedMode?: string; select?: { itemStyle: { borderColor: string; borderWidth: number } } }[] };
    expect(option.series[0]!.selectedMode).toBe("multiple");
    expect(option.series[0]!.select?.itemStyle).toEqual({ borderColor: "CanvasText", borderWidth: 2 });
    const first = String(rows[0]!.region);
    const found = chosenPoints(option, "region", [first]);
    expect(found).toHaveLength(1);
    expect(found[0]!.dataIndex).toEqual(rows.flatMap((row, index) => (String(row.region) === first ? [index] : [])));
    expect(chosenPoints(option, "region", [])).toEqual([]);
    expect(chosenPoints(plain as unknown as Record<string, unknown>, "region", [first])).toEqual([]);
  });

  it("ticks a time axis no finer than its buckets", () => {
    const input = { type: "line" as const, x: "day", series: [{ column: "total", label: "Revenue" }], fields, rows };
    const month = buildChartOption({ ...input, xGrain: "month" }) as unknown as { xAxis: { minInterval?: number } };
    expect(month.xAxis.minInterval).toBe(28 * 86_400_000);
    expect((buildChartOption(input) as unknown as { xAxis: { minInterval?: number } }).xAxis.minInterval).toBeUndefined();
  });

  it("uses a time axis for timestamps and splits by a column", () => {
    const option = buildChartOption({
      type: "area",
      x: "day",
      splitBy: "region",
      series: [{ column: "total", label: "Revenue" }],
      fields,
      rows,
    }) as Option;
    expect(option.xAxis.type).toBe("time");
    // Buckets are midnight UTC; drawn in local time a month would read as the last day of the month before.
    expect((option as { useUTC?: boolean }).useUTC).toBe(true);
    expect(option.series.map((s) => [s.name, s.type, s.datasetIndex])).toEqual([
      ["EU", "line", 0],
      ["NA", "line", 1],
    ]);
    // Two unstacked areas laid over each other turn to grey: they are lines.
    expect(option.series[0]!.areaStyle).toBeUndefined();
    expect((option.dataset as { source: unknown[] }[]).map((d) => d.source.length)).toEqual([2, 1]);
    // A few points need no zoom bar; many do.
    expect(option.dataZoom.length).toBe(0);
    const many = Array.from({ length: 80 }, (_, i) => ({ ...rows[0]!, [Object.keys(rows[0]!)[0]!]: i }));
    expect((buildChartOption({ type: "line", x: Object.keys(rows[0]!)[0]!, series: [{ column: Object.keys(rows[0]!).at(-1)!, label: "v" }], fields: [], rows: many }) as { dataZoom: unknown[] }).dataZoom.length).toBe(2);
  });

  it("builds a pie from names and values", () => {
    const option = buildChartOption({ type: "pie", x: "region", series: [{ column: "total", label: "Revenue" }], fields, rows }) as unknown as {
      series: { data: unknown[] }[];
    };
    expect(option.series[0]!.data[1]).toEqual({ name: "NA", value: 30 });
  });
});

describe("measureOutputs", () => {
  it("names aggregate outputs safely and labels them readably", () => {
    expect(
      measureOutputs([{ column: "order amt", aggregate: "sum" }, { aggregate: "count" }, { column: "price" }]).map((o) => [o.column, o.label]),
    ).toEqual([
      ["sum_order_amt_0", "sum of order amt"],
      ["count_rows_1", "count"],
      ["price", "price"],
    ]);
  });
});

describe("compound charts, axes and legends", () => {
  it("draws each series with its own type and y axis", () => {
    const option = buildChartOption({
      type: "bar",
      x: "region",
      series: [
        { column: "total", label: "Revenue" },
        { column: "rate", label: "Margin", type: "line", axis: "right" },
      ],
      fields,
      rows,
      legend: "bottom",
      yTitle: "Revenue",
      yRightTitle: "Margin %",
    }) as unknown as { series: Record<string, unknown>[]; yAxis: Record<string, unknown>[]; legend: Record<string, unknown> };
    expect(option.series.map((s) => [s.type, s.yAxisIndex])).toEqual([
      ["bar", 0],
      ["line", 1],
    ]);
    expect(option.yAxis.map((a) => [a.name, a.position])).toEqual([
      ["Revenue", "left"],
      ["Margin %", "right"],
    ]);
    expect(option.legend).toMatchObject({ bottom: 0 });
  });

  it("stacks series and can hide the legend", () => {
    const option = buildChartOption({
      type: "bar",
      x: "day",
      splitBy: "region",
      series: [{ column: "total", label: "Revenue" }],
      fields,
      rows,
      stacked: true,
      legend: "none",
    }) as unknown as { series: Record<string, unknown>[]; legend: Record<string, unknown> };
    expect(new Set(option.series.map((s) => s.stack)).size).toBe(1);
    expect(option.legend).toEqual({ show: false });
  });
});

describe("buildChartQuery", () => {
  const base = { sql: "SELECT * FROM orders", type: "line" as const, limit: 5000 };

  it("buckets a time axis by grain instead of grouping by exact value", () => {
    const query = buildChartQuery({ ...base, x: "ordered_at", xGrain: "month", y: [{ column: "amount", aggregate: "sum" }], splitBy: "region" });
    expect(query.groupBy).toEqual(["region"]);
    expect(query.buckets).toEqual([{ column: "ordered_at", by: { case: "grain", value: TimeGrain.MONTH } }]);
    expect(query.sample).toBeUndefined();
  });

  it("bins a numeric axis and passes percentiles", () => {
    const query = buildChartQuery({ ...base, x: "amount", binWidth: 50, y: [{ aggregate: "count" }, { column: "amount", aggregate: "percentile", percentile: 0.95 }] });
    expect(query.buckets).toEqual([{ column: "amount", by: { case: "binWidth", value: 50 } }]);
    expect(query.aggregates?.map((a) => [a.function, a.percentile])).toEqual([
      [AggregateFunction.COUNT, 0],
      [AggregateFunction.PERCENTILE, 0.95],
    ]);
    expect(measureOutputs([{ column: "amount", aggregate: "percentile", percentile: 0.95 }])[0]!.label).toBe("p95 of amount");
  });

  it("asks for a random sample when plotting raw rows", () => {
    const query = buildChartQuery({ ...base, type: "scatter", x: "qty", y: [{ column: "amount" }] });
    expect(query.sample).toEqual({ rows: 5000 });
    expect(query.columns).toEqual(["qty", "amount"]);
    expect(query.page).toBeUndefined();
  });

  it("chooses round bin widths", () => {
    expect(niceBinWidth(0, 1000, 20)).toBe(50);
    expect(niceBinWidth(3, 97, 10)).toBe(10);
    expect(niceBinWidth(5, 5, 10)).toBe(1);
  });
});

describe("axisNumber", () => {
  it("keeps ticks under one apart instead of rounding them all to 0 and 0.1", () => {
    expect([0, 0.02, 0.04, 0.060000000000000005, 0.1, 0.12].map(axisNumber)).toEqual(["0", "0.02", "0.04", "0.06", "0.1", "0.12"]);
    expect([-0.005, 1, 1500, 2_500_000].map(axisNumber)).toEqual(["-0.005", "1", "1.5K", "2.5M"]);
  });

  it("writes a rate as a percent and money as money, on the left axis only", () => {
    expect([0, 0.02, 0.055, 0.1].map(axisFormatter("percent"))).toEqual(["0%", "2%", "5.5%", "10%"]);
    expect([0, 1500, 2_500_000].map(axisFormatter("currency"))).toEqual(["$0", "$1.5K", "$2.5M"]);
    const option = buildChartOption({ type: "bar", x: "c", series: [{ column: "rate", label: "Rate" }], fields: [], rows: [{ c: "a", rate: 0.05 }], yFormat: "percent" }) as { yAxis: { axisLabel: { formatter(v: number): string } } };
    expect(option.yAxis.axisLabel.formatter(0.05)).toBe("5%");
  });
});

describe("the value axis's numbers", () => {
  const axisOf = (total: number[], extra = {}) => {
    const option = buildChartOption({ type: "bar", x: "c", series: [{ column: "n", label: "N" }], fields: [], rows: total.map((n, i) => ({ c: `c${i}`, n })), ...extra }) as { yAxis: { axisLabel: { formatter(v: number): string } } };
    return option.yAxis.axisLabel.formatter;
  };
  it("are written in full, like the bars' own numbers, until the largest reaches ten thousand, then compact", () => {
    expect([0, 400, 1200, 1400].map(axisOf([282, 1205]))).toEqual(["0", "400", "1,200", "1,400"]);
    expect([0, 20_000, 40_000].map(axisOf([282, 40_200]))).toEqual(["0", "20K", "40K"]);
  });
  it("count a stack by its total, and a reference line past the bars", () => {
    expect(axisOf([6000, 7000], { splitBy: "s", stacked: true, rows: ["a", "b"].map((s) => ({ c: "x", s, n: 6000 })) })(12_000)).toBe("12K");
    expect(axisOf([100], { references: [{ value: 15_000 }] })(5000)).toBe("5K");
  });
  it("are always compact with the format compact, and money is in full below the same bar", () => {
    expect(axisOf([282, 1205], { yFormat: "compact" })(1200)).toBe("1.2K");
    expect(axisOf([282, 1205], { yFormat: "currency" })(1200)).toBe("$1,200");
    expect(axisOf([282, 41205], { yFormat: "currency" })(20_000)).toBe("$20K");
  });
});

describe("bar thickness", () => {
  const bars = (extra = {}) => (buildChartOption({ type: "bar", x: "c", series: [{ column: "n", label: "N" }], fields: [], rows: [{ c: "a", n: 1 }], ...extra }) as { series: { barMaxWidth: number }[] }).series[0]!.barMaxWidth;
  it("is capped, thinner for bars that run across, and keeps room for the numbers of bars side by side", () => {
    expect([bars(), bars({ horizontal: true }), bars({ splitBy: "s" })]).toEqual([32, 22, 40]);
  });
});

describe("tooltipFormatter", () => {
  it("writes a value in full, rounded, in the measure's own format", () => {
    expect(tooltipFormatter("percent")(0.061234)).toBe("6.1%");
    expect(tooltipFormatter("currency")(1234.5)).toBe("$1,234.50");
    expect(tooltipFormatter(undefined)(1234.5678)).toBe("1,234.57");
    expect(tooltipFormatter(undefined)(0.012345)).toBe("0.012");
    expect(tooltipFormatter(undefined)(null)).toBe("–");
  });
});

describe("reference lines", () => {
  const fields = [new Field("month", new Utf8()), new Field("revenue", new Float64())];
  const rows = [
    { month: "Jan", revenue: 120 },
    { month: "Feb", revenue: 80 },
  ];
  const base = { x: "month", series: [{ column: "revenue", label: "Revenue" }], fields, rows };
  type Drawn = { series: { markLine?: { data: Record<string, unknown>[] } }[]; yAxis: { max?: (extent: { max: number }) => number | null }; xAxis: { max?: unknown } };

  it("draws each as a named line on the first series, on the measure's axis unless told the x axis", () => {
    const option = buildChartOption({ ...base, type: "bar", references: [{ value: 100, label: "Target" }, { value: "Feb", axis: "x", label: "Price change" }] }) as unknown as Drawn;
    expect(option.series[0]!.markLine!.data).toEqual([
      { yAxis: 100, name: "Target" },
      { xAxis: "Feb", name: "Price change", label: { position: "end" } },
    ]);
  });

  it("names a line above it with a halo until the chart is laid out (`fitReferences` then gives it a gutter where one fits), and above its start where the side is taken", () => {
    type Marked = { series: { markLine: { label: { position: string; textBorderColor?: string }; sfNames?: string[] } }[]; grid: { right: number; top: number } };
    const ink = { text: "#111", muted: "#555", surface: "#fff", empty: "#eee", edge: "#999", categorical: [] } as never;
    const plain = buildChartOption({ ...base, type: "bar", references: [{ value: 100, label: "Service limit" }], marks: { ink } }) as unknown as Marked;
    // Over bars the name is at the start, where the last bars' values are not; the gutter is decided by measuring, not here.
    expect(plain.series[0]!.markLine.label).toMatchObject({ position: "insideStartTop", textBorderColor: "#fff" });
    expect(plain.series[0]!.markLine.sfNames).toEqual(["Service limit"]);
    expect(plain.grid.right).toBe(16);
    const line = buildChartOption({ ...base, type: "line", references: [{ value: 100, label: "Service limit" }], marks: { ink } }) as unknown as Marked;
    expect(line.series[0]!.markLine.label).toMatchObject({ position: "insideEndTop", textBorderColor: "#fff" });
    const split = buildChartOption({ ...base, type: "line", legend: "right", references: [{ value: 100, label: "Service limit" }], marks: { ink } }) as unknown as Marked;
    expect(split.series[0]!.markLine.label).toMatchObject({ position: "insideStartTop", textBorderColor: "#fff" });
    expect(split.grid.right).toBe(140);
    expect(split.series[0]!.markLine.sfNames).toBeUndefined();
  });

  it("stretches the value axis to reach a line past the data, and leaves it alone otherwise", () => {
    const option = buildChartOption({ ...base, type: "bar", references: [{ value: 200 }] }) as unknown as Drawn;
    expect(option.series[0]!.markLine!.data[0]).toEqual({ yAxis: 200, name: "200" });
    expect(option.yAxis.max!({ max: 120 })).toBe(210);
    expect(option.yAxis.max!({ max: 400 })).toBeNull();
  });

  it("keeps bars starting at zero when a line lies below every bar, and still stretches the scale for a line below a line chart's data", () => {
    type Axis = { yAxis: { min?: (extent: { min: number }) => number | null } };
    const bar = buildChartOption({ ...base, type: "bar", references: [{ value: 48, label: "Floor" }] }) as unknown as Axis;
    expect(bar.yAxis.min!({ min: 53 })).toBeNull();
    expect(bar.yAxis.min!({ min: -10 })).toBeNull();
    const line = buildChartOption({ ...base, type: "line", references: [{ value: 48, label: "Floor" }] }) as unknown as Axis;
    expect(line.yAxis.min!({ min: 53 })).toBeCloseTo(45.6);
  });

  it("follows the bars when they run across, and draws none on a chart with no axes", () => {
    const sideways = buildChartOption({ ...base, type: "bar", horizontal: true, references: [{ value: 100, label: "Target" }] }) as unknown as Drawn;
    expect(sideways.series[0]!.markLine!.data).toEqual([{ xAxis: 100, name: "Target" }]);
    const pie = buildChartOption({ ...base, type: "pie", references: [{ value: 100 }] }) as unknown as Drawn;
    expect(pie.series[0]!.markLine).toBeUndefined();
  });
});

describe("an expected range behind a measure", () => {
  const field = (name: string, type: DataType) => new Field(name, type);
  const input = {
    type: "line" as const,
    x: "month",
    series: [{ column: "sales", label: "Sales" }],
    fields: [field("month", new Utf8()), field("sales", new Float64()), field("low", new Float64()), field("high", new Float64())],
    rows: [
      { month: "Jan", sales: 100, low: 90, high: 120 },
      { month: "Feb", sales: 150, low: 95, high: 125 },
      { month: "Mar", sales: -20, low: -10, high: 30 },
      { month: "Apr", sales: 110, low: null, high: null },
    ],
    sort: "x" as const,
    band: { lower: "low", upper: "high", label: "Forecast", outsideLabel: "Outside" },
  };
  type Drawn = { series: { name: string; type: string; stack?: string; stackStrategy?: string; encode?: Record<string, string>; data?: unknown[]; markLine?: unknown }[]; dataset: { source: Record<string, unknown>[] }; legend: { data?: string[] } };

  it("finds the points outside their range, and none where a value or a range is missing", () => {
    expect(outsideBand(input.rows, "sales", input.band).map((row) => row.month)).toEqual(["Feb", "Mar"]);
  });

  it("draws the strip as its height stacked on the lower edge, below zero too, and rings the points outside", () => {
    const option = buildChartOption(input) as unknown as Drawn;
    expect(option.series.map((s) => s.name)).toEqual(["Forecast (low)", "Forecast (high)", "Sales", "Outside"]);
    expect(option.series[0]).toMatchObject({ stack: "sf-band", stackStrategy: "all", encode: { x: "month", y: "low" } });
    expect(option.series[1]!.encode).toEqual({ x: "month", y: "sf_band_span", tooltip: "high" });
    expect(option.dataset.source.map((row) => row.sf_band_span)).toEqual([30, 30, 40, null]);
    expect(option.series[3]!.data).toEqual([["Feb", 150], ["Mar", -20]]);
    // The legend names the measure only.
    expect(option.legend.data).toEqual(["Sales"]);
  });

  it("puts reference lines on the measure, not on the band", () => {
    const option = buildChartOption({ ...input, references: [{ value: 100 }] }) as unknown as Drawn;
    expect(option.series[2]!.markLine).toBeDefined();
    expect(option.series[0]!.markLine).toBeUndefined();
  });

  it("draws no band on a split, stacked or sideways chart", () => {
    expect(canDrawBand({ ...input, splitBy: "region" })).toBe(false);
    expect(canDrawBand({ ...input, stacked: true })).toBe(false);
    expect(canDrawBand({ ...input, type: "bar", horizontal: true })).toBe(false);
    expect((buildChartOption({ ...input, stacked: true }) as unknown as Drawn).series.map((s) => s.name)).toEqual(["Sales"]);
  });
});

describe("the band's two columns in the query", () => {
  it("asks for them after the measures, summarised when the measures are and plain when they are not", () => {
    expect(bandMeasures([{ column: "sales", aggregate: "sum" }], { lower: "low", upper: "high" })).toEqual([
      { column: "sales", aggregate: "sum" },
      { column: "low", aggregate: "avg" },
      { column: "high", aggregate: "avg" },
    ]);
    expect(bandMeasures([{ column: "sales" }], { lower: "low", upper: "high", aggregate: "max" })).toEqual([{ column: "sales" }, { column: "low" }, { column: "high" }]);
    expect(measureOutputs(bandMeasures([{ column: "sales", aggregate: "sum" }], { lower: "low", upper: "high" })).map((o) => o.column)).toEqual(["sum_sales_0", "avg_low_1", "avg_high_2"]);
  });
});

describe("naming a time in words", () => {
  const day = new Field("day", new TimestampMillisecond());
  it("names a day by its date and a bucket by what its grain keeps", () => {
    expect(categoryName("2026-03-01T00:00:00.000Z", day)).toBe("2026-03-01");
    expect(categoryName("2026-03-01T00:00:00.000Z", day, "month")).toBe("2026-03");
    expect(categoryName("2026-01-01T00:00:00.000Z", day, "year")).toBe("2026");
    expect(categoryName("2026-03-01T14:30:00.000Z", day, "hour")).toBe("2026-03-01T14:30:00.000Z");
    expect(categoryName("North", new Field("region", new Utf8()))).toBe("North");
  });
});
const menu = [
  { item: "Tea", total: 5 },
  { item: "Coffee", total: 30 },
  { item: "Blended", total: 12 },
];
const menuFields = [new Field("item", new Utf8()), new Field("total", new Float64())];
const palette = ["#p1", "#p2", "#p3", "#p4"];
const bars = { type: "bar" as const, x: "item", series: [{ column: "total", label: "Revenue" }], fields: menuFields, rows: menu, sort: "value" as const, palette };
type Coloured = { series: { itemStyle?: { color(point: { data: Record<string, unknown> }): string } }[]; legend: { show?: boolean } };
const colourOf = (option: Coloured, item: string) => option.series[0]!.itemStyle!.color({ data: { item } });

describe("colorBy: category", () => {
  it("is off by default: one colour for one measure", () => {
    expect((buildChartOption(bars) as unknown as Coloured).series[0]!.itemStyle).toBeUndefined();
    expect((buildChartOption({ ...bars, colorBy: "series" }) as unknown as Coloured).series[0]!.itemStyle).toBeUndefined();
  });

  it("gives each bar its category's colour, by the sorted set of values, with no legend", () => {
    const option = buildChartOption({ ...bars, colorBy: "category", legend: "top" }) as unknown as Coloured;
    // Sorted: Blended, Coffee, Tea.
    expect([colourOf(option, "Blended"), colourOf(option, "Coffee"), colourOf(option, "Tea")]).toEqual(["#p1", "#p2", "#p3"]);
    expect(option.legend.show).toBe(false);
  });

  it("gives a value the same colour however a chart orders its bars", () => {
    const reversed = buildChartOption({ ...bars, colorBy: "category", rows: [...menu].reverse(), sort: "x" }) as unknown as Coloured;
    const sorted = buildChartOption({ ...bars, colorBy: "category" }) as unknown as Coloured;
    for (const item of ["Tea", "Coffee", "Blended"]) expect(colourOf(reversed, item)).toBe(colourOf(sorted, item));
  });

  it("keeps one colour past the palette, or on any chart that is not one measure of bars over categories", () => {
    const many = Array.from({ length: 5 }, (_, i) => ({ item: `c${i}`, total: i }));
    expect((buildChartOption({ ...bars, colorBy: "category", rows: many }) as unknown as Coloured).series[0]!.itemStyle).toBeUndefined();
    const line = buildChartOption({ ...bars, type: "line", colorBy: "category" }) as unknown as Coloured;
    expect(line.series[0]!.itemStyle).toBeUndefined();
    const two = buildChartOption({ ...bars, colorBy: "category", series: [...bars.series, { column: "total", label: "Again" }] }) as unknown as Coloured;
    expect(two.series[0]!.itemStyle).toEqual({ color: "#p1" });
    const timed = buildChartOption({ ...bars, x: "day", colorBy: "category", fields, rows }) as unknown as Coloured;
    expect(timed.series[0]!.itemStyle).toBeUndefined();
    expect(canColorByCategory({ ...bars, splitBy: "item" })).toBe(false);
    expect(canColorByCategory(bars)).toBe(true);
  });

  it("works for horizontal bars too", () => {
    const option = buildChartOption({ ...bars, colorBy: "category", horizontal: true }) as unknown as Coloured;
    expect(colourOf(option, "Tea")).toBe("#p3");
    expect(categoryColors(["b", "a", "b"], ["x", "y"])).toEqual(new Map([["a", "x"], ["b", "y"]]));
    expect(categoryColors(["a", "b", "c"], ["x", "y"])).toBeUndefined();
  });

  it("keeps a colour the page pinned to a value, and gives the others the colours left", () => {
    expect(categoryColors(["a", "b", "c"], ["x", "y", "z"], { c: "x" })).toEqual(new Map([["a", "y"], ["b", "z"], ["c", "x"]]));
  });
});

describe("areas", () => {
  const tiers = ["Gold", "Silver", "Bronze"];
  const tierRows = tiers.flatMap((tier, t) => ["2026-01-01", "2026-02-01", "2026-03-01"].map((day, i) => ({ tier, day: `${day}T00:00:00.000Z`, total: (3 - t) * 10 + i })));
  const tierFields = [new Field("tier", new Utf8()), new Field("day", new TimestampMillisecond()), new Field("total", new Float64())];
  const stack = (extra: Record<string, unknown> = {}) =>
    buildChartOption({ type: "area", x: "day", splitBy: "tier", stacked: true, series: [{ column: "total", label: "Revenue" }], fields: tierFields, rows: tierRows, palette, surface: "#surface", ...extra }) as unknown as {
      series: { name: string; areaStyle: { opacity: number; color: string }; symbol: string; showSymbol: boolean; lineStyle: { color: string; width: number }; itemStyle: { color: string } }[];
      legend: { data?: string[] };
      tooltip: { formatter?: (points: unknown) => string };
    };

  it("fills the bands of a stacked area nearly opaque, in the palette, with a thin line of the surface between them and no symbols", () => {
    const option = stack();
    expect(option.series).toHaveLength(3);
    option.series.forEach((one) => {
      expect(one.areaStyle.opacity).toBeGreaterThanOrEqual(0.85);
      // By the value's place among the sorted values (Bronze, Gold, Silver), not where it is stacked.
      expect(one.areaStyle.color).toBe(palette[["Bronze", "Gold", "Silver"].indexOf(one.name)]);
      expect(one.lineStyle).toEqual({ width: 1, color: "#surface" });
      expect(one.symbol).toBe("none");
      expect(one.showSymbol).toBe(false);
    });
  });

  it("stacks the largest at the foot whatever order the rows arrive in, and lists the legend as the bands read", () => {
    const scrambled = stack({ rows: [...tierRows].reverse() });
    expect(scrambled.series.map((one) => one.name)).toEqual(["Gold", "Silver", "Bronze"]);
    // Along the top the legend runs from the foot band; at the side from the top band down.
    expect(stack({ legend: "top" }).legend.data).toBeUndefined();
    expect(stack({ legend: "right" }).legend.data).toEqual(["Bronze", "Silver", "Gold"]);
  });

  it("colours a band by its value's place among the sorted values, as a bar chart of the same rows does, not by the order the rows arrive or where it is stacked", () => {
    const scrambled = stack({ rows: [...tierRows].reverse() });
    // Sorted: Bronze, Gold, Silver; the stack is Gold, Silver, Bronze; the rows arrived Bronze, Silver, Gold.
    expect(scrambled.series.map((one) => [one.name, one.areaStyle.color])).toEqual([["Gold", palette[1]], ["Silver", palette[2]], ["Bronze", palette[0]]]);
    expect(stack().series.map((one) => [one.name, one.areaStyle.color])).toEqual(scrambled.series.map((one) => [one.name, one.areaStyle.color]));
    const bars = buildChartOption({ type: "bar", x: "day", splitBy: "tier", stacked: true, series: [{ column: "total", label: "Revenue" }], fields: tierFields, rows: [...tierRows].reverse(), palette }) as unknown as { series: { name: string; itemStyle?: { color: string } }[] };
    // Stacked bars stack in the same order and take the same colours.
    expect(bars.series.map((one) => [one.name, one.itemStyle?.color])).toEqual(scrambled.series.map((one) => [one.name, one.areaStyle.color]));
  });

  it("writes the tooltip from the top band down, with the total", () => {
    const html = stack().tooltip.formatter!([
      { seriesIndex: 0, seriesName: "Gold", marker: "", axisValueLabel: "2026-03", data: { total: 30 } },
      { seriesIndex: 1, seriesName: "Silver", marker: "", axisValueLabel: "2026-03", data: { total: 20 } },
      { seriesIndex: 2, seriesName: "<b>Bronze</b>", marker: "", axisValueLabel: "2026-03", data: { total: 10 } },
    ]);
    expect(html.indexOf("Bronze")).toBeLessThan(html.indexOf("Silver"));
    expect(html.indexOf("Silver")).toBeLessThan(html.indexOf("Gold"));
    expect(html.indexOf("Gold")).toBeLessThan(html.indexOf("Total"));
    expect(html).toContain("60");
    expect(html).not.toContain("<b>Bronze");
  });

  it("draws one unstacked area as a line with a faint fill, and several as plain lines", () => {
    const one = buildChartOption({ type: "area", x: "day", series: [{ column: "total", label: "Revenue" }], fields: tierFields, rows: tierRows.slice(0, 3) }) as unknown as { series: { areaStyle?: { opacity: number } }[] };
    expect(one.series[0]!.areaStyle!.opacity).toBeLessThan(0.3);
    const several = buildChartOption({ type: "area", x: "day", splitBy: "tier", series: [{ column: "total", label: "Revenue" }], fields: tierFields, rows: tierRows }) as unknown as { series: { areaStyle?: unknown }[] };
    expect(several.series.every((s) => s.areaStyle === undefined)).toBe(true);
  });

  it("holds a zero where a band has no row, so the bands after it do not slip", () => {
    const gappy = tierRows.filter((row) => !(row.tier === "Gold" && row.day.startsWith("2026-02")));
    const option = stack({ rows: gappy }) as unknown as { dataset: { source: { day: string; total: number }[] }[]; series: { name: string; datasetIndex: number }[] };
    const gold = option.dataset[option.series.find((one) => one.name === "Gold")!.datasetIndex]!.source;
    expect(gold.map((row) => [row.day.slice(0, 7), row.total])).toEqual([["2026-01", 30], ["2026-02", 0], ["2026-03", 32]]);
    expect(option.dataset.every((set) => set.source.length === 3)).toBe(true);
  });

  it("draws stacked bars with the area's order, legend and tooltip, but none of its fill or line", () => {
    const option = buildChartOption({ type: "bar", x: "day", splitBy: "tier", stacked: true, legend: "right", series: [{ column: "total", label: "Revenue" }], fields: tierFields, rows: tierRows }) as unknown as { series: { name: string; areaStyle?: unknown; symbol?: string }[]; tooltip: { formatter?: unknown }; legend: { data?: string[] } };
    expect(option.series.every((s) => s.areaStyle === undefined && s.symbol === undefined)).toBe(true);
    expect(option.series.map((s) => s.name)).toEqual(["Gold", "Silver", "Bronze"]);
    expect(option.legend.data).toEqual(["Bronze", "Silver", "Gold"]);
    expect(typeof option.tooltip.formatter).toBe("function");
  });
});

describe("the colours and order of a split chart's series", () => {
  const years = [new Field("month", new Utf8()), new Field("year", new Utf8()), new Field("days", new Float64())];
  const months = ["Jan", "Feb", "Mar"];
  const rowsOf = (order: string[]) => months.flatMap((month, i) => order.map((year) => ({ month, year, days: (year === "2025" ? 100 : 300) + i })));
  const draw = (rows: Record<string, string | number>[], extra: Record<string, unknown> = {}) =>
    buildChartOption({ type: "bar", x: "month", splitBy: "year", series: [{ column: "days", label: "Days" }], fields: years, rows, palette, ...extra }) as unknown as { series: { name: string; itemStyle: { color: string } }[] };

  it("colours a series by its place among the sorted values, whatever order the rows bring them", () => {
    for (const order of [["2025", "2026"], ["2026", "2025"]]) {
      const option = draw(rowsOf(order));
      // Unstacked: no part is larger-first, and the colour is the value's, not the arrival's.
      expect(option.series.map((one) => [one.name, one.itemStyle.color])).toEqual([["2025", palette[0]], ["2026", palette[1]]]);
    }
  });
  it("lists the series, and so the legend, in natural order: names sorted, numbers ascending", () => {
    expect(draw(rowsOf(["2026", "2025"])).series.map((one) => one.name)).toEqual(["2025", "2026"]);
    expect(draw(rowsOf(["10", "9", "100"])).series.map((one) => one.name)).toEqual(["9", "10", "100"]);
    expect(draw(rowsOf(["b", "a", "c"])).series.map((one) => one.name)).toEqual(["a", "b", "c"]);
  });
  it("gives two charts that split by one column the same colours, though their rows and totals differ", () => {
    const small = draw(rowsOf(["2026", "2025"]).map((row) => (row.year === "2026" ? { ...row, days: 1 } : row)));
    const large = draw(rowsOf(["2025", "2026"]));
    expect(small.series.map((one) => [one.name, one.itemStyle.color])).toEqual(large.series.map((one) => [one.name, one.itemStyle.color]));
    // A stack stacks by size, and colours the same.
    const stackedBars = draw(rowsOf(["2025", "2026"]), { stacked: true });
    expect(stackedBars.series.map((one) => [one.name, one.itemStyle.color]).sort()).toEqual(large.series.map((one) => [one.name, one.itemStyle.color]).sort());
  });
  it("leaves a `values` map's colours and order as the map says", () => {
    const values = { order: ["2026", "2025"], labels: {}, colors: { "2026": "#m1", "2025": "#m2" } };
    expect(draw(rowsOf(["2025", "2026"]), { values }).series.map((one) => [one.name, one.itemStyle.color])).toEqual([["2026", "#m1"], ["2025", "#m2"]]);
  });
});

describe("the rows of a heat map", () => {
  const fieldsOf = [new Field("month", new Utf8()), new Field("program", new Utf8()), new Field("days", new Float64())];
  const rowsFor = (programs: string[]) => ["2025-01", "2025-02"].flatMap((month) => programs.map((program) => ({ month, program, days: program.length * 10 })));
  const down = (programs: string[], extra: Record<string, unknown> = {}) =>
    (buildChartOption({ type: "heatmap", x: "month", splitBy: "program", series: [{ column: "days", label: "Days" }], fields: fieldsOf, rows: rowsFor(programs), ...extra }) as unknown as { yAxis: { data: string[] } }).yAxis.data;

  it("come in the column's natural order, the same whichever order the engine returned its groups in", () => {
    // The query orders only by x, so the order of the groups within an x is the engine's to choose: it must not change the chart.
    expect(down(["LEAP-1B", "CF34", "GE9X", "CFM56"])).toEqual(["CF34", "CFM56", "GE9X", "LEAP-1B"]);
    expect(down(["GE9X", "CFM56", "CF34", "LEAP-1B"])).toEqual(down(["LEAP-1B", "CF34", "GE9X", "CFM56"]));
  });
  it("come largest first by the measure when sort is value", () => {
    expect(down(["aaaa", "b", "cc"], { sort: "value" })).toEqual(["aaaa", "cc", "b"]);
  });
});

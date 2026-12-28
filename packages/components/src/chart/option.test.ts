import { colorDistance } from "@surfaces-ui/tokens";
import { type DataType, Field, Float64, TimestampMillisecond, Utf8 } from "apache-arrow";
import { describe, expect, it } from "vitest";
import { AggregateFunction, TimeGrain } from "@surfaces-ui/proto";
import { bandMeasures, buildChartQuery, measureOutputs } from "./Chart.js";
import { axisFormatter, axisNumber, buildChartOption, canDrawBand, categoryName, chosenPoints, outsideBand, niceBinWidth, rowsWithoutX, tooltipFormatter, cellInk, clearerEnd, flaggedMarks, evenFormatter, longPalette } from "./option.js";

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
    // A few bars carry their amounts above them.
    expect(option.series).toEqual([{ type: "bar", name: "Revenue", encode: { x: "region", y: "total" }, tooltip: { valueFormatter: expect.any(Function) }, label: { show: true, position: "top", formatter: expect.any(Function) }, labelLayout: { hideOverlap: true } }]);
    const written = (option.series as { label: { formatter: (p: { data: unknown }) => string } }[])[0]!.label.formatter;
    // The whole amount, not the axis's short one.
    expect(written({ data: { region: "EU", total: 1200 } })).toBe("1,200");
    expect(written({ data: { region: "EU", total: null } })).toBe("");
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
    expect(option.series[0]!.areaStyle).toBeTruthy();
    // NA has no row for the second day: it is given the point, as a break in the line (the amount is not known to be 0).
    expect((option.dataset as { source: unknown[] }[]).map((d) => d.source.length)).toEqual([2, 2]);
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
    expect([-0.005, 1, 1500, 2_500_000].map(axisNumber)).toEqual(["-0.005", "1", "1,500", "2.5M"]);
  });

  it("writes a rate as a percent and money as money, on the left axis only", () => {
    expect([0, 0.02, 0.055, 0.1].map(axisFormatter("percent"))).toEqual(["0%", "2%", "5.5%", "10%"]);
    expect([0, 1500, 2_500_000].map(axisFormatter("currency"))).toEqual(["$0", "$1.5K", "$2.5M"]);
    const option = buildChartOption({ type: "bar", x: "c", series: [{ column: "rate", label: "Rate" }], fields: [], rows: [{ c: "a", rate: 0.05 }], yFormat: "percent" }) as { yAxis: { axisLabel: { formatter(v: number): string } } };
    expect(option.yAxis.axisLabel.formatter(0.05)).toBe("5%");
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

  it("stretches the value axis to reach a line past the data, and leaves it alone otherwise", () => {
    const option = buildChartOption({ ...base, type: "bar", references: [{ value: 200 }] }) as unknown as Drawn;
    expect(option.series[0]!.markLine!.data[0]).toEqual({ yAxis: 200, name: "200" });
    expect(option.yAxis.max!({ max: 120 })).toBe(210);
    expect(option.yAxis.max!({ max: 400 })).toBeNull();
  });

  it("follows the bars when they run across, and draws none on a chart with no axes", () => {
    const sideways = buildChartOption({ ...base, type: "bar", horizontal: true, references: [{ value: 100, label: "Target" }] }) as unknown as Drawn;
    expect(sideways.series[0]!.markLine!.data).toEqual([{ xAxis: 100, name: "Target", label: { position: "start" } }]);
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

describe("what keeps a chart's words readable", () => {
  it("names a reference line at the end where the bars' amounts are further from it", () => {
    const rows = [{ v: 500 }, { v: 520 }, { v: 700 }, { v: 790 }, { v: 824 }];
    expect(clearerEnd(rows, ["v"], [{ value: 800 }])).toBe("start");
    expect(clearerEnd([...rows].reverse(), ["v"], [{ value: 800 }])).toBe("end");
    expect(clearerEnd(rows, ["v"], [{ value: "2026-03", axis: "x" }])).toBeUndefined();
  });
  it("writes a cell's number in whatever stands out most from the cell", () => {
    const ramp = ["#e8f1f5", "#7fb0c8", "#0b5c85"];
    // On the palest cell the darkest ink wins; on the darkest, white beats the ramp's pale end.
    expect(cellInk(ramp, 0, ["#111111", "#ffffff"])).toBe("#111111");
    expect(cellInk(ramp, 1, ["#111111", "#ffffff"])).toBe("#ffffff");
    expect(cellInk(["not a colour", "nor this"], 0.2)).toBe("nor this");
  });
});

describe("a few stacked bars", () => {
  it("write each segment's amount inside it", () => {
    const rows = [{ part: "All lines", late: 453, risk: 351 }];
    const option = buildChartOption({ type: "bar", x: "part", fields: [], rows, stacked: true, horizontal: true, series: [{ column: "late", label: "Late" }, { column: "risk", label: "At risk" }] }) as { series: { label: { position: string; formatter: (p: unknown) => string } }[] };
    expect(option.series[0]!.label.position).toBe("inside");
    expect(option.series[1]!.label.formatter({ data: rows[0] })).toBe("351");
  });
});

describe("numbers written on a chart", () => {
  it("gives a set of bar labels one precision", () => {
    const written = evenFormatter(undefined, [16.87, 17.8, 5.14, 0]);
    expect([16.87, 17.8, 5.14, 0].map(written)).toEqual(["16.9", "17.8", "5.1", "0.0"]);
    expect([1205, 829].map(evenFormatter(undefined, [1205, 829]))).toEqual(["1,205", "829"]);
  });
  it("writes an axis number in full under ten thousand and short above it", () => {
    expect([1200, 9999, 12000].map(axisNumber)).toEqual(["1,200", "9,999", "12K"]);
  });
});

describe("lines and long palettes", () => {
  it("gives a split line every point the others have: 0 for a sum, a break for anything else", () => {
    const rows = [
      { day: "2028-04-01", kind: "Purchase", n: 5 },
      { day: "2028-04-02", kind: "Purchase", n: 6 },
      { day: "2028-04-03", kind: "Purchase", n: 7 },
      { day: "2028-04-01", kind: "Salary", n: 2 },
      { day: "2028-04-03", kind: "Salary", n: 3 },
    ];
    const draw = (additive: boolean) => buildChartOption({ type: "line", x: "day", splitBy: "kind", fields: [], rows, series: [{ column: "n", label: "Events", additive }] }) as unknown as { dataset: { source: Record<string, unknown>[] }[] };
    expect(draw(true).dataset[1]!.source.map((row) => row.n)).toEqual([2, 0, 3]);
    expect(draw(false).dataset[1]!.source.map((row) => row.n)).toEqual([2, null, 3]);
    expect(draw(true).dataset[0]!.source).toHaveLength(3);
  });
  it("gives a stack with more series than the theme has colours a colour each, and a named line room for its name", () => {
    // Six causes on four colours drew two in the same red (round 46).
    const long = longPalette(["#c0392b", "#2e5d3a", "#3b6fb5", "#7a3f8a"], "#eef5ee", "#12261c", 6);
    expect(long.length).toBe(8);
    expect(new Set(long).size).toBe(8);
    expect(longPalette(["#c0392b"], "#ffffff", "#000000", 3).length).toBe(3);
    // An accent and three greys: half of the near-black toward white is the middle grey again, and must not be used.
    const ink = longPalette(["#D4001A", "#282828", "#8C8C8C", "#575757"], "#FFFFFF", "#111111", 6);
    expect(ink.length).toBeGreaterThanOrEqual(6);
    expect(new Set(ink.map((color) => color.toLowerCase())).size).toBe(ink.length);
    expect(ink.slice(4).every((tint) => ink.slice(0, 4).every((listed) => colorDistance(listed, tint) >= 7))).toBe(true);
    expect(longPalette(["#c0392b", "#2e5d3a"], "#ffffff", "#000000", 2)).toEqual(["#c0392b", "#2e5d3a"]);
    const rows = ["Customs", "Capacity", "Quality"].flatMap((cause) => [{ program: "A", cause, days: 4 }, { program: "B", cause, days: 2 }]);
    const stack = buildChartOption({ type: "bar", x: "program", splitBy: "cause", stacked: true, series: [{ column: "days", label: "Days" }], fields: [], rows, seriesColors: ["#c0392b", "#2e5d3a"], groundColor: "#ffffff", referenceColor: "#000000" }) as { color?: string[] };
    expect(stack.color?.length).toBe(4);
    // "investigated: not" was a line's name cut at the chart's edge.
    const days = ["2027-05-01", "2027-06-01"];
    const lines = ["investigated: not fraud", "confirmed as fraud"].flatMap((outcome) => days.map((day, i) => ({ day, outcome, n: (i + 1) * outcome.length })));
    const line = buildChartOption({ type: "line", x: "day", splitBy: "outcome", series: [{ column: "n", label: "Cases" }], fields: [], rows: lines }) as { grid: { right: number } };
    expect(line.grid.right).toBeGreaterThanOrEqual(16 + 7 * "investigated: not fraud".length);
  });

});

describe("a reference line that marks what passes it", () => {
  const rows = [
    { month: "Jan", days: 726 },
    { month: "Feb", days: 1091 },
    { month: "Mar", days: 1205 },
  ];
  it("names every bar past the line, for the note under the chart", () => {
    expect(flaggedMarks(rows, "month", undefined, [{ column: "days" }], undefined, { value: 800, flag: "above" })).toEqual([
      { name: "Feb", amount: 1091 },
      { name: "Mar", amount: 1205 },
    ]);
    expect(flaggedMarks(rows, "month", undefined, [{ column: "days" }], undefined, { value: 800, flag: "below" })).toEqual([{ name: "Jan", amount: 726 }]);
    // Months from two years are named with their year.
    const two = [{ month: "2025-07-01", days: 916 }, { month: "2026-02-01", days: 1091 }, { month: "2026-03-01", days: 700 }];
    expect(flaggedMarks(two, "month", undefined, [{ column: "days" }], undefined, { value: 900, flag: "above" }).map((m) => m.name)).toEqual(["Jul 2025", "Feb 2026"]);
    expect(flaggedMarks(rows, "month", undefined, [{ column: "days" }], undefined, { value: 800 })).toEqual([]);
  });
  it("draws those bars in the danger colour and leaves the rest their own", () => {
    const option = buildChartOption({ type: "bar", x: "month", fields: [], rows, series: [{ column: "days", label: "Days" }], references: [{ value: 800, flag: "above" }], flagColor: "#b00020", seriesColors: ["#0b5c85"] }) as { series: { itemStyle: { color: (p: unknown) => string } }[] };
    const color = option.series[0]!.itemStyle.color;
    expect(color({ data: rows[2] })).toBe("#b00020");
    expect(color({ data: rows[0] })).toBe("#0b5c85");
  });
  it("colours only the last series past the line when there are several, and writes every amount past it in the danger colour", () => {
    const two = rows.map((row) => ({ ...row, before: row.days - 300 }));
    const option = buildChartOption({ type: "bar", x: "month", fields: [], rows: two, series: [{ column: "before", label: "2025" }, { column: "days", label: "2026" }], references: [{ value: 800, flag: "above" }], flagColor: "#b00020", seriesColors: ["#555555", "#0b5c85"] }) as { series: { type: string; itemStyle?: { color?: unknown }; label: { formatter: (p: unknown) => string } }[] };
    const bars = option.series.filter((one) => one.type === "bar");
    expect(typeof bars[0]!.itemStyle?.color).not.toBe("function");
    expect(((option as unknown as { legend: { data: { name: string }[] } }).legend.data).map((d) => d.name).slice(0, 2)).toEqual(["2025", "2026"]);
    expect((bars[1]!.itemStyle!.color as (p: unknown) => string)({ data: two[2] })).toBe("#b00020");
    expect((bars[1]!.itemStyle!.color as (p: unknown) => string)({ data: two[0] })).toBe("#0b5c85");
    expect(bars[1]!.label.formatter({ data: two[2] })).toBe("{past|1,205}");
    expect(bars[1]!.label.formatter({ data: two[0] })).toBe("726");
  });
});

describe("the amounts on bars", () => {
  const rows = [{ month: "Jan", days: 726 }, { month: "Feb", days: 1091 }];
  type Labelled = { series: { label?: { show?: boolean } }[] };
  it("are left off when told", () => {
    const on = buildChartOption({ type: "bar", x: "month", fields: [], rows, series: [{ column: "days", label: "Days" }] }) as Labelled;
    const off = buildChartOption({ type: "bar", x: "month", fields: [], rows, series: [{ column: "days", label: "Days" }], valueLabels: false }) as Labelled;
    expect(on.series[0]!.label?.show).toBe(true);
    expect(off.series[0]!.label).toBeUndefined();
  });
  it("carry a second figure beside the amount, from a column no series draws", () => {
    const sold = [{ region: "South", revenue: 599000, margin: 0.497 }, { region: "East", revenue: 301000, margin: null }];
    const option = buildChartOption({ type: "bar", x: "region", fields: [], rows: sold, series: [{ column: "revenue", label: "Revenue" }], yFormat: "currency", besideLabel: { column: "margin", format: "percent" } }) as unknown as { series: { label: { formatter(p: { data: unknown }): string } }[] };
    expect(option.series).toHaveLength(1);
    expect(option.series[0]!.label.formatter({ data: sold[0] })).toBe("$599K \u00B7 49.7%");
    // A bar with no second figure carries its amount alone.
    expect(option.series[0]!.label.formatter({ data: sold[1] })).toBe("$301,000");
  });
  it("of a flagged chart name the flag colour in the legend, and a series is never drawn in a colour near it", () => {
    const option = buildChartOption({ type: "bar", x: "month", fields: [], rows, series: [{ column: "days", label: "Days" }], references: [{ value: 800, label: "Target", flag: "above" }], flagColor: "#b00020", seriesColors: ["#b3001b", "#0b5c85"], flagName: () => "Over target" }) as unknown as { legend: { data: { name: string }[] }; series: { itemStyle: { color: (p: unknown) => string } }[] };
    expect(option.legend.data.map((d) => d.name)).toEqual(["Days", "Over target"]);
    expect(option.series[0]!.itemStyle.color({ data: rows[0] })).toBe("#0b5c85");
  });
});

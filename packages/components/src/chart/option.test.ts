import { Field, Float64, TimestampMillisecond, Utf8 } from "apache-arrow";
import { describe, expect, it } from "vitest";
import { AggregateFunction, TimeGrain } from "@surfaces-ui/proto";
import { buildChartQuery, measureOutputs } from "./Chart.js";
import { axisFormatter, axisNumber, buildChartOption, chosenPoints, niceBinWidth, rowsWithoutX, tooltipFormatter } from "./option.js";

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
    expect(option.series).toEqual([{ type: "bar", name: "Revenue", encode: { x: "region", y: "total" }, tooltip: { valueFormatter: expect.any(Function) } }]);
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
    expect(sideways.series[0]!.markLine!.data).toEqual([{ xAxis: 100, name: "Target" }]);
    const pie = buildChartOption({ ...base, type: "pie", references: [{ value: 100 }] }) as unknown as Drawn;
    expect(pie.series[0]!.markLine).toBeUndefined();
  });
});

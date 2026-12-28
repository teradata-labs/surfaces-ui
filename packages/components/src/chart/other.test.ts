import { Field, Float64, TimestampMillisecond, Utf8 } from "apache-arrow";
import { describe, expect, it } from "vitest";
import { SortDirection } from "@surfaces-ui/proto";
import { chartAdvice } from "./advice.js";
import { buildChartQuery, chartSort, drawnShape } from "./Chart.js";
import { BASIC_CHART_TYPES, OTHER_CHART_TYPES, buildChartOption, isWholeChart, shortDates } from "./option.js";

const fields = [new Field("stage", new Utf8()), new Field("region", new Utf8()), new Field("day", new TimestampMillisecond()), new Field("n", new Float64())];
const series = [{ column: "n", label: "People" }];
type One = { series: Record<string, unknown>[] } & Record<string, unknown>;

describe("the other chart types", () => {
  it("come after the basic ones, and draw without the axes of a basic chart (a heatmap keeps two category axes)", () => {
    expect([...BASIC_CHART_TYPES]).toEqual(["bar", "line", "area", "scatter", "pie"]);
    expect([...OTHER_CHART_TYPES]).toEqual(["heatmap", "funnel", "treemap", "sankey"]);
    expect([...BASIC_CHART_TYPES, ...OTHER_CHART_TYPES].filter(isWholeChart)).toEqual(["pie", "heatmap", "funnel", "treemap", "sankey"]);
  });

  it("draws a heatmap of x across and splitBy down, the measure as colour on the theme's ramp", () => {
    const rows = [
      { stage: "Visit", region: "EU", n: 10 },
      { stage: "Buy", region: "EU", n: 2 },
      { stage: "Visit", region: "NA", n: 30 },
    ];
    type Heat = One & { xAxis: { data: string[] }; yAxis: { data: string[] }; visualMap: Record<string, unknown> };
    const option = buildChartOption({ type: "heatmap", x: "stage", splitBy: "region", series, fields, rows, ramp: ["#eee", "#333"] }) as Heat;
    // Each axis keeps the order the rows give it (weekdays, hours), unless asked to sort by size.
    expect(option.xAxis.data).toEqual(["Visit", "Buy"]);
    expect(option.yAxis.data).toEqual(["EU", "NA"]);
    // Each cell carries its number's ink: the ramp's strong end on a faint cell, its faint end on a strong one.
    expect(option.series[0]).toMatchObject({ type: "heatmap", name: "People", data: [{ value: [0, 0, 10], label: { color: "#333" } }, { value: [1, 0, 2], label: { color: "#333" } }, { value: [0, 1, 30], label: { color: "#eee" } }] });
    // The legend's two ends are written as figures.
    expect(option.visualMap.text).toEqual(["30", "0"]);
    expect((buildChartOption({ type: "heatmap", x: "stage", splitBy: "region", series, fields, rows, sort: "value" }) as Heat).yAxis.data).toEqual(["NA", "EU"]);
    expect(option.visualMap).toMatchObject({ min: 0, max: 30, inRange: { color: ["#eee", "#333"] } });
    // The one cell with no row (Buy in NA) carries a dash, on a series the colour scale does not read.
    expect(option.series[1]).toMatchObject({ type: "scatter", data: [[1, 1]], label: { formatter: "–" } });
    expect(option.visualMap.seriesIndex).toBe(0);
  });

  it("puts dates on a heatmap in their own order, as dates", () => {
    const rows = [
      { day: Date.UTC(2026, 0, 2), region: "EU", n: 1 },
      { day: Date.UTC(2026, 0, 1), region: "EU", n: 5 },
    ];
    const option = buildChartOption({ type: "heatmap", x: "day", splitBy: "region", series, fields, rows }) as One & { xAxis: { data: string[] } };
    expect(option.xAxis.data).toEqual(["2026-01-01", "2026-01-02"]);
  });

  it("draws a funnel largest first, or in the rows' order with sort x", () => {
    const rows = [
      { stage: "Buy", n: 2 },
      { stage: "Visit", n: 30 },
    ];
    const funnel = buildChartOption({ type: "funnel", x: "stage", series, fields, rows }) as unknown as { series: { type: string; data: unknown[] }[]; xAxis: { max: number } };
    // Bars centred on one another, each as long as its amount: the pad holds a stage at the centre and has no ink.
    expect(funnel.series.map((one) => one.type)).toEqual(["bar", "bar", "bar"]);
    expect(funnel.series[2]!.data).toEqual([0, 14]);
    expect(funnel.series[0]!.data).toEqual([0, 14]);
    expect(funnel.series[1]!.data).toEqual([{ name: "Visit", value: 30 }, { name: "Buy", value: 2 }]);
    expect(funnel.xAxis.max).toBe(30);
    expect((buildChartOption({ type: "funnel", x: "stage", series, fields, rows, sort: "x" }) as unknown as { series: { data: unknown[] }[] }).series[1]!.data).toEqual([{ name: "Buy", value: 2 }, { name: "Visit", value: 30 }]);
    // Each stage is named beside itself with its amount and its share of the largest, in the text colour.
    const label = (buildChartOption({ type: "funnel", x: "stage", series, fields, rows, referenceColor: "#111" }) as unknown as { series: { label: { position: string; color: string; formatter: (p: { dataIndex: number }) => string } }[] }).series[2]!.label;
    expect(label).toMatchObject({ position: "right", color: "#111" });
    expect(label.formatter({ dataIndex: 0 })).toBe("Visit: 30");
    expect(label.formatter({ dataIndex: 1 })).toBe("Buy: 2 (7%)");
  });

  it("draws a treemap of parts, grouped by splitBy when given", () => {
    const rows = [
      { stage: "A", region: "EU", n: 1 },
      { stage: "B", region: "NA", n: 5 },
      { stage: "C", region: "EU", n: 3 },
    ];
    const flat = buildChartOption({ type: "treemap", x: "stage", series, fields, rows }) as One;
    expect(flat.series[0]).toMatchObject({ type: "treemap", data: [{ name: "A", value: 1 }, { name: "B", value: 5 }, { name: "C", value: 3 }] });
    const grouped = buildChartOption({ type: "treemap", x: "stage", splitBy: "region", series, fields, rows }) as One;
    expect(grouped.series[0]!.data).toEqual([
      { name: "NA", children: [{ name: "B", value: 5 }] },
      { name: "EU", children: [{ name: "A", value: 1 }, { name: "C", value: 3 }] },
    ]);
  });

  it("draws a sankey of flows from x to splitBy, leaving out flows to themselves or of nothing, and nothing without a split", () => {
    const rows = [
      { stage: "Visit", region: "Buy", n: 10 },
      { stage: "Visit", region: "Leave", n: 20 },
      { stage: "Buy", region: "Buy", n: 4 },
      { stage: "Buy", region: "Return", n: 0 },
    ];
    const option = buildChartOption({ type: "sankey", x: "stage", splitBy: "region", series, fields, rows }) as One;
    expect(option.series[0]).toMatchObject({
      type: "sankey",
      data: [{ name: "Visit" }, { name: "Leave" }, { name: "Buy" }],
      links: [
        { source: "Visit", target: "Buy", value: 10 },
        { source: "Visit", target: "Leave", value: 20 },
      ],
    });
    // Each node is named with its amount, the nodes are one quiet colour and the flows the theme's first.
    const drawn = (buildChartOption({ type: "sankey", x: "stage", splitBy: "region", series, fields, rows, seriesColors: ["#aa0000", "#0000aa"], referenceColor: "#111111" }) as unknown as { series: { label: { formatter: (p: { name: string }) => string; color: string }; lineStyle: { color: string }; data: { itemStyle: { color: string } }[] }[] }).series[0]!;
    expect(drawn.label.formatter({ name: "Visit" })).toBe("Visit  30");
    expect(drawn.label.formatter({ name: "Buy" })).toBe("Buy  10");
    expect(drawn.lineStyle.color).toBe("#aa0000");
    expect(new Set(drawn.data.map((node) => node.itemStyle.color))).toEqual(new Set(["#111111"]));
    expect(buildChartOption({ type: "sankey", x: "stage", series, fields, rows })).toEqual({ series: [] });
  });

  it("asks the engine for the largest parts, stages and flows first, and a heatmap along x", () => {
    const query = (type: "funnel" | "heatmap" | "treemap" | "sankey") => buildChartQuery({ sql: "SELECT * FROM t", type, x: "stage", y: [{ column: "n", aggregate: "sum" }], splitBy: "region", limit: 500 });
    for (const type of ["funnel", "treemap", "sankey"] as const) expect(query(type).sorts).toEqual([{ column: "sum_n_0", direction: SortDirection.DESC }, { column: "region", direction: SortDirection.ASC }]);
    expect(query("heatmap").sorts).toEqual([{ column: "stage", direction: SortDirection.ASC }, { column: "region", direction: SortDirection.ASC }]);
    expect(query("sankey").groupBy).toEqual(["stage", "region"]);
  });

  it("advises when another type is the wrong choice", () => {
    const rules = (shape: Parameters<typeof chartAdvice>[0]) => chartAdvice(shape).map((a) => a.rule);
    expect(rules({ type: "sankey", categories: 3, split: false })).toEqual(["sankey-needs-split"]);
    expect(rules({ type: "funnel", categories: 12, orderedX: true })).toEqual(["funnel-in-time", "funnel-stages"]);
    expect(rules({ type: "heatmap", categories: 7, split: false })).toEqual(["heatmap-one-row"]);
    expect(rules({ type: "treemap", categories: 30, legend: "top" })).toEqual([]);
    const shape = drawnShape({ type: "sankey", x: "stage", y: [{ column: "n", aggregate: "sum" }], fields, rows: [{ stage: "A", n: 1 }], seriesCount: 0, binned: false });
    expect(shape).toMatchObject({ series: 1, split: false });
  });

  it("names a heat map's months and years no longer than they need", () => {
    expect(shortDates(["2025-01-01", "2025-02-01"])).toEqual(["2025-01", "2025-02"]);
    expect(shortDates(["2025-11-01", "2025-12-01", "2026-01-01"])).toEqual(["Nov\n2025", "Dec", "Jan\n2026"]);
    expect(shortDates(["2025-01-01", "2026-01-01"])).toEqual(["2025", "2026"]);
    expect(shortDates(["2025-01-01", "2025-01-15"])).toEqual(["2025-01-01", "2025-01-15"]);
    expect(shortDates(["Visit", "Buy"])).toEqual(["Visit", "Buy"]);
  });

  it("puts categories in the order of another column when given orderBy", () => {
    const query = buildChartQuery({ sql: "SELECT * FROM t", type: "funnel", x: "stage", y: [{ column: "n", aggregate: "sum" }], limit: 100, orderBy: "stage_order" });
    expect(query.aggregates?.[0]).toMatchObject({ column: "stage_order", alias: "sf_order" });
    expect(query.sorts).toEqual([{ column: "sf_order", direction: SortDirection.ASC }]);
    expect(chartSort({ type: "bar", y: [{ column: "n", aggregate: "sum" }], orderBy: "stage_order" })).toBe("x");
  });
});

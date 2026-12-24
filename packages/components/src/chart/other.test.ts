import { Field, Float64, TimestampMillisecond, Utf8 } from "apache-arrow";
import { describe, expect, it } from "vitest";
import { SortDirection } from "@surfaces-ui/proto";
import { chartAdvice } from "./advice.js";
import { buildChartQuery, drawnShape } from "./Chart.js";
import { BASIC_CHART_TYPES, OTHER_CHART_TYPES, buildChartOption, isWholeChart } from "./option.js";

const fields = [new Field("stage", new Utf8()), new Field("region", new Utf8()), new Field("day", new TimestampMillisecond()), new Field("n", new Float64())];
const series = [{ column: "n", label: "People" }];
type One = { series: Record<string, unknown>[] } & Record<string, unknown>;

describe("a funnel's stages sit on one axis", () => {
  it("is padded by half of what each stage lacks of the largest, in silent bars the reading and legend never see", () => {
    const rows = [{ stage: "Visit", n: 30 }, { stage: "Buy", n: 10 }];
    const option = buildChartOption({ type: "funnel", x: "stage", series, fields, rows }) as unknown as One;
    expect(option.series[0]).toMatchObject({ sfMark: "pad", silent: true, data: [0, 10] });
    expect(option.series[1]).toMatchObject({ name: "People", stack: option.series[0]!.stack });
  });
});

describe("a stack with more than five parts", () => {
  const rows = ["a", "b", "c", "d", "e", "f", "g"].flatMap((part, place) => ["Jan", "Feb"].map((month) => ({ stage: month, region: part, n: 100 - place * 10 })));
  it("keeps the five largest and adds the rest up as Other, per x", () => {
    const option = buildChartOption({ type: "bar", x: "stage", splitBy: "region", stacked: true, series, fields, rows }) as unknown as One & { dataset: { source: Record<string, unknown>[] }[] };
    const names = option.series.map((one) => one.name);
    expect(names).toHaveLength(6);
    expect(names).toContain("Other");
    const other = option.dataset[names.indexOf("Other")]!.source;
    expect(other.map((row) => row.n)).toEqual([90, 90]);
  });
  it("leaves a stack of five or six alone", () => {
    const six = rows.filter((row) => row.region !== "g");
    const option = buildChartOption({ type: "bar", x: "stage", splitBy: "region", stacked: true, series, fields, rows: six }) as unknown as One;
    expect(option.series).toHaveLength(6);
    expect(option.series.map((one) => one.name)).not.toContain("Other");
  });
});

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
    expect(option.series[0]).toMatchObject({ type: "heatmap", name: "People", data: [[0, 0, 10], [1, 0, 2], [0, 1, 30]] });
    // The one place no row fills is a series of its own, so it is not mistaken for the faintest colour of the ramp.
    expect(option.series[1]).toMatchObject({ type: "heatmap", silent: true, data: [[1, 1, expect.any(Number)]] });
    expect((buildChartOption({ type: "heatmap", x: "stage", splitBy: "region", series, fields, rows, sort: "value" }) as Heat).yAxis.data).toEqual(["NA", "EU"]);
    expect(option.visualMap).toMatchObject({ min: 0, max: 30, inRange: { color: ["#eee", "#333"] } });
  });

  it("puts dates on a heatmap in their own order, as dates", () => {
    const rows = [
      { day: Date.UTC(2026, 0, 2), region: "EU", n: 1 },
      { day: Date.UTC(2026, 0, 1), region: "EU", n: 5 },
    ];
    const option = buildChartOption({ type: "heatmap", x: "day", splitBy: "region", series, fields, rows }) as One & { xAxis: { data: string[] } };
    expect(option.xAxis.data).toEqual(["2026-01-01", "2026-01-02"]);
  });

  it("draws a funnel as bars from zero, one row per stage in the order the rows come, never sorted by size", () => {
    const rows = [
      { stage: "Buy", n: 2 },
      { stage: "Visit", n: 30 },
    ];
    const funnel = buildChartOption({ type: "funnel", x: "stage", series, fields, rows }) as One & { yAxis: { data: string[]; inverse: boolean }; xAxis: { min: number } };
    expect(funnel.series[1]).toMatchObject({ type: "bar", name: "People", data: [{ name: "Buy", value: 2 }, { name: "Visit", value: 30 }] });
    expect(funnel.series[1]).not.toHaveProperty("sort");
    expect(funnel.yAxis).toMatchObject({ data: ["Buy", "Visit"], inverse: true });
    expect(funnel.xAxis.min).toBe(0);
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
    expect(buildChartOption({ type: "sankey", x: "stage", series, fields, rows })).toEqual({ series: [] });
  });

  it("asks the engine for the largest parts, stages and flows first, and a heatmap along x", () => {
    const query = (type: "funnel" | "heatmap" | "treemap" | "sankey") => buildChartQuery({ sql: "SELECT * FROM t", type, x: "stage", y: [{ column: "n", aggregate: "sum" }], splitBy: "region", limit: 500 });
    for (const type of ["funnel", "treemap", "sankey"] as const) expect(query(type).sorts).toEqual([{ column: "sum_n_0", direction: SortDirection.DESC }]);
    expect(query("heatmap").sorts).toEqual([{ column: "stage", direction: SortDirection.ASC }]);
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
});

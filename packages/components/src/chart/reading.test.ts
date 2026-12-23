import { Field, Float64, TimestampMillisecond, Utf8 } from "apache-arrow";
import { afterEach, describe, expect, it } from "vitest";
import { resetLabels, setLabels, setLocale } from "../locale/locale.js";
import { type ChartOptionInput, buildChartOption } from "./option.js";
import { TABLE_COLUMNS, TABLE_ROWS, type ReadingInput, chartName, readChart } from "./reading.js";

afterEach(() => {
  resetLabels();
  setLocale("en-US");
});

const fields = [new Field("region", new Utf8()), new Field("plan", new Utf8()), new Field("month", new TimestampMillisecond()), new Field("total", new Float64()), new Field("orders", new Float64())];
const money = { type: "bar" as const, x: "region", series: [{ column: "total", label: "Revenue" }], yFormat: "currency" as const, fields };
const regions = [
  { region: "North", total: 1200.5 },
  { region: "South", total: 300 },
  { region: "East", total: 900.25 },
];
/** What a chart reads out: its option, built from the same rows and spec as it is drawn from. */
const read = (input: Omit<ChartOptionInput, "fields"> & { fields?: ChartOptionInput["fields"] }, extra: Partial<ReadingInput> = {}) => {
  const full = { fields, ...input } as ChartOptionInput;
  return readChart({ option: buildChartOption(full), type: full.type, stacked: full.stacked, x: full.x, splitBy: full.splitBy, measures: full.series.map((s) => s.label), title: "A chart", ...extra })!;
};

describe("the summary sentence", () => {
  it("names the kind, the measure, the x, how many categories, and the highest and lowest, in formatted values", () => {
    const { summary } = read({ ...money, rows: regions, sort: "value" });
    expect(summary).toBe("Bar chart of Revenue by region. 3 categories. Highest: North, $1,200.50. Lowest: South, $300.00.");
  });

  it("says one category in the singular, and writes a time axis in its grain, with the direction of the first measure", () => {
    const rows = [
      { month: "2026-01-01T00:00:00.000Z", total: 0.05 },
      { month: "2026-02-01T00:00:00.000Z", total: 0.08 },
      { month: "2026-03-01T00:00:00.000Z", total: 0.06 },
    ];
    const line = read({ type: "line", x: "month", xGrain: "month", series: [{ column: "total", label: "Conversion" }], yFormat: "percent", rows }, { xGrain: "month" });
    expect(line.summary).toBe("Line chart of Conversion by month. 3 points, from Jan 2026 to Mar 2026. Conversion rose from 5% to 6%. Highest: Feb 2026, 8%. Lowest: Jan 2026, 5%.");
    expect(read({ ...money, rows: regions.slice(0, 1) }).summary).toContain("1 category.");
  });

  it("says fell and level, and writes quarters by their first month and years as years", () => {
    const rows = (a: number, b: number) => [
      { month: "2025-01-01T00:00:00.000Z", total: a },
      { month: "2026-01-01T00:00:00.000Z", total: b },
    ];
    const spec = { type: "line" as const, x: "month", series: [{ column: "total", label: "Orders" }] };
    expect(read({ ...spec, rows: rows(9, 4) }, { xGrain: "year" }).summary).toContain("Orders fell from 9 to 4.");
    expect(read({ ...spec, rows: rows(4, 4) }, { xGrain: "year" }).summary).toContain("Orders stayed at 4.");
    expect(read({ ...spec, rows: rows(9, 4) }, { xGrain: "quarter" }).summary).toContain("from Jan 2025 to Jan 2026");
    expect(read({ ...spec, rows: rows(9, 4) }, { xGrain: "year" }).summary).toContain("from 2025 to 2026");
  });

  it("reads a stacked chart by what each category adds up to, and lists the series by their words", () => {
    const rows = [
      { month: "2026-01-01T00:00:00.000Z", plan: "BASIC", orders: 10 },
      { month: "2026-01-01T00:00:00.000Z", plan: "TEAM", orders: 5 },
      { month: "2026-02-01T00:00:00.000Z", plan: "BASIC", orders: 2 },
      { month: "2026-02-01T00:00:00.000Z", plan: "TEAM", orders: 1 },
    ];
    const values = { order: ["BASIC", "TEAM"], labels: { BASIC: "Basic", TEAM: "Team" }, colors: {} };
    const reading = read({ type: "bar", x: "month", xGrain: "month", splitBy: "plan", stacked: true, values, series: [{ column: "orders", label: "Orders" }], rows }, { xGrain: "month", splitBy: "plan" });
    expect(reading.summary).toBe("Stacked bar chart of Orders by month, split by plan. 2 points, from Jan 2026 to Feb 2026. 2 series: Basic, Team. Highest total: Jan 2026, 15. Lowest total: Feb 2026, 3.");
    expect(reading.summary).not.toMatch(/BASIC|TEAM/);
    expect(reading.table.columns.map((c) => c.name)).toEqual(["Basic", "Team"]);
    expect(reading.table.rows.map((r) => [r.header, ...r.cells])).toEqual([
      ["Jan 2026", "10", "5"],
      ["Feb 2026", "2", "1"],
    ]);
  });

  it("uses the words of the display, never the codes, and the words given in the labels", () => {
    setLabels({ "chart.reading.lead": "{kind}, {phrase}.", "chart.reading.phrase": "{measures} / {x}{split}", "chart.reading.kind": "Graphique en {type}" });
    expect(read({ ...money, rows: regions }).summary.startsWith("Graphique en Bar, Revenue / region.")).toBe(true);
  });
});

describe("the accessible name", () => {
  it("says a title once when it is only the lead's own words, and keeps a title that says more", () => {
    const reading = read({ ...money, rows: regions, sort: "value" });
    expect(chartName("Revenue by region.", reading)).toBe("Revenue by region: bar chart, 3 categories. Highest: North, $1,200.50. Lowest: South, $300.00.");
    expect(chartName("Where the money comes from", reading)).toBe(`Where the money comes from. ${reading.summary}`);
    expect(chartName(undefined, reading)).toBe(reading.summary);
  });
  it("reads a name as words in the table's corner and the lead", () => {
    const reading = read({ ...money, x: "order_region", rows: [{ order_region: "North", total: 1 }, { order_region: "South", total: 2 }], fields: [new Field("order_region", new Utf8()), new Field("total", new Float64())] });
    expect(reading.table.corner).toBe("Order region");
    expect(reading.summary.startsWith("Bar chart of Revenue by order region.")).toBe(true);
  });
});

describe("the table", () => {
  it("has a caption, column headings, a heading for each row and formatted cells, in the order the chart draws", () => {
    const { table } = read({ ...money, rows: regions, sort: "value" });
    expect(table.caption).toBe("Data for A chart.");
    expect(table.corner).toBe("Region");
    expect(table.columns).toEqual([{ name: "Revenue" }]);
    expect(table.rows.map((r) => [r.header, ...r.cells])).toEqual([
      ["North", "$1,200.50"],
      ["East", "$900.25"],
      ["South", "$300.00"],
    ]);
    expect(table.moreRows).toBe(0);
    expect(table.moreText).toBe("");
  });

  it("has a column for each measure of a compound chart, each in its own format, and a dash where a value is missing", () => {
    const rows = [
      { region: "North", total: 5, orders: 0.25 },
      { region: "South", total: null, orders: 0.5 },
    ];
    const { table } = read({ type: "bar", x: "region", series: [{ column: "total", label: "Revenue" }, { column: "orders", label: "Rate", type: "line", axis: "right" }], rows });
    expect(table.columns.map((c) => c.name)).toEqual(["Revenue", "Rate"]);
    expect(table.rows.map((r) => r.cells)).toEqual([
      ["5", "0.25"],
      ["–", "0.5"],
    ]);
  });

  it("reads bars on their side by their categories", () => {
    const { table, summary } = read({ ...money, horizontal: true, rows: regions, sort: "value" });
    expect(table.rows.map((r) => r.header)).toEqual(["North", "East", "South"]);
    expect(summary).toContain("Highest: North");
  });

  it("is bounded in rows and series, and says so in its caption and a last row", () => {
    const many = Array.from({ length: 80 }, (_, i) => ({ month: new Date(Date.UTC(2020, i, 1)).toISOString(), total: i }));
    const { table } = read({ type: "line", x: "month", series: [{ column: "total", label: "Orders" }], rows: many }, { xGrain: "month" });
    expect(table.rows).toHaveLength(TABLE_ROWS);
    expect(table.moreRows).toBe(30);
    expect(table.caption).toContain("Showing the first 50 of 80 rows.");
    expect(table.moreText).toBe("30 more rows are not listed here. Use the page's table or export for the full data.");
    const wide = Array.from({ length: 15 }, (_, i) => ({ region: "North", plan: `P${String(i).padStart(2, "0")}`, total: i }));
    const split = read({ type: "bar", x: "region", splitBy: "plan", series: [{ column: "total", label: "Revenue" }], rows: wide }, { splitBy: "plan" });
    expect(split.table.columns).toHaveLength(TABLE_COLUMNS);
    expect(split.table.moreColumns).toBe(3);
    expect(split.table.caption).toContain("Showing the first 12 of 15 series.");
    expect(split.summary).toContain("15 series: P00, P01, P02, P03, P04, P05, and 9 more.");
  });

  it("says when the chart drew only a sample or the first points", () => {
    expect(read({ ...money, rows: regions }, { cut: "sample", limit: 5000 }).table.caption).toContain("Showing a random sample of 5,000 rows.");
    expect(read({ ...money, rows: regions }, { cut: "first", limit: 5000, sorted: "value" }).table.caption).toContain("Showing the largest 5,000 points.");
  });

  it("hands each row of a chart that can be clicked the point a click on its bar reports: the category's own value, not its words", () => {
    const values = { order: ["N"], labels: { N: "North" }, colors: {} };
    const { table } = read({ type: "bar", x: "region", values, series: [{ column: "total", label: "Revenue" }], rows: [{ region: "N", total: 3 }, { region: "S", total: 1 }] });
    expect(table.rows[0]).toMatchObject({ header: "North", pick: { x: "N", series: "Revenue", value: 3 } });
    expect(table.rows[1]).toMatchObject({ header: "S", pick: { x: "S", value: 1 } });
  });

  it("is nothing for a chart with nothing drawn", () => {
    expect(readChart({ option: buildChartOption({ ...money, rows: [], fields }), type: "bar", x: "region", measures: ["Revenue"], title: "A chart" })).toBeUndefined();
  });
});

describe("the other kinds", () => {
  it("reads a scatter by its x values, and a pie, funnel and treemap by their parts, largest first where the chart sorts them", () => {
    const scatter = read({ type: "scatter", x: "orders", series: [{ column: "total", label: "Revenue" }], rows: [{ orders: 1, total: 5 }, { orders: 3, total: 9 }] });
    expect(scatter.table.rows.map((r) => [r.header, ...r.cells])).toEqual([["1", "5"], ["3", "9"]]);
    const pie = read({ ...money, type: "pie", rows: regions });
    expect(pie.summary).toBe("Pie chart of Revenue by region. 3 categories. Highest: North, $1,200.50. Lowest: South, $300.00.");
    const funnel = read({ ...money, type: "funnel", rows: regions });
    // A funnel's stages are in the order the rows come, and each says its share of the stage before.
    expect(funnel.table.rows.map((r) => r.header)).toEqual(["North", "South", "East"]);
    // The second stage's share of the first is its share of the one before: said once. The third says both.
    expect(funnel.table.rows[1]!.cells[0]).toMatch(/of first/);
    expect(funnel.table.rows[1]!.cells[0]).not.toMatch(/of previous/);
    expect(funnel.table.rows[2]!.cells[0]).toMatch(/of previous.*of first/);
    const tree = read({ ...money, type: "treemap", splitBy: "plan", rows: [{ region: "North", plan: "A", total: 2 }, { region: "South", plan: "A", total: 1 }, { region: "North", plan: "B", total: 4 }] });
    expect(tree.table.rows.map((r) => r.header)).toEqual(["B › North", "A › North", "A › South"]);
    expect(tree.table.rows[0]!.pick).toBeDefined();
  });

  it("reads a heatmap as a grid and a sankey as flows, which have no category to choose", () => {
    const heat = read({ ...money, type: "heatmap", x: "region", splitBy: "plan", yFormat: undefined, rows: [{ region: "North", plan: "A", total: 2 }, { region: "South", plan: "B", total: 1 }] });
    expect(heat.table.columns.map((c) => c.name)).toEqual(["A", "B"]);
    expect(heat.table.rows.map((r) => [r.header, ...r.cells])).toEqual([["North", "2", "–"], ["South", "–", "1"]]);
    expect(heat.table.rows[0]!.pick).toBeUndefined();
    const flows = read({ ...money, type: "sankey", splitBy: "plan", yFormat: undefined, rows: [{ region: "North", plan: "A", total: 2 }, { region: "North", plan: "B", total: 7 }] });
    expect(flows.summary).toContain("2 flows.");
    expect(flows.table.rows.map((r) => r.header)).toEqual(["North → B", "North → A"]);
    expect(flows.table.rows[0]!.pick).toBeUndefined();
  });
});

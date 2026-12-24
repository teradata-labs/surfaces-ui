import { Field, Float64, Int32, TimestampMillisecond, Utf8 } from "apache-arrow";
import { describe, expect, it } from "vitest";
import { emphasisFacts } from "./emphasis.js";
import { type ChartOptionInput, buildChartOption, isBlank, rowsWithoutX } from "./option.js";
import { readChart } from "./reading.js";

type Row = Record<string, string | number | null>;
type Drawn = { xAxis?: { type?: string; data?: string[] }; dataset?: { source: Row[] } | { source: Row[] }[]; series: { name?: string; type?: string; data?: { name: string; value: unknown }[]; itemStyle?: { color?: string } }[]; legend?: unknown };

const text = [new Field("month", new Utf8()), new Field("region", new Utf8()), new Field("plan", new Utf8()), new Field("units", new Float64())];
const measure = [{ column: "units", label: "Units" }];
const draw = (input: Partial<ChartOptionInput> & Pick<ChartOptionInput, "rows">) => buildChartOption({ type: "bar", x: "region", series: measure, fields: text, ...input }) as unknown as Drawn;
const sources = (option: Drawn) => (Array.isArray(option.dataset) ? option.dataset : [option.dataset!]).flatMap((set) => set.source);
const everything = (option: Drawn) => JSON.stringify(option);

describe("a value that says nothing", () => {
  it("is a missing value, or text of nothing but spaces", () => {
    expect([null, undefined, "", "  "].every(isBlank)).toBe(true);
    expect([0, "0", "No", false].some(isBlank)).toBe(false);
  });
});

describe("a category with no value on an axis with no order of its own", () => {
  const rows: Row[] = [{ region: "North", units: 40 }, { region: null, units: 900 }, { region: "South", units: 70 }, { region: "  ", units: 5 }];
  it("is drawn last as words, however large it is and whichever way the chart is sorted", () => {
    for (const sort of ["value", "x"] as const) {
      const option = draw({ rows, sort });
      expect(everything(option)).not.toContain("null");
      const names = sort === "value" ? option.xAxis!.data! : sources(option).map((row) => String(row.region));
      expect(names[names.length - 1]).toBe("No value");
      expect(names.filter((name) => name === "No value").length).toBeGreaterThanOrEqual(1);
    }
  });
  it("is one category when it arrives as nothing and as empty text", () => {
    const option = draw({ rows, sort: "value" });
    expect(option.xAxis!.data).toEqual(["South", "North", "No value"]);
  });
  it("is named in words in a pie, and in a split chart's legend, last and in the neutral colour", () => {
    const pie = draw({ type: "pie", rows });
    expect(pie.series[0]!.data!.map((point) => point.name)).toContain("No value");
    expect(everything(pie)).not.toContain("null");
    const split = [{ region: "North", plan: "A", units: 5 }, { region: "North", plan: null, units: 50 }, { region: "South", plan: "B", units: 1 }, { region: "South", plan: "A", units: 9 }];
    const option = draw({ rows: split, splitBy: "plan", stacked: true, palette: ["#111111", "#222222", "#333333"], neutral: "#999999" });
    expect(option.series.map((one) => one.name)).toEqual(["A", "B", "No value"]);
    expect(option.series[2]!.itemStyle!.color).toBe("#999999");
    expect(everything(option)).not.toContain("null\"");
  });
  it("is last in the rows and columns of a heat map, in words", () => {
    const grid = [{ region: "North", plan: "A", units: 1 }, { region: null, plan: "A", units: 2 }, { region: "South", plan: null, units: 3 }, { region: "South", plan: "A", units: 4 }];
    const option = buildChartOption({ type: "heatmap", x: "region", splitBy: "plan", series: measure, fields: text, rows: grid }) as unknown as { xAxis: { data: string[] }; yAxis: { data: string[] } };
    expect(option.xAxis.data).toEqual(["North", "South", "No value"]);
    expect(option.yAxis.data).toEqual(["A", "No value"]);
  });
  it("is a node of its own in a flow, named in words and last in its column", () => {
    const flows = [{ region: "North", plan: "A", units: 5 }, { region: null, plan: "A", units: 50 }, { region: "South", plan: "B", units: 9 }, { region: "South", plan: "A", units: 4 }];
    const option = buildChartOption({ type: "sankey", x: "region", splitBy: "plan", series: measure, fields: text, rows: flows }) as unknown as { series: { data: { name: string }[] }[] };
    const names = option.series[0]!.data.map((node) => node.name);
    expect(names).toContain("No value");
    expect(names.indexOf("No value")).toBeGreaterThan(names.indexOf("South"));
    expect(names).not.toContain("null");
  });
  it("is not counted among the categories, or the marks past a line, or named the highest", () => {
    const option = buildChartOption({ type: "bar", x: "region", series: measure, fields: text, rows, sort: "value" });
    const reading = readChart({ option, type: "bar", x: "region", measures: ["Units"], title: "Units by region" })!;
    expect(reading.summary).toContain("2 categories");
    expect(reading.summary).toContain("Highest: South, 70");
    expect(reading.table.rows.map((row) => row.header)).toContain("No value");
    const facts = emphasisFacts([{ name: "A" }, { name: "B" }, { name: "No value", missing: true }], [10, 20, 900], [{ index: 0, value: 15, direction: "above", label: "Limit" } as never]);
    expect(facts[0]).toMatchObject({ count: 1, total: 2 });
  });
});

describe("a missing value on an axis with an order of its own", () => {
  const months: Row[] = [{ month: "Jan", units: 502 }, { month: "Feb", units: 790 }, { month: null, units: 3846 }, { month: "", units: 4 }];
  const input = { type: "bar" as const, x: "month", series: measure, fields: text, rows: months };
  it("has no place: a month in words is left out of the marks, and the rows left out are those the chart reports", () => {
    expect(rowsWithoutX(input).map((row) => row.units)).toEqual([3846, 4]);
    const option = draw({ x: "month", rows: months });
    expect(option.xAxis!.data).toEqual(["Jan", "Feb"]);
    expect(everything(option)).not.toContain("null");
    expect(everything(option)).not.toContain("No value");
    expect(sources(option).map((row) => row.units)).toEqual([502, 790]);
  });
  it("has none on a time axis or among numbers either, nor on a split chart", () => {
    const dates = [new Field("month", new TimestampMillisecond()), new Field("units", new Float64())];
    expect(rowsWithoutX({ ...input, fields: dates }).length).toBe(2);
    const numbers = [new Field("month", new Int32()), new Field("units", new Float64())];
    expect(rowsWithoutX({ ...input, fields: numbers, rows: [{ month: 3, units: 1 }, { month: null, units: 2 }] }).length).toBe(1);
    const split = [{ month: "Jan", plan: "A", units: 1 }, { month: null, plan: "A", units: 2 }, { month: "Feb", plan: "B", units: 3 }];
    expect(rowsWithoutX({ ...input, splitBy: "plan", rows: split }).length).toBe(1);
    expect(everything(draw({ x: "month", splitBy: "plan", rows: split }))).not.toContain("null");
  });
  it("is left out of the rows and columns of a heat map whose axis is in calendar order, and kept as words on one that is not", () => {
    const grid = [{ month: "Jan", plan: "A", units: 1 }, { month: "Feb", plan: "A", units: 2 }, { month: null, plan: "A", units: 3 }, { month: "Jan", plan: null, units: 4 }];
    const option = buildChartOption({ type: "heatmap", x: "month", splitBy: "plan", series: measure, fields: text, rows: grid }) as unknown as { xAxis: { data: string[] }; yAxis: { data: string[] } };
    expect(option.xAxis.data).toEqual(["Jan", "Feb"]);
    expect(option.yAxis.data).toEqual(["A", "No value"]);
  });
  it("is nothing to place in a pie or a flow, which have no axis", () => {
    expect(rowsWithoutX({ ...input, type: "pie" })).toEqual([]);
    expect(rowsWithoutX({ ...input, type: "sankey", splitBy: "plan" })).toEqual([]);
  });
});

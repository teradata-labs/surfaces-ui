import { defaultTheme, resolveColors } from "@surfaces-ui/tokens";
import { Field, Float64, TimestampMillisecond, Utf8 } from "apache-arrow";
import { describe, expect, it } from "vitest";
import { type EmphasisPaint, canEmphasise, emphasisCell, emphasisFacts, emphasisKey, emphasisRules, emphasisSentence, emphasisedIndexes, isBeyond, referenceName, withEmphasis } from "./emphasis.js";
import { type ChartOptionInput, buildChartOption } from "./option.js";
import { readChart } from "./reading.js";
import { chartHeading } from "./title.js";

const paint: EmphasisPaint = { tones: { warning: "#w", danger: "#d", success: "#s", info: "#i" }, stripe: "#surface", outline: "#text" };
const fields = [new Field("region", new Utf8()), new Field("month", new TimestampMillisecond()), new Field("orders", new Float64())];
const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun"].map((name, i) => ({ month: `2026-0${i + 1}-01T00:00:00.000Z`, name, orders: [700, 950, 900, 1200, null, 880][i] as number | null }));
const rule = { value: 900, label: "Limit", direction: "above" as const, tone: "warning" as const, index: 0 };

describe("which values are beyond a line", () => {
  it("is strictly beyond: a value on the line is not", () => {
    expect(isBeyond(900, { value: 900, direction: "above" })).toBe(false);
    expect(isBeyond(901, { value: 900, direction: "above" })).toBe(true);
    expect(isBeyond(899, { value: 900, direction: "below" })).toBe(true);
    expect(isBeyond(900, { value: 900, direction: "below" })).toBe(false);
  });
  it("never counts a missing, empty, boolean or non-numeric value", () => {
    for (const value of [null, undefined, "", "n/a", true, NaN]) expect(isBeyond(value, { value: 0, direction: "above" })).toBe(false);
    expect(isBeyond("1000", { value: 900, direction: "above" })).toBe(true);
  });
  it("finds the places in order", () => {
    expect(emphasisedIndexes([700, 950, 900, 1200, null, 880], rule)).toEqual([1, 3]);
    expect(emphasisedIndexes([700, 950, 900, 1200, null, 880], { value: 900, direction: "below" })).toEqual([0, 5]);
    expect(emphasisedIndexes([], rule)).toEqual([]);
  });
  it("reads only reference lines on the value axis with a number and an emphasize", () => {
    expect(
      emphasisRules([{ value: 900, label: "Limit", emphasize: "above" }, { value: "Feb", axis: "x", emphasize: "above" }, { value: 5 }, { value: 40, emphasize: "below", tone: "success" }, { value: Infinity, emphasize: "above" }]),
    ).toEqual([
      { value: 900, label: "Limit", direction: "above", tone: "warning", index: 0 },
      { value: 40, direction: "below", tone: "success", index: 3 },
    ]);
    expect(emphasisRules(undefined)).toEqual([]);
  });
  it("applies to one unsplit, unstacked measure on the left scale, and to nothing else", () => {
    const one = [{ column: "orders", label: "Orders" }];
    expect(canEmphasise({ type: "bar", series: one })).toBe(true);
    expect(canEmphasise({ type: "line", series: one })).toBe(true);
    expect(canEmphasise({ type: "bar", series: one, splitBy: "plan" })).toBe(false);
    expect(canEmphasise({ type: "bar", series: one, stacked: true })).toBe(false);
    expect(canEmphasise({ type: "bar", series: [...one, ...one] })).toBe(false);
    expect(canEmphasise({ type: "bar", series: [{ axis: "right" }] })).toBe(false);
    expect(canEmphasise({ type: "pie", series: one })).toBe(false);
    expect(canEmphasise({ type: "heatmap", series: one })).toBe(false);
  });
});

describe("the words", () => {
  const rows = months.map((m) => ({ name: m.name }));
  const values = months.map((m) => m.orders);
  const [fact] = emphasisFacts(rows, values, [rule]);
  it("counts the marks beyond the line out of those with a value", () => {
    expect(fact).toMatchObject({ count: 2, total: 5, names: ["Feb", "Apr"], more: 0 });
  });
  it("names the line with its value, on the line and in the key", () => {
    expect(referenceName(rule)).toBe("Limit 900");
    expect(referenceName({ value: 1234.5 })).toBe("1,234.5");
    // A name that already says the value is not given it twice.
    expect(referenceName({ value: 900, label: "Limit: 900 days" })).toBe("Limit: 900 days");
    expect(emphasisKey({ ...fact!, rule: { ...rule, label: "Limit: 900 days" } }, "bar")).toBe("Striped bars are above Limit: 900 days: 2 of 5.");
    expect(emphasisKey(fact!, "bar")).toBe("Striped bars are above Limit (900): 2 of 5.");
    expect(emphasisKey(fact!, "point")).toBe("Diamond points are above Limit (900): 2 of 5.");
    expect(emphasisKey({ ...fact!, count: 0, names: [] }, "bar")).toBe("None of the 5 are above Limit (900).");
  });
  it("says the reading sentence with a bounded list", () => {
    expect(emphasisSentence(fact!)).toBe("2 of 5 are above Limit (900): Feb, Apr.");
    const many = emphasisFacts(Array.from({ length: 10 }, (_, i) => ({ name: `M${i}` })), Array.from({ length: 10 }, () => 5), [{ ...rule, value: 1 }])[0]!;
    expect(emphasisSentence(many)).toBe("10 of 10 are above Limit (1): M0, M1, M2, M3, M4, M5, and 4 more.");
  });
  it("writes a row's note for the table", () => {
    expect(emphasisCell(rule)).toBe("(above Limit (900))");
    expect(emphasisCell({ value: 5, direction: "below", tone: "info", index: 1 })).toBe("(below 5)");
  });
});

const spec: ChartOptionInput = { type: "bar", x: "month", xGrain: "month", series: [{ column: "orders", label: "Orders" }], fields, rows: months, sort: "x", references: [{ value: 900, label: "Limit", emphasize: "above" }], emphasis: paint };
type Drawn = { series: { type: string; name: string; silent?: boolean; data?: unknown[][]; markLine?: { data: { name: string }[] }; itemStyle?: { color: string; decal?: { color: string } }; barGap?: string; symbol?: string; tooltip?: { show: boolean } }[] };

describe("the drawing", () => {
  it("overlays the bars beyond the line with stripes in the tone's colour, silent and out of the tooltip", () => {
    const { series } = buildChartOption(spec) as unknown as Drawn;
    const overlay = series.at(-1)!;
    expect(series).toHaveLength(2);
    expect(overlay).toMatchObject({ type: "bar", silent: true, barGap: "-100%", tooltip: { show: false }, itemStyle: { color: "#w", decal: { color: "#surface" } } });
    expect(overlay.data).toEqual([["2026-02-01T00:00:00.000Z", 950], ["2026-04-01T00:00:00.000Z", 1200]]);
  });
  it("names the line with its value", () => {
    const { series } = buildChartOption(spec) as unknown as Drawn;
    expect(series[0]!.markLine!.data[0]!.name).toBe("Limit 900");
  });
  it("marks points of a line with outlined diamonds, a shape and not only a colour", () => {
    const { series } = buildChartOption({ ...spec, type: "line", references: [{ value: 900, emphasize: "above", tone: "success" }] }) as unknown as Drawn;
    expect(series.at(-1)).toMatchObject({ type: "scatter", symbol: "diamond", silent: true, itemStyle: { color: "#s", borderColor: "#text" } });
  });
  it("emphasises below the line when asked, and draws nothing when no mark is beyond it", () => {
    const below = buildChartOption({ ...spec, references: [{ value: 800, emphasize: "below" }] }) as unknown as Drawn;
    expect(below.series.at(-1)!.data).toEqual([["2026-01-01T00:00:00.000Z", 700]]);
    expect((buildChartOption({ ...spec, references: [{ value: 5000, emphasize: "above" }] }) as unknown as Drawn).series).toHaveLength(1);
  });
  it("turns the pairs for bars on their side", () => {
    const rows = [{ region: "North", orders: 1000 }, { region: "South", orders: 10 }];
    const { series } = buildChartOption({ ...spec, x: "region", xGrain: undefined, horizontal: true, rows, sort: "value" }) as unknown as Drawn;
    expect(series.at(-1)!.data).toEqual([[1000, "North"]]);
  });
  it("is left out without paint, and where it cannot apply (split, stacked, several measures, other types)", () => {
    expect((buildChartOption({ ...spec, emphasis: undefined }) as unknown as Drawn).series).toHaveLength(1);
    const rows = months.map((m) => ({ ...m, region: "East" }));
    expect((buildChartOption({ ...spec, splitBy: "region", rows }) as unknown as Drawn).series.every((one) => !one.silent)).toBe(true);
    expect((buildChartOption({ ...spec, stacked: true }) as unknown as Drawn).series).toHaveLength(1);
    expect((buildChartOption({ ...spec, series: [...spec.series, { column: "orders", label: "Again" }] }) as unknown as Drawn).series.filter((one) => one.silent)).toHaveLength(0);
  });
  it("leaves a reference with no emphasize exactly as it was", () => {
    const plain = buildChartOption({ ...spec, references: [{ value: 900, label: "Limit" }] }) as unknown as Drawn;
    expect(plain.series).toHaveLength(1);
    expect(plain.series[0]!.markLine!.data[0]!.name).toBe("Limit");
  });
  it("does nothing to an option with no series or no dataset", () => {
    expect(withEmphasis({}, [rule], paint)).toEqual({});
    expect(withEmphasis({ series: [{ type: "bar" }] }, [rule], paint)).toEqual({ series: [{ type: "bar" }] });
  });
  it("does not lean on colour: every tone sits close in lightness to the series colour, so the stripes and the diamond are required", () => {
    const lightness = (hex: string) => {
      const channels = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
      return 0.2126 * channels[0]! + 0.7152 * channels[1]! + 0.0722 * channels[2]!;
    };
    for (const mode of ["light", "dark"] as const) {
      const colors = resolveColors(defaultTheme[mode], defaultTheme.charts?.[mode]);
      for (const tone of ["warning", "danger", "success"] as const) {
        const [a, b] = [lightness(colors.series[0]!), lightness(colors[tone])].sort((p, q) => q - p);
        // Under 3:1 in luminance, colour is not enough on its own, so the cue is always drawn too.
        expect((a! + 0.05) / (b! + 0.05)).toBeLessThan(3);
      }
    }
    const { series } = buildChartOption(spec) as unknown as Drawn;
    expect(series.at(-1)!.itemStyle!.decal).toBeDefined();
  });
});

describe("the reading", () => {
  const read = (extra = {}) => readChart({ option: buildChartOption(spec), type: "bar", x: "month", xGrain: "month", measures: ["Orders"], title: "Orders by month", emphasis: emphasisRules(spec.references), ...extra })!;
  it("adds a sentence that names the marks beyond the line", () => {
    expect(read().summary).toContain("2 of 5 are above Limit (900): Feb 2026, Apr 2026.");
  });
  it("marks those rows in the table, in words", () => {
    const rows = read().table.rows;
    expect(rows.find((row) => row.header === "Feb 2026")!.cells[0]).toBe("950 (above Limit (900))");
    expect(rows.find((row) => row.header === "Jan 2026")!.cells[0]).toBe("700");
  });
  it("reports the facts, and says nothing when no line asks", () => {
    expect(read().emphasis).toHaveLength(1);
    const plain = read({ emphasis: undefined });
    expect(plain.emphasis).toEqual([]);
    expect(plain.summary).not.toContain("above");
  });
});

describe("the factual line (summary)", () => {
  const read = (input: Partial<ChartOptionInput>, extra = {}) => {
    const full = { ...spec, ...input } as ChartOptionInput;
    return readChart({ option: buildChartOption(full), type: full.type, stacked: full.stacked, x: full.x, xGrain: full.xGrain, splitBy: full.splitBy, measures: full.series.map((s) => s.label), title: "t", takeaway: true, emphasis: emphasisRules(full.references), ...extra })!.takeaway;
  };
  it("is off unless asked", () => {
    expect(readChart({ option: buildChartOption(spec), type: "bar", x: "month", measures: ["Orders"], title: "t" })!.takeaway).toBe("");
  });
  it("for a time series: first to last, highest and lowest, and the marks beyond a line", () => {
    expect(read({})).toBe("Orders rose from 700 to 880. Highest: Apr 2026, 1,200. Lowest: Jan 2026, 700. 2 of 5 are above Limit (900).");
  });
  it("writes whole amounts without empty cents", () => {
    const rows = [{ region: "North", orders: 229940 }, { region: "West", orders: 82010.5 }];
    expect(read({ x: "region", xGrain: undefined, rows, references: undefined, sort: "value", yFormat: "currency" })).toBe("Highest: North, $229,940. Lowest: West, $82,010.50.");
  });
  it("for categories: highest and lowest only, in the reading's own words", () => {
    const rows = [{ region: "North", orders: 229940 }, { region: "East", orders: 120000 }, { region: "West", orders: 82010 }];
    expect(read({ x: "region", xGrain: undefined, rows, references: undefined, sort: "value" })).toBe("Highest: North, 229,940. Lowest: West, 82,010.");
  });
  it("for a stack: the totals", () => {
    const rows = [{ region: "A", plan: "x", orders: 1 }, { region: "A", plan: "y", orders: 5 }, { region: "B", plan: "x", orders: 2 }, { region: "B", plan: "y", orders: 2 }];
    expect(read({ x: "region", xGrain: undefined, splitBy: "plan", stacked: true, rows, references: undefined, sort: "value" })).toBe("Highest total: A, 6. Lowest total: B, 4.");
  });
  it("says a sample or a cut is only that, and prints nothing for under two values or no rows", () => {
    expect(read({}, { cut: "sample", limit: 5000 })).toContain("Showing a random sample of 5,000 rows.");
    expect(read({}, { cut: "first", sorted: "value", limit: 5000 })).toContain("Showing the largest 5,000 points.");
    expect(read({}, { cut: "first", sorted: "x", limit: 50 })).toContain("Showing the first 50 points.");
    expect(read({ rows: [months[0]!], references: undefined })).toBe("");
    expect(readChart({ option: buildChartOption({ ...spec, rows: [] }), type: "bar", x: "month", measures: ["Orders"], title: "t", takeaway: true })).toBeUndefined();
  });
  it("for a pie and a heatmap: the same facts", () => {
    const rows = [{ region: "North", orders: 3 }, { region: "South", orders: 1 }];
    expect(read({ type: "pie", x: "region", xGrain: undefined, rows, references: undefined })).toBe("Highest: North, 3. Lowest: South, 1.");
  });
});

describe("a derived heading", () => {
  it("is the measures by the x column, in sentence case, as the reading says it", () => {
    expect(chartHeading({ measures: ["Revenue"], x: "region" })).toBe("Revenue by region");
    expect(chartHeading({ measures: ["sum of wait_days"], x: "month_start", xGrain: "month" })).toBe("Sum of wait days by month");
    expect(chartHeading({ measures: ["Revenue by month"], x: "month_start", xGrain: "month" })).toBe("Revenue by month");
    expect(chartHeading({ measures: ["Orders", "Refunds"], x: "month", xTitle: "Month", splitBy: "plan_name" })).toBe("Orders, Refunds by month, split by plan name");
    // A long axis title is a sentence, not a name for the column; a flow has no x to speak of.
    expect(chartHeading({ measures: ["Revenue"], x: "stage", xTitle: "Stage, in the order parts travel" })).toBe("Revenue by stage");
    expect(chartHeading({ measures: ["Order lines"], x: "src", splitBy: "dst", type: "sankey" })).toBe("Flow of order lines");
  });
});

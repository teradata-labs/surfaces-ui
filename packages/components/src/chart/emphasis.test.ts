import { contrast, defaultTheme, resolveColors } from "@surfaces-ui/tokens";
import { Field, Float64, TimestampMillisecond, Utf8 } from "apache-arrow";
import { describe, expect, it } from "vitest";
import { type EmphasisPaint, canEmphasise, emphasisCell, emphasisFacts, emphasisKey, emphasisRules, emphasisSentence, emphasisedIndexes, isBeyond, periodThings, referenceName, withEmphasis } from "./emphasis.js";
import { type ChartOptionInput, buildChartOption } from "./option.js";
import { readChart } from "./reading.js";
import { chartHeading } from "./title.js";

const paint: EmphasisPaint = { tones: { warning: "#w", danger: "#d", success: "#s", info: "#i" }, outline: "#text" };
const fields = [new Field("region", new Utf8()), new Field("month", new TimestampMillisecond()), new Field("orders", new Float64())];
const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun"].map((name, i) => ({ month: `2026-0${i + 1}-01T00:00:00.000Z`, name, orders: [700, 950, 900, 1200, null, 880][i] as number | null }));
const rule = { value: 900, label: "Limit", direction: "above" as const, tone: "danger" as const, index: 0 };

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
      { value: 900, label: "Limit", direction: "above", tone: "danger", index: 0 },
      { value: 40, direction: "below", tone: "success", index: 3 },
    ]);
    expect(emphasisRules(undefined)).toEqual([]);
  });
  it("applies to bars, lines and points on the left scale, one measure or several, split or not, and to stacked bars as totals; to nothing else", () => {
    const one = [{ column: "orders", label: "Orders" }];
    expect(canEmphasise({ type: "bar", series: one })).toBe(true);
    expect(canEmphasise({ type: "line", series: one })).toBe(true);
    expect(canEmphasise({ type: "bar", series: one, splitBy: "plan" })).toBe(true);
    expect(canEmphasise({ type: "bar", series: [...one, ...one] })).toBe(true);
    expect(canEmphasise({ type: "bar", series: one, stacked: true, splitBy: "plan" })).toBe(true);
    expect(canEmphasise({ type: "bar", series: [...one, ...one], stacked: true })).toBe(true);
    expect(canEmphasise({ type: "area", series: one, stacked: true, splitBy: "plan" })).toBe(false);
    expect(canEmphasise({ type: "bar", series: one, stacked: true })).toBe(false);
    expect(canEmphasise({ type: "bar", series: [{ axis: "right" }] })).toBe(false);
    expect(canEmphasise({ type: "bar", series: [{}, { axis: "right" }] })).toBe(false);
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
    expect(emphasisKey({ ...fact!, rule: { ...rule, label: "Limit: 900 days" } }, "bar")).toBe("2 of 5 bars are above the limit (900 days).");
    expect(emphasisKey(fact!, "bar")).toBe("2 of 5 bars are above the limit (900).");
    expect(emphasisKey(fact!, "point")).toBe("2 of 5 points are above the limit (900).");
    expect(emphasisKey({ ...fact!, rule: { ...rule, direction: "below" } }, "bar")).toBe("2 of 5 bars are below the limit (900).");
    expect(emphasisKey({ ...fact!, count: 0, names: [] }, "bar")).toBe("None of the 5 bars are above the limit (900).");
  });
  it("writes the line as a sentence would, from its words", () => {
    const key = (label: string | undefined, extra: Partial<typeof fact> = {}) => emphasisKey({ ...fact!, ...extra, rule: { ...rule, value: 800, ...(label ? { label } : { label: undefined }) } }, "bar");
    expect(key("Target: 800 days a month", { count: 4, total: 12 })).toBe("4 of 12 bars are above the target (800 days a month).");
    expect(key("Target")).toBe("2 of 5 bars are above the target (800).");
    expect(key("Service Level")).toBe("2 of 5 bars are above the Service Level (800).");
    expect(key("SLA: 800 minutes")).toBe("2 of 5 bars are above the SLA (800 minutes).");
    expect(key("March target")).toBe("2 of 5 bars are above the March target (800).");
    expect(key("Our goal")).toBe("2 of 5 bars are above our goal (800).");
    expect(key("800-day limit")).toBe("2 of 5 bars are above the 800-day limit.");
    expect(key("Target: weekly")).toBe("2 of 5 bars are above the target (weekly, 800).");
    expect(key(undefined)).toBe("2 of 5 bars are above 800.");
  });
  it("calls the marks of a period axis by the period", () => {
    expect(emphasisKey({ ...fact!, count: 4, total: 12, things: "months" }, "bar")).toBe("4 of 12 months are above the limit (900).");
    expect(emphasisSentence({ ...fact!, things: "months" })).toBe("2 of 5 months are above the limit (900): Feb, Apr.");
    expect(periodThings("month")).toBe("months");
    expect(periodThings(undefined)).toBeUndefined();
  });
  it("says the reading sentence with a bounded list", () => {
    expect(emphasisSentence(fact!)).toBe("2 of 5 are above the limit (900): Feb, Apr.");
    const many = emphasisFacts(Array.from({ length: 10 }, (_, i) => ({ name: `M${i}` })), Array.from({ length: 10 }, () => 5), [{ ...rule, value: 1 }])[0]!;
    expect(emphasisSentence(many)).toBe("10 of 10 are above the limit (1): M0, M1, M2, M3, M4, M5, and 4 more.");
  });
  it("writes a row's note for the table", () => {
    expect(emphasisCell(rule)).toBe("– above the limit (900)");
    expect(emphasisCell({ value: 5, direction: "below", tone: "info", index: 1 })).toBe("– below 5");
  });
});

const spec: ChartOptionInput = { type: "bar", x: "month", xGrain: "month", series: [{ column: "orders", label: "Orders" }], fields, rows: months, sort: "x", references: [{ value: 900, label: "Limit", emphasize: "above" }], emphasis: paint };
type Fill = { type: string; colorStops: { offset: number; color: string }[]; x: number; x2: number };
type Drawn = { series: { type: string; name: string; silent?: boolean; data?: unknown[][]; markLine?: { data: { name: string }[] }; itemStyle?: { color: string | ((point: unknown) => unknown) }; label?: { formatter(point: unknown): string; rich?: Record<string, Record<string, unknown>> }; encode?: Record<string, string>; symbol?: string; tooltip?: { show: boolean } }[] };
const fill = (one: Drawn["series"][number], row: Record<string, unknown>) => (one.itemStyle!.color as (point: unknown) => unknown)({ data: row });

describe("the drawing", () => {
  const base = { ...spec, palette: ["#blue", "#teal"], marks: { ink: { text: "#t", muted: "#m", surface: "#s", empty: "#e", edge: "#g", series: ["#blue"] } }, series: [{ column: "orders", label: "Orders", color: "#blue" }] };
  it("draws the part of a bar beyond the line in the tone and the rest in the bar's colour, in the same series, with nothing laid over it", () => {
    const { series } = buildChartOption(base) as unknown as Drawn;
    expect(series).toHaveLength(1);
    const beyond = fill(series[0]!, { orders: 1200 }) as Fill;
    expect(beyond.type).toBe("linear");
    // The top quarter (300 of 1200) is the tone, hard-edged, the rest the bar's own colour.
    expect(beyond.colorStops).toEqual([{ offset: 0, color: "#d" }, { offset: 0.25, color: "#d" }, { offset: 0.25, color: "#blue" }, { offset: 1, color: "#blue" }]);
    expect(fill(series[0]!, { orders: 700 })).toBe("#blue");
  });
  it("never leaves a bar without a fill: bars under the line take the colour ECharts gives them, whatever the count or the axis", () => {
    const bare = { ...spec, palette: undefined, marks: undefined };
    for (const count of [6, 33, 120]) {
      for (const [x, xGrain] of [["name", undefined], ["month", "month" as const]] as const) {
        const rows = Array.from({ length: count }, (_, i) => ({ name: `C${i}`, month: new Date(Date.UTC(2020, i, 1)).toISOString(), orders: i % 5 === 0 ? 1200 : 300 + i }));
        const { series } = buildChartOption({ ...bare, x, xGrain, rows }) as unknown as Drawn;
        const paint = (row: Record<string, unknown>) => (series[0]!.itemStyle!.color as (point: unknown) => unknown)({ data: row, color: "#palette" });
        const under = rows.filter((row) => row.orders <= 900).map(paint);
        expect(under).toHaveLength(rows.filter((row) => row.orders <= 900).length);
        expect(under.every((one) => one === "#palette")).toBe(true);
        expect((paint(rows[0]!) as Fill).colorStops.map((stop) => stop.color)).toEqual(["#d", "#d", "#palette", "#palette"]);
      }
    }
  });
  it("draws every bar of a split or compound chart that passes the line", () => {
    const split = months.flatMap((m) => ["2025", "2026"].map((year, i) => ({ ...m, region: year, orders: m.orders === null ? null : m.orders + i * 300 })));
    const { series } = buildChartOption({ ...base, splitBy: "region", rows: split, palette: ["#blue", "#teal"] }) as unknown as Drawn;
    expect(series).toHaveLength(2);
    expect(series.every((one) => typeof one.itemStyle!.color === "function")).toBe(true);
    const several = buildChartOption({ ...base, series: [{ column: "orders", label: "Orders" }, { column: "orders", label: "Again" }] }) as unknown as Drawn;
    expect(several.series.filter((one) => typeof one.itemStyle!.color === "function")).toHaveLength(2);
  });
  it("draws a bar that is wholly beyond the line in the tone, and a bar that runs across from its right end", () => {
    const rows = [{ region: "North", orders: 1000 }, { region: "South", orders: 10 }];
    const lower = buildChartOption({ ...base, references: [{ value: 100, emphasize: "below" }], x: "region", xGrain: undefined, horizontal: true, rows, sort: "value" }) as unknown as Drawn;
    expect(fill(lower.series[0]!, { orders: 10 })).toBe("#d");
    const across = buildChartOption({ ...base, x: "region", xGrain: undefined, horizontal: true, rows, sort: "value" }) as unknown as Drawn;
    expect((fill(across.series[0]!, { orders: 1000 }) as Fill)).toMatchObject({ x: 1, x2: 0 });
  });
  it("writes the value of a bar beyond the line in its tone and bold, and others as they are", () => {
    const { series } = buildChartOption(base) as unknown as Drawn;
    const label = series[0]!.label!;
    expect(label.formatter({ data: { orders: 1200 } })).toBe("{e0|1,200}");
    expect(label.formatter({ data: { orders: 700 } })).toBe("700");
    expect(label.rich!.e0).toMatchObject({ color: "#d", fontWeight: 700 });
  });
  it("writes a stack's total in the tone when the stack passes the line", () => {
    const rows = ["East", "West"].flatMap((region, i) => months.map((m) => ({ ...m, region, orders: m.orders === null ? null : m.orders / 2 + i * 50 })));
    const { series } = buildChartOption({ ...base, splitBy: "region", stacked: true, rows, series: [{ column: "orders", label: "Orders" }] }) as unknown as Drawn;
    const total = series.find((one) => one.name === "Total")!;
    expect(total.label!.formatter({ dataIndex: 3 })).toBe("{e0|1,250}");
    expect(total.label!.formatter({ dataIndex: 0 })).toBe("750");
  });
  it("names the line with its value", () => {
    const { series } = buildChartOption(spec) as unknown as Drawn;
    expect(series[0]!.markLine!.data[0]!.name).toBe("Limit 900");
  });
  it("marks points of a line with outlined diamonds, a shape and not only a colour, for each series", () => {
    const { series } = buildChartOption({ ...spec, type: "line", references: [{ value: 900, emphasize: "above", tone: "success" }] }) as unknown as Drawn;
    expect(series.at(-1)).toMatchObject({ type: "scatter", symbol: "diamond", silent: true, itemStyle: { color: "#s", borderColor: "#text" } });
    expect(series.at(-1)!.data).toEqual([["2026-02-01T00:00:00.000Z", 950], ["2026-04-01T00:00:00.000Z", 1200]]);
  });
  it("emphasises below the line when asked, and draws nothing different when no mark is beyond it", () => {
    const below = buildChartOption({ ...spec, type: "line", references: [{ value: 800, emphasize: "below" }] }) as unknown as Drawn;
    expect(below.series.at(-1)!.data).toEqual([["2026-01-01T00:00:00.000Z", 700]]);
    expect((buildChartOption({ ...spec, references: [{ value: 5000, emphasize: "above" }] }) as unknown as Drawn).series).toHaveLength(1);
  });
  it("is left out without paint, and where it cannot apply (a measure on the right scale, parts of an area, other types)", () => {
    expect(typeof (buildChartOption({ ...spec, emphasis: undefined }) as unknown as Drawn).series[0]!.itemStyle).toBe("undefined");
    expect((buildChartOption({ ...spec, series: [{ ...spec.series[0]!, axis: "right" as const }] }) as unknown as Drawn).series.every((one) => typeof one.itemStyle?.color !== "function")).toBe(true);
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
  it("reads every tone at AA as text on the surface, in every preset and mode: a value written in it is readable", () => {
    for (const mode of ["light", "dark"] as const) {
      const colors = resolveColors(defaultTheme[mode], defaultTheme.charts?.[mode]);
      for (const tone of ["warning", "danger", "success", "info"] as const) expect(contrast(colors[tone], colors.surface)).toBeGreaterThanOrEqual(4.5);
    }
  });
});

describe("the reading", () => {
  const read = (extra = {}) => readChart({ option: buildChartOption(spec), type: "bar", x: "month", xGrain: "month", measures: ["Orders"], title: "Orders by month", emphasis: emphasisRules(spec.references), ...extra })!;
  it("adds a sentence that names the marks beyond the line", () => {
    expect(read().summary).toContain("2 of 5 months are above the limit (900): Feb 2026, Apr 2026.");
  });
  it("marks those rows in the table, in words", () => {
    const rows = read().table.rows;
    expect(rows.find((row) => row.header === "Feb 2026")!.cells[0]).toBe("950 – above the limit (900)");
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
    expect(read({})).toBe("Orders rose from 700 to 880. Highest: Apr 2026, 1,200. Lowest: Jan 2026, 700. 2 of 5 months are above the limit (900).");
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

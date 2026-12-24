import { describe, expect, it } from "vitest";
import { fitReferences, planReferenceLabels, REFERENCE_GUTTER, REFERENCE_LINES, twoLines } from "./references.js";
import { buildChartOption } from "./option.js";
import { Field, Float64, Utf8 } from "apache-arrow";

const measure = (text: string) => text.length * 6;
const lines = (text: string) => text.split("\n").length;

describe("where the names of reference lines go", () => {
  it("sets a name that fits above its line on a wide chart there, so the plot keeps its width", () => {
    const plan = planReferenceLabels({ names: ["Limit: 900 days"], chartWidth: 1200, plotWidth: 1000, baseRight: 16, measure });
    expect(plan.place).toBe("above");
    expect(plan.names).toEqual(["Limit: 900 days"]);
  });
  it("keeps the gutter for bars and for a chart under the width that has room above the line", () => {
    expect(planReferenceLabels({ names: ["Limit: 900 days"], chartWidth: 1200, plotWidth: 1000, baseRight: 16, measure, bars: true }).place).toBe("gutter");
    expect(planReferenceLabels({ names: ["Limit: 900 days"], chartWidth: 599, plotWidth: 520, baseRight: 16, measure }).place).toBe("gutter");
  });
  it("sets a name in a gutter past the plot, within its bound, where it does not fit above", () => {
    const plan = planReferenceLabels({ names: ["Limit: 900 days"], chartWidth: 1200, plotWidth: 100, baseRight: 16, measure });
    expect(plan.place).toBe("gutter");
    expect(plan.names).toEqual(["Limit: 900 days"]);
    // The plot gives up no more than 16% of the chart's width, counted from the margin it had.
    expect(plan.gutter! - 16).toBeLessThanOrEqual(REFERENCE_GUTTER * 1200);
  });
  it("sets a long name above its line instead, on at most two lines, when the gutter would take more than the bound", () => {
    const name = "The service limit agreed for all regions together, reviewed each quarter";
    const plan = planReferenceLabels({ names: [name], chartWidth: 1200, plotWidth: 1000, baseRight: 16, measure });
    expect(plan.place).toBe("above");
    expect(plan.gutter).toBeUndefined();
    for (const drawn of plan.names) expect(lines(drawn)).toBeLessThanOrEqual(REFERENCE_LINES);
  });
  it("sets a name on a narrow chart above its line: a phone has no gutter to spare", () => {
    expect(planReferenceLabels({ names: ["Limit: 900 days"], chartWidth: 340, plotWidth: 280, baseRight: 16, measure }).place).toBe("above");
  });
  it("never writes more than two lines, cutting the rest with an ellipsis", () => {
    const text = "one two three four five six seven eight nine ten eleven twelve thirteen fourteen";
    const wrapped = twoLines(text, 120, measure);
    expect(lines(wrapped)).toBe(2);
    expect(wrapped.endsWith("…")).toBe(true);
    expect(twoLines("short", 120, measure)).toBe("short");
    expect(lines(twoLines("Unbreakable_word_that_is_far_too_long_for_the_width", 120, measure))).toBe(1);
  });
});

describe("fitReferences", () => {
  const fields = [new Field("month", new Utf8()), new Field("n", new Float64())];
  const rows = [{ month: "Jan", n: 5 }, { month: "Feb", n: 9 }];
  const draw = (label: string, type: "line" | "bar" = "line", drawn = rows) => buildChartOption({ type, x: "month", series: [{ column: "n", label: "N" }], fields, rows: drawn, references: [{ value: 7, label }], marks: { ink: { text: "#111", muted: "#555", surface: "#fff", empty: "#eee", edge: "#999", series: [] } } }) as Record<string, unknown>;
  const stand = (width: number) => {
    const calls: Record<string, unknown>[] = [];
    return {
      calls,
      chart: {
        getOption: () => ({}),
        convertToPixel: (_finder: unknown, value: number | string) => 300 - Number(value) * 10,
        getWidth: () => width,
        getHeight: () => 300,
        getModel: () => ({ getComponent: () => ({ coordinateSystem: { getRect: () => ({ x: 60, y: 10, width: width - 76, height: 250 }) } }) }),
        setOption: (option: unknown) => calls.push(option as Record<string, unknown>),
      },
    };
  };
  const label = (calls: Record<string, unknown>[]) => ((calls[0]!.series as { markLine?: { label: Record<string, unknown> } }[]).find((one) => one.markLine)!.markLine!.label);

  it("sets a name that fits above its line on a wide chart there, on a halo, and leaves the plot its margin", () => {
    const wide = stand(1200);
    fitReferences(wide.chart, draw("Limit: 900 days", "line", [{ month: "Jan", n: 5 }, { month: "Feb", n: 6 }]), { settings: { ink: { text: "#111", muted: "#555", surface: "#fff", empty: "#eee", edge: "#999", series: [] } }, measure });
    expect(label(wide.calls)).toMatchObject({ position: "insideEndTop", textBorderColor: "#fff" });
    expect((wide.calls[0]!.grid as { right: number }).right).toBe(16);
  });
  it("keeps the name out of the data: a line chart whose last points reach the line gets the gutter instead", () => {
    const wide = stand(1200);
    fitReferences(wide.chart, draw("Limit: 900 days"), { settings: { ink: { text: "#111", muted: "#555", surface: "#fff", empty: "#eee", edge: "#999", series: [] } }, measure });
    expect(label(wide.calls)).toMatchObject({ position: "end", align: "left" });
  });
  it("gives a name a gutter on one line, with the right margin it needs and no halo, where it does not fit above", () => {
    const mid = stand(560);
    fitReferences(mid.chart, draw("Limit 900"), { settings: { ink: { text: "#111", muted: "#555", surface: "#fff", empty: "#eee", edge: "#999", series: [] } }, measure });
    expect(label(mid.calls)).toMatchObject({ position: "end", align: "left" });
    expect((label(mid.calls) as { formatter: (point: { name: string }) => string }).formatter({ name: "Limit 900" })).toBe("Limit 900");
    expect((mid.calls[0]!.grid as { right: number }).right).toBeLessThanOrEqual(0.16 * 560);
  });
  it("sets it above the line at its end, on a halo of the surface colour, where it does not", () => {
    const narrow = stand(300);
    fitReferences(narrow.chart, draw("Limit: 900 days"), { settings: { ink: { text: "#111", muted: "#555", surface: "#fff", empty: "#eee", edge: "#999", series: [] } }, measure });
    expect(label(narrow.calls)).toMatchObject({ position: "insideEndTop", textBorderColor: "#fff" });
    expect((narrow.calls[0]!.grid as { right: number }).right).toBe(16);
  });
  it("gives bars a wider gutter, the name on up to three lines, rather than set it over the bars", () => {
    const bars = stand(300);
    fitReferences(bars.chart, draw("Limit: 900 days", "bar"), { settings: {}, measure });
    expect(label(bars.calls)).toMatchObject({ position: "end", align: "left" });
    expect((label(bars.calls) as { formatter: (point: { name: string }) => string }).formatter({ name: "Limit: 900 days" })).toBe("Limit: 900\ndays");
    // What the plot gives up past its usual 16px margin stays within 18% of the chart.
    expect((bars.calls[0]!.grid as { right: number }).right - 16).toBeLessThanOrEqual(0.18 * 300);
  });
  it("sets it at the start over bars where even that gutter cannot hold it, and does nothing where no name waits for a place or the text cannot be measured", () => {
    const bars = stand(300);
    fitReferences(bars.chart, draw("Limit_of_nine_hundred_days", "bar"), { settings: {}, measure });
    expect(label(bars.calls)).toMatchObject({ position: "insideStartTop" });
    expect(fitReferences(stand(300).chart, buildChartOption({ type: "line", x: "month", series: [{ column: "n", label: "N" }], fields, rows }) as Record<string, unknown>, { settings: {}, measure })).toBeUndefined();
    expect(fitReferences(stand(300).chart, draw("x"), { settings: {} })).toBeUndefined();
  });
  it("says what it wrote, and nothing new the second time", () => {
    const one = stand(1200);
    const built = draw("Limit");
    const first = fitReferences(one.chart, built, { settings: {}, measure });
    const second = fitReferences(one.chart, built, { settings: {}, measure });
    expect(second).toBe(first);
    expect(one.calls).toHaveLength(1);
  });
});

describe("a reference line with no words", () => {
  it("asks for no gutter past the plot, which would stay an empty strip", () => {
    const fields = [new Field("day", new Utf8()), new Field("n", new Float64())];
    const rows = [{ day: "Mon", n: 3 }, { day: "Tue", n: 5 }];
    const drawn = (label?: string) => buildChartOption({ type: "line", x: "day", series: [{ column: "n", label: "Orders" }], fields, rows, references: [{ value: 4, ...(label === undefined ? {} : { label }) }], marks: { ink: { text: "#000", muted: "#555", surface: "#fff", empty: "#eee", edge: "#999", series: ["#123"] } } }) as { series: { markLine: { sfNames?: string[] } }[] };
    expect(drawn("").series[0]!.markLine.sfNames).toBeUndefined();
    expect(drawn("Limit").series[0]!.markLine.sfNames).toEqual(["Limit"]);
    expect(drawn().series[0]!.markLine.sfNames).toEqual(["4"]);
  });
});

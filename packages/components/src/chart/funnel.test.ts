import { Field, Float64, Utf8 } from "apache-arrow";
import { describe, expect, it } from "vitest";
import { FUNNEL_DETAILS, changeArrow, changeText, fitFunnel, funnelLines, funnelReading, funnelStages, percentText } from "./funnel.js";
import { labelNumber } from "./marks.js";
import { buildChartOption } from "./option.js";
import { readChart } from "./reading.js";

const write = labelNumber(undefined);
const items = (...values: (number | null)[]) => values.map((value, place) => ({ name: `Stage ${place + 1}`, value }));
const fields = [new Field("stage", new Utf8()), new Field("n", new Float64())];
const series = [{ column: "n", label: "Users" }];
const rows = [
  { stage: "Visited", n: 1000 },
  { stage: "Signed up", n: 620 },
  { stage: "Paid", n: 310 },
];
type Funnel = { series: { type: string; data: { name: string; value: number | null }[]; label: { formatter(point: { dataIndex: number }): string; show: boolean } }[]; yAxis: { data: string[]; inverse: boolean }; xAxis: { min: number; max: number } };

describe("funnelStages", () => {
  it("gives each stage its share of the one before and of the first, and the change", () => {
    const [first, second, third] = funnelStages(items(1000, 620, 310));
    expect(first).toMatchObject({ first: true, ofPrevious: null, ofFirst: null, change: null });
    expect(second!.ofPrevious).toBeCloseTo(0.62);
    expect(second!.change).toBeCloseTo(-0.38);
    expect(third!.ofPrevious).toBeCloseTo(0.5);
    expect(third!.ofFirst).toBeCloseTo(0.31);
  });
  it("shows a stage larger than the one before as over 100%", () => {
    const grown = funnelStages(items(1000, 1250))[1]!;
    expect(grown.ofPrevious).toBeCloseTo(1.25);
    expect(percentText(grown.ofPrevious!)).toBe("125%");
    expect(changeText(grown.change!)).toBe("+25%");
  });
  it("has no share after a zero or a gap, a zero stage of its own, and a single stage on its own", () => {
    const stages = funnelStages(items(100, 0, 40, null, 5));
    expect(stages[1]).toMatchObject({ ofPrevious: 0, ofFirst: 0, change: -1 });
    expect(stages[2]).toMatchObject({ ofPrevious: null, change: null });
    expect(stages[3]).toMatchObject({ value: null, ofPrevious: null });
    expect(stages[4]).toMatchObject({ ofPrevious: null });
    expect(funnelStages(items(7))).toEqual([{ name: "Stage 1", first: true, value: 7, ofPrevious: null, ofFirst: null, change: null }]);
    expect(funnelStages(items(0, 0))[1]).toMatchObject({ ofPrevious: null, ofFirst: null });
  });
});

describe("how a share is written", () => {
  it("writes 62%, 5.4% and a minus sign", () => {
    expect([percentText(0.62), percentText(0.054), percentText(1.25), percentText(0.0004)]).toEqual(["62%", "5.4%", "125%", "<0.1%"]);
    expect([changeText(-0.38), changeText(0.25), changeText(0)]).toEqual(["−38%", "+25%", "0%"]);
    expect([changeArrow(-0.59), changeArrow(0.25), changeArrow(0)]).toEqual(["↓59%", "↑25%", "→0%"]);
  });
});

describe("funnelLines", () => {
  const [first, second] = funnelStages(items(1000, 620));
  it("says the value, the share of the first, the share of the previous and the drop, most first", () => {
    // The second stage's share of the first and of the one before are one number: it is said once, beside the drop.
    expect(funnelLines(second!, "full", write).plain).toEqual(["620", "62% of first · −38%"]);
    const [, , third] = funnelStages(items(1000, 620, 310));
    expect(funnelLines(third!, "full", write).plain).toEqual(["310  31% of first", "50% of previous · −50%"]);
    expect(funnelLines(second!, "short", write).plain).toEqual(["620", "62% of previous"]);
    expect(funnelLines(second!, "compact", write).plain).toEqual(["620", "62% of prev."]);
    expect(funnelLines(second!, "minimal", write).plain).toEqual(["620  ↓38%"]);
  });
  it("names the first stage as the first, and puts the value in bold and the rest quietly", () => {
    expect(funnelLines(first!, "full", write).plain).toEqual(["1,000", "First stage"]);
    expect(funnelLines(second!, "full", write).rich).toEqual(["{v|620}", "{m|62% of first} {m|·} {m|−38%}"]);
  });
  it("keeps every level of detail shorter than the one before it", () => {
    const width = (detail: (typeof FUNNEL_DETAILS)[number]) => Math.max(...funnelLines(second!, detail, write).plain.map((line) => line.length));
    const widths = FUNNEL_DETAILS.map(width);
    expect(widths).toEqual([...widths].sort((a, b) => b - a));
  });
});

describe("a funnel as drawn", () => {
  const draw = (extra = {}) => buildChartOption({ type: "funnel", x: "stage", series, fields, rows, marks: { ink: { text: "#111", muted: "#555", surface: "#fff", empty: "#eee", edge: "#999", series: [] } }, ...extra }) as unknown as Funnel;

  it("is bars from zero, one row per stage in the order the rows come, never sorted by size", () => {
    const option = draw({ rows: [{ stage: "A", n: 5 }, { stage: "B", n: 30 }, { stage: "C", n: 1 }] });
    expect(option.series[0]).toMatchObject({ type: "bar", data: [{ name: "A", value: 5 }, { name: "B", value: 30 }, { name: "C", value: 1 }] });
    expect(option.yAxis).toMatchObject({ data: ["A", "B", "C"], inverse: true });
    expect(option.xAxis.min).toBe(0);
  });
  it("writes each stage's value and shares in its label", () => {
    const label = draw().series[0]!.label.formatter;
    expect(label({ dataIndex: 1 })).toBe("{v|620}\n{m|62% of first} {m|·} {m|−38%}");
    expect(label({ dataIndex: 2 })).toBe("{v|310}  {m|31% of first}\n{m|50% of previous} {m|·} {m|−50%}");
    expect(label({ dataIndex: 0 })).toBe("{v|1,000}\n{m|First stage}");
  });
  it("words and orders the stages by a `values` map, with a unit after the numbers", () => {
    const values = { order: ["Paid", "Visited", "Signed up"], labels: { Paid: "Paying", Visited: "Visited the site" }, colors: {} };
    const option = draw({ values, unit: "users" });
    expect(option.yAxis.data).toEqual(["Paying", "Visited the site", "Signed up"]);
    // Stages in the map's order: shares are of the stage before in that order.
    expect(option.series[0]!.label.formatter({ dataIndex: 1 })).toContain("{v|1,000 users}");
  });
  it("gives the value scale room for the longest bar's label", () => {
    expect(draw().xAxis.max).toBeGreaterThan(1000);
  });
  it("leaves its labels off with valueLabels none", () => {
    expect(draw({ marks: { valueLabels: "none" } }).series[0]!.label.show).toBe(false);
  });
});

describe("the funnel in words", () => {
  const read = (extra = {}) => readChart({ option: buildChartOption({ type: "funnel", x: "stage", series, fields, rows }), type: "funnel", x: "stage", measures: ["Users"], title: "Funnel", ...extra })!;
  it("adds each stage's shares to the table, and names the biggest drop", () => {
    const reading = read();
    expect(reading.table.rows.map((row) => [row.header, ...row.cells])).toEqual([
      ["Visited", "1,000 (First stage)"],
      ["Signed up", "620 (62% of first)"],
      ["Paid", "310 (50% of previous, 31% of first)"],
    ]);
    expect(reading.summary).toContain("Biggest drop: Signed up to Paid, −50%.");
  });
  it("names no drop for a funnel that never falls, and keeps a stage's pick", () => {
    expect(funnelReading([{ header: "A", cells: ["1"], pick: { value: 1 } }, { header: "B", cells: ["2"], pick: { value: 2 } }]).sentence).toBe("");
    expect(read().table.rows[1]!.pick).toMatchObject({ x: "Signed up", value: 620 });
  });
});

describe("fitFunnel", () => {
  const settings = { ink: undefined };
  const stand = (width: number, height: number) => {
    const calls: Record<string, unknown>[] = [];
    return {
      calls,
      chart: {
        getOption: () => ({}),
        convertToPixel: () => 0,
        getWidth: () => width + 120,
        getHeight: () => height,
        getModel: () => ({ getComponent: () => ({ coordinateSystem: { getRect: () => ({ x: 120, y: 8, width, height: height - 16 }) } }) }),
        setOption: (option: unknown) => calls.push(option as Record<string, unknown>),
      },
    };
  };
  const built = buildChartOption({ type: "funnel", x: "stage", series, fields, rows }) as unknown as Record<string, unknown>;
  const measure = (text: string) => text.length * 6;
  const detailOf = (calls: Record<string, unknown>[]) => (calls[0]!.series as { label: { formatter(point: { dataIndex: number }): string } }[])[0]!.label.formatter({ dataIndex: 1 });

  it("says everything where there is room, and less as the chart narrows, never cutting a label", () => {
    const wide = stand(900, 300);
    fitFunnel(wide.chart, built, { settings, measure });
    expect(detailOf(wide.calls)).toContain("62% of first");
    const medium = stand(260, 300);
    fitFunnel(medium.chart, built, { settings, measure });
    expect(detailOf(medium.calls)).not.toContain("of first");
    expect(detailOf(medium.calls)).toContain("62% of previous");
    const narrow = stand(120, 300);
    fitFunnel(narrow.chart, built, { settings, measure });
    expect(detailOf(narrow.calls)).not.toContain("\n");
  });
  it("writes two lines only where a row is tall enough, and sets the scale to leave room for the label", () => {
    const short = stand(900, 60);
    fitFunnel(short.chart, built, { settings, measure });
    expect(detailOf(short.calls)).not.toContain("\n");
    const tall = stand(900, 300);
    fitFunnel(tall.chart, built, { settings, measure });
    expect((tall.calls[0]!.xAxis as { max: number }).max).toBeGreaterThan(1000);
  });
  it("does nothing where it cannot measure, or for none", () => {
    const none = stand(900, 300);
    expect(fitFunnel(none.chart, built, { settings: { valueLabels: "none" }, measure })).toBeUndefined();
    expect(none.calls).toEqual([]);
  });
});

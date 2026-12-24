import { Field, Float64, TimestampMillisecond, Utf8 } from "apache-arrow";
import { describe, expect, it } from "vitest";
import { fitBarMarks } from "./bars.js";
import { fitChart } from "./fit.js";
import { type MarkChart, type MarkInk } from "./marks.js";
import { buildChartOption } from "./option.js";

const ink: MarkInk = { text: "#0C0D23", muted: "#565A78", surface: "#F0F0F2", empty: "#EEEEF1", edge: "#999999", series: ["#6A6BF4", "#C21725", "#079390"] };
const fields = [new Field("day", new Utf8()), new Field("plan", new Utf8()), new Field("n", new Float64())];
const series = [{ column: "n", label: "Orders" }];
const days = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const week = days.map((day, place) => ({ day, n: 100 + place * 40 }));
type Bars = { series: Record<string, any>[]; legend: { data?: string[] }; yAxis: Record<string, any>; xAxis: Record<string, any> };
const draw = (extra: Record<string, unknown> = {}) => buildChartOption({ type: "bar", x: "day", series, fields, rows: week, sort: "x", marks: { ink }, ...extra }) as unknown as Bars;

describe("value labels on bars, as built", () => {
  it("are off until the chart is laid out, and say each bar's value in the measure's format", () => {
    const bar = draw().series[0]!;
    expect(bar.label.show).toBe(false);
    expect(bar.label.position).toBe("top");
    expect(bar.label.formatter({ data: { n: 1240 } })).toBe("1,240");
    expect(bar.label.formatter({ data: { n: null } })).toBe("");
    expect(bar.label.formatter({ data: { n: 0 } })).toBe("0");
    expect(draw({ horizontal: true }).series[0]!.label.position).toBe("right");
    expect(draw({ yFormat: "currency", unit: "" }).series[0]!.label.formatter({ data: { n: 1240 } })).toBe("$1,240");
    expect(draw({ unit: "orders", marks: { ink, unit: "orders" } }).series[0]!.label.formatter({ data: { n: 7 } })).toBe("7 orders");
  });
  it("are not added to a chart that asks for none, or has no marks to carry them", () => {
    expect(draw({ marks: { ink, valueLabels: "none" } }).series[0]!.label).toBeUndefined();
    expect(draw({ marks: undefined }).series[0]!.label).toBeUndefined();
  });
  it("are not added to lines, a second scale, more than three grouped series or a band", () => {
    expect(draw({ type: "line" }).series[0]!.label).toBeUndefined();
    expect(draw({ series: [...series, { column: "n", label: "Rate", axis: "right" }] }).series[0]!.label).toBeUndefined();
    const split = draw({ splitBy: "plan", rows: week.flatMap((row) => ["A", "B", "C", "D"].map((plan) => ({ ...row, plan }))) });
    expect(split.series[0]!.label).toBeUndefined();
    expect(draw({ type: "bar", series: [{ column: "n", label: "A" }, { column: "n", label: "B", type: "line" }] }).series[0]!.label).toBeUndefined();
  });
  it("give each bar of a grouped chart of two or three series its own label, off until laid out", () => {
    const grouped = draw({ splitBy: "plan", rows: week.flatMap((row) => [{ ...row, plan: "A" }, { ...row, plan: "B" }]) });
    expect(grouped.series.map((one) => [one.name, one.sfMark, one.label.show, one.label.position])).toEqual([["A", "single", false, "top"], ["B", "single", false, "top"]]);
    expect(grouped.series[1]!.label.formatter({ data: { n: 1240 } })).toBe("1,240");
    expect(grouped.legend.data).toBeUndefined();
  });
  it("give a stack a hidden total series and its parts their labels, and keep the total out of the legend", () => {
    const rows = [
      { day: "Mon", plan: "A", n: 5 },
      { day: "Mon", plan: "B", n: 7 },
      { day: "Tue", plan: "A", n: 1 },
    ];
    const option = draw({ splitBy: "plan", stacked: true, rows });
    expect(option.series.map((one) => [one.name, one.sfMark])).toEqual([["B", "part"], ["A", "part"], ["Total", "total"]]);
    const total = option.series[2]!;
    expect(total).toMatchObject({ silent: true, tooltip: { show: false }, stack: option.series[0]!.stack, data: [["Mon", 0], ["Tue", 0]] });
    expect([total.label.formatter({ dataIndex: 0 }), total.label.formatter({ dataIndex: 1 })]).toEqual(["12", "1"]);
    expect(option.series[0]!.label.position).toBe("inside");
    expect(option.legend.data).toEqual(["B", "A"]);
  });
  it("put a stack's total at its end on its side", () => {
    const rows = [{ day: "Mon", plan: "A", n: 5 }, { day: "Mon", plan: "B", n: 7 }];
    const option = draw({ splitBy: "plan", stacked: true, rows, horizontal: true });
    expect(option.series[2]).toMatchObject({ label: { position: "right" }, data: [[0, "Mon"]] });
  });
});

/** A chart stand-in: a plot at (60, 20) of the size given, a linear value scale from zero to `top`, and `categories` bands across. `resize` changes its width. */
function stand(options: { width?: number; height?: number; top: number; categories: number; sideways?: boolean; plotY?: number; plotHeight?: number }) {
  const size = { width: options.width ?? 560, height: options.height ?? 300 };
  const plot = () => ({ x: 60, y: options.plotY ?? 20, width: size.width - 76, height: options.plotHeight ?? size.height - 60 });
  const calls: Record<string, any>[] = [];
  const chart: MarkChart = {
    getOption: () => ({}),
    getWidth: () => size.width,
    getHeight: () => size.height,
    getModel: () => ({ getComponent: () => ({ coordinateSystem: { getRect: plot } }) }),
    setOption: (option: unknown) => calls.push(option as Record<string, any>),
    convertToPixel: (finder, value) => {
      const area = plot();
      const bandSize = (options.sideways ? area.height : area.width) / options.categories;
      const along = "yAxisIndex" in finder ? "y" : "x";
      const isValue = options.sideways ? along === "x" : along === "y";
      if (!isValue) return (value as number) * bandSize + bandSize / 2;
      return options.sideways ? area.x + ((value as number) / options.top) * area.width : area.y + area.height - ((value as number) / options.top) * area.height;
    },
  };
  return { chart, calls, resize: (width: number) => (size.width = width) };
}
const measure = (text: string) => text.length * 7;
const labelled = (calls: Record<string, any>[]) => calls[0]!.series.map((one: Record<string, any>) => one.label?.show);

describe("fitBarMarks", () => {
  it("turns on the labels of seven bars that fit, and drops the value scale's numbers and lines, which they repeat", () => {
    const { chart, calls } = stand({ top: 400, categories: 7 });
    const built = draw() as unknown as Record<string, unknown>;
    expect(fitBarMarks(chart, built, { settings: { ink }, measure })).toMatch(/^single/);
    expect(labelled(calls)).toEqual([true]);
    expect(calls[0]!.yAxis).toMatchObject({ axisLabel: { show: false }, splitLine: { show: false } });
  });
  it("drops the scale's numbers and lines but never its title: with every bar labelled the axis title still says what the numbers are", () => {
    const { chart, calls } = stand({ top: 400, categories: 7 });
    const built = draw({ yTitle: "Average days late" }) as unknown as Record<string, unknown>;
    expect((built.yAxis as { name?: string }).name).toBe("Average days late");
    fitBarMarks(chart, built, { settings: { ink }, measure });
    // The pass patches the scale's numbers, lines and end; it names no `name` and does not hide the axis, so the title the build gave stays.
    expect(Object.keys(calls[0]!.yAxis).sort()).toEqual(["axisLabel", "max", "splitLine"]);
    expect(calls[0]!.yAxis.show).toBeUndefined();
  });
  it("prints the values of bars over months too: a time axis has the moments drawn for its categories, and its band is the least gap between them", () => {
    const months = ["2025-11-01", "2025-12-01", "2026-01-01", "2026-02-01", "2026-03-01", "2026-04-01"].map((day) => `${day}T00:00:00.000Z`);
    const built = buildChartOption({ type: "bar", x: "month", xGrain: "month", series, fields: [new Field("month", new TimestampMillisecond()), new Field("n", new Float64())], rows: months.map((month, place) => ({ month, n: 900 + place * 60 })), marks: { ink } }) as unknown as Record<string, unknown>;
    expect((built.xAxis as { type: string }).type).toBe("time");
    const { chart, calls } = stand({ top: 1400, categories: 6 });
    const first = Date.parse(months[0]!);
    const last = Date.parse(months[5]!);
    const plain = chart.convertToPixel;
    chart.convertToPixel = (finder, value) => ("xAxisIndex" in finder ? 60 + ((((value as number) - first) / (last - first)) * 440) : plain(finder, value));
    expect(fitBarMarks(chart, built, { settings: { ink }, measure })).toMatch(/^single/);
    expect(labelled(calls)).toEqual([true]);
  });
  it("keeps the scale where a reference line is read against it", () => {
    const { chart, calls } = stand({ top: 400, categories: 7 });
    const built = draw({ references: [{ value: 200, label: "Target" }] }) as unknown as Record<string, unknown>;
    fitBarMarks(chart, built, { settings: { ink }, measure });
    expect(calls[0]!.yAxis).toMatchObject({ axisLabel: { show: true }, splitLine: { show: true } });
  });
  it("prints the values of a chart whose tallest bar reaches exactly the top of its scale (120 on a scale of 120)", () => {
    const rows = [{ day: "North", n: 120 }, { day: "East", n: 95 }, { day: "South", n: 72 }, { day: "West", n: 40 }];
    // The plot of a real 978 by 300 chart, which is not a whole number of pixels: the headroom is exactly the label's room, and rounding must not take it.
    const { chart, calls } = stand({ top: 120, categories: 4, width: 978, height: 300, plotY: 21.959136962890625, plotHeight: 250.12258911132812 });
    expect(fitBarMarks(chart, draw({ rows, sort: undefined }) as unknown as Record<string, unknown>, { settings: { ink }, measure })).toMatch(/^single/);
    expect(labelled(calls)).toEqual([true]);
  });
  it("gives the tallest bar the headroom its label needs, so none is crowded out of the chart", () => {
    // The tallest bar (280) reaches 280/290 of the scale: a line of text and its gap do not fit above it.
    const { chart, calls } = stand({ top: 290, categories: 7 });
    fitBarMarks(chart, draw() as unknown as Record<string, unknown>, { settings: { ink }, measure });
    expect(calls[0]!.yAxis.max).toBeGreaterThan(280);
    expect(labelled(calls)).toEqual([true]);
  });
  it("puts no label on thirty bars, or on bars with labels wider than their bands, and leaves the chart as it was built", () => {
    const thirty = Array.from({ length: 30 }, (_, place) => ({ day: `D${place}`, n: 100 + place }));
    const crowd = stand({ top: 200, categories: 30 });
    expect(fitBarMarks(crowd.chart, draw({ rows: thirty }) as unknown as Record<string, unknown>, { settings: { ink }, measure })).toBe("off:count");
    expect(crowd.calls).toEqual([]);
    const narrow = stand({ width: 180, top: 400, categories: 7 });
    expect(fitBarMarks(narrow.chart, draw() as unknown as Record<string, unknown>, { settings: { ink }, measure })).toBe("off:band");
  });
  it("takes back what it did when a resize leaves no room, and does nothing where it cannot measure or has no colours", () => {
    const { chart, calls, resize } = stand({ top: 400, categories: 7 });
    const built = draw() as unknown as Record<string, unknown>;
    fitBarMarks(chart, built, { settings: { ink }, measure });
    expect(labelled(calls)).toEqual([true]);
    resize(180);
    expect(fitBarMarks(chart, built, { settings: { ink }, measure })).toBe("off:band");
    expect(calls[1]).toMatchObject({ series: [{ label: { show: false } }], yAxis: { axisLabel: { show: true }, splitLine: { show: true } } });
    expect(fitBarMarks(chart, built, { settings: { ink: undefined }, measure })).toBeUndefined();
    expect(fitBarMarks(chart, built, { settings: { ink, valueLabels: "none" }, measure })).toBeUndefined();
  });
  it("labels none when a value is negative", () => {
    const { chart, calls } = stand({ top: 400, categories: 7 });
    const built = draw({ rows: week.map((row, place) => (place === 2 ? { ...row, n: -5 } : row)) }) as unknown as Record<string, unknown>;
    expect(fitBarMarks(chart, built, { settings: { ink }, measure })).toBe("off:negative");
    expect(calls).toEqual([]);
  });
  it("prints the labels sideways, with the room past a bar's end measured across", () => {
    const { chart, calls } = stand({ top: 400, categories: 7, sideways: true, height: 320 });
    const built = draw({ horizontal: true }) as unknown as Record<string, unknown>;
    expect(fitBarMarks(chart, built, { settings: { ink }, measure })).toMatch(/^single/);
    expect(labelled(calls)).toEqual([true]);
    expect(calls[0]!.xAxis).toMatchObject({ axisLabel: { show: false } });
  });
  it("totals every stack and labels the parts that are big enough, with a colour that reads on each fill", () => {
    const rows = ["Mon", "Tue", "Wed"].flatMap((day, place) => [
      { day, plan: "A", n: 120 + place * 10 },
      { day, plan: "B", n: 3 },
    ]);
    const { chart, calls } = stand({ top: 300, categories: 3, height: 400 });
    const built = draw({ splitBy: "plan", stacked: true, rows, palette: ink.series, sort: "x" }) as unknown as Record<string, unknown>;
    expect(fitBarMarks(chart, built, { settings: { ink }, measure })).toMatch(/^stack\|t\|/);
    const [partA, partB, total] = calls[0]!.series;
    expect(total.label.show).toBe(true);
    // The big part carries its number; the three-unit part is too thin for a line of text and stays bare.
    expect(partA.label.show).toBe(true);
    expect(partA.label.formatter({ dataIndex: 0, data: { n: 120 } })).toBe("120");
    expect(partB.label.formatter({ dataIndex: 0, data: { n: 3 } })).toBe("");
  });
});

describe("fitBarMarks for stacks with a unit", () => {
  const rows = ["Mon", "Tue", "Wed"].flatMap((day, place) => [
    { day, plan: "A", n: 1200 + place * 10 },
    { day, plan: "B", n: 900 },
  ]);
  const drawn = (unit = "days") => draw({ splitBy: "plan", stacked: true, rows, palette: ink.series, sort: "x", unit, marks: { ink, unit } }) as unknown as Record<string, unknown>;
  it("writes the parts bare, and the total with the unit where it fits", () => {
    const { chart, calls } = stand({ top: 2500, categories: 3, height: 400 });
    expect(fitBarMarks(chart, drawn(), { settings: { ink, unit: "days" }, measure })).toMatch(/^stack\|t\|/);
    const [partA, , total] = calls[0]!.series;
    expect(partA.label.formatter({ dataIndex: 0, data: { n: 1200 } })).toBe("1,200");
    expect(total.label.formatter({ dataIndex: 0 })).toBe("2,100 days");
  });
  it("writes the total bare where its unit would not fit over the bar", () => {
    const { chart, calls } = stand({ top: 2500, categories: 3, width: 230, height: 400 });
    expect(fitBarMarks(chart, drawn(), { settings: { ink, unit: "days" }, measure })).toMatch(/^stack\|b\|/);
    const total = calls[0]!.series[2];
    expect(total.label.show).toBe(true);
    expect(total.label.formatter({ dataIndex: 0 })).toBe("2,100");
  });
});

describe("fitBarMarks for grouped bars", () => {
  const groups = ["Jan", "Feb", "Mar", "Apr", "May", "Jun"];
  const two = groups.flatMap((day, place) => [{ day, plan: "A", n: 300 + place * 40 }, { day, plan: "B", n: 500 + place * 10 }]);
  const built = (rows = two, extra: Record<string, unknown> = {}) => draw({ splitBy: "plan", rows, sort: "x", ...extra }) as unknown as Record<string, unknown>;

  it("prints a value on every bar where each label has the room between its bar's centre and its neighbour's", () => {
    const { chart, calls } = stand({ top: 700, categories: 6 });
    expect(fitBarMarks(chart, built(), { settings: { ink }, measure })).toMatch(/^group\|q\|/);
    expect(labelled(calls)).toEqual([true, true]);
    expect(calls[0]!.yAxis).toMatchObject({ axisLabel: { show: false }, splitLine: { show: false } });
  });
  it("labels only the highest and the lowest bar where the labels would touch the bars beside them", () => {
    // Five-character labels at seven pixels are 35px: bars of 6 groups over a 190px plot are 31px apart.
    const { chart, calls } = stand({ top: 700, categories: 6, width: 266 });
    const drawn = built();
    expect(fitBarMarks(chart, drawn, { settings: { ink }, measure })).toMatch(/^group\|q\|/);
    expect(labelled(calls)).toEqual([true, true]);
    const only = (drawn.series as { sfShow?: { only?: Set<number> } }[]).map((one) => [...(one.sfShow?.only ?? [])]);
    // The lowest is the first of plan A, the highest the last of plan B.
    expect(only).toEqual([[0], [5]]);
  });
  it("labels the bars a line marks as well, in their tone, and never two labels that touch", () => {
    const { chart } = stand({ top: 700, categories: 6, width: 266 });
    const drawn = built(two, { references: [{ value: 520, label: "Limit", emphasize: "above" }] });
    expect(fitBarMarks(chart, drawn, { settings: { ink }, measure })).toMatch(/^group/);
    const only = (drawn.series as { sfShow?: { only?: Set<number> } }[]).map((one) => [...(one.sfShow?.only ?? [])]);
    // Plan B passes 520 from Mar on (the highest, Jun, is one of them); the lowest of plan A stays.
    expect(only[0]).toContain(0);
    expect(only[1]).toContain(5);
  });
  it("prints a value on a limited number of bars where there are more than three series over eight groups, unless asked for all", () => {
    const eight = Array.from({ length: 9 }, (_, place) => `G${place}`);
    const rows = eight.flatMap((day, group) => ["A", "B", "C"].map((plan, place) => ({ day, plan, n: 100 + group * 3 + place * 7 })));
    const { chart } = stand({ top: 200, categories: 9, width: 1400 });
    const drawn = built(rows);
    expect(fitBarMarks(chart, drawn, { settings: { ink }, measure })).toMatch(/^group\|q\|[^|]*\|0\|/);
    expect(((drawn.series as { sfShow?: { only?: Set<number> } }[])[0]!.sfShow?.only ?? new Set()).size).toBeLessThan(9);
    expect(fitBarMarks(chart, built(rows), { settings: { ink, valueLabels: "all" }, measure })).toMatch(/^group/);
  });
  it("keeps the scale where a reference line is read against it, and puts the labels beside bars that run across", () => {
    const withLine = stand({ top: 700, categories: 6 });
    fitBarMarks(withLine.chart, built(two, { references: [{ value: 400, label: "Target" }] }), { settings: { ink }, measure });
    expect(withLine.calls[0]!.yAxis).toMatchObject({ axisLabel: { show: true } });
    const across = stand({ top: 700, categories: 6, sideways: true, height: 360 });
    expect(fitBarMarks(across.chart, built(two, { horizontal: true }), { settings: { ink }, measure })).toMatch(/^group/);
    expect(labelled(across.calls)).toEqual([true, true]);
  });
});

describe("a label that would sit on a reference line", () => {
  it("is lifted to just above the line, and the others stay where they are", () => {
    const { chart, calls } = stand({ top: 400, categories: 7 });
    const drawn = draw({ references: [{ value: 200, label: "Target" }] }) as unknown as Record<string, unknown>;
    expect(fitBarMarks(chart, drawn, { settings: { ink }, measure })).toMatch(/^single\|v\|2:/);
    const format = (calls[0]!.series[0].label.formatter) as (point: { data: { n: number }; dataIndex: number }) => string;
    // 180 ends 12px under the line: its label would lie across it. 140 and 220 are clear of it.
    expect(format({ data: { n: 180 }, dataIndex: 2 })).toBe("{up11|180}");
    expect(format({ data: { n: 140 }, dataIndex: 1 })).toBe("140");
    expect(format({ data: { n: 220 }, dataIndex: 3 })).toBe("220");
    expect(calls[0]!.series[0].label.rich.up11).toMatchObject({ padding: [0, 0, 11, 0], color: ink.text });
  });
});

describe("a stack with many small parts", () => {
  it("prints the number of a part only where it is a twelfth of the tallest stack", () => {
    const rows = ["Mon", "Tue"].flatMap((day) => [{ day, plan: "A", n: 500 }, { day, plan: "B", n: 40 }]);
    const { chart, calls } = stand({ top: 600, categories: 2, height: 600 });
    const built = draw({ splitBy: "plan", stacked: true, rows, palette: ink.series, sort: "x" }) as unknown as Record<string, unknown>;
    fitBarMarks(chart, built, { settings: { ink }, measure });
    const [partA, partB, total] = calls[0]!.series;
    expect(partA.label.formatter({ dataIndex: 0, data: { n: 500 } })).toBe("500");
    // 40 is 7% of 540: thick enough for a line of text here, but a sliver beside the stack.
    expect(partB.label.formatter({ dataIndex: 0, data: { n: 40 } })).toBe("");
    expect(total.label.show).toBe(true);
  });
});

describe("fitChart", () => {
  it("fits the labels, then the marks, and again while the marks change the plot, but never more than three times", () => {
    const { chart } = stand({ top: 400, categories: 7 });
    const built = draw() as unknown as Record<string, unknown>;
    let labels = 0;
    fitChart(chart, built, { type: "bar", settings: { ink }, measure }, () => labels++);
    // The first pass writes the marks, the second finds the same layout, so it stops.
    expect(labels).toBe(2);
    let none = 0;
    fitChart(chart, built, { type: "pie", settings: { ink }, measure }, () => none++);
    expect(none).toBe(1);
  });
});

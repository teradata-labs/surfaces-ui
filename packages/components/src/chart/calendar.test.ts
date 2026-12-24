import { Field, Float64, Int32, Utf8 } from "apache-arrow";
import { describe, expect, it } from "vitest";
import { calendarCategory } from "./calendar.js";
import { buildChartOption, RAW_X } from "./option.js";

type Row = Record<string, string | number | null>;
const text = [new Field("month_of_year", new Utf8()), new Field("period", new Utf8()), new Field("delay_days", new Float64())];
const measure = [{ column: "delay_days", label: "Days of delay" }];

// What a model wrote for a "this half against last half" chart: the month as "01".."06", the half-year as the split.
const halves: Row[] = [
  ...["01", "02", "03", "04", "05", "06"].map((m, at) => ({ month_of_year: m, period: "H1 2025", delay_days: [502, 790, 829, 555, 584, 282][at]! })),
  ...["01", "02", "03", "04", "05", "06"].map((m, at) => ({ month_of_year: m, period: "H1 2026", delay_days: [726, 1091, 1205, 727, 785, 824][at]! })),
];
// The engine sends the largest first when it was asked for the default bar order.
const bySize = [...halves].sort((a, b) => Number(b.delay_days) - Number(a.delay_days));

interface Drawn {
  dataset: { source: Row[] } | { source: Row[] }[];
  series: { name: string }[];
  xAxis: { data?: string[] };
}
const source = (option: Drawn): Row[] => (Array.isArray(option.dataset) ? option.dataset.flatMap((d) => d.source) : option.dataset.source);

describe("calendarCategory", () => {
  it("reads 01 to 12 in a month column as months, in calendar order", () => {
    const calendar = calendarCategory(["03", "02", "05", "04", "01", "06"], "month_of_year")!;
    expect(["03", "02", "05"].map((v) => calendar.name!(v))).toEqual(["Mar", "Feb", "May"]);
    expect(["03", "02", "01"].sort((a, b) => calendar.order(a) - calendar.order(b))).toEqual(["01", "02", "03"]);
  });

  it("reads a number from 1 to 12 in a month column the same way", () => {
    const calendar = calendarCategory([3, 1, 12], "month")!;
    expect([1, 12].map((v) => calendar.name!(v))).toEqual(["Jan", "Dec"]);
  });

  it("leaves 1 to 12 alone in a column that is not about months", () => {
    expect(calendarCategory(["01", "02", "03"], "week_no")).toBeUndefined();
    expect(calendarCategory([1, 2, 3], "priority")).toBeUndefined();
  });

  it("is not a month when one value is not (13, a blank, a word)", () => {
    expect(calendarCategory(["01", "13"], "month")).toBeUndefined();
    expect(calendarCategory(["01", "Q"], "month")).toBeUndefined();
  });

  it("orders month names and period codes without rewriting them", () => {
    const names = calendarCategory(["March", "Jan", "Feb"], "m")!;
    expect(names.name).toBeUndefined();
    expect(["March", "Jan", "Feb"].sort((a, b) => names.order(a) - names.order(b))).toEqual(["Jan", "Feb", "March"]);
    const periods = calendarCategory(["2026-01", "2025-12", "2025-Q4"], "period")!;
    expect(["2026-01", "2025-12", "2025-Q4"].sort((a, b) => periods.order(a) - periods.order(b))).toEqual(["2025-Q4", "2025-12", "2026-01"]);
  });

  it("is nothing with fewer than two values to order", () => {
    expect(calendarCategory(["03"], "month")).toBeUndefined();
  });
});

describe("a calendar category in a bar chart", () => {
  const draw = (rows: Row[], extra: Record<string, unknown> = {}) =>
    buildChartOption({ type: "bar", x: "month_of_year", splitBy: "period", series: measure, fields: text, rows, sort: "value", ...extra }) as unknown as Drawn;

  it("keeps the months in calendar order and names them, split by year, whatever order the rows arrive in", () => {
    const option = draw(bySize);
    const names = (key: string) => source(option).filter((row) => row.period === key).map((row) => row.month_of_year);
    expect(names("H1 2025")).toEqual(["Jan", "Feb", "Mar", "Apr", "May", "Jun"]);
    expect(names("H1 2026")).toEqual(["Jan", "Feb", "Mar", "Apr", "May", "Jun"]);
    expect(option.xAxis.data).toEqual(["Jan", "Feb", "Mar", "Apr", "May", "Jun"]);
    expect(option.series).toHaveLength(2);
  });

  it("sums and repeats nothing: the same rows come out, only in order", () => {
    const option = draw(bySize);
    expect(source(option)).toHaveLength(halves.length);
    expect(source(option).reduce((sum, row) => sum + Number(row.delay_days), 0)).toBe(halves.reduce((sum, row) => sum + Number(row.delay_days), 0));
  });

  it("keeps the month's own code for a click", () => {
    const row = source(draw(bySize)).find((one) => one.month_of_year === "Mar" && one.period === "H1 2026")!;
    expect(row[RAW_X]).toBe("03");
  });

  it("honours a size order the author asked for, but still writes the names", () => {
    const option = draw(bySize, { sortGiven: true });
    // Largest first (March), then February, May: the names, in size order, not calendar order.
    expect(option.xAxis.data).toEqual(["Mar", "Feb", "May", "Apr", "Jan", "Jun"]);
  });

  it("keeps a month order for an unsplit chart too", () => {
    const rows = halves.filter((row) => row.period === "H1 2026").sort((a, b) => Number(b.delay_days) - Number(a.delay_days));
    const option = buildChartOption({ type: "bar", x: "month_of_year", series: measure, fields: text, rows, sort: "value" }) as unknown as Drawn;
    expect(option.xAxis.data).toEqual(["Jan", "Feb", "Mar", "Apr", "May", "Jun"]);
  });

  it("writes a month number column of numbers as names", () => {
    const fieldsInt = [new Field("month", new Int32()), new Field("delay_days", new Float64())];
    const option = buildChartOption({ type: "bar", x: "month", series: measure, fields: fieldsInt, rows: [{ month: 3, delay_days: 5 }, { month: 1, delay_days: 9 }], sort: "value" }) as unknown as Drawn;
    expect(source(option).map((row) => row.month)).toEqual(["Jan", "Mar"]);
  });

  it("keeps YYYY-MM months in calendar order", () => {
    const fields = [new Field("month", new Utf8()), new Field("delay_days", new Float64())];
    const rows: Row[] = [{ month: "2025-03", delay_days: 9 }, { month: "2025-01", delay_days: 5 }, { month: "2024-12", delay_days: 7 }];
    const option = buildChartOption({ type: "bar", x: "month", series: measure, fields, rows, sort: "value" }) as unknown as Drawn;
    expect(option.xAxis.data).toEqual(["2024-12", "2025-01", "2025-03"]);
  });

  it("does not touch ordinary categories: bars are still largest first", () => {
    const fields = [new Field("region", new Utf8()), new Field("delay_days", new Float64())];
    const rows: Row[] = [{ region: "B", delay_days: 5 }, { region: "A", delay_days: 9 }];
    const option = buildChartOption({ type: "bar", x: "region", series: measure, fields, rows, sort: "value" }) as unknown as Drawn;
    expect(option.xAxis.data).toEqual(["A", "B"]);
  });
});

describe("a category with no value", () => {
  it("is drawn under its own name when the author sorts by x, as it is when sorted by size", () => {
    const fields = [new Field("label", new Utf8()), new Field("delay_days", new Float64())];
    const rows: Row[] = [{ label: null, delay_days: 3846 }, { label: "01 Jan", delay_days: 502 }];
    const option = buildChartOption({ type: "bar", x: "label", series: measure, fields, rows, sort: "x", sortGiven: true }) as unknown as Drawn;
    // In words, never "null", and last whatever its size or the order it came in.
    expect(source(option).map((row) => row.label)).toEqual(["01 Jan", "No value"]);
  });
});

describe("a month name with the number its author put before it", () => {
  it("is written as the name alone, in calendar order, when every value is a month with its own number", () => {
    for (const values of [["1 Jan", "2 Feb", "3 Mar"], ["01 Jan", "02 Feb", "03 Mar"], ["2025-01 Jan", "2025-02 Feb", "2025-03 Mar"], ["01. January", "02. February", "03. March"]]) {
      const calendar = calendarCategory([...values].reverse(), "month_label")!;
      expect(values.map((value) => calendar.name!(value))).toEqual([values[0]!.replace(/^.*?(?=[A-Za-z]+$)/, ""), values[1]!.replace(/^.*?(?=[A-Za-z]+$)/, ""), values[2]!.replace(/^.*?(?=[A-Za-z]+$)/, "")]);
      expect([...values].reverse().sort((a, b) => calendar.order(a) - calendar.order(b))).toEqual(values);
    }
  });
  it("is left as written when a number does not belong to its month, or a value is not a month", () => {
    expect(calendarCategory(["1 Feb", "2 Jan"], "label")).toBeUndefined();
    expect(calendarCategory(["1 Jan", "Q2"], "label")).toBeUndefined();
    expect(calendarCategory(["1 Jan"], "label")).toBeUndefined();
  });
  it("draws the bars of a split chart under the names alone", () => {
    const rows = ["01 Jan", "02 Feb", "03 Mar"].flatMap((month_of_year, at) => ["2025", "2026"].map((period) => ({ month_of_year, period, delay_days: 100 + at })));
    const option = buildChartOption({ type: "bar", x: "month_of_year", series: measure, fields: text, rows, splitBy: "period", sort: "x" }) as unknown as { xAxis: { data?: string[] } };
    expect(option.xAxis.data).toEqual(["Jan", "Feb", "Mar"]);
  });
});

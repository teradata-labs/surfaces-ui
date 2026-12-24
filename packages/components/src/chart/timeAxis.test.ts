import { describe, expect, it } from "vitest";
import { buildChartOption } from "./option.js";
import { isYearOverYear, timeAxisOptions, timeExtent, timeLabel, timeTickLabel, type TimeAxisContext } from "./timeAxis.js";
import { Field, Float64, TimestampMillisecond, Utf8 } from "apache-arrow";

const at = (iso: string) => Date.parse(`${iso}T00:00:00Z`);
/** The labels an axis writes for ticks that ECharts placed (their order is the tick index). */
const labels = (ticks: string[], context: TimeAxisContext) => ticks.map((tick, index) => timeTickLabel(at(tick), index, context));
const extent = (a: string, b: string) => ({ start: at(a), end: at(b) });

describe("time axis ticks", () => {
  it("reads January as Jan 2026, not 2026 (monthly data from January)", () => {
    expect(labels(["2026-01-01", "2026-02-01", "2026-03-01", "2026-04-01", "2026-05-01", "2026-06-01"], { grain: "month", ...extent("2026-01-01", "2026-06-01") })).toEqual(["{primary|Jan}\n{primary|2026}", "Feb", "Mar", "Apr", "May", "Jun"]);
  });

  it("marks the year start inside the axis, and the first tick says its year (Nov 2025 to Apr 2026)", () => {
    expect(labels(["2025-11-01", "2025-12-01", "2026-01-01", "2026-02-01", "2026-03-01", "2026-04-01"], { grain: "month", ...extent("2025-11-01", "2026-04-01") })).toEqual(["Nov\n2025", "Dec", "{primary|Jan}\n{primary|2026}", "Feb", "Mar", "Apr"]);
  });

  it("gives the first tick its year when no year start is in view (Mar to Aug 2026)", () => {
    expect(labels(["2026-03-01", "2026-04-01", "2026-05-01"], { grain: "month", ...extent("2026-03-01", "2026-08-01") })).toEqual(["Mar\n2026", "Apr", "May"]);
  });

  it("keeps a long run of months readable: every January is Jan YYYY", () => {
    expect(labels(["2024-10-01", "2025-01-01", "2025-04-01", "2026-01-01", "2026-04-01"], { grain: "month", ...extent("2024-10-01", "2026-09-01") })).toEqual(["Oct\n2024", "{primary|Jan}\n{primary|2025}", "Apr", "{primary|Jan}\n{primary|2026}", "Apr"]);
  });

  it("writes days across a year boundary with the year on the first tick and at the new year", () => {
    expect(labels(["2025-12-22", "2025-12-29", "2026-01-01", "2026-01-05", "2026-02-01"], { grain: "day", ...extent("2025-12-20", "2026-02-10") })).toEqual(["Dec 22\n2025", "29", "{primary|Jan}\n{primary|2026}", "5", "{primary|Feb}"]);
  });

  it("keeps the bare year where the ticks are years", () => {
    expect(labels(["2016-01-01", "2018-01-01", "2020-01-01"], { grain: "year", ...extent("2016-01-01", "2025-01-01") })).toEqual(["2016", "2018", "2020"]);
    // With no grain, ten years of data ticks in years too.
    expect(labels(["2016-01-01", "2018-01-01"], extent("2016-01-01", "2026-01-01"))).toEqual(["2016", "2018"]);
  });

  it("reads quarters as months, the first of each year with its year", () => {
    expect(labels(["2025-01-01", "2025-04-01", "2025-07-01", "2025-10-01", "2026-01-01"], { grain: "quarter", ...extent("2025-01-01", "2026-01-01") })).toEqual(["{primary|Jan}\n{primary|2025}", "Apr", "Jul", "Oct", "{primary|Jan}\n{primary|2026}"]);
  });

  it("with no grain, a span of months is read as months and a short span as days", () => {
    expect(timeTickLabel(at("2026-01-01"), 1, extent("2025-06-01", "2026-06-01"))).toBe("{primary|Jan}\n{primary|2026}");
    expect(timeTickLabel(at("2026-01-01"), 1, extent("2025-12-20", "2026-01-10"))).toBe("{primary|Jan}\n{primary|2026}");
    expect(timeTickLabel(at("2026-01-08"), 1, extent("2025-12-20", "2026-01-10"))).toBe("8");
  });

  it("writes hours as clock times and the first with its date", () => {
    expect(timeTickLabel(Date.parse("2026-03-05T09:00:00Z"), 0, { grain: "hour" })).toBe("09:00\nMar 5, 2026");
    expect(timeTickLabel(Date.parse("2026-03-05T12:00:00Z"), 1, { grain: "hour" })).toBe("12:00");
  });
});

describe("time labels", () => {
  it("names a moment in its grain, in full", () => {
    expect(timeLabel(at("2026-01-01"), "month")).toBe("Jan 2026");
    expect(timeLabel(at("2026-01-01"), "quarter")).toBe("Jan 2026");
    expect(timeLabel(at("2026-01-01"), "year")).toBe("2026");
    expect(timeLabel(at("2026-01-05"), "day")).toBe("Jan 5, 2026");
  });

  it("reads the extent of ISO text and epoch values, skipping what is not a time", () => {
    expect(timeExtent(["2026-03-01T00:00:00.000Z", null, "oops", at("2026-01-01")])).toEqual({ start: at("2026-01-01"), end: at("2026-03-01") });
    expect(timeExtent([])).toEqual({});
  });

  it("gives the pointer and tooltip the full month and year", () => {
    const axis = timeAxisOptions({ grain: "month" }) as { axisPointer: { label: { formatter: (p: { value: number | string }) => string } } };
    expect(axis.axisPointer.label.formatter({ value: at("2026-01-01") })).toBe("Jan 2026");
    expect(axis.axisPointer.label.formatter({ value: "2026-02-01T00:00:00.000Z" })).toBe("Feb 2026");
  });
});

describe("a chart's time axis", () => {
  const fields = [new Field("month", new TimestampMillisecond(), true), new Field("v", new TimestampMillisecond(), true)];
  const rows = ["2026-01-01", "2026-02-01", "2026-03-01"].map((day, i) => ({ month: `${day}T00:00:00.000Z`, v: i }));
  it("takes the tick text from the data's own extent and bucket", () => {
    const option = buildChartOption({ type: "bar", x: "month", series: [{ column: "v", label: "V" }], fields, rows, xGrain: "month", sort: "x" }) as unknown as { xAxis: { type: string; axisLabel: { formatter: (v: number, i: number) => string }; axisPointer: unknown } };
    expect(option.xAxis.type).toBe("time");
    expect(option.xAxis.axisLabel.formatter(at("2026-01-01"), 0)).toBe("{primary|Jan}\n{primary|2026}");
    expect(option.xAxis.axisPointer).toBeDefined();
  });
});

describe("months of one year drawn against other years", () => {
  const year = { grain: "month", ...extent("2026-01-01", "2026-12-01"), yearless: true } as const;
  it("names months and never a year", () => {
    expect(labels(["2026-01-01", "2026-02-01", "2026-03-01"], year)).toEqual(["Jan", "Feb", "Mar"]);
    expect(timeLabel(at("2026-01-01"), "month", true)).toBe("Jan");
    expect(timeLabel(at("2026-01-01"), "month")).toBe("Jan 2026");
  });
  it("is found only for a split by years over dates of one calendar year", () => {
    const one = extent("2026-01-01", "2026-12-01");
    expect(isYearOverYear(one, ["2025", "2026", "2025"])).toBe(true);
    expect(isYearOverYear(one, ["North", "South"])).toBe(false);
    expect(isYearOverYear(one, ["2026"])).toBe(false);
    expect(isYearOverYear(extent("2025-11-01", "2026-04-01"), ["2025", "2026"])).toBe(false);
    expect(isYearOverYear({}, ["2025", "2026"])).toBe(false);
  });
  it("shapes the axis of a chart split by year, and leaves a split by anything else alone", () => {
    const rows = ["2025", "2026"].flatMap((year) => [1, 2, 3].map((m) => ({ d: `2026-0${m}-01T00:00:00.000Z`, year, n: m * 10 })));
    const fields = [new Field("d", new TimestampMillisecond()), new Field("year", new Utf8()), new Field("n", new Float64())];
    const axis = (by: (row: (typeof rows)[number]) => string) => ((buildChartOption({ type: "bar", x: "d", xGrain: "month", splitBy: "year", series: [{ column: "n", label: "N" }], fields, rows: rows.map((row) => ({ ...row, year: by(row) })) }) as unknown as { xAxis: { axisLabel: { formatter(value: number, index: number): string } } }).xAxis.axisLabel.formatter(at("2026-01-01"), 0));
    expect(axis((row) => row.year)).toBe("Jan");
    expect(axis((row) => (row.year === "2025" ? "North" : "South"))).toBe("{primary|Jan}\n{primary|2026}");
  });
});

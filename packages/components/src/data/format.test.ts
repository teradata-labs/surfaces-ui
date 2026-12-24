import { DateDay, Decimal, Float64, Int64, TimeMicrosecond, TimeNanosecond, TimeSecond, TimestampMillisecond, Utf8 } from "apache-arrow";
import { describe, expect, it } from "vitest";
import { chartValue, displayCell, formatCell, formatCellAs, numericValue, sizedFormat } from "./format.js";

describe("numericValue", () => {
  it("reads a DECIMAL with its scale, not as the unscaled integer", () => {
    // Arrow hands a DECIMAL(18,2) of 7905583.12 over as 790558312.
    expect(numericValue(790558312n, new Decimal(2, 18, 64))).toBe(7905583.12);
    expect(numericValue(-5n, new Decimal(2, 18, 64))).toBe(-0.05);
    expect(chartValue(790558312n, new Decimal(2, 18, 64))).toBe(7905583.12);
  });

  it("passes other numbers through and keeps null", () => {
    expect(numericValue(42n, new Int64())).toBe(42);
    expect(numericValue(1.5, new Float64())).toBe(1.5);
    expect(numericValue(null, new Float64())).toBeNull();
  });
});

describe("readable dates", () => {
  const stamp = new TimestampMillisecond();
  const at = Date.UTC(2026, 2, 5, 14, 30, 45);

  it("writes a day, and a day with its time, in UTC", () => {
    expect(formatCellAs(at, stamp, { kind: "date" }).text).toBe("Mar 5, 2026");
    expect(formatCellAs(at, stamp, { kind: "datetime" }).text).toMatch(/^Mar 5, 2026, 2:30\sPM$/);
    expect(formatCellAs(Date.UTC(2026, 2, 5), new DateDay(), { kind: "date" }).text).toBe("Mar 5, 2026");
    // 23:30Z stays that day, whatever zone the viewer is in.
    expect(formatCellAs(Date.UTC(2026, 2, 5, 23, 30), stamp, { kind: "date" }).text).toBe("Mar 5, 2026");
    expect(formatCellAs(Date.UTC(2026, 2, 6, 0, 0), stamp, { kind: "date" }).text).toBe("Mar 6, 2026");
  });

  it("keeps the ISO form for iso-date and iso-datetime, and with no format", () => {
    expect(formatCellAs(at, stamp, { kind: "iso-date" }).text).toBe("2026-03-05");
    expect(formatCellAs(at, stamp, { kind: "iso-datetime" }).text).toBe("2026-03-05 14:30:45");
    expect(formatCellAs(at, stamp, undefined).text).toBe("2026-03-05 14:30:45");
    expect(displayCell(at, stamp, undefined).text).toBe("2026-03-05 14:30:45");
  });

  it("writes text that is an ISO date or date-time the same way, and leaves anything else as it is", () => {
    const text = new Utf8();
    expect(formatCellAs("2026-03-05", text, { kind: "date" }).text).toBe("Mar 5, 2026");
    expect(formatCellAs("2026-03-05T14:30:00Z", text, { kind: "date" }).text).toBe("Mar 5, 2026");
    expect(formatCellAs("2026-03-05T23:30:00Z", text, { kind: "date" }).text).toBe("Mar 5, 2026");
    expect(formatCellAs("2026-03-05 14:30:00", text, { kind: "datetime" }).text).toMatch(/^Mar 5, 2026, 2:30\sPM$/);
    expect(formatCellAs("2026-03-05T14:30:00.250+02:00", text, { kind: "datetime" }).text).toMatch(/^Mar 5, 2026, 12:30\sPM$/);
    // A date with no time has none to show.
    expect(formatCellAs("2026-03-05", text, { kind: "datetime" }).text).toBe("Mar 5, 2026");
    for (const odd of ["soon", "2026-02-30", "05/03/2026", "2026-03-05T25:00:00Z", ""]) expect(formatCellAs(odd, text, { kind: "date" }).text).toBe(odd);
    expect(formatCellAs("2026-03-05", text, { kind: "iso-date" }).text).toBe("2026-03-05");
    expect(formatCellAs(null, text, { kind: "date" }).isNull).toBe(true);
  });
});

describe("month", () => {
  const stamp = new TimestampMillisecond();

  it("writes the month alone, in UTC, from a timestamp, a date, ISO text and month text", () => {
    expect(formatCellAs(Date.UTC(2026, 3, 1), stamp, { kind: "month" }).text).toBe("Apr 2026");
    expect(formatCellAs(Date.UTC(2026, 3, 30, 23, 30), stamp, { kind: "month" }).text).toBe("Apr 2026");
    expect(formatCellAs(Date.UTC(2026, 3, 1), new DateDay(), { kind: "month" }).text).toBe("Apr 2026");
    const text = new Utf8();
    expect(formatCellAs("2026-04-01", text, { kind: "month" }).text).toBe("Apr 2026");
    expect(formatCellAs("2026-04-01T00:00:00Z", text, { kind: "month" }).text).toBe("Apr 2026");
    expect(formatCellAs("2026-04", text, { kind: "month" }).text).toBe("Apr 2026");
    expect(formatCellAs("2026-04", text, { kind: "month" }).numeric).toBe(false);
  });

  it("leaves anything that is not a month as it is, and a date keeps its day", () => {
    const text = new Utf8();
    for (const odd of ["soon", "2026-13", "2026-00", "26-04", ""]) expect(formatCellAs(odd, text, { kind: "month" }).text).toBe(odd);
    expect(formatCellAs("2026-04", text, { kind: "date" }).text).toBe("2026-04");
    expect(formatCellAs("2026-04-01", text, { kind: "date" }).text).toBe("Apr 1, 2026");
    expect(formatCellAs(null, text, { kind: "month" }).isNull).toBe(true);
  });
});

describe("labels and badges", () => {
  const text = new Utf8();
  const labels = { GOLD: "Gold", constructor: "Builder" };

  it("writes codes as words in plain text, keeping the value, and leaves unlisted values alone", () => {
    expect(formatCellAs("GOLD", text, { kind: "text", labels })).toMatchObject({ text: "Gold", raw: "GOLD", numeric: false });
    expect(formatCellAs("BRONZE", text, { kind: "text", labels })).toEqual({ text: "BRONZE", numeric: false, isNull: false });
    // An object's own names are not labels.
    expect(formatCellAs("toString", text, { kind: "text", labels }).text).toBe("toString");
    expect(formatCellAs("GOLD", text, { kind: "currency", labels }).text).toBe("GOLD");
  });

  it("makes a badge from a values map: its words, its tone or the colour slot of a category", () => {
    const values = { GOLD: { label: "Gold", tone: "warning" }, SILVER: { label: "Silver", color: 2 }, BRONZE: { color: 5 } } as const;
    expect(formatCellAs("GOLD", text, { kind: "badge", values })).toMatchObject({ text: "Gold", raw: "GOLD", badge: "warning" });
    expect(formatCellAs("GOLD", text, { kind: "badge", values }).slot).toBeUndefined();
    expect(formatCellAs("SILVER", text, { kind: "badge", values })).toMatchObject({ text: "Silver", badge: "neutral", slot: 2 });
    expect(formatCellAs("BRONZE", text, { kind: "badge", values })).toMatchObject({ text: "BRONZE", badge: "neutral", slot: 5 });
    expect(formatCellAs("PLATINUM", text, { kind: "badge", values })).toMatchObject({ text: "PLATINUM", badge: "neutral" });
    expect(formatCellAs("toString", text, { kind: "badge", values }).text).toBe("toString");
    // As text it gives the words and nothing else.
    expect(formatCellAs("GOLD", text, { kind: "text", values })).toMatchObject({ text: "Gold", numeric: false });
  });

  it("makes a badge with a label and a tone, neutral when none is given", () => {
    const format = { kind: "badge", labels, tones: { GOLD: "warning" } } as const;
    expect(formatCellAs("GOLD", text, format)).toMatchObject({ text: "Gold", raw: "GOLD", badge: "warning" });
    expect(formatCellAs("SILVER", text, format)).toMatchObject({ text: "SILVER", badge: "neutral" });
    expect(formatCellAs("SILVER", text, { kind: "badge" })).toMatchObject({ text: "SILVER", badge: "neutral" });
    expect(formatCellAs(null, text, format).badge).toBeUndefined();
    // The raw text is what export and copy use.
    expect(formatCell("GOLD", text).text).toBe("GOLD");
  });
});

describe("a time of day", () => {
  // DuckDB's TIME arrives as microseconds since midnight: 09:12:00 is 33,120,000,000.
  const micros = new TimeMicrosecond();

  it("is written as a time, never as the count a database keeps it in", () => {
    expect(formatCellAs(33_120_000_000n, micros, undefined).text).toMatch(/^9:12\sAM$/);
    expect(displayCell(33_120_000_000n, micros, undefined).text).toMatch(/^9:12\sAM$/);
    expect(formatCellAs(50_400_000_000n, micros, { kind: "datetime" }).text).toMatch(/^2:00\sPM$/);
    expect(formatCellAs(33_150_000_000n, micros, undefined).text).toMatch(/^9:12:30\sAM$/);
    expect(formatCellAs(33_120, new TimeSecond(), undefined).text).toMatch(/^9:12\sAM$/);
    expect(formatCellAs(33_120_000_000_000n, new TimeNanosecond(), undefined).text).toMatch(/^9:12\sAM$/);
  });

  it("keeps the database's own form for export and the viewer, and for a chart axis", () => {
    expect(formatCell(33_120_000_000n, micros).text).toBe("09:12:00");
    expect(chartValue(33_120_000_000n, micros)).toBe("09:12:00");
    expect(formatCellAs(33_120_000_000n, micros, { kind: "text" }).text).toBe("09:12:00");
  });

  it("is a time when it arrives as text, too", () => {
    expect(formatCellAs("09:12:00", new Utf8(), undefined).text).toMatch(/^9:12\sAM$/);
    expect(formatCellAs("17:45", new Utf8(), { kind: "datetime" }).text).toMatch(/^5:45\sPM$/);
    // Anything that is not a time of day is left alone.
    expect(formatCellAs("3:75", new Utf8(), undefined).text).toBe("3:75");
    expect(formatCellAs("24:00", new Utf8(), undefined).text).toBe("24:00");
    expect(formatCellAs("09:12:00", new Utf8(), { kind: "text" }).text).toBe("09:12:00");
  });
});

describe("decimals nobody asked for", () => {
  const money = new Float64();

  it("are left out of money and numbers that reach 1,000, the whole column alike", () => {
    const format = sizedFormat({ kind: "currency" }, 1_109_336.64)!;
    expect(formatCellAs(1_109_336.64, money, format).text).toBe("$1,109,337");
    expect(formatCellAs(420.5, money, format).text).toBe("$421");
    expect(formatCellAs(7, money, sizedFormat({ kind: "number" }, 5000))).toMatchObject({ text: "7" });
  });

  it("stay for small money, and wherever the author wrote them", () => {
    expect(formatCellAs(19.99, money, sizedFormat({ kind: "currency" }, 999.99)).text).toBe("$19.99");
    expect(sizedFormat({ kind: "currency", decimals: 2 }, 90_000)).toEqual({ kind: "currency", decimals: 2 });
    expect(sizedFormat({ kind: "percent" }, 5000)).toEqual({ kind: "percent" });
    expect(sizedFormat({ kind: "compact" }, 5000)).toEqual({ kind: "compact" });
  });

  it("leave a column with no format as it is", () => {
    expect(sizedFormat(undefined, 1_234_567.891)).toBeUndefined();
  });
});

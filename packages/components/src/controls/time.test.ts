import { describe, expect, it } from "vitest";
import { formatTime, hourCycleOf, isTime, offsetText, parseTime, zoneOffset, zoneText, zonedMoment, zonedParts } from "./time.js";

describe("times of day", () => {
  it("answers at once on a long run of spaces, and still reads a time with spaces around it", () => {
    const started = performance.now();
    expect(parseTime(`1${" ".repeat(200_000)}x`)).toBeUndefined();
    expect(performance.now() - started).toBeLessThan(200);
    expect(["  2:30 pm ", "12 a. m.", "9 P.M.", "2pm"].map(parseTime)).toEqual(["14:30", "00:00", "21:00", "14:00"]);
  });

  it("reads a time typed on either clock, and nothing from what is not one yet", () => {
    expect(["14:30", "1430", "9", "09.05", "2:30 pm", "2pm", "12 a.m.", "12PM", "2:30 P"].map(parseTime)).toEqual(["14:30", "14:30", "09:00", "09:05", "14:30", "14:00", "00:00", "12:00", "14:30"]);
    expect(["", "14:", "24:00", "12:60", "13pm", "0am", "soon", "1:2"].map(parseTime)).toEqual(Array(8).fill(undefined));
    expect([isTime("09:05"), isTime("9:05"), isTime("24:00")]).toEqual([true, false, false]);
  });

  it("writes a time on a 24-hour or a 12-hour clock", () => {
    expect(["00:00", "09:05", "12:00", "14:30", "23:59"].map((time) => formatTime(time, 12))).toEqual(["12:00 AM", "9:05 AM", "12:00 PM", "2:30 PM", "11:59 PM"]);
    expect(formatTime("14:30", 24)).toBe("14:30");
    expect(formatTime("2:3", 12)).toBe("2:3");
    expect([hourCycleOf("en-US"), hourCycleOf("en-GB"), hourCycleOf("de-DE")]).toEqual([12, 24, 24]);
  });
});

describe("time zones", () => {
  it("knows how far a zone is from UTC on a day, and says so", () => {
    expect(zoneOffset("America/Los_Angeles", new Date("2026-12-12T12:00:00Z"))).toBe(-480);
    expect(zoneOffset("America/Los_Angeles", new Date("2026-07-01T12:00:00Z"))).toBe(-420);
    expect(zoneOffset("Asia/Kolkata", new Date("2026-12-12T12:00:00Z"))).toBe(330);
    expect([offsetText(0), offsetText(330), offsetText(-480)]).toEqual(["UTC", "UTC+05:30", "UTC−08:00"]);
    expect(zoneText("America/Los_Angeles", new Date("2026-12-12T12:00:00Z"))).toBe("America/Los Angeles (UTC−08:00)");
    expect(zoneText("UTC")).toBe("UTC");
    expect(() => zoneOffset("Mars/Olympus", new Date())).toThrow();
  });

  it("turns a day and time on a zone's clock into the moment, and back", () => {
    expect(zonedMoment("2026-12-12", "14:30", "America/Los_Angeles")!.toISOString()).toBe("2026-12-12T22:30:00.000Z");
    expect(zonedMoment("2026-12-12", "02:15", "Asia/Kolkata")!.toISOString()).toBe("2026-12-11T20:45:00.000Z");
    expect(zonedParts(new Date("2026-12-12T22:30:00Z"), "Asia/Kolkata")).toEqual({ day: "2026-12-13", time: "04:00" });
    expect(zonedMoment("soon", "14:30", "UTC")).toBeUndefined();
  });

  it("reads a time around a change of clocks as that zone's clock would", () => {
    // The hour before the clocks go forward in Los Angeles (8 March 2026), and the hour after.
    expect(zonedMoment("2026-03-08", "01:30", "America/Los_Angeles")!.toISOString()).toBe("2026-03-08T09:30:00.000Z");
    expect(zonedMoment("2026-03-08", "03:30", "America/Los_Angeles")!.toISOString()).toBe("2026-03-08T10:30:00.000Z");
    expect(zonedParts(new Date("2026-03-08T10:30:00Z"), "America/Los_Angeles")).toEqual({ day: "2026-03-08", time: "03:30" });
  });
});

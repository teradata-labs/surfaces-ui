import { Field, Float64, Utf8 } from "apache-arrow";
import { contrast, presets, resolveColors, toOklab } from "@surfaces-ui/tokens";
import { describe, expect, it } from "vitest";
import { calmSeries, earlierSeries } from "./hues.js";
import { buildChartOption } from "./option.js";

const hueOf = (hex: string) => {
  const [, a, b] = toOklab(hex);
  return ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360;
};
const apart = (a: string, b: string) => {
  const gap = Math.abs(hueOf(a) - hueOf(b));
  return Math.min(gap, 360 - gap);
};

describe("calmSeries", () => {
  it("leaves out the colour that reads as the alert colour, on every preset in both modes, and keeps the order of the rest", () => {
    for (const preset of presets) {
      for (const mode of ["light", "dark"] as const) {
        const colors = resolveColors(preset[mode], preset.charts[mode]);
        const calm = calmSeries(colors.series, colors.danger);
        expect(calm.length, `${preset.name} ${mode}`).toBeGreaterThanOrEqual(6);
        for (const colour of calm.slice(0, 3)) expect(apart(colour, colors.danger), `${preset.name} ${mode} ${colour}`).toBeGreaterThan(20);
        expect(colors.series.filter((colour) => calm.includes(colour))).toEqual(calm);
      }
    }
  });
  it("never leaves fewer than two", () => {
    expect(calmSeries(["#C21725", "#C41827"], "#C21725")).toEqual(["#C21725", "#C41827"]);
  });
});

describe("earlierSeries", () => {
  it("is the earlier of two years, or the one named like a previous period, and nothing else", () => {
    expect(earlierSeries(["2026", "2025"])).toBe("2025");
    expect(earlierSeries(["Current", "Previous year"])).toBe("Previous year");
    expect(earlierSeries(["East", "West"])).toBeUndefined();
    expect(earlierSeries(["Previous", "Last year"])).toBeUndefined();
    expect(earlierSeries(["2024", "2025", "2026"])).toBeUndefined();
  });
});

describe("two periods compared", () => {
  const fields = [new Field("month", new Utf8()), new Field("year", new Utf8()), new Field("n", new Float64())];
  const rows = ["Jan", "Feb"].flatMap((month, i) => ["2026", "2025"].map((year, j) => ({ month, year, n: 10 + i + j })));
  type Drawn = { series: { name: string; itemStyle: { color: string } }[] };
  it("draws the earlier in the neutral grey, first, and the current one in the lead colour, not the theme's second colour", () => {
    const { series } = buildChartOption({ type: "bar", x: "month", splitBy: "year", series: [{ column: "n", label: "Orders" }], fields, rows, palette: ["#lead", "#second"], neutral: "#grey" }) as unknown as Drawn;
    expect(series.map((one) => [one.name, one.itemStyle.color])).toEqual([["2025", "#grey"], ["2026", "#lead"]]);
  });
  it("does nothing special for other splits, or when the page gave the values colours", () => {
    const regions = rows.map((row) => ({ ...row, year: row.year === "2025" ? "East" : "West" }));
    const split = (extra = {}, data = regions) => (buildChartOption({ type: "bar", x: "month", splitBy: "year", series: [{ column: "n", label: "Orders" }], fields, rows: data, palette: ["#lead", "#second"], neutral: "#grey", ...extra }) as unknown as Drawn).series.map((one) => one.itemStyle.color);
    expect(split()).toEqual(["#lead", "#second"]);
    expect(split({ splitColors: { "2025": "#p1", "2026": "#p2" } }, rows)).toEqual(["#p1", "#p2"]);
  });
  it("gives measures nobody coloured the theme's colours in order, so a bar and its legend agree", () => {
    const { series } = buildChartOption({ type: "bar", x: "month", series: [{ column: "n", label: "A" }, { column: "n", label: "B" }], fields, rows, palette: ["#lead", "#second"] }) as unknown as Drawn;
    expect(series.map((one) => one.itemStyle.color)).toEqual(["#lead", "#second"]);
  });
});

describe("the neutral grey", () => {
  it("is readable against every preset's surface (3:1), as a bar is", () => {
    for (const preset of presets) for (const mode of ["light", "dark"] as const) {
      const colors = resolveColors(preset[mode], preset.charts[mode]);
      expect(contrast(colors.hues.gray, colors.surface), `${preset.name} ${mode}`).toBeGreaterThanOrEqual(3);
    }
  });
});

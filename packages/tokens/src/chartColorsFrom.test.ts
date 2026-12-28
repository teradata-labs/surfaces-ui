import { describe, expect, it } from "vitest";
import { HUES, checkSeries, chartColorsFrom, chartColorsNear, colorDistance } from "./charts.js";
import { contrast } from "./color.js";
import { presets } from "./presets.js";

const grounds = {
  oxblood: { light: { accent: "#8A2E22", background: "#F2EEE3", surface: "#FAF7EF" }, dark: { accent: "#D9796B", background: "#1A1512", surface: "#231C18" } },
  amber: { light: { accent: "#8A5A00", background: "#F4F1E8", surface: "#FFFFFF" }, dark: { accent: "#F2A900", background: "#0B0F12", surface: "#111820" } },
  teal: { light: { accent: "#0B5D6B", background: "#F6F4EE", surface: "#FFFFFF" }, dark: { accent: "#5CC4D2", background: "#0C1416", surface: "#121C1F" } },
  yellow: { light: { accent: "#F4D40F", background: "#FFFFFF", surface: "#FFFFFF" }, dark: { accent: "#F4D40F", background: "#101010", surface: "#181818" } },
};

describe("chartColorsFrom", () => {
  it("leads with the theme's own accent, and the whole set passes the series check in both modes", () => {
    for (const [name, theme] of Object.entries(grounds)) {
      const charts = chartColorsFrom(theme);
      for (const mode of ["light", "dark"] as const) {
        const { series, sequential } = charts[mode];
        expect(series.length, name).toBeGreaterThanOrEqual(4);
        expect(sequential, name).toBe(series[0]);
        // The accent's own colour, or a step of it a mark can be seen in.
        expect(colorDistance(series[0]!, theme[mode].accent), `${name} ${mode}`).toBeLessThan(name === "yellow" && mode === "light" ? 60 : 1);
        expect(contrast(series[0]!, theme[mode].background), `${name} ${mode}`).toBeGreaterThanOrEqual(3);
        for (const ground of [theme[mode].background, theme[mode].surface]) expect(checkSeries(series, ground).filter((issue) => issue.severity === "error"), `${name} ${mode}`).toEqual([]);
        // No companion reads as the accent.
        for (const other of series.slice(1)) expect(colorDistance(series[0]!, other), `${name} ${mode} ${other}`).toBeGreaterThanOrEqual(15);
      }
      // One order of hues in both modes, so a series keeps its meaning when the mode changes.
      const names = (mode: "light" | "dark") => charts[mode].series.slice(1).map((color) => Object.entries(HUES).find(([, steps]) => steps[mode] === color)?.[0]);
      expect(names("light"), name).toEqual(names("dark"));
    }
  });

  it("passes for every preset's own colours", () => {
    for (const preset of presets) {
      const charts = chartColorsFrom(preset);
      for (const mode of ["light", "dark"] as const) expect(checkSeries(charts[mode].series, preset[mode].surface).filter((issue) => issue.severity === "error"), `${preset.name} ${mode}`).toEqual([]);
    }
  });

  it("gives a grey accent the nearest tested order", () => {
    const grey = { accent: "#444444", background: "#FFFFFF", surface: "#FFFFFF" };
    expect(chartColorsFrom({ light: grey, dark: { ...grey, accent: "#BBBBBB", background: "#111111", surface: "#111111" } })).toEqual(chartColorsNear("#444444"));
  });
});

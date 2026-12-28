import { describe, expect, it } from "vitest";
import { HUES, chartColors, chartColorsNear } from "./charts.js";

describe("chartColorsNear", () => {
  it("gives an accent the tested order that leads with its hue, from either mode's accent", () => {
    expect(chartColorsNear("#0B5D6B")).toEqual({ light: chartColors("Aurora", "light"), dark: chartColors("Aurora", "dark") });
    expect(chartColorsNear({ light: "#0066D6", dark: "#52A9FE" }).light).toEqual(chartColors("Classic", "light"));
    expect(chartColorsNear("#2E7D32").light.series[0]).toBe(HUES.green.light);
    expect(chartColorsNear("#C2185B").light.series[0]).toBe(HUES.magenta.light);
    expect(chartColorsNear("#D9480F").light.series[0]).toBe(HUES.orange.light);
    // No hue to follow.
    expect(chartColorsNear("#444444").light).toEqual(chartColors("Classic", "light"));
  });
});

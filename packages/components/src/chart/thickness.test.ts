import { describe, expect, it } from "vitest";
import { type MarkChart } from "./marks.js";
import { barThickness, fitBarThickness } from "./thickness.js";

describe("how thick a bar is drawn", () => {
  it("fills three fifths of its band alone, and bars side by side share three quarters with a small gap between", () => {
    expect(barThickness(100, 1, false)).toBe(60);
    expect(barThickness(100, 2, false)).toBeCloseTo((0.75 * 100) / 2.2);
    expect(barThickness(100, 3, false)).toBeCloseTo((0.75 * 100) / 3.4);
  });
  it("is never thicker than 96px upright or 36px across, and never thinner than 3px", () => {
    expect(barThickness(400, 1, false)).toBe(96);
    expect(barThickness(400, 1, true)).toBe(36);
    expect(barThickness(2, 1, false)).toBe(3);
    expect(barThickness(5, 3, false)).toBe(3);
  });
  it("is a real bar for 3, 6, 12 and 33 categories of one, two and three series in a plot 450, 900 or 1380px wide", () => {
    for (const plot of [450, 900, 1380]) {
      for (const count of [3, 6, 12, 33]) {
        for (const beside of [1, 2, 3]) {
          const band = plot / count;
          const size = barThickness(band, beside, false);
          // Never less than 60% of what its share of the band allows, unless the cap or the floor applies.
          const share = (beside > 1 ? 0.75 : 0.6) * band / (beside + 0.2 * (beside - 1));
          if (share >= 3 && share <= 96) expect(size).toBeCloseTo(share);
          expect(size).toBeGreaterThanOrEqual(3);
          expect(size).toBeLessThanOrEqual(96);
          // The group of bars is at most three quarters of the band, and at least three fifths of it where no cap applies.
          const group = size * beside + 0.2 * size * (beside - 1);
          if (share <= 96 && share >= 3) {
            expect(group).toBeLessThanOrEqual(0.75 * band + 1e-9);
            expect(group).toBeGreaterThanOrEqual(0.6 * band - 1e-9);
          }
        }
      }
    }
  });
});

/** A chart that lays its bands out evenly across a plot of the given width, and records what it was set to. */
function fake(width: number, bands: number) {
  const set: { series: { barMaxWidth?: number }[] }[] = [];
  const chart: MarkChart = {
    getOption: () => ({}),
    convertToPixel: (_finder, value) => (typeof value === "number" && value > 1e6 ? ((value - 1_700_000_000_000) / (30 * 86_400_000)) * (width / bands) : (value as number) * (width / bands)),
    setOption: (option) => set.push(option as (typeof set)[number]),
    getModel: () => ({ getComponent: () => ({ coordinateSystem: { getRect: () => ({ x: 0, y: 0, width, height: 200 }) } }) }),
  };
  return { chart, set };
}

describe("fitting bar thickness", () => {
  const built = (type: "category" | "time", rows: Record<string, unknown>[], extra: Record<string, unknown> = {}) => ({
    xAxis: { type },
    yAxis: { type: "value" },
    dataset: { source: rows },
    series: [{ type: "bar", encode: { x: "x", y: "y" } }, ...(extra.series as object[] ?? [])],
  });
  it("sizes a few bars in a wide plot by their band", () => {
    const { chart, set } = fake(450, 5);
    fitBarThickness(chart, built("category", [{ x: "a", y: 1 }]));
    expect(set[0]!.series[0]!.barMaxWidth).toBe(54);
  });
  it("keeps many bars on a time axis slim and not under 3px, from the least gap between moments", () => {
    for (const [count, width, least] of [[6, 600, 60], [33, 800, 14.5], [120, 600, 3]] as const) {
      const { chart, set } = fake(width, count);
      const rows = Array.from({ length: count }, (_, i) => ({ x: 1_700_000_000_000 + i * 30 * 86_400_000, y: 1 }));
      fitBarThickness(chart, built("time", rows));
      expect(set[0]!.series[0]!.barMaxWidth).toBeCloseTo(least, 0);
    }
  });
  it("sets the hidden total of a stack as well as its parts (a stack is as thick as the last of them says), counts a stack once, and leaves out what is not a bar", () => {
    const { chart, set } = fake(300, 3);
    fitBarThickness(chart, { ...built("category", []), series: [{ type: "bar", stack: "s", encode: {} }, { type: "bar", stack: "s", encode: {} }, { type: "bar", stack: "s", sfMark: "total", silent: true }, { type: "line" }] });
    expect(set[0]!.series).toEqual([{ barWidth: 60, barMaxWidth: 60, barGap: "20%" }, { barWidth: 60, barMaxWidth: 60, barGap: "20%" }, { barWidth: 60, barMaxWidth: 60, barGap: "20%" }, {}]);
  });
  it("does nothing for a chart without bars", () => {
    const { chart, set } = fake(300, 3);
    expect(fitBarThickness(chart, { ...built("category", []), series: [{ type: "line" }] })).toBeUndefined();
    expect(set).toEqual([]);
  });
});

import { describe, expect, it } from "vitest";
import { type MarkChart } from "./marks.js";
import { barThickness, fitBarThickness } from "./thickness.js";

describe("how thick a bar is drawn", () => {
  it("is three fifths of its band, so a few bars in a wide chart are deliberate and many stay slim", () => {
    expect(barThickness(100, 1, false)).toBe(60);
    expect(barThickness(24, 1, false)).toBeCloseTo(14.4);
    expect(barThickness(100, 2, false)).toBe(30);
  });
  it("is never thicker than 72px upright or 28px across, and never thinner than 3px", () => {
    expect(barThickness(400, 1, false)).toBe(72);
    expect(barThickness(400, 1, true)).toBe(28);
    expect(barThickness(2, 1, false)).toBe(3);
    expect(barThickness(5, 3, false)).toBe(3);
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
  it("leaves out what is not a bar, and bars that are one stack count once", () => {
    const { chart, set } = fake(300, 3);
    fitBarThickness(chart, { ...built("category", []), series: [{ type: "bar", stack: "s", encode: {} }, { type: "bar", stack: "s", encode: {} }, { type: "bar", stack: "s", sfMark: "total", silent: true }, { type: "line" }] });
    expect(set[0]!.series).toEqual([{ barMaxWidth: 60 }, { barMaxWidth: 60 }, {}, {}]);
  });
  it("does nothing for a chart without bars", () => {
    const { chart, set } = fake(300, 3);
    expect(fitBarThickness(chart, { ...built("category", []), series: [{ type: "line" }] })).toBeUndefined();
    expect(set).toEqual([]);
  });
});

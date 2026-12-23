import { Field, Float64, Utf8 } from "apache-arrow";
import { contrast, defaultTheme, presets, resolveColors } from "@surfaces-ui/tokens";
import { describe, expect, it } from "vitest";
import { emptyCells, fitHeat, heatLabel, heatLegend, rampAt } from "./heat.js";
import { type MarkInk } from "./marks.js";
import { buildChartOption } from "./option.js";
import { readChart } from "./reading.js";

const colors = resolveColors(defaultTheme.light, defaultTheme.charts.light);
const ink: MarkInk = { text: colors.text, muted: colors.muted, surface: colors.surface, empty: colors.fill[3], edge: colors.borderStrong, series: colors.series };
const fields = [new Field("day", new Utf8()), new Field("region", new Utf8()), new Field("n", new Float64())];
const series = [{ column: "n", label: "Orders" }];
const rows = [
  { day: "Mon", region: "North", n: 10 },
  { day: "Tue", region: "North", n: 220 },
  { day: "Mon", region: "South", n: 120 },
];
type Heat = { series: { data: unknown[][]; label: { formatter(point: { value: unknown[] }): string; show: boolean; rich?: Record<string, { color: string }> }; itemStyle?: Record<string, unknown> }[]; visualMap: Record<string, unknown> };
const draw = (extra = {}) => buildChartOption({ type: "heatmap", x: "day", splitBy: "region", series, fields, rows, ramp: colors.sequential, marks: { ink }, ...extra }) as unknown as Heat;

describe("rampAt", () => {
  const ramp = ["#000000", "#808080", "#FFFFFF"];
  it("is the ramp's first stop at the least, its last at the most, and mixes between", () => {
    expect([rampAt(ramp, 0, 0, 10), rampAt(ramp, 10, 0, 10), rampAt(ramp, 5, 0, 10), rampAt(ramp, 2.5, 0, 10)]).toEqual(["#000000", "#FFFFFF", "#808080", "#404040"]);
  });
  it("holds a value past the scale at its end, and a scale of one value at the first stop", () => {
    expect([rampAt(ramp, -5, 0, 10), rampAt(ramp, 50, 0, 10), rampAt(ramp, 3, 3, 3)]).toEqual(["#000000", "#FFFFFF", "#000000"]);
    expect(rampAt([], 1, 0, 1)).toBeUndefined();
  });
});

describe("emptyCells", () => {
  it("lists the places no row fills, and a place whose row has no number", () => {
    expect(emptyCells(2, 2, [[0, 0, 5], [1, 1, null]], -1)).toEqual([[1, 0, -1], [0, 1, -1], [1, 1, -1]]);
    expect(emptyCells(1, 1, [[0, 0, 0]], -1)).toEqual([]);
  });
});

describe("a heat map's cells", () => {
  it("are drawn from the rows, with the places no row fills as a series of their own on a neutral ground with a dashed edge", () => {
    const option = draw();
    expect(option.series[0]!.data).toEqual([[0, 0, 10], [1, 0, 220], [0, 1, 120]]);
    expect(option.series[1]).toMatchObject({ type: "heatmap", silent: true, data: [[1, 1, expect.any(Number)]], itemStyle: { color: ink.empty, borderType: "dashed" } });
    // The empty cell's value lies under the scale, which the legend's library paints in the out-of-range colour.
    expect((option.series[1]!.data[0]![2] as number) < 0).toBe(true);
    expect(option.visualMap).toMatchObject({ outOfRange: { color: [ink.empty] } });
  });
  it("are hatched, so a gap is never told from the faintest step of the ramp by colour alone: the hatch reads on the neutral ground in every preset and mode", () => {
    const empty = draw().series[1]! as unknown as { sfMark: string; itemStyle: { decal: { color: string }; borderColor: string } };
    expect(empty.sfMark).toBe("empty");
    expect(empty.itemStyle.decal).toMatchObject({ symbol: "rect", color: ink.muted });
    expect(empty.itemStyle.borderColor).toBe(ink.muted);
    expect(draw().series[0]!.itemStyle).toBeUndefined();
    for (const preset of presets) {
      for (const mode of ["light", "dark"] as const) {
        const c = resolveColors(preset[mode], preset.charts[mode]);
        expect(contrast(c.muted, c.fill[3]), `${preset.name} ${mode}: the hatch on the empty ground`).toBeGreaterThanOrEqual(3);
        // The ground itself is as close to the faintest step as colour can say, which is why it is not left to colour.
        expect(contrast(c.fill[3], c.sequential[0]!)).toBeLessThan(3);
      }
    }
  });
  it("say their number in the colour that reads on the cell, or nothing where none does, and a dash where there is none", () => {
    const label = draw().series[0]!.label;
    const text = label.formatter({ value: [0, 0, 10] });
    const style = /^\{(c\d+)\|10\}$/.exec(text)?.[1];
    expect(style).toBeDefined();
    const fill = rampAt(colors.sequential, 10, 0, 220)!;
    expect(contrast(label.rich![style!]!.color, fill)).toBeGreaterThanOrEqual(4.5);
    expect(label.formatter({ value: [1, 1, null] })).toBe("{m|–}");
    expect(draw().series[1]!.label).toMatchObject({ formatter: "–" });
  });
  it("read at 4.5:1 on every step of the ramp in both modes", () => {
    for (const mode of ["light", "dark"] as const) {
      const c = resolveColors(defaultTheme[mode], defaultTheme.charts[mode]);
      const cells = Array.from({ length: 21 }, (_, place) => [place, 0, place * 10]);
      const label = heatLabel({ data: cells, ramp: c.sequential, min: 0, max: 200, settings: { ink: { ...ink, text: c.text, surface: c.surface } } }) as { rich: Record<string, { color: string }>; formatter(point: { value: unknown[] }): string };
      for (const cell of cells) {
        const style = /^\{(c\d+)\|/.exec(label.formatter({ value: cell }))?.[1];
        expect(style, `${mode} ${cell[2]}`).toBeDefined();
        expect(contrast(label.rich[style!]!.color, rampAt(c.sequential, cell[2]!, 0, 200)!)).toBeGreaterThanOrEqual(4.5);
      }
    }
  });
  it("read at 4.5:1 on their own cell in every preset and mode, on a page's ground and a card's, or are left out", () => {
    for (const preset of presets) {
      for (const mode of ["light", "dark"] as const) {
        const c = resolveColors(preset[mode], preset.charts[mode]);
        // The ink a chart is given on each ground it can sit on: the theme's own surface, and the page's (a pane is lighter or darker than the page).
        const grounds = { surface: c.surface, page: preset[mode].background };
        for (const [ground, surface] of Object.entries(grounds)) {
          const cells = Array.from({ length: 41 }, (_, place) => [place, 0, place * 5]);
          const label = heatLabel({ data: cells, ramp: c.sequential, min: 0, max: 200, settings: { ink: { ...ink, text: c.text, surface } } }) as { rich: Record<string, { color: string }>; formatter(point: { value: unknown[] }): string };
          for (const cell of cells) {
            const style = /^\{(c\d+)\|/.exec(label.formatter({ value: cell }))?.[1];
            // A cell no ink reads on has no number, never a faint one.
            if (!style) continue;
            expect(contrast(label.rich[style]!.color, rampAt(c.sequential, cell[2]!, 0, 200)!), `${preset.name} ${mode} ${ground} ${cell[2]}`).toBeGreaterThanOrEqual(4.5);
          }
          // And the cells that carry a number are most of them: the rule leaves out the exception, not the chart.
          expect(cells.filter((cell) => /^\{c\d+\|/.test(label.formatter({ value: cell }))).length, `${preset.name} ${mode} ${ground}`).toBeGreaterThanOrEqual(36);
        }
      }
    }
  });
  it("write the numbers in the measure's format, with its unit", () => {
    const text = (extra = {}) => draw(extra).series[0]!.label.formatter({ value: [1, 0, 220] }).replace(/\{c\d+\|(.*)\}/, "$1");
    expect([text(), text({ unit: "orders", marks: { ink, unit: "orders" } })]).toEqual(["220", "220 orders"]);
  });
});

describe("a heat map's legend", () => {
  it("names its two ends and which is more, over a bar of the ramp", () => {
    const legend = draw().visualMap;
    expect(legend).toMatchObject({ type: "continuous", min: 0, max: 220, text: ["More: 220", "Less: 0"], inRange: { color: colors.sequential } });
  });
  it("starts at zero unless a value is lower, and writes the unit", () => {
    expect(heatLegend({ min: -4, max: 9, settings: { unit: "days" } }).text).toEqual(["More: 9 days", "Less: -4 days"]);
  });
});

describe("a heat map in words", () => {
  it("says an empty cell is a dash", () => {
    const reading = readChart({ option: draw() as unknown as Record<string, unknown>, type: "heatmap", x: "day", splitBy: "region", measures: ["Orders"], title: "Heat" })!;
    expect(reading.table.rows.map((row) => [row.header, ...row.cells])).toEqual([["Mon", "10", "120"], ["Tue", "220", "–"]]);
  });
});

describe("fitHeat", () => {
  const stand = (width: number, height: number, chartWidth = width + 100) => {
    const calls: Record<string, unknown>[] = [];
    return {
      calls,
      chart: {
        getOption: () => ({}),
        convertToPixel: () => 0,
        getWidth: () => chartWidth,
        getHeight: () => height,
        getModel: () => ({ getComponent: () => ({ coordinateSystem: { getRect: () => ({ x: 60, y: 10, width, height }) } }) }),
        setOption: (option: unknown) => calls.push(option as Record<string, unknown>),
      },
    };
  };
  const built = draw() as unknown as Record<string, unknown>;
  const measure = (text: string) => text.length * 6;
  const shown = (calls: Record<string, unknown>[]) => (calls[0]!.series as { label: { show: boolean } }[])[0]!.label.show;

  it("prints the numbers where a cell has room for the widest of them, and nowhere else", () => {
    const roomy = stand(600, 200);
    fitHeat(roomy.chart, built, { settings: { ink }, measure });
    expect(shown(roomy.calls)).toBe(true);
    const tight = stand(30, 200);
    fitHeat(tight.chart, built, { settings: { ink }, measure });
    expect(shown(tight.calls)).toBe(false);
    const flat = stand(600, 12);
    fitHeat(flat.chart, built, { settings: { ink }, measure });
    expect(shown(flat.calls)).toBe(false);
  });
  it("shows its labels at once: a label that fades in is drawn faint for most of a second, which a reader (or a screenshot) taking the page then finds unreadable", () => {
    const roomy = stand(600, 200);
    fitHeat(roomy.chart, built, { settings: { ink }, measure });
    expect((roomy.calls[0]!.series as { animation?: boolean }[]).map((one) => one.animation)).toEqual([false, false]);
  });
  it("prints none with valueLabels none, and shortens the legend to the chart", () => {
    const off = stand(600, 200);
    fitHeat(off.chart, built, { settings: { ink, valueLabels: "none" }, measure });
    expect(shown(off.calls)).toBe(false);
    const phone = stand(250, 200, 300);
    fitHeat(phone.chart, built, { settings: { ink }, measure });
    const legend = phone.calls[0]!.visualMap as { itemHeight: number; text: string[] };
    expect(legend.itemHeight).toBeLessThan(160);
    expect(legend.text).toEqual(["More: 220", "Less: 0"]);
  });
});

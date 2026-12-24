import { Field, Float64, Utf8 } from "apache-arrow";
import { contrast, defaultTheme, presets, resolveColors } from "@surfaces-ui/tokens";
import { describe, expect, it } from "vitest";
import { emptyCells, fitHeat, heatLabel, heatLegend, heatValuesShown, rampAt } from "./heat.js";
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
  it("write the bare number in the measure's format: the unit is said once, in the legend", () => {
    const text = (extra = {}) => draw(extra).series[0]!.label.formatter({ value: [1, 0, 220] }).replace(/\{c\d+\|(.*)\}/, "$1");
    expect([text(), text({ unit: "orders", marks: { ink, unit: "orders" } })]).toEqual(["220", "220"]);
    expect(draw({ unit: "orders", marks: { ink, unit: "orders" } }).visualMap.text).toEqual(["More: 220 orders", "Less: 0 orders"]);
  });
});

describe("a heat map's categories", () => {
  const monthly = (months: string[], extra = {}) =>
    buildChartOption({ type: "heatmap", x: "month", splitBy: "region", series, fields: [new Field("month", new Utf8()), ...fields.slice(1)], rows: months.flatMap((month, i) => [{ month, region: "North", n: 10 + i }]), ramp: colors.sequential, marks: { ink }, ...extra }) as unknown as { xAxis: { data: string[] }; yAxis: { data: string[] } };
  it("name dates that fall on the 1st as months, which the axis writes as \"Jan 2025\" and never tilts", () => {
    expect(monthly(["2025-01-01", "2025-02-01", "2025-03-01"]).xAxis.data).toEqual(["2025-01", "2025-02", "2025-03"]);
    expect(monthly(["2025-01-01T00:00:00.000Z", "2025-02-01T00:00:00.000Z"]).xAxis.data).toEqual(["2025-01", "2025-02"]);
    // Days stay days.
    expect(monthly(["2025-01-01", "2025-01-02"]).xAxis.data).toEqual(["2025-01-01", "2025-01-02"]);
  });
  it("keep calendar order for month names and month numbers, and write numbers as names", () => {
    expect(monthly(["Mar", "Jan", "Feb"]).xAxis.data).toEqual(["Jan", "Feb", "Mar"]);
    expect(monthly(["3", "1", "2"], { x: "month" }).xAxis.data).toEqual(["Jan", "Feb", "Mar"]);
  });
  it("write the rows of a heat map that are months as words too", () => {
    const option = buildChartOption({ type: "heatmap", x: "region", splitBy: "day", series, fields, rows: [{ day: "2025-01", region: "N", n: 1 }, { day: "2025-02", region: "N", n: 2 }], ramp: colors.sequential, marks: { ink } }) as unknown as { yAxis: { data: string[] } };
    expect(option.yAxis.data).toEqual(["Jan 2025", "Feb 2025"]);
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
  it("writes the numbers a size smaller, down to 11px, where the usual size does not fit, and says when none fits", () => {
    // "220" is 18px at 12px and 16.5px at 11px; a cell of 22px takes the second with its 2px margins, not the first with 4px ones.
    const small = stand(44, 200);
    fitHeat(small.chart, built, { settings: { ink }, measure });
    expect((small.calls[0]!.series as { label: { show: boolean; fontSize: number } }[])[0]!.label).toMatchObject({ show: true, fontSize: 11 });
    expect(heatValuesShown(small.chart)).toBe(true);
    const none = stand(24, 200);
    fitHeat(none.chart, built, { settings: { ink }, measure });
    expect(heatValuesShown(none.chart)).toBe(false);
  });
  it("shows its labels at once: a label that fades in is drawn faint for most of a second, which a reader (or a screenshot) taking the page then finds unreadable", () => {
    const roomy = stand(600, 200);
    fitHeat(roomy.chart, built, { settings: { ink }, measure });
    expect((roomy.calls[0]!.series as { animation?: boolean }[]).map((one) => one.animation)).toEqual([false, false]);
  });
  it("writes the bare number in a cell, and the compact one where only that fits, never the unit", () => {
    const wide = buildChartOption({ type: "heatmap", x: "day", splitBy: "region", series, fields, rows: rows.map((row) => ({ ...row, n: row.n * 40 })), ramp: colors.sequential, marks: { ink, unit: "days" } }) as unknown as Record<string, unknown>;
    // "8,800" is 5 characters: 30 + 8 px; the cells are 35 wide, so only "8.8K" (24 + 8) fits.
    const tight = stand(70, 200);
    fitHeat(tight.chart, wide, { settings: { ink, unit: "days" }, measure });
    const patched = (tight.calls[0]!.series as { label: { show: boolean; formatter?: (point: { value: unknown[] }) => string } }[])[0]!.label;
    expect(patched.show).toBe(true);
    expect(patched.formatter!({ value: [1, 0, 8800] })).toMatch(/8\.8K/);
    expect(patched.formatter!({ value: [1, 0, 8800] })).not.toContain("days");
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

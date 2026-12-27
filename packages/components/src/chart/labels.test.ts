import { describe, expect, it } from "vitest";
import { type LabelChart, fitCategoryLabels, fitCellLabels, wrapLabel } from "./labels.js";

// Seven units a character: enough to tell a label that fits from one that does not.
const measure = (text: string) => text.length * 7;

describe("wrapLabel", () => {
  it("leaves a label that fits as it is", () => {
    expect(wrapLabel("Germany", 60, measure)).toBe("Germany");
  });

  it("breaks at spaces, filling each line", () => {
    expect(wrapLabel("3 products", 60, measure)).toBe("3\nproducts");
    expect(wrapLabel("North West region", 80, measure)).toBe("North West\nregion");
  });

  it("never cuts a word: a label with a word wider than the band is left whole", () => {
    expect(wrapLabel("Germany", 30, measure)).toBe("Germany");
    expect(wrapLabel("4 products", 40, measure)).toBe("4 products");
  });
});

/** A chart with a category axis whose bands are `band` wide, recording what it is told to set. */
function chart(band: number, extra: Record<string, unknown> = {}, axisLabel: Record<string, unknown> = {}) {
  const set: { xAxis: { axisLabel: { formatter(value: unknown): string } } }[] = [];
  const fake: LabelChart = {
    getOption: () => ({ xAxis: [{ type: "category", axisLabel }], ...extra }),
    convertToPixel: (_finder, index) => 40 + index * band,
    setOption: (option) => void set.push(option as (typeof set)[number]),
  };
  return { fake, set };
}

describe("fitCategoryLabels", () => {
  it("wraps labels to the width of a band, less a gap", () => {
    const { fake, set } = chart(68);
    fitCategoryLabels(fake, measure);
    const format = set[0]!.xAxis.axisLabel.formatter;
    // "3 products" is 70 wide and the band leaves 60.
    expect(format("3 products")).toBe("3\nproducts");
    expect(format("1 product")).toBe("1\nproduct");
    expect(format("60+")).toBe("60+");
  });

  it("wraps again to the new width after a resize, over the formatter it set before", () => {
    const { fake, set } = chart(68);
    fitCategoryLabels(fake, measure);
    const wide: LabelChart = { ...fake, getOption: () => ({ xAxis: [{ type: "category", axisLabel: { formatter: set[0]!.xAxis.axisLabel.formatter } }] }), convertToPixel: (_f, index) => 40 + index * 120 };
    fitCategoryLabels(wide, measure);
    expect(set[1]!.xAxis.axisLabel.formatter("3 products")).toBe("3 products");
  });

  it("leaves alone a time or number axis, a chart with the zoom bar, and a formatter the caller gave", () => {
    const time = chart(68);
    fitCategoryLabels({ ...time.fake, getOption: () => ({ xAxis: [{ type: "time" }] }) }, measure);
    expect(time.set).toEqual([]);
    const zoomed = chart(68, { dataZoom: [{ type: "inside" }, { type: "slider" }] });
    fitCategoryLabels(zoomed.fake, measure);
    expect(zoomed.set).toEqual([]);
    const own = chart(68, {}, { formatter: (value: unknown) => `#${String(value)}` });
    fitCategoryLabels(own.fake, measure);
    expect(own.set).toEqual([]);
  });

  it("does nothing where text cannot be measured", () => {
    const { fake, set } = chart(68);
    fitCategoryLabels(fake);
    expect(set).toEqual([]);
  });
});

describe("fitCellLabels", () => {
  // A heat map laid out with bands `wide` across and 30 down, holding the given values.
  const heat = (wide: number, values: number[], show = false) => {
    const set: unknown[] = [];
    const chart = {
      getOption: () => ({ series: [{ type: "heatmap", data: values.map((v, i) => (i % 2 ? { value: [i, 0, v] } : [i, 0, v])), label: { show, formatter: (p: { value: unknown[] }) => String(p.value[2]) } }] }),
      convertToPixel: (finder: { xAxisIndex?: number; yAxisIndex?: number }, value: number) => (finder.xAxisIndex === 0 ? [value * wide, 0] : [0, value * 30]),
      setOption: (option: unknown) => set.push(option),
    };
    fitCellLabels(chart as unknown as LabelChart, measure);
    return set;
  };

  it("writes the numbers when the widest fits its cell, and takes them out when it does not", () => {
    expect(heat(40, [12, 1205])).toEqual([{ series: [{ label: { show: true, fontSize: 12 } }] }]);
    expect(heat(30, [12, 1205])).toEqual([]);
    expect(heat(30, [12, 1205], true)).toEqual([{ series: [{ label: { show: false, fontSize: 12 } }] }]);
    expect(heat(40, [12, 1205], true)).toEqual([]);
    // A size smaller is tried before the numbers are given up.
    expect(heat(32, [12, 1205])).toEqual([{ series: [{ label: { show: true, fontSize: 10 } }] }]);
  });

  it("leaves a chart that is no heat map alone", () => {
    const set: unknown[] = [];
    fitCellLabels({ getOption: () => ({ series: [{ type: "bar" }] }), convertToPixel: () => 0, setOption: (o: unknown) => set.push(o) } as unknown as LabelChart, measure);
    expect(set).toEqual([]);
  });
});

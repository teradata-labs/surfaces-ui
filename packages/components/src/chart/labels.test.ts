import { describe, expect, it } from "vitest";
import { type LabelChart, fitCategoryLabels, fitCellLabels, wrapLabel, fitToWidth } from "./labels.js";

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

describe("fitting a chart to its width", () => {
  const full = (v: number) => `full ${v}`;
  const short = (v: number) => `short ${v}`;
  const names = { funnel: "sf-funnel-names", full, short };
  const measure = (text: string) => text.length * 7;
  const chart = (option: Record<string, unknown>, width: number, extent?: number[]) => {
    const set: Record<string, unknown>[] = [];
    return {
      set,
      getOption: () => option,
      getWidth: () => width,
      convertToPixel: () => 0,
      setOption: (o: unknown) => void set.push(o as Record<string, unknown>),
      getModel: () => ({ getComponent: () => (extent ? { axis: { scale: { getExtent: () => extent } } } : undefined) }),
    };
  };

  it("gives a funnel's names the room the longest needs, up to three fifths of the chart, and wraps them inside it", () => {
    const stages = ["Customers: 21,402", "Received an offer: 8,359 (39%)"];
    const option = { grid: [{ right: "34%" }], series: [{ id: "sf-funnel-names", data: [1, 2], label: { formatter: (p: { dataIndex: number }) => stages[p.dataIndex]! } }] };
    const narrow = chart(option, 340);
    fitToWidth(narrow, names, measure);
    expect(narrow.set).toEqual([{ grid: { right: 204 }, series: [{ id: "sf-funnel-names", label: { width: 192, overflow: "break" } }] }]);
    const wide = chart(option, 900);
    fitToWidth(wide, names, measure);
    expect((wide.set[0]!.grid as { right: number }).right).toBe(30 * 7 + 20);
  });

  it("wraps a legend that does not fit one line onto up to three, moves the plot down, and pages only past that", () => {
    const legend = { show: true, type: "scroll", top: 0 };
    const series = ["Fee charged", "Card declined", "Card purchase", "Transfer out"].map((name) => ({ name, type: "line" }));
    const narrow = chart({ grid: [{ top: 36 }], legend: [legend], series }, 340);
    fitToWidth(narrow, names, measure);
    expect(narrow.set[0]!.legend).toMatchObject({ type: "plain", width: 324 });
    expect(narrow.set[0]!.grid).toEqual({ top: 14 + 22 * 2 });
    const wide = chart({ grid: [{ top: 36 }], legend: [legend], series }, 900);
    fitToWidth(wide, names, measure);
    expect(wide.set).toEqual([]);
    const many = chart({ grid: [{ top: 36 }], legend: [legend], series: Array.from({ length: 20 }, (_, i) => ({ name: `A long series name ${i}`, type: "line" })) }, 340);
    fitToWidth(many, names, measure);
    expect(many.set).toEqual([]);
    // Wide again after it wrapped: back to one line.
    const back = chart({ grid: [{ top: 58 }], legend: [{ ...legend, type: "plain", width: 324 }], series }, 900);
    fitToWidth(back, names, measure);
    expect(back.set[0]!.legend).toMatchObject({ type: "scroll" });
    expect(back.set[0]!.grid).toEqual({ top: 36 });
  });

  it("writes every tick short on an axis that reaches ten thousand, and in full on one that does not", () => {
    const option = { yAxis: [{ type: "value", axisLabel: { formatter: full } }], xAxis: [{ type: "category" }] };
    const large = chart(option, 600, [0, 12_000]);
    fitToWidth(large, names, measure);
    expect(large.set).toEqual([{ yAxis: [{ axisLabel: { formatter: short } }] }]);
    const small = chart(option, 600, [0, 9_000]);
    fitToWidth(small, names, measure);
    expect(small.set).toEqual([]);
    const own = chart({ yAxis: [{ type: "value", axisLabel: { formatter: (v: number) => `${v}%` } }] }, 600, [0, 12_000]);
    fitToWidth(own, names, measure);
    expect(own.set).toEqual([]);
  });
});


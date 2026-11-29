import { describe, expect, it } from "vitest";
import { type LabelChart, fitCategoryLabels, wrapLabel } from "./labels.js";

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

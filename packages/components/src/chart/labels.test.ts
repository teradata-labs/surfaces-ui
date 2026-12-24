import { describe, expect, it } from "vitest";
import { type LabelChart, MAX_ROTATED_LABELS, fitCategoryLabels, layoutCategoryLabels, layoutSideLabels, truncateLabel, wrapLabel } from "./labels.js";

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

/** A chart that keeps what it is told, as ECharts does, and whose bands depend on `band(current layout)`: the label layout can move the plot. */
function living(band: (laid: { rotate: number; interval: number }) => number) {
  const state: { formatter?: unknown; rotate: number; interval: number } = { rotate: 0, interval: 0 };
  let resizes = 0;
  const fake: LabelChart = {
    getOption: () => ({ xAxis: [{ type: "category", data: LABELS, axisLabel: { ...(state.formatter ? { formatter: state.formatter } : {}) } }] }),
    convertToPixel: (_finder, index) => 40 + index * band(state),
    setOption: (option) => {
      const label = (option as { xAxis?: { axisLabel?: { formatter?: unknown; rotate?: number; interval?: number } } }).xAxis?.axisLabel ?? {};
      if (label.formatter) state.formatter = label.formatter;
      if (label.rotate !== undefined) state.rotate = label.rotate;
      if (label.interval !== undefined) state.interval = label.interval;
    },
    resize: () => void resizes++,
    getHeight: () => 300,
  };
  const drawn = () => ({ rotate: state.rotate, interval: state.interval, text: LABELS.map((one) => (state.formatter as (value: unknown) => string)(one)) });
  return { fake, drawn, resizes: () => resizes, drawnOnce: () => state.formatter !== undefined && resizes > 0 };
}
const LABELS = ["Coffee & Espresso", "Bakery & Pastries", "Sandwiches & Wraps", "Blended & Frappuccino", "Tea", "Refreshers", "Snacks & Sides"];

describe("fitCategoryLabels is idempotent and depends only on the labels, the band and the font", () => {
  it.each([36, 60, 78.4, 90, 130, 200])("at a band of %s: a fresh chart, and one laid out before at another band, end the same", (band) => {
    const fresh = living(() => band);
    fitCategoryLabels(fresh.fake, measure);
    // Laid out first at a very different band (tilted, or whole), then at this one.
    let at = band < 100 ? 200 : 36;
    const before = living(() => at);
    fitCategoryLabels(before.fake, measure);
    at = band;
    fitCategoryLabels(before.fake, measure);
    expect(before.drawn()).toEqual(fresh.drawn());
    // Applying it again to what it laid out changes nothing.
    const once = fresh.drawn();
    fitCategoryLabels(fresh.fake, measure);
    expect(fresh.drawn()).toEqual(once);
  });

  it("never leaves a label wrapped and tilted together", () => {
    for (const band of [20, 30, 36, 50, 60, 70, 78, 80, 100, 150]) {
      const one = living(() => band);
      fitCategoryLabels(one.fake, measure);
      const { rotate, text } = one.drawn();
      if (rotate !== 0) expect(text.every((label) => !label.includes("\n"))).toBe(true);
    }
  });

  it("settles when the first band read is a hair under the width a wrapped label needs, and lays the chart out again", () => {
    // Find where wrapping starts to fit, then read the band 0.6px under it at first and at it once laid out (the loyalty dashboard: 77.88, then 78.48).
    let edge = 40;
    while (layoutCategoryLabels({ labels: LABELS, band: edge, measure, limit: 108 }).strategy !== "wrap" && edge < 300) edge += 0.1;
    expect(layoutCategoryLabels({ labels: LABELS, band: edge - 0.6, measure, limit: 108 }).strategy).not.toBe("wrap");
    const one = living((laid) => (laid.rotate === 0 && laid.interval === 0 && !one.drawnOnce() ? edge - 0.6 : edge));
    fitCategoryLabels(one.fake, measure);
    const fresh = living(() => edge);
    fitCategoryLabels(fresh.fake, measure);
    expect(one.drawn()).toEqual(fresh.drawn());
    expect(one.drawn().rotate).toBe(0);
    expect(one.resizes()).toBeGreaterThan(0);
  });
});

describe("the room a layout asks for holds its labels", () => {
  const cases = [
    { band: 200, labels: ["1", "2", "3"] },
    { band: 90, labels: LABELS },
    { band: 78, labels: LABELS },
    { band: 60, labels: LABELS },
    { band: 36, labels: LABELS },
    { band: 20, labels: LABELS },
    { band: 120, labels: ["A very long category name that goes on and on and on", "Another quite long category name here", "Short"] },
  ];
  it.each(cases.map((one) => [one.band, one.labels.length, one] as const))("at a band of %s with %s labels, the reserve is at least the height of every label as drawn", (_band, _n, one) => {
    for (const limit of [48, 80, 108, 120]) {
      const layout = layoutCategoryLabels({ labels: one.labels, band: one.band, measure, limit });
      const line = 12 * 1.2;
      const drawn = one.labels.map((label) => layout.format(label));
      const height = layout.rotate === 0 ? Math.max(...drawn.map((label) => label.split("\n").length)) * line : (Math.max(...drawn.map((label) => measure(label))) + line) * Math.SQRT1_2;
      expect(layout.reserve).toBeGreaterThanOrEqual(height - 0.01);
      // Wrapped and tilted never together.
      if (layout.rotate !== 0) expect(drawn.every((label) => !label.includes("\n"))).toBe(true);
    }
  });
});

describe("truncateLabel", () => {
  it("leaves a label that fits and cuts one that does not with an ellipsis within the width", () => {
    expect(truncateLabel("Tea", 100, measure)).toBe("Tea");
    const cut = truncateLabel("Coffee & Espresso blends", 70, measure);
    expect(cut.endsWith("…")).toBe(true);
    expect(measure(cut)).toBeLessThanOrEqual(70);
    expect(truncateLabel("Anything", 3, measure)).toBe("…");
  });
});

describe("layoutCategoryLabels", () => {
  const labels = (...names: string[]) => names;
  const lay = (names: string[], band: number, limit?: number) => layoutCategoryLabels({ labels: names, band, measure, ...(limit ? { limit } : {}) });

  it("leaves labels as they are when each fits its band", () => {
    const layout = lay(labels("EU", "NA", "APAC"), 100);
    expect(layout).toMatchObject({ strategy: "fit", interval: 0, rotate: 0, overflow: "none" });
    expect(layout.format("EU")).toBe("EU");
  });

  it("wraps onto two lines at word breaks when that makes them fit", () => {
    const layout = lay(labels("Coffee & Espresso", "Tea", "Blended drinks"), 80);
    expect(layout).toMatchObject({ strategy: "wrap", interval: 0, rotate: 0, overflow: "break" });
    expect(layout.format("Coffee & Espresso")).toBe("Coffee &\nEspresso");
    expect(layout.reserve).toBeCloseTo(28.8);
  });

  it("turns them 45 degrees when a word is wider than the band, or three lines would be needed", () => {
    const word = lay(labels("Extraordinarily", "B"), 60);
    expect(word).toMatchObject({ strategy: "rotate", interval: 0, rotate: 45, overflow: "none" });
    expect(word.format("Extraordinarily")).toBe("Extraordinarily");
    const three = lay(labels("one two three four five six seven"), 50);
    expect(three).toMatchObject({ strategy: "truncate", rotate: 45 });
  });

  it("cuts a tilted label with an ellipsis once it would take more than the room it may have, and bounds the margin", () => {
    const long = "A category name that goes on and on";
    const layout = lay(labels(long, "Short"), 60, 96);
    expect(layout).toMatchObject({ strategy: "truncate", rotate: 45, overflow: "truncate", interval: 0 });
    expect(layout.format(long).endsWith("…")).toBe(true);
    expect(layout.reserve).toBeLessThanOrEqual(96);
    expect(layout.format("Short")).toBe("Short");
  });

  it("thins only where a band is too narrow even for a tilted label, or past the limit of labels", () => {
    const months = Array.from({ length: 28 }, (_, i) => `2026-${String(i + 1).padStart(2, "0")}-01`);
    expect(lay(months, 14)).toMatchObject({ strategy: "thin", interval: 1, rotate: 45 });
    expect(lay(months, 6).interval).toBe(3);
    const many = Array.from({ length: MAX_ROTATED_LABELS + 10 }, (_, i) => `Category number ${i}`);
    const thinned = lay(many, 30);
    expect(thinned.strategy).toBe("thin");
    expect(thinned.interval).toBeGreaterThanOrEqual(1);
    // Up to the limit every label stays, however many, if they fit once tilted.
    expect(lay(many.slice(0, MAX_ROTATED_LABELS), 30).interval).toBe(0);
  });
});

describe("layoutSideLabels", () => {
  const lay = (names: string[], band: number, chartWidth = 500) => layoutSideLabels({ labels: names, band, measure, chartWidth });

  it("grows the margin to the longest label, as far as two fifths of the chart", () => {
    const layout = lay(["Coffee & Espresso", "Tea"], 40);
    expect(layout).toMatchObject({ strategy: "fit", interval: 0, rotate: 0, width: 17 * 7, reserve: 17 * 7 });
  });

  it("wraps a label longer than the bound onto two lines when its band is tall enough, and cuts it otherwise", () => {
    const long = "Frozen blended coffee and espresso drinks with cream";
    const tall = lay([long, "Tea"], 40);
    expect(tall.reserve).toBeLessThanOrEqual(200);
    expect(tall.format(long).split("\n").length).toBeLessThanOrEqual(2);
    expect(tall.format(long).split("\n").every((line) => measure(line) <= 200)).toBe(true);
    const short = lay([long, "Tea"], 18);
    expect(short).toMatchObject({ strategy: "truncate", overflow: "truncate", width: 200 });
    expect(short.format(long).endsWith("…")).toBe(true);
    expect(short.format(long)).not.toContain("\n");
  });

  it("thins rows closer together than a line of text", () => {
    expect(lay(["a", "b"], 8)).toMatchObject({ strategy: "thin", interval: 1 });
  });
});

describe("fitCategoryLabels, with the labels known", () => {
  const dataset = [{ source: ["Extraordinarily", "Tea", "Blended"].map((region) => ({ region, total: 1 })) }];
  const series = [{ type: "bar", encode: { x: "region", y: "total" } }];
  function drawn(band: number, extra: Record<string, unknown> = {}) {
    const set: Record<string, { axisLabel: Record<string, unknown> }>[] = [];
    const fake: LabelChart = {
      getOption: () => ({ xAxis: [{ type: "category", axisLabel: {} }], dataset, series, ...extra }),
      convertToPixel: (_finder, index) => 40 + index * band,
      setOption: (option) => void set.push(option as (typeof set)[number]),
      getHeight: () => 300,
      getWidth: () => 600,
    };
    return { fake, set };
  }

  it("tilts labels a band cannot hold, shows every one and leaves none hidden by overlap", () => {
    const { fake, set } = drawn(60);
    fitCategoryLabels(fake, measure);
    expect(set[0]!.xAxis!.axisLabel).toMatchObject({ interval: 0, rotate: 45, hideOverlap: false });
  });

  it("thins, and lets collisions hide, only past what a tilted label can do", () => {
    const { fake, set } = drawn(10);
    fitCategoryLabels(fake, measure);
    expect(set[0]!.xAxis!.axisLabel).toMatchObject({ interval: 2, rotate: 45, hideOverlap: true });
  });

  it("lays out the categories down the side of horizontal bars", () => {
    const set: Record<string, unknown>[] = [];
    let laidOut = 0;
    fitCategoryLabels(
      {
        resize: () => void laidOut++,
        getOption: () => ({ xAxis: [{ type: "value" }], yAxis: [{ type: "category", data: ["Frozen blended coffee and espresso drinks with cream", "Tea"], axisLabel: {} }] }),
        convertToPixel: (finder, index) => ("yAxisIndex" in finder ? 20 + index * 40 : 0),
        setOption: (option) => void set.push(option as Record<string, unknown>),
        getWidth: () => 500,
      },
      measure,
    );
    const axis = (set[0] as { yAxis: { axisLabel: { formatter(v: string): string; rotate: number } } }).yAxis.axisLabel;
    expect(axis.rotate).toBeUndefined();
    // The plot's left margin is made for the new text by laying the chart out again.
    expect(laidOut).toBe(1);
    expect(axis.formatter("Tea")).toBe("Tea");
    expect(axis.formatter("Frozen blended coffee and espresso drinks with cream").split("\n").length).toBe(2);
  });
});

describe("month codes on a category axis", () => {
  const months = ["2025-11", "2025-12", "2026-01", "2026-02", "2026-03", "2026-04"];
  const layout = (band: number, labels = months) => layoutCategoryLabels({ labels, band, measure });

  it("writes them as months, with the year, where they fit", () => {
    const fitted = layout(90);
    expect(fitted.strategy).toBe("fit");
    expect(fitted.format("2025-11", 0)).toBe("Nov 2025");
  });

  it("writes the month alone, the year under the first label and under each January, instead of tilting", () => {
    const narrow = layout(40);
    expect(narrow.rotate).toBe(0);
    expect(narrow.strategy).toBe("wrap");
    expect(narrow.format("2025-11", 0)).toBe("Nov\n2025");
    expect(narrow.format("2025-12", 1)).toBe("Dec");
    expect(narrow.format("2026-01", 2)).toBe("Jan\n2026");
    expect(narrow.format("2026-02", 3)).toBe("Feb");
  });

  it("draws every nth month, never tilted, when even the short ones touch", () => {
    const tight = layout(14);
    expect(tight.rotate).toBe(0);
    expect(tight.strategy).toBe("thin");
    expect(tight.interval).toBeGreaterThan(0);
  });

  it("reads quarters, and leaves a column that is not all periods as it was", () => {
    expect(layout(90, ["2025-Q4", "2026-Q1"]).format("2026-Q1", 1)).toBe("Q1 2026");
    expect(layout(20, ["2025-13", "2026-01"]).rotate).toBe(45);
  });
});

describe("labels that are never tilted (a heat map's columns)", () => {
  const measure = (text: string) => text.length * 7;
  it("are thinned or wrapped, never rotated, where they do not fit whole", () => {
    const labels = Array.from({ length: 21 }, (_, i) => `Programme ${i + 1} long name`);
    const layout = layoutCategoryLabels({ labels, band: 40, measure, flat: true });
    expect(layout.rotate).toBe(0);
    expect(layout.strategy).toBe("thin");
    expect(layout.interval).toBeGreaterThan(0);
    expect(layoutCategoryLabels({ labels, band: 40, measure }).rotate).toBe(45);
  });
  it("write a run of dates as month and day with the year under the first and each January", () => {
    const days = ["2025-12-30", "2025-12-31", "2026-01-01", "2026-01-02"];
    const layout = layoutCategoryLabels({ labels: days, band: 24, measure, flat: true });
    expect(layout.rotate).toBe(0);
    expect(days.map((day, at) => layout.format(day, at))).toEqual(["Dec 30\n2025", "Dec 31", "Jan 1\n2026", "Jan 2"]);
  });
});

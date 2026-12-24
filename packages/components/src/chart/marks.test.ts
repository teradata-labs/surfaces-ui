import { contrast, presets, resolveColors } from "@surfaces-ui/tokens";
import { describe, expect, it } from "vitest";
import { inkOn } from "./contrast.js";
import { LABEL_LINE, MAX_LABELLED, MAX_LABELLED_ALL, labelNumber, labelScale, planBars, planStacks, unitStated, withUnit } from "./marks.js";

// Eight pixels to a character: enough to tell a long label from a short one without a canvas.
const measure = (text: string) => text.length * 7;

describe("labelNumber", () => {
  it("writes a value in full under ten thousand, and compact past it", () => {
    const write = labelNumber(undefined);
    expect([write(1240), write(16.9), write(7), write(0), write(0.042), write(1_234_567)]).toEqual(["1,240", "16.9", "7", "0", "0.042", "1.2M"]);
  });
  it("writes a rate as a percentage and money with its symbol", () => {
    expect([labelNumber("percent")(0.062), labelNumber("percent")(0.34), labelNumber("percent")(0.0042), labelNumber("percent")(1.05)]).toEqual(["6.2%", "34%", "0.4%", "105%"]);
    expect([labelNumber("currency")(16.9), labelNumber("currency")(1240), labelNumber("currency")(230_000)]).toEqual(["$16.90", "$1,240", "$230K"]);
  });
  it("puts the unit after the number", () => {
    expect(labelNumber(undefined, "days")(16.9)).toBe("16.9 days");
    expect(withUnit((value) => String(value), "orders")(5)).toBe("5 orders");
    expect(withUnit((value) => (value == null ? "–" : String(value)), "orders")(null)).toBe("–");
  });
  it("gives all of a chart's numbers one scale: all compact if any is large, all with a decimal if any has one", () => {
    const scale = labelScale([16_800, 1_597, 928]);
    const write = labelNumber(undefined, undefined, scale);
    expect([write(16_800), write(1_597), write(928)]).toEqual(["16.8K", "1.6K", "928"]);
    const fraction = labelNumber(undefined, undefined, labelScale([13.2, 4, 2.9]));
    expect([fraction(13.2), fraction(4), fraction(2.9)]).toEqual(["13.2", "4.0", "2.9"]);
    expect(labelScale([4, 7, null]).fraction).toBe(false);
  });
});

describe("planBars", () => {
  const bar = (text: string, room = 40) => ({ text, room });
  const upright = { sideways: false, mode: "auto" as const, band: 80, measure };

  it("labels every bar that fits its band and has room past its end", () => {
    expect(planBars({ ...upright, bars: [bar("818"), bar("744"), bar("359")] })).toEqual({ show: true });
  });
  it("labels none when there are more bars than the limit, and `all` raises the limit but never lets labels overlap", () => {
    const many = Array.from({ length: MAX_LABELLED + 1 }, () => bar("5"));
    expect(planBars({ ...upright, bars: many })).toEqual({ show: false, why: "count" });
    expect(planBars({ ...upright, mode: "all", bars: many })).toEqual({ show: true });
    expect(planBars({ ...upright, mode: "all", bars: Array.from({ length: MAX_LABELLED_ALL + 1 }, () => bar("5")) }).why).toBe("count");
    // Thirty bars of a 40px band cannot carry a seven-letter label however `all` is set.
    expect(planBars({ ...upright, mode: "all", band: 40, bars: Array.from({ length: 30 }, () => bar("1,234.5")) }).why).toBe("band");
  });
  it("labels none when a label is wider than its band, or rows are closer than a line of text", () => {
    expect(planBars({ ...upright, band: 30, bars: [bar("16.9 days")] })).toEqual({ show: false, why: "band" });
    expect(planBars({ sideways: true, mode: "auto", band: LABEL_LINE - 2, measure, bars: [bar("5", 99)] })).toEqual({ show: false, why: "band" });
    expect(planBars({ sideways: true, mode: "auto", band: LABEL_LINE + 6, measure, bars: [bar("5", 99)] })).toEqual({ show: true });
  });
  it("labels none, never a few, when one bar has no room past its end", () => {
    expect(planBars({ ...upright, bars: [bar("818", 4), bar("744")] })).toEqual({ show: false, why: "room" });
    // Across, a label's length is its text's width, so a long one needs more room than a short one.
    expect(planBars({ sideways: true, mode: "auto", band: 30, measure, bars: [bar("16.9 days", 40)] }).why).toBe("room");
    expect(planBars({ sideways: true, mode: "auto", band: 30, measure, bars: [bar("16.9 days", 80)] }).show).toBe(true);
  });
  it("labels nothing when there is nothing to label", () => {
    expect(planBars({ ...upright, bars: [] })).toEqual({ show: false, why: "count" });
  });
});

describe("planStacks", () => {
  const fills = ["#6A6BF4", "#C21725"];
  const inks = ["#0C0D23", "#F0F0F2"];
  const stack = (total: string, parts: [string, number][], room = 40) => ({ total, room, parts: parts.map(([text, thickness]) => ({ text, thickness })) });
  const base = { sideways: false, mode: "auto" as const, band: 80, barSize: 40, fills, measure, inks };

  it("totals every stack past its end, and labels the parts big enough for their text", () => {
    const plan = planStacks({ ...base, stacks: [stack("1,059", [["523", 90], ["376", 12]]), stack("1,077", [["562", 90], ["354", 40]])] });
    expect(plan.totals).toBe(true);
    expect(plan.parts[0]!.show).toEqual([true, true]);
    // The 12px part cannot hold a line of text (14px and a margin): it is left bare.
    expect(plan.parts[1]!.show).toEqual([false, true]);
  });
  it("totals none, never a few, when one stack has no room, but still labels the parts that fit", () => {
    const plan = planStacks({ ...base, stacks: [stack("1,059", [["523", 90], ["376", 60]], 3), stack("1,077", [["562", 90], ["354", 60]])] });
    expect(plan.totals).toBe(false);
    expect(plan.parts[0]!.show).toEqual([true, true]);
  });
  it("leaves a part bare when its text is wider than the bar, or there are too many stacks", () => {
    const wide = planStacks({ ...base, barSize: 20, stacks: [stack("9,999", [["12,345", 90]])] });
    expect(wide.parts[0]!.show).toEqual([false]);
    const crowded = planStacks({ ...base, stacks: Array.from({ length: MAX_LABELLED + 1 }, () => stack("5", [["5", 90]])) });
    expect(crowded.totals).toBe(false);
    expect(crowded.parts[0]!.show.some(Boolean)).toBe(false);
  });
  it("across, a part needs its text's width and a line of height", () => {
    const plan = planStacks({ ...base, sideways: true, barSize: 24, stacks: [stack("1,059", [["523", 60], ["37", 12]])] });
    expect(plan.parts[0]!.show).toEqual([true]);
    expect(plan.parts[1]!.show).toEqual([false]);
  });
});

describe("the colour of a label on a fill", () => {
  const readsOnEverything = (fills: string[], inks: string[], where: string) => {
    for (const fill of fills) {
      const ink = inkOn(fill, inks);
      expect(ink, `${where}: ${fill}`).toBeDefined();
      expect(contrast(ink!, fill), `${where}: ${fill} with ${ink}`).toBeGreaterThanOrEqual(4.5);
    }
  };
  for (const preset of presets) {
    for (const mode of ["light", "dark"] as const) {
      it(`${preset.name} ${mode}: every series slot, named hue, tone and ramp step has a text colour that reads at 4.5:1, made from the theme's own`, () => {
        const c = resolveColors(preset[mode], preset.charts[mode]);
        const inks = [c.text, c.surface];
        readsOnEverything([...c.series, ...Object.values(c.hues), c.success, c.warning, c.danger, c.info, c.muted, c.accent, ...c.sequential, ...c.diverging], inks, `${preset.name} ${mode}`);
      });
    }
  }
  it("takes a token as it is where one reads, and moves the nearest one just far enough where neither does", () => {
    expect(inkOn("#FFFFFF", ["#0C0D23", "#F0F0F2"])).toBe("#0C0D23");
    expect(inkOn("#0C0D23", ["#0C0D23", "#F0F0F2"])).toBe("#F0F0F2");
    // A mid-tone, such as an accent, which neither token reaches 4.5:1 on: the text colour is moved, and then reads.
    const moved = inkOn("#696BF4", ["#141633", "#F0F0F2"]);
    expect(moved).toBeDefined();
    expect(contrast(moved!, "#696BF4")).toBeGreaterThanOrEqual(4.5);
  });
  it("gives nothing for a fill it cannot read", () => {
    expect(inkOn(undefined, ["#000000", "#FFFFFF"])).toBeUndefined();
    expect(inkOn("not a colour", ["#000000", "#FFFFFF"])).toBeUndefined();
  });
});

describe("unitStated", () => {
  it("is true when the title, an axis or a measure's label already says a long unit, in the singular or the plural", () => {
    expect(unitStated("days", ["Days of delay by cause"])).toBe(true);
    expect(unitStated("day", [undefined, "Average days late"])).toBe(true);
    expect(unitStated("orders", ["Revenue by region", undefined, "Orders"])).toBe(true);
  });
  it("is false for a unit nothing says, a part of a word, and a short unit, which is always written", () => {
    expect(unitStated("days", ["Revenue by region"])).toBe(false);
    expect(unitStated("days", ["Weekdays"])).toBe(false);
    expect(unitStated("%", ["Share of orders (%)"])).toBe(false);
    expect(unitStated("ms", ["Latency in ms"])).toBe(false);
    expect(unitStated(undefined, ["Days"])).toBe(false);
  });
});

import { describe, expect, it } from "vitest";
import { buildChartOption } from "./option.js";
import { fitLegend, legendRows } from "./legend.js";
import { Field, Float64, Utf8 } from "apache-arrow";

describe("legendRows", () => {
  it("is one row where the entries fit, and wraps the rest onto another", () => {
    expect(legendRows([80, 80, 80], 400)).toBe(1);
    expect(legendRows([180, 180, 180], 400)).toBe(2);
    expect(legendRows([], 400)).toBe(0);
    expect(legendRows([500], 400)).toBe(1);
  });
});

describe("a legend along the top", () => {
  const fields = [new Field("month", new Utf8()), new Field("plan", new Utf8()), new Field("n", new Float64())];
  const plans = Array.from({ length: 9 }, (_, i) => `Plan ${i + 1} long name`);
  const rows = plans.map((plan, i) => ({ month: "Jan", plan, n: i + 1 }));
  const built = buildChartOption({ type: "bar", x: "month", splitBy: "plan", series: [{ column: "n", label: "Orders" }], fields, rows }) as Record<string, unknown>;
  const stand = (width: number) => {
    const calls: Record<string, unknown>[] = [];
    return { calls, chart: { getOption: () => ({}), convertToPixel: () => 0, getWidth: () => width, setOption: (option: unknown) => calls.push(option as Record<string, unknown>) } };
  };
  it("is never paged: its entries wrap", () => {
    expect((built.legend as { type: string }).type).toBe("plain");
  });
  it("makes room for each extra row above the plot, and none where it fits on one", () => {
    const narrow = stand(420);
    fitLegend(narrow.chart, built, { measure: (text) => text.length * 6 });
    expect((narrow.calls[0]!.grid as { top: number }).top).toBeGreaterThan(36 + 40);
    const wide = stand(2400);
    fitLegend(wide.chart, built, { measure: (text) => text.length * 6 });
    expect((wide.calls[0]!.grid as { top: number }).top).toBe(36);
  });
  it("leaves a legend at the side, and one that is off, alone", () => {
    const side = buildChartOption({ type: "bar", x: "month", splitBy: "plan", series: [{ column: "n", label: "Orders" }], fields, rows, legend: "right" }) as Record<string, unknown>;
    const a = stand(420);
    expect(fitLegend(a.chart, side, { measure: () => 10 })).toBeUndefined();
    const none = buildChartOption({ type: "bar", x: "month", series: [{ column: "n", label: "Orders" }], fields, rows }) as Record<string, unknown>;
    expect(fitLegend(a.chart, none, { measure: () => 10 })).toBeUndefined();
  });
});

import { describe, expect, it } from "vitest";
import { analyticsCatalog, catalogPrompt } from "./index.js";

const chart = (extra: Record<string, unknown>) =>
  analyticsCatalog.validateComponent({ id: "c", component: "Chart", sourceId: "lake", sql: "SELECT * FROM t", type: "bar", x: "region", y: [{ column: "n", aggregate: "sum" }], ...extra });

describe("Chart valueLabels and unit", () => {
  it("take auto, none or all, and a short unit", () => {
    for (const valueLabels of ["auto", "none", "all"]) expect(chart({ valueLabels })).toEqual([]);
    expect(chart({ unit: "days" })).toEqual([]);
    expect(chart({ valueLabels: "none", unit: "orders", yFormat: "compact" })).toEqual([]);
    expect(chart({})).toEqual([]);
  });

  it("refuse anything else, naming the allowed values (the generic message)", () => {
    const issues = chart({ valueLabels: "some" });
    expect(issues[0]!.path).toBe("/valueLabels");
    expect(issues[0]!.message).toMatch(/auto/);
    expect(issues[0]!.message).toMatch(/none/);
    expect(issues[0]!.message).toMatch(/all/);
    expect(chart({ unit: 3 })[0]!.path).toBe("/unit");
    expect(chart({ unit: "x".repeat(25) })[0]!.path).toBe("/unit");
  });

  it("are written in the catalog's own words, one line each", () => {
    const prompt = catalogPrompt(analyticsCatalog);
    expect(prompt).toContain("valueLabels");
    expect(prompt).toContain('"days" makes "16.9 days"');
  });
});

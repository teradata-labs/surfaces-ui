import { describe, expect, it } from "vitest";
import { analyticsCatalog } from "./analytics.js";

describe("a chart's colours by value", () => {
  const chart = { id: "c", component: "Chart", sourceId: "page", sql: "SELECT * FROM readings", type: "area", x: "hour", y: [{ column: "mw", aggregate: "sum" }], splitBy: "source" };

  it("takes a series slot for a value of splitBy, and refuses a colour or a slot the theme does not have", () => {
    expect(analyticsCatalog.validateComponent({ ...chart, splitSlots: { Wind: 1, Solar: 2 } })).toEqual([]);
    expect(analyticsCatalog.validateComponent({ ...chart, splitSlots: { Wind: "#00FF00" } })).not.toEqual([]);
    expect(analyticsCatalog.validateComponent({ ...chart, splitSlots: { Wind: 13 } })).not.toEqual([]);
  });
});

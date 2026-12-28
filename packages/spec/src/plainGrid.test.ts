import { describe, expect, it } from "vitest";
import { analyticsCatalog } from "./analytics.js";

describe("a plain data grid", () => {
  const grid = { id: "rows", component: "DataGrid", sourceId: "lake", sql: "SELECT * FROM orders" };

  it("is a catalog prop that takes true or false and nothing else", () => {
    expect(analyticsCatalog.validateComponent({ ...grid, plain: true })).toEqual([]);
    expect(analyticsCatalog.validateComponent({ ...grid, plain: "rules" })).not.toEqual([]);
  });
});

import { describe, expect, it } from "vitest";
import { analyticsCatalog } from "./analytics.js";

const message = (component: Record<string, unknown>) => analyticsCatalog.validateComponent(component).map((issue) => `${issue.path} ${issue.message}`);

describe("a refusal names what is allowed", () => {
  it("lists the values of a variant, a chart type and an aggregate", () => {
    expect(message({ id: "t", component: "Text", text: "x", variant: "title" })[0]).toMatch(/variant must be one of "h1", "h2"/);
    expect(message({ id: "c", component: "Chart", sourceId: "s", sql: "SELECT 1", type: "donut", x: "a", y: [{ column: "b" }] })[0]).toMatch(/type must be one of "bar"/);
    expect(message({ id: "m", component: "Metric", sourceId: "s", sql: "SELECT 1", label: "x", column: "a", aggregate: "total" })[0]).toMatch(/aggregate must be one of "sum"/);
  });

  it("says what a number may be", () => {
    expect(message({ id: "r", component: "RowList", sourceId: "s", sql: "SELECT 1", child: "c", label: "x", pageSize: 500 })).toEqual(["/pageSize pageSize must be an integer from 1 to 100."]);
    expect(message({ id: "r", component: "RowList", sourceId: "s", sql: "SELECT 1", child: "c", label: "x", pageSize: 2.5 })[0]).toBe("/pageSize pageSize must be an integer from 1 to 100.");
  });

  it("says what is missing", () => {
    expect(message({ id: "r", component: "RowList", sourceId: "s", sql: "SELECT 1", label: "x" })[0]).toBe("/child child is required: give text.");
  });

  it("names the keys a component takes, and the closest one to a misspelt key", () => {
    const unknown = message({ id: "t", component: "Text", text: "a", onClick: "alert(1)" })[0]!;
    expect(unknown).toMatch(/Unrecognized key: "onClick"\. This component takes: .*text/);
    expect(message({ id: "t", component: "Text", text: "a", varient: "h2" })[0]).toMatch(/"varient" is probably "variant"/);
  });

  it("keeps a message that was written by hand", () => {
    expect(message({ id: "t", component: "Text" })[0]).toMatch(/^\/text Expected text, a binding/);
    expect(message({ id: "i", component: "Icon", name: "hom" })[0]).toMatch(/^\/name /);
    expect(message({ id: "i", component: "Icon", name: "hom" })[0]).not.toMatch(/must be one of/);
  });
});

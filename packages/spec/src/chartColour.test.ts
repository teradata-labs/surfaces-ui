import { describe, expect, it } from "vitest";
import { analyticsCatalog, catalogPrompt } from "./index.js";

const chart = (extra: Record<string, unknown>) =>
  analyticsCatalog.validateComponent({ id: "c", component: "Chart", sourceId: "lake", sql: "SELECT * FROM t", type: "bar", x: "tier", y: [{ column: "n", aggregate: "sum" }], ...extra });

describe("Chart colorBy", () => {
  it("takes series or category", () => {
    expect(chart({ colorBy: "category" })).toEqual([]);
    expect(chart({ colorBy: "series" })).toEqual([]);
    expect(chart({})).toEqual([]);
  });

  it("refuses anything else, naming the allowed values", () => {
    const issues = chart({ colorBy: "rainbow" });
    expect(issues[0]!.path).toBe("/colorBy");
    expect(issues[0]!.message).toMatch(/series|category/);
  });

  it("tells an agent when to use it, in one line", () => {
    const prompt = catalogPrompt(analyticsCatalog);
    expect(prompt).toContain("colorBy");
    // One line, in the Rules, where a model reads it early: the map in the data model, its use in every chart and grid badge, splitting a total, and `colorBy`.
    const lines = prompt.split("\n").filter((line) => line.includes("colorBy: \"category\"") && line.startsWith("- Colour a breakdown"));
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain('values: { "@path": "/plans" }');
    expect(lines[0]).toContain("`splitBy` + `stacked` splits a total");
    expect(lines[0]!.length).toBeLessThanOrEqual(420);
    expect(prompt.indexOf(lines[0]!)).toBeLessThan(prompt.indexOf("## Components"));
  });
});

describe("Metric compare", () => {
  const metric = (compare: unknown) => analyticsCatalog.validateComponent({ id: "m", component: "Metric", sourceId: "lake", sql: "SELECT * FROM t", column: "n", aggregate: "sum", label: "Revenue", compare });

  it("takes a pair of filters, a label and a direction", () => {
    expect(metric({ filters: [{ column: "month", op: "eq", values: ["2026-03"] }], label: "March", better: "up" })).toEqual([]);
  });

  it("takes the range before the page's date filter, by period or by year, with a column", () => {
    expect(metric({ previous: "period", column: "ordered_at" })).toEqual([]);
    expect(metric({ previous: "year", column: "ordered_at", label: "last year", better: "down" })).toEqual([]);
  });

  const said = (compare: unknown) => metric(compare).map((issue) => `${issue.path} ${issue.message}`);

  it("refuses the two forms mixed, in words that say to use one", () => {
    const both = said({ previous: "period", column: "d", filters: [{ column: "month", op: "eq", values: ["2026-03"] }], label: "March" });
    expect(both).toHaveLength(1);
    expect(both[0]).toMatch(/^\/compare .*either `previous`.*or `filters`.*not both: use one\./);
  });

  it("names what is missing: the column, a label for fixed rows, or both forms", () => {
    expect(said({ previous: "period" })).toEqual(["/compare/column `previous` reads the range of a date column, so add `column`: the column the page's date filter writes, such as `ordered_at`."]);
    expect(said({ filters: [], better: "up" })[0]).toMatch(/^\/compare\/label `filters` need a `label`/);
    expect(said({ better: "up" })[0]).toMatch(/^\/compare `compare` needs `previous`/);
    expect(said({ filters: [], label: "plan", column: "d" })[0]).toMatch(/^\/compare\/column `column` goes with `previous`/);
  });

  it("names the choices of previous, and refuses a key it does not know", () => {
    expect(said({ previous: "month", column: "d" })).toEqual(['/compare/previous compare.previous must be one of "period", "year".']);
    expect(said({ previous: "period", column: "d", since: "30d" })[0]).toMatch(/Unrecognized key: "since"/);
  });

  it("prints the two forms in the prompt, the dashboard one first, in a few lines", () => {
    const prompt = catalogPrompt(analyticsCatalog);
    const line = prompt.split("\n").find((l) => l.startsWith("- `compare` (optional)") && l.includes('"previous": "period"'))!;
    expect(line).toBeTruthy();
    expect(line.indexOf('"previous": "period"')).toBeLessThan(line.indexOf('"filters"', line.indexOf("— ")));
    expect(line.length).toBeLessThan(1100);
  });

  it("explains how a page filter list is kept", () => {
    const prompt = catalogPrompt(analyticsCatalog);
    expect(prompt).toContain('"values": ["2026-03"]');
    expect(prompt).toContain("a page filter list on other columns still applies");
  });
});

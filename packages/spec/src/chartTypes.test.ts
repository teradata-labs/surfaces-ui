import { BASIC_CHART_TYPES, OTHER_CHART_TYPES } from "@surfaces-ui/components";
import { describe, expect, it } from "vitest";
import { analyticsCatalog, catalogPrompt } from "./index.js";

describe("the chart types an agent can use", () => {
  const options = (analyticsCatalog.components.Chart!.props.type as unknown as { options: string[] }).options;

  it("are the ones Chart draws, the basic ones first", () => {
    expect(options).toEqual([...BASIC_CHART_TYPES, ...OTHER_CHART_TYPES]);
  });

  it("are told to an agent, with the basic ones as the ones to use most", () => {
    const prompt = catalogPrompt(analyticsCatalog);
    for (const type of OTHER_CHART_TYPES) expect(prompt).toContain(type);
    expect(prompt).toContain("Prefer a basic chart");
    expect(prompt).toContain("bar, line, area, scatter or pie for most charts");
  });

  it("are accepted on a surface, with bars turned on their side", () => {
    const chart = (extra: Record<string, unknown>) => analyticsCatalog.validateComponent({ id: "c", component: "Chart", sourceId: "lake", sql: "SELECT * FROM t", x: "stage", y: [{ column: "n", aggregate: "sum" }], ...extra });
    expect(chart({ type: "sankey", splitBy: "next" })).toEqual([]);
    expect(chart({ type: "bar", horizontal: true })).toEqual([]);
    expect(chart({ type: "gauge" })[0]!.path).toBe("/type");
  });
});

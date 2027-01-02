import { describe, expect, it } from "vitest";
import { analyticsCatalog } from "./analytics.js";

/**
 * Components an agent can mistake for one another, each with the others its description must name. A description
 * that says when to use the component but not what to use otherwise leaves the choice to a guess; these are the
 * places where that guess was wrong, or could not be made. Add to a list when a new component takes over part of
 * what one of these does.
 */
const NEIGHBOURS: Record<string, string[]> = {
  // A number, a table or a chart of a query
  Stat: ["Metric"],
  Metric: ["Stat", "Sparkline", "BulletGraph", "MetricTree"],
  DataGrid: ["Chart", "PivotTable", "RowList", "Table"],
  Chart: ["SmallMultiples", "BulletGraph", "MetricTree", "CohortGrid", "Explorer", "ReportBuilder"],
  QueryResult: ["DataGrid", "Chart", "PivotTable", "Explorer"],
  FilterBar: ["DateRangePicker"],
  // Asking a person
  DecisionCard: ["PlanReview", "AskCard", "Chips"],
  AskCard: ["DecisionCard", "PlanReview"],
  PlanReview: ["DecisionCard"],
  Chips: ["DecisionCard"],
  // SQL
  SqlProposal: ["SqlEditor"],
  SqlEditor: ["SqlProposal"],
  CodeBlock: ["SqlProposal"],
  // Finding data
  ObjectBrowser: ["DataSearch"],
  DataSearch: ["ObjectBrowser"],
  AskData: ["DataSearch"],
  // Pipelines and their checks
  RunHistory: ["PipelineView"],
  PipelineQuality: ["QualityScorecard"],
  ExpectationsPanel: ["QualityScorecard"],
  // Records
  RecordForm: ["Form"],
};

describe("when to use a component, and what to use otherwise", () => {
  it.each(Object.entries(NEIGHBOURS))("%s names the components it could be mistaken for", (name, others) => {
    const definition = analyticsCatalog.components[name];
    expect(definition, `${name} is not in the catalog`).toBeDefined();
    const missing = others.filter((other) => !new RegExp(`\\b${other}\\b`).test(definition!.description));
    expect(missing, `${name}'s description should say when to use ${missing.join(", ")} in its place`).toEqual([]);
  });

  it("only points to components the catalog holds", () => {
    const unknown = Object.values(NEIGHBOURS).flat().filter((name) => !(name in analyticsCatalog.components));
    expect(unknown).toEqual([]);
  });
});

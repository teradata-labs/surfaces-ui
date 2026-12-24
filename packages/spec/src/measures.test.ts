import { type PageDocument, expandMeasures, figureDisagreements, measureIssues, tellFigures, validatePage } from "@surfaces-ui/document";
import { describe, expect, it } from "vitest";
import { analyticsCatalog } from "./analytics.js";

const late = { label: "Late lines", sourceId: "lake", sql: "SELECT scope, country, late, status FROM lines", column: "late", aggregate: "sum" };
const page = (components: Record<string, unknown>[], measures: Record<string, unknown> = { late }): PageDocument => ({
  id: "p",
  title: "P",
  catalogId: analyticsCatalog.id,
  components: [{ id: "root", component: "Column", children: components.map((c) => c.id as string) }, ...components] as never,
  data: { measures, sql: { lines: late.sql } },
});
const metric = (id: string, rest: Record<string, unknown>) => ({ id, component: "Metric", ...rest });
const chart = (id: string, rest: Record<string, unknown> = {}) => ({ id, component: "Chart", sourceId: "lake", sql: late.sql, type: "bar", x: "country", ...rest });
const advice = (given: PageDocument) => figureDisagreements(given.components, given.data, analyticsCatalog);

describe("a measure named by a figure, a series and a line", () => {
  const used = page([metric("figure", { measure: "late" }), metric("note", { measure: "late", line: true, label: "running late" }), chart("bars", { y: [{ measure: "late" }] })]);

  it("is valid, and each takes what is counted from the measure and says its own words", () => {
    expect(validatePage(used, analyticsCatalog)).toEqual([]);
    const [figure, note, bars] = used.components.slice(1).map((c) => expandMeasures(c, analyticsCatalog.components[c.component]?.measures, used.data).component) as Record<string, unknown>[];
    expect(figure).toMatchObject({ sourceId: "lake", sql: late.sql, column: "late", aggregate: "sum", label: "Late lines" });
    expect(figure).not.toHaveProperty("measure");
    expect(note).toMatchObject({ column: "late", aggregate: "sum", label: "running late", line: true });
    expect(bars!.y).toEqual([{ column: "late", aggregate: "sum", label: "Late lines" }]);
  });

  it("leaves a page that names none exactly as it was", () => {
    const plain = page([metric("m", { sourceId: "lake", sql: late.sql, column: "late", aggregate: "sum", label: "Late lines" })], {});
    expect(expandMeasures(plain.components[1]!, analyticsCatalog.components.Metric!.measures, plain.data).component).toBe(plain.components[1]);
    expect(validatePage(plain, analyticsCatalog)).toEqual([]);
    expect(advice(plain)).toEqual([]);
  });

  it("agrees by construction: the same measure under one name is one figure", () => {
    expect(advice(used)).toEqual([]);
  });

  it("refuses a measure that is not defined, and names those that are", () => {
    const wrong = page([metric("figure", { measure: "lates" })]);
    expect(measureIssues(wrong.components, wrong.data, analyticsCatalog)).toEqual([{ path: "/figure/measure", message: expect.stringContaining('Defined: late.') }]);
    expect(validatePage(wrong, analyticsCatalog).map((issue) => issue.path)).toContain("/figure/measure");
  });

  it("refuses a definition written again differently, and a series over another query", () => {
    const again = page([metric("figure", { measure: "late", aggregate: "avg" }), chart("bars", { sql: "SELECT scope, late FROM lines WHERE status = 'Delayed'", y: [{ measure: "late" }] })]);
    const found = measureIssues(again.components, again.data, analyticsCatalog);
    expect(found.map((issue) => issue.path)).toEqual(["/figure/aggregate", "/bars/sql"]);
    expect(found[1]!.message).toContain('"@path": "/measures/late/sql"');
    // The same value written out is not a second definition.
    const echoed = page([metric("figure", { measure: "late", aggregate: "sum" })]);
    expect(measureIssues(echoed.components, echoed.data, analyticsCatalog)).toEqual([]);
  });

  it("reads a binding before comparing: the same query behind a binding is not a second definition", () => {
    const bound = page([metric("figure", { measure: "late", sql: { "@path": "/sql/lines" } }), chart("bars", { sql: { "@path": "/sql/lines" }, y: [{ measure: "late" }] })]);
    expect(measureIssues(bound.components, bound.data, analyticsCatalog)).toEqual([]);
    expect(validatePage(bound, analyticsCatalog)).toEqual([]);
    // The measure's own value may be the binding.
    const shared = { ...bound, data: { measures: { late: { ...late, sql: { "@path": "/sql/lines" } } }, sql: { lines: late.sql } } };
    expect(measureIssues(shared.components, shared.data, analyticsCatalog)).toEqual([]);
  });

  it("does not count spacing or a closing semicolon as another query", () => {
    const spaced = page([metric("figure", { measure: "late", sql: `  ${late.sql.replace(/ /g, "\n  ")} ; ` })]);
    expect(measureIssues(spaced.components, spaced.data, analyticsCatalog)).toEqual([]);
    const other = page([metric("figure", { measure: "late", sql: { "@path": "/sql/other" } })]);
    other.data = { ...(other.data as object), sql: { other: "SELECT scope, late FROM lines WHERE status = 'Delayed'" } };
    expect(measureIssues(other.components, other.data, analyticsCatalog).map((issue) => issue.path)).toEqual(["/figure/sql"]);
  });

  it("says a real conflict to the author in one sentence that names the component, and draws what the measure says", () => {
    const again = page([metric("figure", { measure: "late", aggregate: "avg" })]);
    const said: string[] = [];
    tellFigures(again.components, again.data, analyticsCatalog, new Set(), (note) => said.push(note));
    expect(said).toEqual(['Metric "figure" (aggregate): Measure "late" already says aggregate another way, so this is drawn as the measure says: leave aggregate out.']);
    expect(expandMeasures(again.components[1]!, analyticsCatalog.components.Metric!.measures, again.data).component).toMatchObject({ aggregate: "sum", column: "late" });
  });

  it("needs a Metric to have its four props or a measure", () => {
    const bare = page([metric("figure", { column: "late" })], {});
    expect(validatePage(bare, analyticsCatalog)[0]).toMatchObject({ path: "/figure/measure", message: expect.stringContaining("`sourceId`, `sql`, `aggregate` and `label`") });
  });
});

describe("figures with one name worked out two ways", () => {
  const counted = { sourceId: "lake", sql: late.sql, aggregate: "sum", column: "late", label: "Late lines" };

  it("is said once, to the author, naming both and how each is worked out", () => {
    const split = page([metric("headline", counted), chart("bars", { y: [{ column: "status", aggregate: "count", label: "late lines" }] })], {});
    const [said, ...more] = advice(split);
    expect(more).toEqual([]);
    expect(said).toContain('"Late lines" is written as 2 different figures');
    expect(said).toContain('Metric "headline" (sum of late)');
    expect(said).toContain('Chart "bars" series 1 (count of status)');
    expect(said).toContain("`measure`");
  });

  it("compares what the rows are, not the list of columns, and ignores a name used once", () => {
    const columns = page([metric("a", counted), metric("b", { ...counted, sql: "SELECT late FROM  lines" }), metric("c", { ...counted, label: "Late, all time", sql: "SELECT late FROM lines WHERE 1 = 1" })], {});
    expect(advice(columns)).toEqual([]);
    const rows = page([metric("a", counted), metric("b", { ...counted, sql: "SELECT late FROM lines WHERE status = 'Delayed'" })], {});
    expect(advice(rows)).toHaveLength(1);
  });

  it("holds figures to the filters they follow", () => {
    const followed = page([metric("a", { ...counted, filters: { "@path": "/filters" } }), metric("b", counted)], {});
    expect(advice(followed)).toHaveLength(1);
  });

  it("reads the query through a binding", () => {
    const bound = { ...counted, sql: { "@path": "/sql/lines" } };
    expect(advice(page([metric("a", counted), metric("b", bound)], {}))).toEqual([]);
  });
});

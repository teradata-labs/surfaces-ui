import { memoryDataSource } from "@surfaces-ui/data";
import { type AppDocument, appAgentPrompt, parseApp, validateApp, validateAppData } from "@surfaces-ui/document";
import { describe, expect, it } from "vitest";
import { analyticsCatalog } from "./analytics.js";
import { orderRows, ordersApp } from "./react/app.fixture.js";

// A `DataSource` is given as it is: `validateAppData` asks for the two calls it makes, by shape.
const dataSource = memoryDataSource({ tables: { orders: orderRows } });
const SQL = "SELECT * FROM orders";
const app = (components: Record<string, unknown>[]): AppDocument => ({
  id: "a",
  title: "A",
  catalogId: analyticsCatalog.id,
  pages: [{ route: "/", page: { id: "home", title: "Home", catalogId: analyticsCatalog.id, components: components as never } }],
});
const lines = (problems: { path: string; message: string }[]) => problems.map((p) => `${p.path}: ${p.message.split(".")[0]}`);

describe("validateAppData with the analytics catalog", () => {
  it("passes the orders app against its rows", async () => {
    expect(validateApp(ordersApp, analyticsCatalog)).toEqual([]);
    const report = await validateAppData(ordersApp, analyticsCatalog, dataSource);
    expect(report.problems).toEqual([]);
    expect(report.queries).toBe(1);
  });

  it("checks every place a data component names a column", async () => {
    const components = [
      { id: "root", component: "Column", children: ["metric", "grid", "chart", "pivot", "result", "spark", "bullet", "bar", "feed", "explore", "panels", "map", "save", "cohort", "tree", "alert", "tier"] },
      { id: "alert", component: "AlertEditor", sourceId: "memory", sql: SQL, column: "refnds", aggregate: "sum", threshold: 5 },
      { id: "cohort", component: "CohortGrid", sourceId: "memory", sql: SQL, cohort: "signup", period: "months_in", column: "customer" },
      { id: "tree", component: "MetricTree", sourceId: "memory", sql: SQL, nodes: [{ id: "a", label: "Total", column: "amount", aggregate: "sum" }, { id: "b", parent: "a", label: "North", column: "amt", aggregate: "sum", filters: [{ column: "regoin", op: "eq", values: ["North"] }] }] },
      { id: "panels", component: "SmallMultiples", sourceId: "memory", sql: SQL, by: "zone", x: "placed_on", y: { column: "amt", aggregate: "sum" } },
      { id: "map", component: "GeoMap", sourceId: "memory", sql: SQL, map: "world", region: "country", value: { column: "sales", aggregate: "sum" } },
      { id: "save", component: "ExportButton", sourceId: "memory", sql: SQL, columns: ["customer", "buyer_name"], sorts: [{ column: "placed_on" }] },
      { id: "metric", component: "Metric", sourceId: "memory", sql: SQL, column: "amnt", aggregate: "sum", label: "Total", filters: [{ column: "regoin", op: "eq", values: ["North"] }], compare: { previous: "period", column: "ordrd" } },
      { id: "grid", component: "DataGrid", sourceId: "memory", sql: SQL, rowKey: "id", sorts: [{ column: "amount" }, { column: "when" }], columns: { order: ["customer", "cust"], hidden: ["hid"], pinned: ["pind"], wrap: ["wrp"] }, rules: [{ column: "amount", op: "gt", value: 5, tone: "danger" }, { column: "amt", op: "empty", tone: "warning" }], bars: [{ column: "barr", max: 10 }] },
      {
        id: "chart",
        component: "Chart",
        sourceId: "memory",
        sql: SQL,
        type: "bar",
        x: "area",
        splitBy: "kind",
        y: [{ column: "amount", aggregate: "sum" }, { column: "qty", aggregate: "sum" }, { expression: "a / b", terms: { a: { column: "amount", aggregate: "sum" }, b: { column: "cost", aggregate: "sum" } } }],
      },
      { id: "pivot", component: "PivotTable", sourceId: "memory", sql: SQL, rows: ["region", "zone"], columns: [{ column: "month", grain: "month" }], measures: [{ column: "units", aggregate: "sum" }] },
      { id: "result", component: "QueryResult", sourceId: "memory", sql: SQL, sorts: [{ column: "rank" }] },
      { id: "spark", component: "Sparkline", sourceId: "memory", sql: SQL, x: "ordered_at", grain: "month", column: "amount", aggregate: "sum", label: "Trend" },
      { id: "bullet", component: "BulletGraph", sourceId: "memory", sql: SQL, column: "score", aggregate: "avg", label: "Score", ranges: [{ to: 10, label: "Good" }] },
      { id: "bar", component: "FilterBar", sourceId: "memory", sql: SQL, filters: { "@path": "/filters" }, columns: ["region", "status"] },
      { id: "feed", component: "RowList", sourceId: "memory", sql: SQL, child: "card", label: "Orders", rowKey: "order_id", sorts: [{ column: "placed" }] },
      { id: "card", component: "Card", child: "inside" },
      { id: "inside", component: "Column", children: ["who", "what"] },
      { id: "who", component: "Text", text: { "@path": "customer" } },
      { id: "what", component: "Text", text: { "@call": "formatString", args: { value: "${amount} for ${buyer}" } } },
      { id: "tier", component: "FilterSelect", label: "Tier", column: "tire", filters: { "@path": "/filters" }, sourceId: "memory", sql: SQL },
      { id: "explore", component: "Explorer", sourceId: "memory", sql: SQL, fields: [{ id: "rev", kind: "metric", label: "Revenue", column: "revenue", aggregate: "sum" }] },
    ];
    const given = app(components);
    expect(validateApp(given, analyticsCatalog)).toEqual([]);
    const report = await validateAppData(given, analyticsCatalog, dataSource);
    expect(lines(report.problems).map((l) => l.replace(" is not a column of this component's query", ""))).toEqual([
      '/pages/0/page/alert/column: "refnds"',
      '/pages/0/page/cohort/cohort: "signup"',
      '/pages/0/page/cohort/period: "months_in"',
      '/pages/0/page/tree/nodes/1/column: "amt"',
      '/pages/0/page/tree/nodes/1/filters/0/column: "regoin"',
      '/pages/0/page/panels/by: "zone"',
      '/pages/0/page/panels/x: "placed_on"',
      '/pages/0/page/panels/y/column: "amt"',
      '/pages/0/page/map/region: "country"',
      '/pages/0/page/map/value/column: "sales"',
      '/pages/0/page/save/columns/1: "buyer_name"',
      '/pages/0/page/save/sorts/0/column: "placed_on"',
      '/pages/0/page/metric/column: "amnt"',
      '/pages/0/page/metric/filters/0/column: "regoin"',
      '/pages/0/page/metric/compare/column: "ordrd"',
      '/pages/0/page/grid/rowKey: "id"',
      '/pages/0/page/grid/sorts/1/column: "when"',
      '/pages/0/page/grid/columns/order/1: "cust"',
      '/pages/0/page/grid/columns/hidden/0: "hid"',
      '/pages/0/page/grid/columns/pinned/0: "pind"',
      '/pages/0/page/grid/columns/wrap/0: "wrp"',
      '/pages/0/page/grid/rules/1/column: "amt"',
      '/pages/0/page/grid/bars/0/column: "barr"',
      '/pages/0/page/chart/x: "area"',
      '/pages/0/page/chart/splitBy: "kind"',
      '/pages/0/page/chart/y/1/column: "qty"',
      '/pages/0/page/chart/y/2/terms/b/column: "cost"',
      '/pages/0/page/pivot/rows/1: "zone"',
      '/pages/0/page/pivot/columns/0/column: "month"',
      '/pages/0/page/pivot/measures/0/column: "units"',
      '/pages/0/page/result/sorts/0/column: "rank"',
      '/pages/0/page/spark/x: "ordered_at"',
      '/pages/0/page/bullet/column: "score"',
      '/pages/0/page/bar/columns/1: "status"',
      '/pages/0/page/feed/sorts/0/column: "placed"',
      '/pages/0/page/what/text: "buyer"',
      '/pages/0/page/tier/column: "tire"',
      '/pages/0/page/explore/fields/0/column: "revenue"',
    ]);
    expect(report.queries).toBe(1);
  });

  it("gives the memory source's own words for SQL it cannot run and a table it does not have", async () => {
    const report = await validateAppData(
      app([
        { id: "root", component: "Column", children: ["a", "b"] },
        { id: "a", component: "DataGrid", sourceId: "memory", sql: "SELECT * FROM order_lines" },
        { id: "b", component: "DataGrid", sourceId: "lake", sql: SQL },
      ]),
      analyticsCatalog,
      dataSource,
    );
    expect(report.problems).toEqual([
      { path: "/pages/0/page/b/sourceId", message: '"lake" is not a source. Sources: memory.' },
      { path: "/pages/0/page/a/sql", message: "The query failed: Table not found: order_lines." },
    ]);
  });

  it("finds nothing to run in the app prompt's own example beyond its source, which is the reader's to name", async () => {
    const prompt = appAgentPrompt(analyticsCatalog);
    const json = prompt.slice(prompt.indexOf("```json") + 7, prompt.indexOf("```", prompt.indexOf("```json") + 7));
    const parsed = parseApp(JSON.parse(json));
    if (!("app" in parsed)) throw new Error("the example is an app");
    const report = await validateAppData(parsed.app, analyticsCatalog, dataSource);
    // Every data component in the example is found by the catalog's `query` declarations: each is reported for its source.
    expect(report.problems.length).toBeGreaterThan(0);
    expect(report.problems.every((p) => p.path.endsWith("/sourceId"))).toBe(true);
  });
});

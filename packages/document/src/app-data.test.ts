import { describe, expect, it } from "vitest";
import { z } from "zod";
import type { AppDocument } from "./app.js";
import { type AppDataSource, validateAppData } from "./app-data.js";
import { defineCatalog } from "./catalog.js";
import { childId, childList, dataBinding, dynamicString } from "./dynamic.js";

/** A made-up catalog: a list over a query, a list that draws a component per row, and plain components. */
const catalog = defineCatalog({
  id: "acme",
  title: "Acme",
  description: "Test catalog.",
  components: {
    Stack: { description: "A stack.", props: { children: childList }, example: { id: "root", component: "Stack", children: [] } },
    Label: { description: "Text.", props: { text: dynamicString }, example: { id: "l", component: "Label", text: "x" } },
    Listing: {
      description: "Rows of a query.",
      props: {
        from: dynamicString,
        statement: dynamicString,
        key: z.string().optional(),
        order: z.array(z.strictObject({ column: z.string() })).optional(),
        where: z.union([z.array(z.strictObject({ column: z.string(), values: z.array(z.unknown()).optional() })), dataBinding]).optional(),
        marks: z.record(z.string(), z.strictObject({ column: z.string() })).optional(),
      },
      example: { id: "list", component: "Listing", from: "shop", statement: "SELECT * FROM orders" },
      query: { sourceId: "from", sql: "statement", columns: ["key", "order/*/column", "where/*/column", "marks/*/column"] },
    },
    Feed: {
      description: "A component per row.",
      props: { sourceId: dynamicString, sql: dynamicString, child: childId },
      example: { id: "feed", component: "Feed", sourceId: "shop", sql: "SELECT * FROM orders", child: "card" },
      query: { rowChild: "child" },
    },
  },
});

const TABLES: Record<string, string[]> = { orders: ["order_id", "region", "amount"], customers: ["customer_id", "Name"] };

/** A stand-in source: `SELECT * FROM <table>` over two tables, recording what it was asked and how many ran at once. */
function source(wait = 0) {
  const log = { statements: [] as string[], most: 0, running: 0, limits: [] as number[], batchesRead: 0 };
  const dataSource: AppDataSource = {
    listSources: async () => ({ sources: [{ id: "shop" }, { id: "bare" }] }),
    async *execute(request, options) {
      log.statements.push(request.query.baseSql);
      log.limits.push(request.query.page.limit);
      log.most = Math.max(log.most, ++log.running);
      try {
        if (wait) await new Promise((resolve) => setTimeout(resolve, wait));
        if (options?.signal?.aborted) throw new Error("cancelled");
        const table = /^SELECT \* FROM (\w+)/.exec(request.query.baseSql)?.[1];
        if (!table) throw Object.assign(new Error('[invalid_argument] syntax error at or near "SELEC".'), { line: 1, column: 1 });
        if (!TABLES[table]) throw new Error(`Table with name ${table} does not exist!`);
        yield { part: { case: "header", value: { columns: request.sourceId === "bare" ? [] : TABLES[table].map((name) => ({ name })) } } };
        log.batchesRead++;
        yield { part: { case: "batch", value: {} } };
      } finally {
        log.running--;
      }
    },
  };
  return { dataSource, log };
}

const app = (components: Record<string, unknown>[], more: Partial<AppDocument> = {}): AppDocument => ({
  id: "a",
  title: "A",
  catalogId: "acme",
  pages: [{ route: "/", page: { id: "home", title: "Home", catalogId: "acme", components: components as never } }],
  ...more,
});
const listing = (id: string, props: Record<string, unknown> = {}) => ({ id, component: "Listing", from: "shop", statement: "SELECT * FROM orders", ...props });

describe("validateAppData", () => {
  it("passes an app whose sources, SQL and columns are all real, reading one row's header and no rows", async () => {
    const { dataSource, log } = source();
    const report = await validateAppData(app([listing("root", { key: "order_id", order: [{ column: "amount" }], where: [{ column: "region", values: ["EU"] }] })]), catalog, dataSource);
    expect(report.problems).toEqual([]);
    expect(report.skipped).toEqual([]);
    expect(report.queries).toBe(1);
    expect(log.limits).toEqual([1]);
    expect(log.batchesRead).toBe(0);
  });

  it("names a source that is not there, and does not run its query", async () => {
    const { dataSource, log } = source();
    const report = await validateAppData(app([listing("root", { from: "warehouse" })]), catalog, dataSource);
    expect(report.problems).toEqual([{ path: "/pages/0/page/root/from", message: '"warehouse" is not a source. Sources: shop, bare.' }]);
    expect(log.statements).toEqual([]);
  });

  it("gives SQL that fails as a problem at the component, with the backend's message and position", async () => {
    const { dataSource } = source();
    const report = await validateAppData(
      app([{ id: "root", component: "Stack", children: ["a", "b"] }, listing("a", { statement: "SELEC 1" }), listing("b", { statement: "SELECT * FROM order" })]),
      catalog,
      dataSource,
    );
    expect(report.problems).toEqual([
      { path: "/pages/0/page/a/statement", message: 'The query failed: syntax error at or near "SELEC" (line 1, column 1).' },
      { path: "/pages/0/page/b/statement", message: "The query failed: Table with name order does not exist!" },
    ]);
  });

  it("names each column the query does not have: a key, a sort, a filter, an entry of a record", async () => {
    const { dataSource } = source();
    const report = await validateAppData(
      app([listing("root", { key: "id", order: [{ column: "amount" }, { column: "total" }], where: [{ column: "Region" }], marks: { top: { column: "rank" } } })]),
      catalog,
      dataSource,
    );
    expect(report.problems).toEqual([
      { path: "/pages/0/page/root/key", message: '"id" is not a column of this component\'s query. Columns: order_id, region, amount.' },
      { path: "/pages/0/page/root/order/1/column", message: '"total" is not a column of this component\'s query. Columns: order_id, region, amount.' },
      { path: "/pages/0/page/root/where/0/column", message: '"Region" is not a column of this component\'s query. Did you mean "region"? Columns: order_id, region, amount.' },
      { path: "/pages/0/page/root/marks/top/column", message: '"rank" is not a column of this component\'s query. Columns: order_id, region, amount.' },
    ]);
  });

  it("skips SQL, a source and a filter list that are bindings, and says what it skipped", async () => {
    const { dataSource, log } = source();
    const report = await validateAppData(
      app(
        [
          { id: "root", component: "Stack", children: ["a", "b", "c"] },
          listing("a", { statement: { "@path": "/app/sql" } }),
          listing("b", { from: { "@path": "/app/source" } }),
          listing("c", { where: { "@path": "/app/filters" } }),
        ],
        { state: { sql: { type: "string" }, source: { type: "string" }, filters: { type: "array" } } },
      ),
      catalog,
      dataSource,
    );
    expect(report.problems).toEqual([]);
    expect(report.skipped).toEqual([
      { path: "/pages/0/page/a/statement", message: "`statement` is a binding, so the query was not run and its columns were not checked." },
      { path: "/pages/0/page/b/from", message: "`from` is a binding, so the query was not run and its columns were not checked." },
    ]);
    expect(log.statements).toEqual(["SELECT * FROM orders"]);
  });

  it("says so when a source runs the query but does not list its columns", async () => {
    const { dataSource } = source();
    const report = await validateAppData(app([listing("root", { from: "bare", key: "nope" })]), catalog, dataSource);
    expect(report.problems).toEqual([]);
    expect(report.skipped).toEqual([{ path: "/pages/0/page/root/statement", message: "The source ran the query but did not list its columns, so they were not checked." }]);
  });

  it("checks the relative paths of a component drawn per row, and leaves absolute ones and a nested list's alone", async () => {
    const { dataSource } = source();
    const report = await validateAppData(
      app(
        [
          { id: "root", component: "Feed", sourceId: "shop", sql: "SELECT * FROM orders", child: "card" },
          { id: "card", component: "Stack", children: ["region", "words", "title", "inner", "outside"] },
          { id: "region", component: "Label", text: { "@path": "region" } },
          { id: "words", component: "Label", text: { "@call": "formatString", args: { value: "${amount} in ${regoin|somewhere} for ${/app/who}" } } },
          { id: "title", component: "Label", text: { "@path": "/app/who" } },
          { id: "missing", component: "Label", text: { "@path": "nowhere" } },
          { id: "inner", component: "Feed", sourceId: "shop", sql: "SELECT * FROM customers", child: "person" },
          { id: "person", component: "Label", text: { "@path": "Name" } },
          { id: "outside", component: "Label", text: { "@path": "order_no" } },
        ],
        { state: { who: { type: "string" } } },
      ),
      catalog,
      dataSource,
    );
    expect(report.problems.map((p) => `${p.path}: ${p.message.split(".")[0]}`)).toEqual([
      '/pages/0/page/words/text: "regoin" is not a column of this component\'s query',
      '/pages/0/page/outside/text: "order_no" is not a column of this component\'s query',
    ]);
  });

  it("reads a template made to be slow in linear time", async () => {
    const { dataSource } = source();
    // Many "${" with no closing brace, in the shapes CodeQL named: read in one pass, not once per "${".
    const hostile = `\${${"{{".repeat(50_000)}${"\${{|".repeat(30_000)}${"\${{".repeat(30_000)}`;
    const started = performance.now();
    const report = await validateAppData(
      app([
        { id: "root", component: "Feed", sourceId: "shop", sql: "SELECT * FROM orders", child: "words" },
        { id: "words", component: "Label", text: { "@call": "formatString", args: { value: hostile } } },
      ]),
      catalog,
      dataSource,
    );
    expect(performance.now() - started).toBeLessThan(1000);
    expect(report.problems).toEqual([]);
  });

  it("runs the same SQL once however many components use it, and no more than `concurrency` at a time", async () => {
    const { dataSource, log } = source(5);
    const tables = ["orders", "customers", "a", "b", "c", "d", "e"];
    const components = [
      { id: "root", component: "Stack", children: tables.flatMap((t) => [`${t}-1`, `${t}-2`]) },
      ...tables.flatMap((t) => [listing(`${t}-1`, { statement: `SELECT * FROM ${t}` }), listing(`${t}-2`, { statement: `SELECT * FROM ${t}` })]),
    ];
    const report = await validateAppData(app(components), catalog, dataSource, { concurrency: 2 });
    expect(report.queries).toBe(7);
    expect(log.statements).toHaveLength(7);
    expect(log.most).toBe(2);
    expect(report.problems).toHaveLength(10); // Five tables that do not exist, each used twice.
  });

  it("reports a query that takes too long, and stops when asked", async () => {
    const slow = source(200);
    const late = await validateAppData(app([listing("root")]), catalog, slow.dataSource, { timeoutMs: 20 });
    expect(late.problems).toEqual([{ path: "/pages/0/page/root/statement", message: "The query failed: It took longer than 0 seconds." }]);
    const stop = new AbortController();
    stop.abort();
    const stopped = await validateAppData(app([listing("root")]), catalog, source().dataSource, { signal: stop.signal });
    expect(stopped.problems[0]!.message).toBe("The query failed: The check was stopped.");
  });

  it("gives a document that is not an app its shape's problems and runs nothing", async () => {
    const { dataSource, log } = source();
    const report = await validateAppData({ id: "a" } as AppDocument, catalog, dataSource);
    expect(report.problems.length).toBeGreaterThan(0);
    expect(log.statements).toEqual([]);
  });
});

import { FilterOperator, SqlDialect } from "@surfaces-ui/proto";
import { parses } from "@surfaces-ui/sql";
import { describe, expect, it } from "vitest";
import { type ConnectorHost, callQueue, connectorCaller, connectorDataSource, connectorQuery, withPageRows } from "./connector.js";

/** A host with one connector whose query tool answers as the MotherDuck server does. */
function fakeHost(answer: (sql: string) => unknown = () => ({ columns: ["n"], columnTypes: ["BIGINT"], rows: [[3]] })) {
  const asked: string[] = [];
  const described: string[] = [];
  const host: ConnectorHost = {
    listTools: async (server) => ({ servers: [{ server: server ?? "Shop", tools: [{ name: "list_tables" }, { name: "execute_query" }, { name: "send_email" }] }] }),
    describeTool: async (_server, tool) => {
      described.push(tool);
      return { name: tool, inputSchema: { type: "object", properties: tool === "execute_query" ? { sql: { type: "string" } } : {} } };
    },
    callTool: async (_server, _tool, input) => {
      const sql = (input as { sql: string }).sql;
      asked.push(sql);
      return { content: [{ type: "text", text: JSON.stringify(answer(sql)) }] };
    },
  };
  return { host, asked, described };
}

describe("a host's connector as a data source", () => {
  it("runs here as it does in the connected bundle, with the parser left out", () => {
    expect(() => parses("SELECT 1", SqlDialect.DUCKDB)).toThrow(/no SQL parser/);
  });

  it("asks for the arguments only of tools that could run a query", async () => {
    const { host, described } = fakeHost();
    const tools = await connectorCaller(host, "Shop").list();
    expect(tools.map((t) => t.name)).toEqual(["list_tables", "execute_query", "send_email"]);
    expect(described).toEqual(["execute_query"]);
  });

  it("sends a view's SQL through the connector's query tool, with no parser", async () => {
    const { host, asked } = fakeHost();
    const data = await connectorDataSource(host, [{ id: "shop", server: "Shop", dialect: "duckdb" }]);
    expect((await data.listSources({})).sources.map((s) => s.id)).toEqual(["shop"]);
    const counted = await data.count({ sourceId: "shop", query: { baseSql: "SELECT * FROM orders", filters: [{ column: "status", operator: FilterOperator.EQ, values: [{ kind: { case: "stringValue" as const, value: "x'; DROP TABLE orders; --" } }] }] } });
    expect(counted.rowCount).toBe(3n);
    const sent = asked.at(-1)!;
    expect(sent).toContain("FROM (SELECT * FROM orders)");
    // The value is written into the statement as text that cannot end it.
    expect(sent).toContain("'x''; DROP TABLE orders; --'");
  });

  it("refuses a statement that is not a query before anything is sent", async () => {
    const { host, asked } = fakeHost();
    const data = await connectorDataSource(host, [{ id: "shop", server: "Shop", dialect: "postgres" }]);
    await expect(data.count({ sourceId: "shop", query: { baseSql: "DELETE FROM orders" } })).rejects.toThrow(/Only queries/);
    expect(asked).toEqual([]);
  });

  it("says what to do when the connector cannot be used", async () => {
    const { host } = fakeHost();
    host.callTool = async () => Promise.reject({ code: "server_not_connected", message: "internal detail" });
    const data = await connectorDataSource(host, [{ id: "shop", server: "Shop", dialect: "duckdb" }]);
    await expect(data.count({ sourceId: "shop", query: { baseSql: "SELECT 1 AS n" } })).rejects.toThrow(/Add it in Claude's settings, under Connectors/);
  });

  it("keeps the database's own message when a query fails", async () => {
    const { host } = fakeHost();
    host.callTool = async () => Promise.reject({ code: "tool_error", message: 'Catalog Error: Table with name "nope" does not exist' });
    const data = await connectorDataSource(host, [{ id: "shop", server: "Shop", dialect: "duckdb" }]);
    await expect(data.count({ sourceId: "shop", query: { baseSql: "SELECT * FROM nope" } })).rejects.toThrow(/nope/);
  });

  it("will not take the page's own source id", async () => {
    await expect(connectorDataSource(fakeHost().host, [{ id: "page", server: "Shop", dialect: "duckdb" }])).rejects.toThrow(/own rows/);
  });

  it("reads the page's own rows as source \"page\" and everything else from the connectors", async () => {
    const calls: string[] = [];
    const source = (name: string) => ({ count: async (request: { sourceId?: string }) => (calls.push(`${name}:${request.sourceId}`), { rowCount: 0n }), listSources: async () => ({ sources: [] }) }) as never;
    const routed = withPageRows(source("connected"), () => source("own"));
    await routed.count({ sourceId: "page" });
    await routed.count({ sourceId: "shop" });
    expect(calls).toEqual(["own:page", "connected:shop"]);
  });

  it("sends a page's first query alone, and the rest two at a time once it has answered", async () => {
    const queue = callQueue(2);
    let running = 0;
    const most: number[] = [];
    const release: (() => void)[] = [];
    const call = (name: number) =>
      queue(async () => {
        running++;
        most[name] = running;
        await new Promise<void>((done) => release.push(done));
        running--;
      });
    const all = [0, 1, 2, 3, 4].map(call);
    const settle = () => new Promise((done) => setTimeout(done, 0));
    await settle();
    // Only the first has started: this is when a connector starts up and a person is asked to allow it.
    expect(release).toHaveLength(1);
    release[0]!();
    await settle();
    // Then two more, and never more than two.
    expect(release).toHaveLength(3);
    release[1]!();
    release[2]!();
    await settle();
    release[3]!();
    release[4]!();
    await Promise.all(all);
    expect(most[0]).toBe(1);
    expect(Math.max(...most)).toBe(2);
  });

  it("goes on to the rest when the first query fails", async () => {
    const queue = callQueue(2);
    await expect(queue(() => Promise.reject(new Error("no")))).rejects.toThrow("no");
    expect(await queue(async () => "next")).toBe("next");
  });

  it("asks once more when the connector says asking again may work, and only then", async () => {
    const { host } = fakeHost();
    let calls = 0;
    host.callTool = async () => {
      calls++;
      if (calls === 1) return Promise.reject({ code: "server_unavailable", message: "starting", retryable: true, retryAfterMs: 5 });
      return { content: [{ type: "text", text: JSON.stringify({ columns: ["n"], columnTypes: ["BIGINT"], rows: [[3]] }) }] };
    };
    const caller = connectorCaller(host, "Shop");
    await caller.call("execute_query", { sql: "SELECT 1" }, {});
    expect(calls).toBe(2);
    // A second failure is shown, in words; and a failure that is not marked is never asked again.
    host.callTool = async () => Promise.reject({ code: "server_unavailable", message: "x", retryable: true, retryAfterMs: 5 });
    await expect(connectorCaller(host, "Shop").call("execute_query", { sql: "SELECT 1" }, {})).rejects.toThrow(/did not answer/);
    calls = 0;
    host.callTool = async () => (calls++, Promise.reject({ code: "tool_error", message: "syntax error" }));
    await expect(connectorCaller(host, "Shop").call("execute_query", { sql: "SELECT 1" }, {})).rejects.toThrow("syntax error");
    expect(calls).toBe(1);
  });
});

describe("one query through a connector, for a table a document keeps", () => {
  it("sends the query as written and answers with rows by column name", async () => {
    const { host, asked } = fakeHost(() => ({ columns: ["payer", "rate"], columnTypes: ["VARCHAR", "DOUBLE"], rows: [["Medicare", 0.19], ["Medicaid", null]] }));
    const run = connectorQuery(host, [{ id: "td", server: "Shop", dialect: "teradata" }]);
    expect(await run("td", "SELECT payer, rate FROM payers")).toEqual([{ payer: "Medicare", rate: 0.19 }, { payer: "Medicaid", rate: null }]);
    expect(asked).toEqual(["SELECT payer, rate FROM payers"]);
  });

  it("says which sources there are when asked for one it does not have", async () => {
    const run = connectorQuery(fakeHost().host, [{ id: "td", server: "Shop", dialect: "teradata" }]);
    await expect(run("lake", "SELECT 1")).rejects.toThrow('no source "lake". It has: td');
  });
});

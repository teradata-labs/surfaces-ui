import { FilterOperator, SqlDialect } from "@surfaces-ui/proto";
import { parses } from "@surfaces-ui/sql";
import { describe, expect, it } from "vitest";
import { type ConnectorHost, connectorCaller, connectorDataSource, withPageRows } from "./connector.js";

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
});

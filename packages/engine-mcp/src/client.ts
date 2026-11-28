import { Client } from "@modelcontextprotocol/client";
import type { Transport } from "@modelcontextprotocol/client";
import type { ToolAnswer } from "./parse.js";
import { type ListedTool, type McpSql, type QueryToolOptions, sqlOver } from "./sql.js";

export { type ListedTool, type McpSql, type QueryToolOptions, type ToolCaller, databaseError, findQueryTool, sqlOver } from "./sql.js";

export interface McpSqlOptions extends QueryToolOptions {
  /** How to reach the database's MCP server. Opened once, on first use. `stdioServer` and `httpServer` build one. */
  transport(): Transport | Promise<Transport>;
  /** Give up connecting, or waiting for one query, after this long. Default 60 seconds. */
  timeoutMs?: number;
}

/** Connects to a database's MCP server and runs statements through its query tool. */
export function mcpSql(options: McpSqlOptions): McpSql {
  const timeout = options.timeoutMs ?? 60_000;
  return sqlOver(async () => {
    const client = new Client({ name: "surfaces-ui", version: "0" });
    try {
      await client.connect(await options.transport(), { timeout });
    } catch (error) {
      await client.close().catch(() => {});
      throw error;
    }
    return {
      server: client.getServerVersion()?.name ?? "",
      list: async () => (await client.listTools()).tools as ListedTool[],
      call: async (name, input, { signal }) => (await client.callTool({ name, arguments: input }, { signal, timeout })) as ToolAnswer,
      close: () => client.close(),
    };
  }, options);
}

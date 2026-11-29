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

/**
 * Where a host process can leave a function to be told how long each call to
 * the database's server took, in milliseconds (`globalThis[DATABASE_CALL]`).
 * A global and not an import, so this file still loads in a browser; only
 * the time is passed, never the statement or its answer.
 */
export const DATABASE_CALL = Symbol.for("surfaces-ui.database-call");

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
      call: async (name, input, { signal }) => {
        const told = (globalThis as { [DATABASE_CALL]?: unknown })[DATABASE_CALL];
        if (typeof told !== "function") return (await client.callTool({ name, arguments: input }, { signal, timeout })) as ToolAnswer;
        const start = performance.now();
        try {
          return (await client.callTool({ name, arguments: input }, { signal, timeout })) as ToolAnswer;
        } finally {
          (told as (ms: number) => void)(performance.now() - start);
        }
      },
      close: () => client.close(),
    };
  }, options);
}

import { StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import type { Transport } from "@modelcontextprotocol/client";

import type { Engine } from "@surfaces-ui/engine";
import { type McpSqlOptions, mcpSql } from "./client.js";
import { type McpEngineSettings, createMcpEngineOver } from "./engine.js";

export { type ListedTool, type McpSql, type McpSqlOptions, type QueryToolOptions, type ToolCaller, DATABASE_CALL, databaseError, findQueryTool, mcpSql, sqlOver } from "./client.js";
export { type McpEngineSettings, createMcpEngineOver, standardType, teradataMcpClient, typeOfValues } from "./engine.js";

export interface McpEngineOptions extends McpSqlOptions, McpEngineSettings {}

/** The engine over a database's MCP server that this process connects to. */
export function createMcpEngine(options: McpEngineOptions): Promise<Engine> {
  return createMcpEngineOver((always) => mcpSql({ ...options, arguments: { ...always, ...options.arguments } }), options);
}
export { inlineParams, literal } from "./literal.js";
export { type SqlColumn, type SqlRows, type ToolAnswer, readRows, toolError } from "./parse.js";
export { pythonLiteral } from "./python.js";

/**
 * A database's MCP server over Streamable HTTP. `token` is called per
 * connection and its value sent as a bearer token; the host reads it from
 * its own environment or vault, never from config.
 */
export function httpServer(url: string, options: { token?(): string | undefined; headers?: Record<string, string> } = {}): () => Transport {
  return () => {
    const token = options.token?.();
    return new StreamableHTTPClientTransport(new URL(url), { requestInit: { headers: { ...options.headers, ...(token ? { Authorization: `Bearer ${token}` } : {}) } } });
  };
}

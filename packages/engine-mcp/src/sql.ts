import { EngineError } from "@surfaces-ui/engine";
import { type SqlRows, type ToolAnswer, readRows, toolError } from "./parse.js";

/** What every way of running a query tool takes, whether through an MCP connection or a host that holds one. */
export interface QueryToolOptions {
  /** The server's tool that runs a query. Found by its shape when left out. */
  tool?: string;
  /** The tool's argument that takes the SQL. Found from the tool's schema when left out. */
  argument?: string;
  /** Other arguments sent with every query, such as a project id or a row limit. Never a credential. */
  arguments?: Record<string, unknown>;
}

/**
 * A server's tools as something else reaches them: an MCP connection this
 * process opened (`mcpSql`), or a host that already holds the connection and
 * calls tools for a page (a Claude artifact's connectors). `call` rejects
 * with the server's message when a tool fails.
 */
export interface ToolCaller {
  /** The server's tools; a tool's `inputSchema` may be missing where the host does not give it. */
  list(): Promise<ListedTool[]>;
  call(tool: string, input: Record<string, unknown>, options: { signal?: AbortSignal }): Promise<ToolAnswer>;
  /** The server's name, for `describe`. */
  server?: string;
  close?(): Promise<void>;
}

/** A database's MCP server, used for one thing: running a statement and reading its rows. */
export interface McpSql {
  query(sql: string, options?: { signal?: AbortSignal }): Promise<SqlRows>;
  /** The query tool in use and the other tools the server lists, once connected. */
  describe(): Promise<{ tool: string; argument: string; tools: string[]; server: string }>;
  close(): Promise<void>;
}

export interface ListedTool {
  name: string;
  inputSchema?: { properties?: Record<string, { type?: unknown }> };
}

const SQL_ARGUMENTS = ["sql", "query", "statement"];
/** Query tools of the servers this was written against, most specific first; a read-only form is preferred where a server has both. */
const KNOWN = ["base_readQuery", "execute_sql_read_only", "execute_sql_readonly", "execute_query", "execute_sql", "run_snowflake_query", "mysql_query", "read_query", "query", "run-sql"];

/**
 * Picks the tool that runs SQL: one with a text argument named `sql`,
 * `query` or `statement`. The argument is not required to be marked
 * required, since several servers leave that out.
 */
export function findQueryTool(tools: ListedTool[], wanted?: { tool?: string; argument?: string }): { tool: string; argument: string } {
  const argumentOf = (tool: ListedTool) => {
    const properties = tool.inputSchema?.properties ?? {};
    return wanted?.argument ?? SQL_ARGUMENTS.find((name) => name in properties);
  };
  if (wanted?.tool) {
    const tool = tools.find((t) => t.name === wanted.tool);
    if (!tool) throw new EngineError("UNSUPPORTED", `The data server has no tool named ${wanted.tool}. It lists: ${tools.map((t) => t.name).join(", ") || "none"}.`);
    return { tool: tool.name, argument: argumentOf(tool) ?? "sql" };
  }
  const candidates = tools.filter((tool) => argumentOf(tool) !== undefined);
  const rank = (tool: ListedTool) => {
    const known = KNOWN.indexOf(tool.name);
    if (known !== -1) return known;
    if (/read[_-]?only/i.test(tool.name)) return KNOWN.length;
    return /(sql|query)/i.test(tool.name) ? KNOWN.length + 1 : KNOWN.length + 2;
  };
  const best = candidates.sort((a, b) => rank(a) - rank(b))[0];
  if (!best) {
    throw new EngineError("UNSUPPORTED", `The data server lists no tool that takes SQL (an argument named sql, query or statement). Name one with "tool". It lists: ${tools.map((t) => t.name).join(", ") || "none"}.`);
  }
  return { tool: best.name, argument: argumentOf(best)! };
}

/**
 * Runs statements through a server's query tool, however the server is
 * reached. `open` is called once, on first use, and again after it fails.
 */
export function sqlOver(open: () => Promise<ToolCaller>, options: QueryToolOptions = {}): McpSql {
  let opened: Promise<{ caller: ToolCaller; tool: string; argument: string; tools: string[] }> | undefined;
  const ready = () => {
    opened ??= (async () => {
      let caller: ToolCaller | undefined;
      try {
        caller = await open();
        const tools = await caller.list();
        return { caller, ...findQueryTool(tools, options), tools: tools.map((t) => t.name) };
      } catch (error) {
        await caller?.close?.().catch(() => {});
        opened = undefined;
        if (error instanceof EngineError) throw error;
        // How a server is reached can hold a credential (a command line, an address), so the reason is not passed on.
        throw new EngineError("ENGINE", "The data server could not be reached. Check that it is running and that its address or command is right.");
      }
    })();
    return opened;
  };
  return {
    async query(sql, queryOptions = {}) {
      const { caller, tool, argument } = await ready();
      let answer: ToolAnswer;
      try {
        answer = await caller.call(tool, { ...options.arguments, [argument]: sql }, { signal: queryOptions.signal });
      } catch (error) {
        if (queryOptions.signal?.aborted) throw new EngineError("CANCELLED", "The query was cancelled.");
        if (error instanceof EngineError) throw error;
        // A server that reports a failed query as a protocol error: its message is the database's.
        throw databaseError(error instanceof Error ? error.message : String((error as { message?: unknown } | null)?.message ?? error));
      }
      const failed = toolError(answer);
      if (failed !== undefined) throw databaseError(failed);
      try {
        return readRows(answer);
      } catch (error) {
        throw new EngineError("UNSUPPORTED", error instanceof Error ? error.message : String(error));
      }
    },
    async describe() {
      const { caller, tool, argument, tools } = await ready();
      return { tool, argument, tools, server: caller.server ?? "" };
    },
    async close() {
      const current = opened;
      opened = undefined;
      if (current) await current.then(({ caller }) => caller.close?.()).catch(() => {});
    },
  };
}

/** A database's error message as an EngineError with a code the UI understands. */
export function databaseError(message: string): EngineError {
  // A driver's message can run on into a stack trace; the first line is the database's own.
  const clean = (message.split("\n")[0] ?? "")
    .replace(/^MCP error -?\d+:\s*/i, "")
    .replace(/^Internal error:\s*/i, "")
    .replace(/^\([\w.]+\)\s*/, "")
    .replace(/^(Error|Binder Error|Catalog Error|Parser Error|Conversion Error):\s*/i, "")
    .trim();
  // The message is another server's text, so it is searched for plain words, never matched with a pattern that can backtrack over it.
  const text = message.toLowerCase();
  const has = (...words: string[]) => words.some((word) => text.includes(word));
  const missing = has("does not exist", "not found", "doesn't exist");
  const code = has("timed out", "timeout", "time out")
    ? "TIMEOUT"
    : has("syntax error", "parser error", "parse error", "[error 3706]")
      ? "SYNTAX"
      : has("unknown column", "referenced column", "[error 3810]") || (has("column") && missing)
        ? "UNKNOWN_COLUMN"
        : has("[error 3807]") || ((has("relation", "table", "object") || has("doesn't exist")) && missing)
          ? "UNKNOWN_TABLE"
          : "ENGINE";
  return new EngineError(code, clean || "The data server reported an error.");
}

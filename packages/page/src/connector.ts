import type { DataSource } from "@surfaces-ui/data";
import { EngineError } from "@surfaces-ui/engine";
import { type ListedTool, type ToolAnswer, type ToolCaller, createMcpEngineOver, sqlOver } from "@surfaces-ui/engine-mcp/hosted";
import { createEngineServices } from "@surfaces-ui/engine-service";
import { SourceKind } from "@surfaces-ui/proto";

/** The part of a Claude artifact's `mcp` capability this uses (`await claude.use("mcp")`). */
export interface ConnectorHost {
  listTools(server?: string): Promise<{ servers?: { server: string; tools: { name: string }[] }[] }>;
  describeTool(server: string, tool: string): Promise<{ name: string; inputSchema?: unknown }>;
  callTool(server: string, tool: string, input?: unknown, options?: { signal?: AbortSignal }): Promise<ToolAnswer>;
}

/** One database, reached through a connector the person viewing the page has. */
export interface ConnectorSource {
  /** The id components name in `sourceId`. Not "page", which is the page's own rows. */
  id: string;
  /** The connector's name as the host lists it, such as "Teradata". */
  server: string;
  /** The database behind it, which decides the SQL written for it. */
  dialect: "postgres" | "mysql" | "duckdb" | "teradata";
  displayName?: string;
  /** The connector's tool that runs a query, and its argument that takes the SQL. Found by shape when left out. */
  tool?: string;
  argument?: string;
  /** Other arguments sent with every query, such as a project id. Never a credential. */
  arguments?: Record<string, unknown>;
  /** Teradata: the default database, and the databases a listing covers. */
  database?: string;
  databases?: string[];
}

const SQL_NAME = /sql|query|statement/i;

/**
 * A host's connector as the tools a query engine calls. The host names the
 * tools; their arguments are asked for one tool at a time, and only for the
 * tools that could run a query, since each question may be put to the person.
 */
export function connectorCaller(host: ConnectorHost, server: string, wanted?: string): ToolCaller {
  return {
    server,
    async list() {
      const listed = (await host.listTools(server)).servers?.find((s) => s.server === server)?.tools ?? [];
      const tools: ListedTool[] = [];
      for (const { name } of listed) {
        const likely = wanted !== undefined ? name === wanted : SQL_NAME.test(name);
        if (!likely) {
          tools.push({ name });
          continue;
        }
        const schema = await host.describeTool(server, name).then((d) => d.inputSchema, () => undefined);
        tools.push({ name, inputSchema: schema as ListedTool["inputSchema"] });
      }
      return tools;
    },
    async call(tool, input, { signal }) {
      try {
        return await host.callTool(server, tool, input, { signal });
      } catch (error) {
        throw hostError(error, server);
      }
    },
  };
}

/** A host's refusal in words a person can act on; a failed query keeps the database's own message. */
function hostError(error: unknown, server: string): Error {
  const { code, message } = (error ?? {}) as { code?: string; message?: string };
  if (code === "tool_error" || code === undefined) return new Error(message ?? String(error));
  const said: Record<string, string> = {
    needs_reauth: `Reconnect ${server} in Claude's settings, under Connectors, then open this page again.`,
    server_not_connected: `This page reads from ${server}. Add it in Claude's settings, under Connectors, then open this page again.`,
    not_granted: `This page was not allowed to use ${server}. Allow it in the page's permissions to see the data.`,
    not_in_manifest: `This page was not published with permission to use ${server}.`,
    rate_limited: `${server} is being asked too often. Wait a moment and try again.`,
    server_unavailable: `${server} did not answer. Try again in a moment.`,
  };
  return new EngineError(code === "server_unavailable" ? "TIMEOUT" : "ENGINE", said[code] ?? `${server} could not be used from this page (${code}).`);
}

/**
 * A DataSource over the viewer's connectors: each component's sort, filter,
 * page and total is written as SQL for the database's dialect and sent
 * through the connector's query tool, by the same services the dev server
 * runs. Nothing is kept between queries, and the rows never leave the page.
 */
export async function connectorDataSource(host: ConnectorHost, sources: ConnectorSource[]): Promise<DataSource> {
  const engines = await Promise.all(
    sources.map(async (source) => {
      if (source.id === "page") throw new Error('A connector source cannot be called "page": that is the page\'s own rows.');
      const caller = connectorCaller(host, source.server, source.tool);
      const engine = await createMcpEngineOver(
        (always) => sqlOver(async () => caller, { tool: source.tool, argument: source.argument, arguments: { ...always, ...source.arguments } }),
        { dialect: source.dialect, address: source.server, database: source.database, databases: source.databases },
      );
      return { id: source.id, displayName: source.displayName ?? source.server, kind: KIND[source.dialect], engine };
    }),
  );
  // No kept results: a kept result is the whole of a query's rows, which a page should not pull through a connector.
  return (await createEngineServices({ sources: engines, storedResults: false })).dataSource;
}

const KIND = { postgres: SourceKind.POSTGRES, mysql: SourceKind.MYSQL, duckdb: SourceKind.DUCKDB, teradata: SourceKind.TERADATA } as const;

/** Sends requests for source "page" to the page's own rows and every other one to the connectors. */
export function withPageRows(connected: DataSource, own: () => DataSource): DataSource {
  const routed: Record<string, unknown> = { ...connected };
  for (const name of Object.keys(connected) as (keyof DataSource)[]) {
    const method = connected[name];
    if (typeof method !== "function" || name === "listSources") continue;
    routed[name] = (request: { sourceId?: string }, options?: unknown) => {
      const target = request?.sourceId === "page" ? own() : connected;
      const call = target[name] as ((request: unknown, options?: unknown) => unknown) | undefined;
      if (!call) throw new Error("The page's own rows cannot answer this.");
      return call.call(target, request, options);
    };
  }
  return routed as unknown as DataSource;
}

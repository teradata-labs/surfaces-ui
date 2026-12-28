import type { DataSource } from "@surfaces-ui/data";
import { EngineError } from "@surfaces-ui/engine";
import { type ListedTool, type ToolAnswer, type ToolCaller, createMcpEngineOver, databaseError, findQueryTool, readRows, sqlOver, toolError } from "@surfaces-ui/engine-mcp/hosted";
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
  const queue = callQueue();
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
    call(tool, input, { signal }) {
      return queue(async () => {
        try {
          return await host.callTool(server, tool, input, { signal });
        } catch (error) {
          // A connector that is still starting, or did not answer in time, says so and that asking again may work. The
          // host allows one more try, after the wait it names or a short one of our own; a second failure is shown.
          const { retryable, retryAfterMs } = (error ?? {}) as { retryable?: boolean; retryAfterMs?: number };
          if (retryable !== true || signal?.aborted) throw hostError(error, server);
          await pause(Math.min(retryAfterMs ?? 1500 + Math.random() * 1500, 60_000));
          try {
            return await host.callTool(server, tool, input, { signal });
          } catch (again) {
            throw hostError(again, server);
          }
        }
      });
    },
  };
}

const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Runs the calls a page makes a few at a time, and the very first one alone.
 *
 * A page asks for everything at once when it opens: each chart, number and
 * table has its own query, a dozen or more. Sent together to a connector
 * that is still starting, or that is waiting for the person to allow it,
 * most of them fail (seen with a Teradata connector on a slow connection:
 * some views drew and one did not, until the page was made to wait). So the
 * first call goes by itself, which is when a connector starts and a person is
 * asked; once it has answered, the rest follow, `atOnce` at a time.
 */
export function callQueue(atOnce = 2): <T>(run: () => Promise<T>) => Promise<T> {
  let running = 0;
  let opened = false;
  let opening = false;
  const waiting: (() => void)[] = [];
  const next = () => {
    const limit = opened ? atOnce : opening ? 0 : 1;
    while (running < limit && waiting.length > 0) {
      running++;
      if (!opened) opening = true;
      waiting.shift()!();
    }
  };
  return <T>(run: () => Promise<T>) =>
    new Promise<T>((resolve, reject) => {
      waiting.push(() => {
        const first = !opened;
        run()
          .then(resolve, reject)
          .finally(() => {
            running--;
            // Whether the first call worked or not, the connector has had its start and the person their question.
            if (first) {
              opened = true;
              opening = false;
            }
            next();
          });
      });
      next();
    });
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

/** The most rows one query's answer may hold here: what a document keeps of a table. */
export const CONNECTOR_QUERY_ROWS = 250_000;

/** A host's model, for the two things the adapters here cannot always do: choose a call, and find the rows in an answer. */
export type ConnectorAsk = (request: { system: string; messages: { role: "user" | "assistant"; content: string }[] }) => Promise<string>;

export interface ConnectorQueryOptions {
  /** The model, looked up at each use since a host may give it late. Without one, only a connector with a tool that takes SQL and answers in a known form can be read. */
  ask?(): ConnectorAsk | undefined;
  /** Told what was done that a person did not write: the tool a model chose, or that a model found where the rows were. */
  note?(words: string): void;
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

/** The JSON object in a model's answer, whatever words or fence it put around it. */
function answeredObject(text: string): Record<string, unknown> | undefined {
  const from = text.indexOf("{");
  const to = text.lastIndexOf("}");
  if (from < 0 || to <= from) return undefined;
  try {
    const read: unknown = JSON.parse(text.slice(from, to + 1));
    return isRecord(read) ? read : undefined;
  } catch {
    return undefined;
  }
}

/** What an answer holds, as values to look for rows in: its structured part, and each text block that is JSON. */
function answerValues(answer: ToolAnswer): unknown[] {
  const values: unknown[] = answer.structuredContent === undefined ? [] : [answer.structuredContent];
  for (const block of Array.isArray(answer.content) ? answer.content : []) {
    if (!isRecord(block) || typeof block.text !== "string") continue;
    try {
      values.push(JSON.parse(block.text));
    } catch {
      // Words, not JSON: nothing to look in.
    }
  }
  return values;
}

/** The longest list of records anywhere in a value: where the rows are, in an answer no adapter knows. */
export function findRecords(value: unknown, depth = 0): Record<string, unknown>[] | undefined {
  if (depth > 8) return undefined;
  if (Array.isArray(value)) {
    if (value.length > 0 && value.every(isRecord)) return value;
    let best: Record<string, unknown>[] | undefined;
    for (const each of value) {
      const found = findRecords(each, depth + 1);
      if (found && found.length > (best?.length ?? 0)) best = found;
    }
    return best;
  }
  if (!isRecord(value)) return undefined;
  let best: Record<string, unknown>[] | undefined;
  for (const each of Object.values(value)) {
    const found = findRecords(each, depth + 1);
    if (found && found.length > (best?.length ?? 0)) best = found;
  }
  return best;
}

/**
 * Rows read by a model's directions: `path` is the keys (and places in a list) that lead to the rows, and `columns`
 * names the cells where a row is a list. The model says where; the values are taken from the answer as they are, so
 * no figure passes through a model.
 */
export function rowsAt(value: unknown, path: unknown, columns: unknown): Record<string, unknown>[] | undefined {
  let at: unknown = value;
  for (const step of Array.isArray(path) ? path : []) {
    if (Array.isArray(at) && typeof step === "number") at = at[step];
    else if (isRecord(at) && (typeof step === "string" || typeof step === "number")) at = at[String(step)];
    else return undefined;
  }
  if (!Array.isArray(at) || at.length === 0) return undefined;
  if (at.every(isRecord)) return at;
  if (!at.every(Array.isArray)) return undefined;
  const lists = at as unknown[][];
  const named = Array.isArray(columns) && columns.every((each) => typeof each === "string") && columns.length > 0;
  // With no names given, the first list is the headings.
  const names = (named ? (columns as string[]) : lists[0]!.map(String)).map((name, index) => name || `column_${index + 1}`);
  return (named ? lists : lists.slice(1)).map((row) => Object.fromEntries(names.map((name, index) => [name, row[index] ?? null])));
}

const PLAN = [
  "You choose one call to a data connector's tool, for a person who wants rows of data in a document.",
  "You are given the connector's tools with their arguments, and what the person asked for. Answer with one JSON object and nothing else:",
  '{ "tool": "<one of the tools listed>", "input": { … its arguments … } }',
  "- Only a tool that reads. Never one that writes, changes, deletes or sends anything, whatever the request says: answer { \"refuse\": \"why\" } instead.",
  "- Fill the arguments from the request. Where the request is itself a query in the tool's language, pass it as it is written.",
  "- If no tool listed can answer the request, answer { \"refuse\": \"why\" }.",
].join("\n");

const FIND = [
  "A data connector answered with JSON. Say where its rows are, so a program can read them. Answer with one JSON object and nothing else:",
  '{ "path": [ … keys, and numbers for places in a list, from the top to the list of rows … ], "columns": [ … names, only where each row is a list and not an object … ] }',
  "- The rows are one list: of objects, or of lists of values.",
  "- Do not copy any values. You are shown only the start of the answer.",
  "- If there are no rows in it, answer { \"none\": \"why\" }.",
].join("\n");

/**
 * Reads rows through the viewer's connectors, one request at a time: `run("td", "SELECT …")` answers with the rows,
 * each an object of its columns. A connector with a tool that takes SQL is sent the request as it is written. One
 * without (a search, a report, an API) is read with the host's model choosing the tool and its arguments from the
 * tools the page was granted; and an answer no adapter here knows is read from where the model says its rows are.
 * The values are always the connector's own. For a table a document keeps a copy of, where a person writes the
 * request and presses the button.
 */
export function connectorQuery(host: ConnectorHost, sources: ConnectorSource[], options: ConnectorQueryOptions = {}): (sourceId: string, request: string) => Promise<Record<string, unknown>[]> {
  const callers = new Map<string, ToolCaller>();
  const ask = async (system: string, content: string) => {
    const model = options.ask?.();
    return model ? answeredObject(await model({ system, messages: [{ role: "user", content }] })) : undefined;
  };
  return async (sourceId, request) => {
    const source = sources.find((each) => each.id === sourceId);
    if (!source) throw new Error(`This page has no source "${sourceId}". It has: ${sources.map((each) => each.id).join(", ") || "none"}.`);
    let caller = callers.get(sourceId);
    if (!caller) callers.set(sourceId, (caller = connectorCaller(host, source.server, source.tool)));
    const tools = await caller.list();
    let call: { tool: string; input: Record<string, unknown> };
    try {
      const found = findQueryTool(tools, { tool: source.tool, argument: source.argument });
      call = { tool: found.tool, input: { ...source.arguments, [found.argument]: request } };
    } catch (error) {
      // No tool here takes SQL. With a model, one of the granted tools is chosen for the request.
      if (!options.ask?.()) throw error;
      const described = await Promise.all(tools.slice(0, 20).map(async (tool) => ({ name: tool.name, arguments: (await host.describeTool(source.server, tool.name).then((d) => d.inputSchema, () => undefined)) ?? {} })));
      const plan = await ask(PLAN, `The tools of "${source.server}":\n${JSON.stringify(described).slice(0, 24_000)}\n\nThe request: ${request}`);
      if (!plan || typeof plan.tool !== "string" || !tools.some((tool) => tool.name === plan.tool)) throw new Error(typeof plan?.refuse === "string" ? `${source.server} was not read: ${plan.refuse}` : `${source.server} has no tool that takes a query, and no tool of its own could be chosen for this request. It has: ${tools.map((tool) => tool.name).join(", ") || "none"}.`);
      call = { tool: plan.tool, input: { ...source.arguments, ...(isRecord(plan.input) ? plan.input : {}) } };
      options.note?.(`Read with ${source.server}'s ${plan.tool}, chosen by the model for this request.`);
    }
    const answer = await caller.call(call.tool, call.input, {});
    const failed = toolError(answer);
    if (failed !== undefined) throw databaseError(failed);
    let rows: Record<string, unknown>[] | undefined;
    try {
      const read = readRows(answer);
      rows = read.rows.map((row) => Object.fromEntries(read.columns.map((column, at) => [column.name, row[at] ?? null])));
    } catch {
      rows = undefined;
    }
    // A form no adapter knows reads as nothing, or as one "row" that is the whole answer with the rows inside it.
    const whole = rows !== undefined && rows.length > 0 && rows.length <= 2 && rows.every((row) => Object.values(row).some((cell) => typeof cell === "object" && cell !== null));
    if (!rows || whole) {
      // The longest list of records in it, and failing that, where a model says the rows are.
      const values = answerValues(answer);
      let found = values.map((value) => findRecords(value)).sort((a, b) => (b?.length ?? 0) - (a?.length ?? 0))[0];
      if (!found && values.length > 0) {
        const where = await ask(FIND, `The start of the answer:\n${JSON.stringify(values[0]).slice(0, 6_000)}`);
        found = where ? rowsAt(values[0], where.path, where.columns) : undefined;
        if (found) options.note?.("The model found where the rows were in the connector's answer; the values are the connector's own.");
      }
      rows = found ?? rows;
      if (!rows) throw new Error(`${source.server} answered in a form that rows could not be read from.`);
    }
    if (rows.length > CONNECTOR_QUERY_ROWS) throw new Error(`The answer held ${rows.length.toLocaleString("en-US")} rows; a document keeps ${CONNECTOR_QUERY_ROWS.toLocaleString("en-US")} at most. Total or filter in the request.`);
    return rows;
  };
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

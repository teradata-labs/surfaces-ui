import { AsyncLocalStorage } from "node:async_hooks";

/** The key `@surfaces-ui/engine-mcp` looks under for a function to tell each database call's time to (`DATABASE_CALL` there). */
const DATABASE_CALL = Symbol.for("surfaces-ui.database-call");

/** One request a view made for data, and where its time went. No statement, name or value is kept. */
export interface TimedRequest {
  /** The data method: `execute` (rows for a view), `listTables`, and so on. */
  method: string;
  /** From the request reaching this server to its answer being ready, in milliseconds. */
  totalMs: number;
  /** Of that, the time spent waiting on the database's own MCP server (the database's work and that server's). */
  databaseMs: number;
  /** How many calls to the database's server the request made. None means the answer was already held here. */
  databaseCalls: number;
  /** The size of the answer handed to the view, in bytes of JSON. */
  bytes: number;
  failed: boolean;
}

const median = (values: number[]) => {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle]! : (sorted[middle - 1]! + sorted[middle]!) / 2;
};
const ms = (value: number) => `${Math.round(value)} ms`;

/**
 * Times the data requests of the views this server draws, split into the
 * wait on the database's own MCP server and everything this server adds on
 * top (rewriting the SQL, turning the answer into Arrow, packing it for the
 * view). It keeps the last `limit` requests in memory and nothing else. What
 * it cannot see: the time between the view and this server, which is the
 * host app's.
 */
export function createTiming(limit = 500) {
  const current = new AsyncLocalStorage<{ databaseMs: number; databaseCalls: number }>();
  const requests: TimedRequest[] = [];
  // The database connector reports each call's time here; it belongs to whichever request is running it.
  (globalThis as { [DATABASE_CALL]?: (ms: number) => void })[DATABASE_CALL] = (spent) => {
    const request = current.getStore();
    if (!request) return;
    request.databaseMs += spent;
    request.databaseCalls += 1;
  };

  async function around<T>(method: string, run: () => Promise<T>): Promise<T> {
    const tally = { databaseMs: 0, databaseCalls: 0 };
    const start = performance.now();
    let failed = false;
    let bytes = 0;
    try {
      const result = await current.run(tally, run);
      failed = (result as { isError?: boolean } | undefined)?.isError === true;
      const totalMs = performance.now() - start;
      // Measured after the clock stops, so the measuring is not counted.
      bytes = JSON.stringify((result as { structuredContent?: unknown } | undefined)?.structuredContent ?? null).length;
      requests.push({ method, totalMs, ...tally, bytes, failed });
      return result;
    } catch (error) {
      requests.push({ method, totalMs: performance.now() - start, ...tally, bytes, failed: true });
      throw error;
    } finally {
      if (requests.length > limit) requests.splice(0, requests.length - limit);
    }
  }

  /** The timings in words and numbers only, for a person or a model to read. */
  function report(): string {
    if (requests.length === 0) return "No view has asked this server for data yet. Draw a grid or a chart, sort it or page through it, then ask again.";
    const lines = [`Timings of the last ${requests.length} data requests made by views (medians). "Database" is the wait on the database's own MCP server; "added here" is what the Surfaces server adds on top.`];
    const methods = [...new Set(requests.map((request) => request.method))];
    for (const method of methods) {
      const all = requests.filter((request) => request.method === method && !request.failed);
      if (all.length === 0) continue;
      const asked = all.filter((request) => request.databaseCalls > 0);
      const held = all.length - asked.length;
      if (asked.length > 0) {
        const total = median(asked.map((request) => request.totalMs));
        const database = median(asked.map((request) => request.databaseMs));
        const added = median(asked.map((request) => Math.max(0, request.totalMs - request.databaseMs)));
        const share = total > 0 ? Math.round((added / total) * 100) : 0;
        lines.push(
          `- ${method}: ${asked.length} that asked the database. Total ${ms(total)}, database ${ms(database)}, added here ${ms(added)} (${share}% of the total). ${median(asked.map((request) => request.databaseCalls))} database calls each, answer ${Math.round(median(asked.map((request) => request.bytes)) / 1024)} kB. Slowest total ${ms(Math.max(...asked.map((request) => request.totalMs)))}.`,
        );
      }
      if (held > 0) lines.push(`- ${method}: ${held} answered from what this server already held, ${ms(median(all.filter((request) => request.databaseCalls === 0).map((request) => request.totalMs)))} each.`);
    }
    const failures = requests.filter((request) => request.failed).length;
    if (failures > 0) lines.push(`${failures} requests failed and are left out of the medians.`);
    lines.push("Not measured here: the time between the view and this server, which is the host app's. Requests that ask the database in parallel can show more database time than total.");
    return lines.join("\n");
  }

  return { around, report, requests };
}

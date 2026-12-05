import { PAGE_RECORD } from "./record.js";
import { type AppDocument, isSlotPage, parseApp } from "./app.js";
import type { Catalog, ValidationIssue } from "./catalog.js";
import { childIds } from "./markup.js";
import type { SurfaceComponent } from "./surface.js";
import { splitPlace, templateParts } from "./template.js";

/**
 * The two calls `validateAppData` makes, written as a shape so this package needs no data package: any `DataSource`
 * (`@surfaces-ui/data`) fits as it is, and so does a host's own object with these two methods.
 */
export interface AppDataSource {
  listSources(request: Record<string, never>, options?: { signal?: AbortSignal }): Promise<{ sources: readonly { id: string }[] }>;
  /** A stream whose first part is a header listing the result's columns. Only the header is read, never a row. */
  execute(
    request: { sourceId: string; query: { baseSql: string; page: { limit: number } } },
    options?: { signal?: AbortSignal },
  ): AsyncIterable<{ part: { case?: string | undefined; value?: unknown } }>;
}

export interface AppDataOptions {
  /** How many queries run at once. Defaults to 4. */
  concurrency?: number;
  /** How long one query may take before it is reported as a problem, in milliseconds. Defaults to 30,000. */
  timeoutMs?: number;
  /** Stops the check; queries still running are cancelled. */
  signal?: AbortSignal;
}

export interface AppDataReport {
  /** What is wrong, each at its place in the app: a source that is not there, SQL that fails, a column the query lacks. */
  problems: ValidationIssue[];
  /** What could not be checked, and why: SQL or a source that is a binding, a source that does not list its columns. */
  skipped: ValidationIssue[];
  /** How many statements were run. The same SQL on the same source is run once, however many components use it. */
  queries: number;
  /** How long the whole check took, in milliseconds. */
  elapsedMs: number;
}

type Outcome = { columns: string[] } | { error: string };
const isRef = (value: unknown): boolean => value !== null && typeof value === "object" && ("@path" in value || "@call" in value);

/** Every string at a path into a value, `*` standing for each entry of a list or record, with where it was found. */
function stringsAt(value: unknown, segments: string[], at: string): { name: string; at: string }[] {
  if (segments.length === 0) return typeof value === "string" ? [{ name: value, at }] : [];
  if (value === null || typeof value !== "object" || isRef(value)) return [];
  const [head, ...rest] = segments as [string, ...string[]];
  if (head !== "*") return Object.hasOwn(value, head) ? stringsAt((value as Record<string, unknown>)[head], rest, `${at}/${head}`) : [];
  const entries: [string | number, unknown][] = Array.isArray(value) ? value.map((item, i) => [i, item]) : Object.entries(value);
  return entries.flatMap(([key, inner]) => stringsAt(inner, rest, `${at}/${key}`));
}

/** Every relative path a component reads: `{ "@path": "name" }`, and `${name}` in a `formatString`. */
function relativePaths(value: unknown, at: string, found: { name: string; at: string }[], depth = 0): void {
  if (value === null || typeof value !== "object" || depth > 40) return;
  if (Array.isArray(value)) return value.forEach((item, i) => relativePaths(item, `${at}/${i}`, found, depth + 1));
  const record = value as Record<string, unknown>;
  const add = (path: string) => {
    const name = path.trim().split("/")[0]!;
    if (name && name !== "." && !path.trim().startsWith("/")) found.push({ name, at });
  };
  if (typeof record["@path"] === "string") add(record["@path"]);
  const template = record["@call"] === "formatString" ? (record.args as { value?: unknown } | undefined)?.value : undefined;
  if (typeof template === "string") for (const part of templateParts(template)) if ("inner" in part) add(splitPlace(part.inner).path);
  for (const [key, inner] of Object.entries(record)) relativePaths(inner, `${at}/${key}`, found, depth + 1);
}

/** Every column of the page's record a value binds to (`/@record/page/<column>`), with where. */
function recordPaths(value: unknown, at: string, found: { name: string; at: string }[], depth = 0) {
  if (value === null || typeof value !== "object" || depth > 40) return;
  if (Array.isArray(value)) return value.forEach((item, i) => recordPaths(item, `${at}/${i}`, found, depth + 1));
  const record = value as Record<string, unknown>;
  const add = (path: string) => {
    const [, scope, name, column] = path.trim().split("/");
    if (scope === "@record" && name === PAGE_RECORD && column) found.push({ name: column.replace(/~1/g, "/").replace(/~0/g, "~"), at });
  };
  if (typeof record["@path"] === "string") add(record["@path"]);
  const template = record["@call"] === "formatString" ? (record.args as { value?: unknown } | undefined)?.value : undefined;
  if (typeof template === "string") for (const part of templateParts(template)) if ("inner" in part) add(splitPlace(part.inner).path);
  for (const [key, inner] of Object.entries(record)) recordPaths(inner, `${at}/${key}`, found, depth + 1);
}

/** What a failed call says, with the place in the SQL when the backend gave one (`QueryError` in `@surfaces-ui/data`). */
function failure(error: unknown): string {
  const message = (error instanceof Error ? error.message : String(error)).replace(/^\[[a-z_]+\]\s*/i, "").trim();
  const { line, column } = (error ?? {}) as { line?: unknown; column?: unknown };
  const where = typeof line === "number" && line > 0 ? ` (line ${line}${typeof column === "number" && column > 0 ? `, column ${column}` : ""})` : "";
  return where ? `${message.replace(/[.!]$/, "")}${where}.` : /[.!?]$/.test(message) ? message : `${message}.`;
}

const listed = (names: string[], most = 40) => `${names.slice(0, most).join(", ")}${names.length > most ? `, and ${names.length - most} more` : ""}`;

/**
 * Checks an app against the real data, which `validateApp` cannot: every `sourceId` is a source the backend lists,
 * every `sql` runs, and every column a component names (a filter's, a sort's, a grid's `rowKey`, a chart's fields,
 * the relative paths of a component drawn per row) is a column of its query. Which props those are comes from the
 * catalog (`query` on a component's definition), so this works for any catalog.
 *
 * Each distinct statement is run once, for one row, and only the header that lists its columns is read: no row is
 * read and nothing is written. A `sql` or `sourceId` that is a binding cannot be run and is listed in `skipped`.
 * Run it on an app that `validateApp` passes; it does not repeat those checks.
 */
export async function validateAppData(given: AppDocument, catalog: Catalog, dataSource: AppDataSource, options: AppDataOptions = {}): Promise<AppDataReport> {
  const started = Date.now();
  const problems: ValidationIssue[] = [];
  const skipped: ValidationIssue[] = [];
  const done = (queries = 0): AppDataReport => ({ problems, skipped, queries, elapsedMs: Date.now() - started });
  const parsed = parseApp(given);
  if ("problems" in parsed) {
    problems.push(...parsed.problems);
    return done();
  }

  let sources: string[];
  try {
    sources = (await dataSource.listSources({}, { signal: options.signal })).sources.map((s) => s.id);
  } catch (error) {
    problems.push({ path: "/", message: `The sources could not be listed: ${failure(error)}` });
    return done();
  }

  // What each component reads, and the distinct statements to run.
  interface Reader { at: string; component: SurfaceComponent; sqlProp: string; key: string; refs: { name: string; at: string }[] }
  const readers: Reader[] = [];
  const statements = new Map<string, { sourceId: string; sql: string }>();
  for (const [index, entry] of parsed.app.pages.entries()) {
    if (isSlotPage(entry)) continue;
    const byId = new Map(entry.page.components.map((c) => [c.id, c]));
    // The page's own record is one more query: its key's column, and every column a component binds to at `/@record/page`.
    const record = entry.page.record as { sourceId?: unknown; sql?: unknown; key?: { column?: unknown } } | undefined;
    if (record && typeof record === "object") {
      const at = `/pages/${index}/page/record`;
      if (typeof record.sourceId === "string" && !sources.includes(record.sourceId)) problems.push({ path: `${at}/sourceId`, message: `"${record.sourceId}" is not a source. Sources: ${listed(sources) || "none"}.` });
      else if (typeof record.sourceId === "string" && typeof record.sql === "string") {
        const refs: { name: string; at: string }[] = typeof record.key?.column === "string" ? [{ name: record.key.column, at: `${at}/key/column` }] : [];
        for (const component of entry.page.components) recordPaths(component, `/pages/${index}/page/${component.id}`, refs);
        const key = `${record.sourceId}\u0000${record.sql}`;
        statements.set(key, { sourceId: record.sourceId, sql: record.sql });
        readers.push({ at, component: record as unknown as SurfaceComponent, sqlProp: "sql", key, refs });
      }
    }
    for (const component of entry.page.components) {
      const query = Object.hasOwn(catalog.components, component.component) ? catalog.components[component.component]?.query : undefined;
      if (!query) continue;
      const at = `/pages/${index}/page/${component.id}`;
      const sourceProp = query.sourceId ?? "sourceId";
      const sqlProp = query.sql ?? "sql";
      const sourceId = component[sourceProp];
      const sql = component[sqlProp];
      if (sourceId === undefined && sql === undefined) continue; // Its rows come from elsewhere (a model, say).
      if (typeof sourceId === "string" && !sources.includes(sourceId)) {
        problems.push({ path: `${at}/${sourceProp}`, message: `"${sourceId}" is not a source. Sources: ${listed(sources) || "none"}.` });
        continue;
      }
      if (typeof sourceId !== "string" || typeof sql !== "string") {
        const which = typeof sql !== "string" ? sqlProp : sourceProp;
        skipped.push({ path: `${at}/${which}`, message: `\`${which}\` is ${isRef(component[which]) ? "a binding" : "not given"}, so the query was not run and its columns were not checked.` });
        continue;
      }
      const refs = (query.columns ?? []).flatMap((path) => stringsAt(component, path.split("/"), at));
      const child = query.rowChild ? component[query.rowChild] : undefined;
      if (typeof child === "string") {
        // The row's component and everything it holds, stopping at a component that reads rows of its own.
        const seen = new Set<string>();
        const visit = (id: string) => {
          const inner = byId.get(id);
          if (!inner || seen.has(id)) return;
          seen.add(id);
          const own = Object.hasOwn(catalog.components, inner.component) ? catalog.components[inner.component]?.query : undefined;
          // A list repeated from the data model (`children: { componentId, path }`) reads its own items, not the row.
          const { children, ...rest } = inner;
          if (own?.rowChild) delete rest[own.rowChild];
          relativePaths(Array.isArray(children) ? inner : rest, `/pages/${index}/page/${id}`, refs);
          if (!own?.rowChild) childIds(inner).forEach(visit);
        };
        visit(child);
      }
      const key = `${sourceId}\u0000${sql}`;
      statements.set(key, { sourceId, sql });
      readers.push({ at, component, sqlProp, key, refs });
    }
  }

  // Run each statement once for its columns, a few at a time.
  const outcomes = new Map<string, Outcome>();
  const queue = [...statements];
  const run = async ({ sourceId, sql }: { sourceId: string; sql: string }): Promise<Outcome> => {
    const stop = new AbortController();
    const abort = () => stop.abort();
    options.signal?.addEventListener("abort", abort, { once: true });
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      stop.abort();
    }, options.timeoutMs ?? 30_000);
    try {
      if (options.signal?.aborted) return { error: "The check was stopped." };
      for await (const response of dataSource.execute({ sourceId, query: { baseSql: sql, page: { limit: 1 } } }, { signal: stop.signal })) {
        if (response.part.case !== "header") continue;
        const columns = (response.part.value as { columns?: readonly { name?: unknown }[] } | undefined)?.columns ?? [];
        return { columns: columns.map((c) => c.name).filter((n): n is string => typeof n === "string") };
      }
      return { columns: [] };
    } catch (error) {
      return { error: timedOut ? `It took longer than ${Math.round((options.timeoutMs ?? 30_000) / 1000)} seconds.` : options.signal?.aborted ? "The check was stopped." : failure(error) };
    } finally {
      clearTimeout(timer);
      options.signal?.removeEventListener("abort", abort);
      stop.abort(); // The header was all that was wanted: the rest of the result is cancelled.
    }
  };
  const worker = async () => {
    for (let next = queue.shift(); next; next = queue.shift()) outcomes.set(next[0], await run(next[1]));
  };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(options.concurrency ?? 4, queue.length)) }, worker));

  for (const reader of readers) {
    const outcome = outcomes.get(reader.key)!;
    if ("error" in outcome) {
      problems.push({ path: `${reader.at}/${reader.sqlProp}`, message: `The query failed: ${outcome.error}` });
      continue;
    }
    if (outcome.columns.length === 0) {
      skipped.push({ path: `${reader.at}/${reader.sqlProp}`, message: "The source ran the query but did not list its columns, so they were not checked." });
      continue;
    }
    for (const ref of reader.refs) {
      if (outcome.columns.includes(ref.name)) continue;
      const near = outcome.columns.find((c) => c.toLowerCase() === ref.name.toLowerCase());
      problems.push({ path: ref.at, message: `"${ref.name}" is not a column of this component's query.${near ? ` Did you mean "${near}"?` : ""} Columns: ${listed(outcome.columns)}.` });
    }
  }
  return done(statements.size);
}

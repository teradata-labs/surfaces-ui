// The one write path of the harness: views in the account's OWN database, one per table of a holdout set, each defined by the
// query in `tables.ts`, so the live track can show the model the tables the DuckDB runs had (`--live-tables shaped`).
//
// What it will and will not touch: it creates a view only where nothing of that name exists, replaces or drops only a view whose
// comment carries MARKER, and refuses on anything else. Nothing else in the harness writes: `query()` in `teradata.ts` and the page's
// connection run one SELECT or WITH and refuse the rest. This file has its own connection path (`openViewDb`), used by `views` alone.
import { type Secrets, redact } from "./env.ts";
import { type TableSpec, tablesOfSet } from "./tables.ts";
import { type Connection, connect, currentDatabase, query } from "./teradata.ts";

export type ViewSet = "holdout" | "holdout2";
export const isViewSet = (v: unknown): v is ViewSet => v === "holdout" || v === "holdout2";

/** The start of the comment every view made here carries; only a view with it is ever replaced or dropped. */
export const MARKER = "surfaces-ui benchmark:";
export const markerComment = (set: ViewSet, name: string) => `${MARKER} ${set} ${name}`;

/** The shown name of the database in anything printed before a connection is open. */
export const DB_PLACEHOLDER = "<your database>";

const SELECT_CLAUSES = ["select", "from", "where", "group", "having", "qualify", "union", "intersect", "except", "minus", "sample"];

/**
 * The statement without its final top-level ORDER BY. Teradata refuses an ORDER BY in a view unless the select has TOP n, so a query with a
 * top-level TOP is returned as it is. Only the last ORDER BY outside every parenthesis goes: one inside `OVER (...)`, in a subquery, or a
 * `QUALIFY ROW_NUMBER() OVER (ORDER BY ...)` stays. Strings, quoted names and comments are skipped. A trailing semicolon is dropped.
 */
export function stripTrailingOrderBy(sql: string): string {
  const words: { word: string; at: number; depth: number }[] = [];
  let depth = 0;
  let i = 0;
  while (i < sql.length) {
    const ch = sql[i]!;
    if (ch === "'" || ch === '"') {
      i++;
      while (i < sql.length) {
        if (sql[i] !== ch) i++;
        else if (sql[i + 1] === ch) i += 2;
        else break;
      }
      i++;
    } else if (ch === "-" && sql[i + 1] === "-") {
      while (i < sql.length && sql[i] !== "\n") i++;
    } else if (ch === "/" && sql[i + 1] === "*") {
      const end = sql.indexOf("*/", i + 2);
      i = end < 0 ? sql.length : end + 2;
    } else if (ch === "(") {
      depth++;
      i++;
    } else if (ch === ")") {
      depth--;
      i++;
    } else if (/[A-Za-z_]/.test(ch)) {
      const word = /^[A-Za-z_][A-Za-z0-9_$]*/.exec(sql.slice(i))![0];
      words.push({ word: word.toLowerCase(), at: i, depth });
      i += word.length;
    } else i++;
  }
  const level = words.filter((w) => w.depth === 0);
  const top = level.some((w, k) => w.word === "top" && /^\s*(\d|\()/.test(sql.slice(w.at + 3)) && level[k - 1]?.word !== "order");
  const orderAt = level.findLastIndex((w, k) => w.word === "order" && level[k + 1]?.word === "by");
  const trimmed = sql.trim().replace(/;\s*$/, "");
  if (top || orderAt < 0) return trimmed;
  const last = level[orderAt]!;
  const clause = level.slice(orderAt + 2).find((w) => SELECT_CLAUSES.includes(w.word));
  if (clause) throw new Error(`The ORDER BY at the end of this statement is followed by "${clause.word}": not a trailing ORDER BY.`);
  return sql.slice(0, last.at).trim().replace(/;\s*$/, "");
}

const quote = (name: string) => `"${name.replaceAll('"', '""')}"`;
const literal = (text: string) => `'${text.replaceAll("'", "''")}'`;

export type Verb = "CREATE" | "REPLACE";

/** The DDL for one table's view: the same name, the same columns (listed, so a query that gives others is refused by Teradata), computed live by the query. */
export function viewDdl(spec: TableSpec, database: string, verb: Verb): string {
  return `${verb} VIEW ${database}.${spec.name} (${spec.columns.map((c) => quote(c.name)).join(", ")}) AS ${stripTrailingOrderBy(spec.sql)}`;
}
export const commentDdl = (spec: TableSpec, database: string, set: ViewSet) => `COMMENT ON VIEW ${database}.${spec.name} AS ${literal(markerComment(set, spec.name))}`;
export const dropDdl = (spec: TableSpec, database: string) => `DROP VIEW ${database}.${spec.name}`;

/** What the write path needs from a connection: run one statement, get its rows (none for DDL). */
export interface ViewDb {
  run(sql: string): Promise<unknown[][]>;
}

/** The write connection, opened here and used by `views` only. */
export async function openViewDb(secrets: Secrets): Promise<{ db: ViewDb; connection: Connection; close(): Promise<void> }> {
  const connection = await connect(secrets);
  const db: ViewDb = {
    async run(sql) {
      const cursor = connection.cursor();
      try {
        await cursor.executeAsync(sql);
        const description = cursor.description;
        return Array.isArray(description) && description.length > 0 ? ((cursor.fetchall() as unknown[][] | null) ?? []) : [];
      } finally {
        await Promise.resolve(cursor.close()).catch(() => {});
      }
    },
  };
  return { db, connection, close: async () => void (await connection.closeAsync()) };
}

export type Existing = { kind: "none" } | { kind: "ours" } | { kind: "foreign"; tableKind: string };

/** What is in the account's own database under this name: nothing, a view carrying the marker, or something else. */
export async function lookup(db: ViewDb, name: string): Promise<Existing> {
  const rows = await db.run(`SELECT TableKind, CommentString FROM DBC.TablesV WHERE DatabaseName = DATABASE AND TableName = ${literal(name)}`);
  if (rows.length === 0) return { kind: "none" };
  const kind = String(rows[0]![0] ?? "").trim();
  const comment = rows[0]![1] === null || rows[0]![1] === undefined ? "" : String(rows[0]![1]);
  return kind === "V" && comment.startsWith(MARKER) ? { kind: "ours" } : { kind: "foreign", tableKind: kind };
}

export interface Outcome {
  name: string;
  action: "created" | "replaced" | "dropped" | "left alone";
}

/** The statements `views --set` would run, as text, with the database name shown as `database`. Nothing is run. */
export function plan(set: ViewSet, options: { drop?: boolean; database?: string } = {}): string[] {
  const database = options.database ?? DB_PLACEHOLDER;
  return tablesOfSet(set).flatMap((spec) => (options.drop ? [`${dropDdl(spec, database)}  -- only if its comment starts "${MARKER}"`] : [`${viewDdl(spec, database, "CREATE")}  -- REPLACE VIEW if it is already ours`, commentDdl(spec, database, set)]));
}

/**
 * Makes (or drops) the views of a set in the account's own database. Everything is looked up first: if one name is taken by an object that is
 * not one of our marked views, nothing is run and the error names it. `log` is given text with the database name still in it: the caller redacts.
 */
export async function applyViews(db: ViewDb, set: ViewSet, options: { database: string; drop?: boolean; log?: (line: string) => void }): Promise<Outcome[]> {
  const log = options.log ?? (() => undefined);
  const specs = tablesOfSet(set);
  const found = new Map<string, Existing>();
  for (const spec of specs) found.set(spec.name, await lookup(db, spec.name));
  const foreign = specs.filter((s) => found.get(s.name)!.kind === "foreign");
  if (foreign.length > 0 && !options.drop)
    throw new Error(`Refusing: ${foreign.map((s) => `${s.name} (an existing object of kind ${(found.get(s.name) as { tableKind: string }).tableKind}, not a view made by this command)`).join(", ")} already ${foreign.length === 1 ? "exists" : "exist"} in your database. Nothing was changed. Rename the table in tables.ts, or remove the object yourself if it is yours.`);
  const out: Outcome[] = [];
  for (const spec of specs) {
    const existing = found.get(spec.name)!;
    if (options.drop) {
      if (existing.kind === "ours") {
        await db.run(dropDdl(spec, options.database));
        out.push({ name: spec.name, action: "dropped" });
        log(`dropped view ${spec.name}`);
      } else {
        out.push({ name: spec.name, action: "left alone" });
        log(existing.kind === "none" ? `${spec.name}: no such view, nothing to drop` : `${spec.name}: exists but is not one of our marked views, left alone`);
      }
      continue;
    }
    const verb: Verb = existing.kind === "ours" ? "REPLACE" : "CREATE";
    await db.run(viewDdl(spec, options.database, verb));
    await db.run(commentDdl(spec, options.database, set));
    out.push({ name: spec.name, action: verb === "CREATE" ? "created" : "replaced" });
    log(`${verb === "CREATE" ? "created" : "replaced"} view ${spec.name}`);
  }
  return out;
}

// ---- Verification -------------------------------------------------------------------------------------------------------------------

export interface Check {
  name: string;
  rows: number;
  expectedRows: number;
  column: string;
  sum: number;
  expectedSum: number;
  agree: boolean;
  error?: string;
}

const close = (a: number, b: number) => Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(a), Math.abs(b));

/**
 * For each table of the set: the view's row count and the sum of its first numeric column, against the same two figures from running the
 * table's own query now (rows counted and summed here); the column is the first numeric one that is not a key. Read only, over `query()`.
 */
export async function verifyViews(connection: Connection, set: ViewSet, database: string): Promise<Check[]> {
  const checks: Check[] = [];
  for (const spec of tablesOfSet(set)) {
    // The first measure: a numeric column that is not a key or a sort position, else the first numeric one.
    const numbers = spec.columns.filter((c) => c.kind === "int" || c.kind === "num");
    const numeric = numbers.find((c) => !/(_id|_order|_number)$/.test(c.name)) ?? numbers[0];
    const base = { name: spec.name, rows: -1, expectedRows: -1, column: numeric?.name ?? "", sum: Number.NaN, expectedSum: Number.NaN, agree: false };
    try {
      const expected = await query(connection, spec.sql);
      const at = numeric ? expected.names.findIndex((n) => n.toLowerCase() === numeric.name.toLowerCase()) : -1;
      const expectedSum = at >= 0 ? expected.rows.reduce((n, r) => n + Number(r[at] ?? 0), 0) : 0;
      const view = await query(connection, `SELECT COUNT(*), ${numeric ? `SUM(CAST(${quote(numeric.name)} AS FLOAT))` : "0"} FROM ${database}.${spec.name}`);
      const rows = Number(view.rows[0]?.[0] ?? -1);
      const sum = Number(view.rows[0]?.[1] ?? 0);
      checks.push({ ...base, rows, expectedRows: expected.rows.length, sum, expectedSum, agree: rows === expected.rows.length && close(sum, expectedSum) });
    } catch (error) {
      checks.push({ ...base, error: (error instanceof Error ? error.message : String(error)).split("\n")[0]!.slice(0, 300) });
    }
  }
  return checks;
}

export const checksTable = (checks: Check[]): string =>
  ["| view | rows | rows from the query | sum of | view sum | query sum | agree |", "| --- | --- | --- | --- | --- | --- | --- |", ...checks.map((c) => `| ${c.name} | ${c.rows} | ${c.expectedRows} | ${c.column || "(none)"} | ${c.sum} | ${c.expectedSum} | ${c.agree ? "yes" : `NO${c.error ? ` (${c.error})` : ""}`} |`)].join("\n");

/** The `views` command. Without `apply` (or `verify`) nothing is run and no connection is opened. */
export async function viewsCommand(secrets: Secrets, set: ViewSet, flags: { apply: boolean; drop: boolean; verify: boolean }, print: (line: string) => void = console.log): Promise<{ outcomes: Outcome[]; checks: Check[] }> {
  if (!flags.apply && !flags.verify) {
    print(`Dry run: this is what ${flags.drop ? "--drop" : "--apply"} would run for the ${set} set, in your own database (shown as ${DB_PLACEHOLDER}). Nothing is run. Add --apply to run it.`);
    for (const line of plan(set, { drop: flags.drop })) print(line);
    return { outcomes: [], checks: [] };
  }
  const { db, connection, close: closeAll } = await openViewDb(secrets);
  let database = "";
  try {
    database = await currentDatabase(connection);
    const say = (line: string) => print(redact(line, { ...secrets, FIELD_DATABASE: database }));
    let outcomes: Outcome[] = [];
    if (flags.apply) {
      say(`${flags.drop ? "Dropping our marked views" : "Making views"} for the ${set} set in the account's own database...`);
      outcomes = await applyViews(db, set, { database, drop: flags.drop, log: (line) => say(`  ${line}`) });
    }
    let checks: Check[] = [];
    if (!flags.drop) {
      say("Checking each view against its query (read only)...");
      checks = await verifyViews(connection, set, database);
      say(checksTable(checks));
      if (checks.some((c) => !c.agree)) throw new Error("Some views do not agree with their queries.");
    }
    return { outcomes, checks };
  } catch (error) {
    throw new Error(redact(error instanceof Error ? error.message : String(error), { ...secrets, FIELD_DATABASE: database }));
  } finally {
    await closeAll();
  }
}

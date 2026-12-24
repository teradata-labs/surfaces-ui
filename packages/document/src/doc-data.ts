import { z } from "zod";
import type { ValidationIssue } from "./catalog.js";

/*
 * The rows a document's charts and tables read, kept with the document as a saved copy: a deck or a report shows
 * the same numbers wherever it is opened, and whoever holds it needs no database. Each table says where its rows
 * came from (a file a person gave, or a query on one of the host's sources) so they can be read again, and
 * carries the steps that shape them (keep these columns, only these rows, total by that). The rows are kept as
 * they were read and the steps are applied when they are shown, so a step can be changed or taken away later and
 * a refresh shapes the new rows the same way.
 */

export type DataRow = Record<string, unknown>;

/** How a step compares a cell with its value. */
export const FILTER_TESTS = ["=", "!=", ">", ">=", "<", "<=", "contains", "empty", "not empty"] as const;
export type FilterTest = (typeof FILTER_TESTS)[number];
export const STEP_AGGREGATES = ["sum", "avg", "min", "max", "count"] as const;
export type StepAggregate = (typeof STEP_AGGREGATES)[number];

/** One step that shapes a table's rows. Steps apply in order, each to what the one before left. */
export type TableStep =
  /** Only these columns, in this order. */
  | { op: "keep"; columns: string[] }
  /** Every column but these. */
  | { op: "drop"; columns: string[] }
  | { op: "rename"; from: string; to: string }
  /** Only the rows whose cell passes the test. `value` is left out for "empty" and "not empty". */
  | { op: "filter"; column: string; is: FilterTest; value?: string | number }
  /** Reads a column as numbers ("1,204.50", "32%"), as text, or as dates. A cell that cannot be read so is empty. */
  | { op: "type"; column: string; as: "number" | "text" | "date" }
  /** A new column worked out from one column and another, or a number. */
  | { op: "compute"; as: string; left: string; operator: "+" | "-" | "*" | "/"; right: string | number }
  /** One row for each distinct value of `by`, with a total, average, least, most or count of other columns. */
  | { op: "group"; by: string[]; measures: { column?: string; aggregate: StepAggregate; as: string }[] }
  | { op: "sort"; column: string; descending?: boolean }
  /** The first so many rows. */
  | { op: "limit"; rows: number }
  /**
   * Adds the columns of another of the document's tables, row to row where the `on` columns are equal. "inner"
   * (the default) keeps only rows that have a match; "left" keeps every row, with the new columns empty where
   * there is none. A row with several matches is there once for each. A column both tables have keeps its name
   * here, and the other table's is called `<name>_<table>`.
   */
  | { op: "join"; table: string; on: { column: string; to: string }[]; how?: "inner" | "left" };
export const TABLE_STEP_OPS = ["keep", "drop", "rename", "filter", "type", "compute", "group", "sort", "limit", "join"] as const;

/** A table kept with a document. */
export interface DocumentTable {
  /** The rows as they were read, before any step. */
  rows: DataRow[];
  /** When the rows were read, as an ISO date and time. */
  asOf?: string;
  /** The query they came from, on one of the host's sources. With it a host that has that source can read them again. */
  from?: { sourceId: string; sql: string };
  /** The file they came from, where a person gave one. Only its name: the file itself is not kept. */
  file?: { name: string };
  /** What shapes the rows before anything reads them. */
  steps?: TableStep[];
}

export interface DocumentData {
  /** The `sourceId` a chart or a table names to read these rows. Left out, "page". */
  source?: string;
  tables: Record<string, DocumentTable>;
}

/** The most rows a table kept with a document holds (what an engine answers with at most), and steps it carries. A join makes no more rows than that either. */
export const DATA_LIMITS = { rows: 250000, steps: 40, columns: 200 } as const;

const TABLE_NAME = /^[A-Za-z_][A-Za-z0-9_]{0,62}$/;
const column = z.string().min(1).max(200);
const stepSchema = z.discriminatedUnion("op", [
  z.strictObject({ op: z.literal("keep"), columns: z.array(column).min(1) }),
  z.strictObject({ op: z.literal("drop"), columns: z.array(column).min(1) }),
  z.strictObject({ op: z.literal("rename"), from: column, to: column }),
  z.strictObject({ op: z.literal("filter"), column, is: z.enum(FILTER_TESTS), value: z.union([z.string(), z.number()]).optional() }),
  z.strictObject({ op: z.literal("type"), column, as: z.enum(["number", "text", "date"]) }),
  z.strictObject({ op: z.literal("compute"), as: column, left: column, operator: z.enum(["+", "-", "*", "/"]), right: z.union([column, z.number()]) }),
  z.strictObject({ op: z.literal("group"), by: z.array(column), measures: z.array(z.strictObject({ column: column.optional(), aggregate: z.enum(STEP_AGGREGATES), as: column })).min(1) }),
  z.strictObject({ op: z.literal("sort"), column, descending: z.boolean().optional() }),
  z.strictObject({ op: z.literal("limit"), rows: z.number().int().positive() }),
  z.strictObject({ op: z.literal("join"), table: z.string().regex(TABLE_NAME), on: z.array(z.strictObject({ column, to: column })).min(1).max(8), how: z.enum(["inner", "left"]).optional() }),
]);

/** The shape of one table kept with a document, for a file that holds one (a deck's package). */
export const documentTableSchema = z.strictObject({
  rows: z.array(z.record(z.string(), z.unknown())).max(DATA_LIMITS.rows, `A table kept with a document holds ${DATA_LIMITS.rows.toLocaleString("en-US")} rows at most.`),
  asOf: z.string().refine((value) => !Number.isNaN(Date.parse(value)), "A date and time, as ISO 8601.").optional(),
  from: z.strictObject({ sourceId: z.string().min(1), sql: z.string().min(1) }).optional(),
  file: z.strictObject({ name: z.string().min(1).max(300) }).optional(),
  steps: z.array(stepSchema).max(DATA_LIMITS.steps).optional(),
});
export const documentDataSchema = z.strictObject({
  source: z.string().min(1).optional(),
  tables: z.record(z.string().regex(TABLE_NAME, "A table's name is letters, digits and _, and starts with a letter."), documentTableSchema),
});

/** Reads a document's data from outside (storage, a file, an agent): the data, or every problem with its shape. */
export function parseDocumentData(input: unknown): { data: DocumentData } | { problems: ValidationIssue[] } {
  const parsed = documentDataSchema.safeParse(input);
  if (!parsed.success) return { problems: parsed.error.issues.map((issue) => ({ path: `/${issue.path.join("/")}`, message: issue.message })) };
  return { data: parsed.data as DocumentData };
}

/** The columns of some rows, in the order they first appear. */
export function rowColumns(rows: readonly DataRow[]): string[] {
  const seen = new Set<string>();
  for (const row of rows) for (const key of Object.keys(row)) seen.add(key);
  return [...seen];
}

const blank = (value: unknown) => value === null || value === undefined || value === "";
/** A cell as a number: a number, or text that reads as one ("1,204.50", "$12", "32%"). Nothing where it is neither. */
export function cellNumber(value: unknown): number | undefined {
  if (typeof value === "number") return Number.isFinite(value) ? value : undefined;
  if (typeof value === "bigint") return Number(value);
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  const text = (trimmed.endsWith("%") ? trimmed.slice(0, -1).trimEnd() : trimmed).replace(/^[$€£]/, "").trimStart().replace(/,(?=\d{3}(\D|$))/g, "");
  return /^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(text) ? Number(text) : undefined;
}
const cellTime = (value: unknown) => (value instanceof Date ? value.getTime() : typeof value === "string" && value.trim() ? Date.parse(value) : Number.NaN);
function compareCells(a: unknown, b: unknown): number {
  if (blank(a) || blank(b)) return Number(blank(a)) - Number(blank(b));
  const x = cellNumber(a);
  const y = cellNumber(b);
  if (x !== undefined && y !== undefined) return x - y;
  if (a instanceof Date && b instanceof Date) return a.getTime() - b.getTime();
  return String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: "base" });
}

function passes(cell: unknown, step: Extract<TableStep, { op: "filter" }>): boolean {
  if (step.is === "empty") return blank(cell);
  if (step.is === "not empty") return !blank(cell);
  if (blank(cell)) return step.is === "!=";
  const value = step.value ?? "";
  if (step.is === "contains") return String(cell).toLowerCase().includes(String(value).toLowerCase());
  const order = compareCells(cell, value);
  return step.is === "=" ? order === 0 : step.is === "!=" ? order !== 0 : step.is === ">" ? order > 0 : step.is === ">=" ? order >= 0 : step.is === "<" ? order < 0 : order <= 0;
}

/** A step in a few words, as a person would say it. */
export function describeTableStep(step: TableStep): string {
  switch (step.op) {
    case "keep":
      return `Keep ${step.columns.join(", ")}`;
    case "drop":
      return `Drop ${step.columns.join(", ")}`;
    case "rename":
      return `Rename ${step.from} to ${step.to}`;
    case "filter":
      return `Only rows where ${step.column} ${step.is === "empty" || step.is === "not empty" ? `is ${step.is}` : `${step.is} ${step.value ?? ""}`}`;
    case "type":
      return `Read ${step.column} as ${step.as === "number" ? "numbers" : step.as === "date" ? "dates" : "text"}`;
    case "compute":
      return `${step.as} = ${step.left} ${step.operator} ${step.right}`;
    case "group":
      return `${step.measures.map((measure) => (measure.aggregate === "count" ? "count" : `${measure.aggregate} of ${measure.column}`)).join(", ")}${step.by.length > 0 ? ` by ${step.by.join(", ")}` : ""}`;
    case "sort":
      return `Sort by ${step.column}${step.descending ? ", largest first" : ""}`;
    case "limit":
      return `First ${step.rows.toLocaleString("en-US")} rows`;
    case "join":
      return `Join ${step.table} on ${step.on.map((pair) => (pair.column === pair.to ? pair.column : `${pair.column} = ${pair.to}`)).join(" and ")}${step.how === "left" ? ", keeping rows with no match" : ""}`;
  }
}

export interface TableStepsResult {
  rows: DataRow[];
  /** Steps that could not be applied, by their place, each with why. Such a step is passed over and the rest apply. */
  problems: { step: number; message: string }[];
}

/** What a join matches on: a number and the same number written as text are equal; an empty cell matches nothing. */
const joinKey = (row: DataRow, names: readonly string[]): string | undefined => {
  const cells = names.map((name) => row[name]);
  return cells.some(blank) ? undefined : JSON.stringify(cells.map((cell) => (cell instanceof Date ? cell.toISOString() : String(cell))));
};

/**
 * Applies steps to rows, in order. A step that names a column the rows do not have is passed over and reported.
 * `other` answers with another table's rows, shaped by its own steps, for a join: without it a join is passed over.
 */
export function applyTableSteps(given: readonly DataRow[], steps: readonly TableStep[] = [], other?: (table: string) => readonly DataRow[] | undefined): TableStepsResult {
  let rows = given as DataRow[];
  const problems: TableStepsResult["problems"] = [];
  for (const [at, step] of steps.entries()) {
    const columns = rowColumns(rows);
    const missing = (names: (string | undefined)[]) => {
      const gone = names.filter((name): name is string => name !== undefined && !columns.includes(name));
      if (gone.length > 0 && rows.length > 0) problems.push({ step: at, message: `There is no column ${gone.map((name) => `"${name}"`).join(", ")} at this step. It has: ${columns.join(", ")}.` });
      return gone.length > 0 && rows.length > 0;
    };
    if (step.op === "keep") {
      if (!missing(step.columns)) rows = rows.map((row) => Object.fromEntries(step.columns.map((name) => [name, row[name] ?? null])));
    } else if (step.op === "drop") {
      if (!missing(step.columns)) rows = rows.map((row) => Object.fromEntries(Object.entries(row).filter(([name]) => !step.columns.includes(name))));
    } else if (step.op === "rename") {
      if (missing([step.from])) continue;
      if (step.to !== step.from && columns.includes(step.to)) problems.push({ step: at, message: `There is already a column "${step.to}".` });
      else rows = rows.map((row) => Object.fromEntries(Object.entries(row).map(([name, value]) => [name === step.from ? step.to : name, value])));
    } else if (step.op === "filter") {
      if (!missing([step.column])) rows = rows.filter((row) => passes(row[step.column], step));
    } else if (step.op === "type") {
      if (missing([step.column])) continue;
      rows = rows.map((row) => {
        const cell = row[step.column];
        const time = cellTime(cell);
        const read = blank(cell) ? null : step.as === "number" ? (cellNumber(cell) ?? null) : step.as === "text" ? (cell instanceof Date ? cell.toISOString() : String(cell)) : Number.isNaN(time) ? null : new Date(time).toISOString();
        return { ...row, [step.column]: read };
      });
    } else if (step.op === "compute") {
      if (missing([step.left, typeof step.right === "string" ? step.right : undefined])) continue;
      rows = rows.map((row) => {
        const left = cellNumber(row[step.left]);
        const right = typeof step.right === "number" ? step.right : cellNumber(row[step.right]);
        const made = left === undefined || right === undefined ? null : step.operator === "+" ? left + right : step.operator === "-" ? left - right : step.operator === "*" ? left * right : right === 0 ? null : left / right;
        return { ...row, [step.as]: made };
      });
    } else if (step.op === "group") {
      if (missing([...step.by, ...step.measures.map((measure) => measure.column)])) continue;
      const wanting = step.measures.find((measure) => measure.aggregate !== "count" && !measure.column);
      if (wanting) {
        problems.push({ step: at, message: `The ${wanting.aggregate} "${wanting.as}" needs a column.` });
        continue;
      }
      const groups = new Map<string, DataRow[]>();
      for (const row of rows) {
        const key = JSON.stringify(step.by.map((name) => row[name] ?? null));
        const group = groups.get(key);
        if (group) group.push(row);
        else groups.set(key, [row]);
      }
      if (step.by.length === 0 && groups.size === 0) groups.set("[]", []);
      rows = [...groups.values()].map((group) => {
        const made: DataRow = Object.fromEntries(step.by.map((name) => [name, group[0]?.[name] ?? null]));
        for (const measure of step.measures) {
          const numbers = measure.column ? group.flatMap((row) => cellNumber(row[measure.column!]) ?? []) : [];
          made[measure.as] =
            measure.aggregate === "count"
              ? measure.column
                ? group.filter((row) => !blank(row[measure.column!])).length
                : group.length
              : numbers.length === 0
                ? null
                : measure.aggregate === "sum"
                  ? numbers.reduce((total, each) => total + each, 0)
                  : measure.aggregate === "avg"
                    ? numbers.reduce((total, each) => total + each, 0) / numbers.length
                    : measure.aggregate === "min"
                      ? Math.min(...numbers)
                      : Math.max(...numbers);
        }
        return made;
      });
    } else if (step.op === "sort") {
      if (!missing([step.column])) rows = [...rows].sort((a, b) => (blank(a[step.column]) || blank(b[step.column]) ? compareCells(a[step.column], b[step.column]) : compareCells(a[step.column], b[step.column]) * (step.descending ? -1 : 1)));
    } else if (step.op === "limit") rows = rows.slice(0, step.rows);
    else {
      const joined = other?.(step.table);
      if (!joined) {
        problems.push({ step: at, message: `There is no table "${step.table}" to join, or it joins back to this one.` });
        continue;
      }
      const theirs = rowColumns(joined);
      const gone = step.on.map((pair) => pair.to).filter((name) => !theirs.includes(name));
      if (missing(step.on.map((pair) => pair.column))) continue;
      if (gone.length > 0 && joined.length > 0) {
        problems.push({ step: at, message: `${step.table} has no column ${gone.map((name) => `"${name}"`).join(", ")}. It has: ${theirs.join(", ")}.` });
        continue;
      }
      // The columns the other table adds: not the ones matched on under the same name, and renamed where this table has one so called.
      const same = new Set(step.on.filter((pair) => pair.column === pair.to).map((pair) => pair.to));
      const added = theirs.filter((name) => !same.has(name)).map((name) => [name, columns.includes(name) ? `${name}_${step.table}` : name] as const);
      const byKey = new Map<string, DataRow[]>();
      for (const row of joined) {
        const key = joinKey(row, step.on.map((pair) => pair.to));
        if (key === undefined) continue;
        const found = byKey.get(key);
        if (found) found.push(row);
        else byKey.set(key, [row]);
      }
      const none = Object.fromEntries(added.map(([, as]) => [as, null]));
      const made: DataRow[] = [];
      let full = false;
      for (const row of rows) {
        const key = joinKey(row, step.on.map((pair) => pair.column));
        const matches = key === undefined ? undefined : byKey.get(key);
        if (!matches) {
          if (step.how === "left") made.push({ ...row, ...none });
        } else for (const match of matches) made.push({ ...row, ...Object.fromEntries(added.map(([name, as]) => [as, match[name] ?? null])) });
        if (made.length > DATA_LIMITS.rows) {
          full = true;
          break;
        }
      }
      if (full) problems.push({ step: at, message: `Joining ${step.table} makes more than ${DATA_LIMITS.rows.toLocaleString("en-US")} rows. Match on more columns, or total one of the tables first.` });
      else rows = made;
    }
  }
  return { rows, problems };
}

/** One table's rows and the steps that could not be applied, with every join in it read from the document's other tables. */
export function shapeDocumentTable(data: Pick<DocumentData, "tables"> | undefined, name: string): TableStepsResult {
  const done = new Map<string, TableStepsResult>();
  const open = new Set<string>();
  const shape = (each: string): TableStepsResult | undefined => {
    const table = data?.tables[each];
    // A table that is being shaped already joins back to itself, through this one or another: that join has nothing to read.
    if (!table || open.has(each)) return undefined;
    const known = done.get(each);
    if (known) return known;
    open.add(each);
    const result = applyTableSteps(table.rows, table.steps, (joined) => shape(joined)?.rows);
    open.delete(each);
    // Only a table shaped from the top is whole; one cut short by a loop is shaped again when asked for by itself.
    if (open.size === 0) done.set(each, result);
    return result;
  };
  return shape(name) ?? { rows: [], problems: [] };
}

/** A document's rows by table, shaped by each table's steps: what its charts and tables read. */
export function documentTables(data: Pick<DocumentData, "tables"> | undefined): Record<string, DataRow[]> {
  return Object.fromEntries(Object.keys(data?.tables ?? {}).map((name) => [name, shapeDocumentTable(data, name).rows]));
}

/** The `sourceId` that reads a document's own rows. */
export const documentDataSource = (data: Pick<DocumentData, "source"> | undefined) => data?.source ?? "page";

/** When a document's rows were read: the oldest of its tables', since a document is only as fresh as its stalest number. Nothing where none says. */
export function documentDataAsOf(data: Pick<DocumentData, "tables"> | undefined): string | undefined {
  const stamps = Object.values(data?.tables ?? {}).flatMap((table) => (table.asOf ? [table.asOf] : []));
  return stamps.sort((a, b) => Date.parse(a) - Date.parse(b))[0];
}

/** The table a query reads whole (`SELECT * FROM name`), which is how a document's own rows are read. Nothing for any other query. */
export function tableReadBy(sql: unknown): string | undefined {
  if (typeof sql !== "string") return undefined;
  // Read word by word, so a long run of spaces costs no more than its length.
  const whole = sql.trim();
  const words = (whole.endsWith(";") ? whole.slice(0, -1) : whole).split(/\s/).filter(Boolean);
  if (words.length !== 4 || !/^select$/i.test(words[0]!) || words[1] !== "*" || !/^from$/i.test(words[2]!)) return undefined;
  const parts = words[3]!.split(".");
  if (parts.length > 3) return undefined;
  const names = parts.map((part) => /^"?([A-Za-z_][\w$]*)"?$/.exec(part)?.[1]);
  return names.every(Boolean) ? names[names.length - 1] : undefined;
}

/** The ids of the components that read one of a document's tables. */
export function tableReaders(components: readonly { id: string; sourceId?: unknown; sql?: unknown }[], data: Pick<DocumentData, "source"> | undefined, table: string): string[] {
  return components.filter((component) => component.sourceId === documentDataSource(data) && tableReadBy(component.sql) === table).map((component) => component.id);
}

/** A name for a table that the data does not have yet, made from some words (a file's name): `stays`, `stays_2`, … */
export function freshTableName(data: Pick<DocumentData, "tables"> | undefined, words: string): string {
  const lowered = words.replace(/\.[A-Za-z0-9]+$/, "").toLowerCase().replace(/[^a-z0-9]+/g, "_");
  const stem = lowered.slice(lowered.startsWith("_") ? 1 : 0, lowered.endsWith("_") && lowered.length > 1 ? -1 : undefined).slice(0, 50);
  const base = /^[a-z_]/.test(stem) ? stem : `t_${stem}`.replace(/_$/, "") || "table";
  let made = base;
  for (let n = 2; data?.tables[made]; n++) made = `${base}_${n}`;
  return made;
}

/** One change to a document's data. */
export type DataEdit =
  /** Adds a table, or replaces the one of that name. */
  | { op: "table"; name: string; table: DocumentTable }
  | { op: "remove"; name: string }
  /** Gives a table another name. What reads it must be told: see `renameTableReaders`. */
  | { op: "rename"; name: string; to: string }
  /** Sets the steps that shape a table. */
  | { op: "steps"; name: string; steps: TableStep[] }
  /** Sets (or with none, forgets) the query a table is read from. Its rows stay as they are until it is read again. */
  | { op: "origin"; name: string; from?: { sourceId: string; sql: string } };

export interface DataEditResult {
  data: DocumentData;
  /** Edits that were refused, each with why. */
  issues: ValidationIssue[];
}

/** Applies edits in order. One that would leave the data invalid is refused and reported, and the rest still apply. */
export function editDocumentData(given: DocumentData | undefined, edits: DataEdit[]): DataEditResult {
  let data: DocumentData = given ?? { tables: {} };
  const issues: ValidationIssue[] = [];
  for (const [n, edit] of edits.entries()) {
    const at = `/${n}`;
    const tables = { ...data.tables };
    if (edit.op !== "table" && !tables[edit.name]) {
      issues.push({ path: at, message: `There is no table "${edit.name}". The document has: ${Object.keys(tables).join(", ") || "none"}.` });
      continue;
    }
    const joining = (name: string) => Object.entries(tables).filter(([each, table]) => each !== name && table.steps?.some((step) => step.op === "join" && step.table === name)).map(([each]) => each);
    if (edit.op === "remove" && joining(edit.name).length > 0) {
      issues.push({ path: at, message: `${joining(edit.name).join(", ")} joins "${edit.name}". Take that step away first.` });
      continue;
    }
    if (edit.op === "table") tables[edit.name] = edit.table;
    else if (edit.op === "remove") delete tables[edit.name];
    else if (edit.op === "steps") tables[edit.name] = { ...tables[edit.name]!, steps: edit.steps };
    else if (edit.op === "origin") {
      const { from: _was, ...rest } = tables[edit.name]!;
      tables[edit.name] = edit.from ? { ...rest, from: edit.from } : rest;
    } else {
      if (tables[edit.to] && edit.to !== edit.name) {
        issues.push({ path: at, message: `There is already a table "${edit.to}".` });
        continue;
      }
      // Kept in its place among the tables.
      const renamed = Object.entries(tables).map(([name, table]) => [name === edit.name ? edit.to : name, table] as const);
      for (const name of Object.keys(tables)) delete tables[name];
      // A join that named it follows it to its new name.
      for (const [name, table] of renamed) tables[name] = table.steps?.some((step) => step.op === "join" && step.table === edit.name) ? { ...table, steps: table.steps.map((step) => (step.op === "join" && step.table === edit.name ? { ...step, table: edit.to } : step)) } : table;
    }
    const next = { ...data, tables };
    const parsed = documentDataSchema.safeParse(next);
    if (!parsed.success) issues.push(...parsed.error.issues.map((issue) => ({ path: `${at}/${issue.path.join("/")}`, message: issue.message })));
    else data = next;
  }
  return { data, issues };
}

/** The props to give each component that read a table under its old name, so it reads it under the new one. */
export function renameTableReaders(components: readonly { id: string; sourceId?: unknown; sql?: unknown }[], data: Pick<DocumentData, "source"> | undefined, from: string, to: string): { id: string; props: { sql: string } }[] {
  return tableReaders(components, data, from).map((id) => ({ id, props: { sql: `SELECT * FROM ${to}` } }));
}

export interface DataRefreshResult {
  data: DocumentData;
  /** The tables read again. */
  refreshed: string[];
  /** The tables left as they were, each with why: no query to read it from, or the reading failed. */
  kept: { table: string; why: string }[];
}

/**
 * Reads again every table that says which query it came from (or only those named), with the host's way of running
 * a query, and stamps each with the time. One that cannot be read keeps the rows it had, and is reported: a
 * document never loses numbers to a failed refresh. Each table's steps stay, and shape the new rows.
 */
export async function refreshDocumentData(given: DocumentData, run: (sourceId: string, sql: string) => Promise<DataRow[]>, now: Date = new Date(), only?: readonly string[]): Promise<DataRefreshResult> {
  const tables: Record<string, DocumentTable> = {};
  const refreshed: string[] = [];
  const kept: DataRefreshResult["kept"] = [];
  for (const [name, table] of Object.entries(given.tables)) {
    tables[name] = table;
    if (only && !only.includes(name)) continue;
    if (!table.from) {
      kept.push({ table: name, why: table.file ? `It came from the file ${table.file.name}: give the file again to renew it.` : "It does not say where its rows came from." });
      continue;
    }
    try {
      const rows = await run(table.from.sourceId, table.from.sql);
      if (!Array.isArray(rows)) throw new Error("The query did not answer with rows.");
      if (rows.length > DATA_LIMITS.rows) throw new Error(`The query answered with ${rows.length.toLocaleString("en-US")} rows; a document keeps ${DATA_LIMITS.rows.toLocaleString("en-US")} at most. Total or filter in the query.`);
      tables[name] = { ...table, rows, asOf: now.toISOString() };
      refreshed.push(name);
    } catch (error) {
      kept.push({ table: name, why: error instanceof Error ? error.message : String(error) });
    }
  }
  return { data: { ...given, tables }, refreshed, kept };
}

/** Text with values set apart by commas, semicolons or tabs (whichever its first line has most of), as rows of cells. Quotes hold a comma or a line break; a doubled quote is a quote. */
export function parseDelimited(text: string): string[][] {
  const body = text.replace(/^\uFEFF/, "");
  const first = body.split(/\r?\n/, 1)[0] ?? "";
  const count = (mark: string) => first.split(mark).length - 1;
  const mark = count("\t") > count(",") && count("\t") >= count(";") ? "\t" : count(";") > count(",") ? ";" : ",";
  const lines: string[][] = [];
  let line: string[] = [];
  let cell = "";
  let quoted = false;
  for (let at = 0; at < body.length; at++) {
    const char = body[at]!;
    if (quoted) {
      if (char === '"' && body[at + 1] === '"') {
        cell += '"';
        at++;
      } else if (char === '"') quoted = false;
      else cell += char;
    } else if (char === '"' && cell === "") quoted = true;
    else if (char === mark) {
      line.push(cell);
      cell = "";
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && body[at + 1] === "\n") at++;
      line.push(cell);
      cell = "";
      lines.push(line);
      line = [];
    } else cell += char;
  }
  if (cell !== "" || line.length > 0) lines.push([...line, cell]);
  return lines.filter((each) => each.some((value) => value.trim() !== ""));
}

/**
 * A file a person gave, as rows: CSV or TSV (its first line names the columns), or JSON that is a list of objects
 * (or holds one under `rows` or `data`). A column whose every value reads as a number becomes numbers; an empty
 * cell is null. Throws, saying why, for anything else.
 */
export function readTableFile(name: string, text: string): DataRow[] {
  const kind = /\.([A-Za-z0-9]{1,8})$/.exec(name)?.[1]?.toLowerCase();
  let rows: DataRow[];
  if (kind === "json" || (!kind && /^\s*[[{]/.test(text))) {
    let read: unknown;
    try {
      read = JSON.parse(text);
    } catch {
      throw new Error(`${name} is not JSON that can be read.`);
    }
    const list = Array.isArray(read) ? read : read && typeof read === "object" ? ((read as Record<string, unknown>).rows ?? (read as Record<string, unknown>).data) : undefined;
    if (!Array.isArray(list) || !list.every((row) => row && typeof row === "object" && !Array.isArray(row))) throw new Error(`${name} should be a list of rows, each an object of column values.`);
    rows = list as DataRow[];
  } else if (kind === "csv" || kind === "tsv" || kind === "txt" || !kind) {
    const [head, ...lines] = parseDelimited(text);
    if (!head) throw new Error(`${name} is empty.`);
    const taken = new Set<string>();
    const columns = head.map((given, at) => {
      const base = given.trim() || `column_${at + 1}`;
      let made = base;
      for (let n = 2; taken.has(made); n++) made = `${base}_${n}`;
      taken.add(made);
      return made;
    });
    rows = lines.map((line) => Object.fromEntries(columns.map((column, at) => [column, (line[at] ?? "").trim() === "" ? null : (line[at] as string).trim()])));
    // Plain numbers only: an id with a leading zero, or a figure with a sign of money, stays as written until a step reads it.
    for (const column of columns) {
      const values = rows.map((row) => row[column]).filter((value) => value !== null) as string[];
      if (values.length > 0 && values.every((value) => /^-?(0|[1-9]\d*)(\.\d+)?$/.test(value))) for (const row of rows) if (row[column] !== null) row[column] = Number(row[column]);
    }
  } else throw new Error(`${name} is not a kind of file that can be read here. Give a CSV, a TSV or a JSON file; save a spreadsheet as CSV first.`);
  if (rows.length === 0) throw new Error(`${name} has no rows.`);
  if (rows.length > DATA_LIMITS.rows) throw new Error(`${name} has ${rows.length.toLocaleString("en-US")} rows; a document keeps ${DATA_LIMITS.rows.toLocaleString("en-US")} at most.`);
  if (rowColumns(rows).length > DATA_LIMITS.columns) throw new Error(`${name} has more than ${DATA_LIMITS.columns} columns.`);
  return rows;
}

import type { MessageInitShape } from "@bufbuild/protobuf";
import { AggregateFunction, type ExecuteResponse, FilterOperator, NullOrder, type ResultFooter, type ResultHeader, SortDirection, type ValueSchema, type ViewQuerySchema } from "@surfaces-ui/proto";
import { DataType, type Table } from "apache-arrow";
import type { DataSource } from "../datasource.js";
import { queryErrorInfo } from "../errors.js";
import { decodeStream } from "../ipc.js";
import { type ConformanceFixture, type FixtureRow, type FixtureValue, conformanceFixture } from "./fixture.js";
import { type Check, type CheckInfo, type ConformanceReport, type RunOptions, calling, fail, messageOf, refused, runChecks, show, skip } from "./report.js";

type QueryInit = MessageInitShape<typeof ViewQuerySchema>;
type ValueInit = MessageInitShape<typeof ValueSchema>;
type Cell = string | number | boolean | null;
type Row = Record<string, Cell>;

export interface DataSourceConformanceOptions extends RunOptions {
  /** The source that holds the fixture table. */
  sourceId: string;
  /**
   * The table and the rows it holds. Default: the standard fixture,
   * `conformance_items`, which the backend loads from `conformanceFixtureCsv()`
   * or `conformanceFixtureSql(dialect)`. A backend that cannot load a table
   * names one it already has, gives every row of it, and says which column
   * plays which part.
   */
  fixture?: ConformanceFixture;
  /** The base query that reads every row and column of the table. Default `SELECT * FROM <table>`. */
  baseSql?: string;
  /** The catalog and schema the table is in, for the catalog calls, where the source has more than one. */
  catalog?: string;
  schema?: string;
  /**
   * The backend's SQL dialect, for the report. The checks themselves send the
   * same requests whatever it is: what differs between dialects is the
   * backend's work, not the caller's.
   */
  dialect?: string;
}

interface Context {
  source: DataSource;
  sourceId: string;
  fixture: ConformanceFixture;
  baseSql: string;
  /** True when the caller wrote the base query, so it may not be the whole table. */
  ownSql: boolean;
  /** Where the table is, for listTables and describeTable. Empty where the source has one place. */
  place: { catalog?: string; schema?: string };
}

interface Answer {
  parts: ExecuteResponse[];
  header: ResultHeader;
  footer: ResultFooter;
  table: Table;
  rows: Row[];
  /** Rows in each batch, as decoded. */
  batchRows: number[];
}

// ---- reading what came back ----

const DAY = 86_400_000;

function cell(value: unknown, type: DataType | undefined): Cell {
  if (value === null || value === undefined) return null;
  if (type && (DataType.isDate(type) || DataType.isTimestamp(type))) {
    const ms = value instanceof Date ? value.getTime() : Number(value);
    const iso = new Date(ms).toISOString();
    return ms % DAY === 0 ? iso.slice(0, 10) : iso;
  }
  if (type && DataType.isDecimal(type) && typeof value !== "number") {
    const scale = (type as { scale?: number }).scale ?? 0;
    return Number(String(value)) / 10 ** scale;
  }
  if (typeof value === "bigint") return Number(value);
  if (value instanceof Date) return value.getTime() % DAY === 0 ? value.toISOString().slice(0, 10) : value.toISOString();
  if (typeof value === "number" || typeof value === "string" || typeof value === "boolean") return value;
  return String(value);
}

function rowsOf(table: Table): Row[] {
  const fields = table.schema.fields;
  return table.toArray().map((row) => {
    const json = (row as { toJSON(): Record<string, unknown> }).toJSON();
    return Object.fromEntries(fields.map((f) => [f.name, cell(json[f.name], f.type)]));
  });
}

const OPERATOR = (op: FilterOperator) => FilterOperator[op] ?? String(op);

/** A request as a message shows it: only the parts that were set, enums by name. */
function say(query: QueryInit): string {
  const parts: string[] = [];
  const value = (v: ValueInit) => show(v.kind?.value);
  if (query.filters?.length) parts.push(`filters [${query.filters.map((f) => `${f.column} ${OPERATOR(f.operator ?? 0)}${f.values?.length ? ` ${f.values.map(value).join(", ")}` : ""}`).join("; ")}]`);
  if (query.sorts?.length) parts.push(`sorts [${query.sorts.map((s) => `${s.column} ${s.direction === SortDirection.DESC ? "DESC" : "ASC"}${s.nulls === NullOrder.FIRST ? " nulls FIRST" : s.nulls === NullOrder.LAST ? " nulls LAST" : ""}`).join(", ")}]`);
  if (query.columns?.length) parts.push(`columns [${query.columns.join(", ")}]`);
  if (query.groupBy?.length) parts.push(`groupBy [${query.groupBy.join(", ")}]`);
  if (query.aggregates?.length) parts.push(`aggregates [${query.aggregates.map((a) => `${AggregateFunction[a.function ?? 0]}(${a.column || "*"}) as ${a.alias}`).join(", ")}]`);
  if (query.page) parts.push(`page { limit ${query.page.limit ?? 0}, offset ${Number(query.page.offset ?? 0)} }`);
  return parts.length > 0 ? `a ViewQuery with ${parts.join(", ")}` : "the base query with nothing else";
}

async function execute(ctx: Context, query: QueryInit, extra: { queryId?: string; batchRows?: number } = {}): Promise<Answer> {
  const parts = await calling("execute", async () => {
    const out: ExecuteResponse[] = [];
    for await (const part of ctx.source.execute({ sourceId: ctx.sourceId, query: { baseSql: ctx.baseSql, ...query }, ...extra })) out.push(part);
    return out;
  });
  const header = parts.find((p) => p.part.case === "header")?.part.value as ResultHeader | undefined;
  const footer = parts.find((p) => p.part.case === "footer")?.part.value as ResultFooter | undefined;
  if (!header) return fail(`Sent ${say(query)}. The stream had no header: execute must yield one header first, then batches, then one footer. It yielded [${parts.map((p) => p.part.case ?? "nothing").join(", ")}].`);
  if (!footer) return fail(`Sent ${say(query)}. The stream had no footer: execute must end with one footer. It yielded [${parts.map((p) => p.part.case ?? "nothing").join(", ")}].`);
  const batches = parts.flatMap((p) => (p.part.case === "batch" ? [p.part.value.arrowBatch] : []));
  let table: Table;
  let batchRows: number[];
  try {
    table = decodeStream(header.arrowSchema, batches);
    batchRows = batches.map((b) => decodeStream(header.arrowSchema, [b]).numRows);
  } catch (error) {
    return fail(`Sent ${say(query)}. The result could not be read as Arrow: header.arrowSchema must be an Arrow IPC schema message and each batch.arrowBatch one record batch message (encodeTable in @surfaces-ui/data writes both). The reader said: ${messageOf(error)}`);
  }
  return { parts, header, footer, table, rows: rowsOf(table), batchRows };
}

// ---- working out what should come back ----

const isNull = (value: FixtureValue | undefined): value is null | undefined => value === null || value === undefined;

function compare(a: FixtureValue, b: FixtureValue): number {
  if (typeof a === "number" && typeof b === "number") return a - b;
  const x = String(a);
  const y = String(b);
  return x < y ? -1 : x > y ? 1 : 0;
}

interface Want {
  column: string;
  operator: FilterOperator;
  values?: FixtureValue[];
}

function keeps(row: FixtureRow, want: Want): boolean {
  const value = row[want.column];
  const values = want.values ?? [];
  if (want.operator === FilterOperator.IS_NULL) return isNull(value);
  if (want.operator === FilterOperator.IS_NOT_NULL) return !isNull(value);
  // As in SQL: a null is never equal, unequal, in or not in anything.
  if (isNull(value)) return false;
  const text = String(value).toLowerCase();
  const needle = String(values[0] ?? "").toLowerCase();
  switch (want.operator) {
    case FilterOperator.EQ:
      return compare(value, values[0]!) === 0;
    case FilterOperator.NEQ:
      return compare(value, values[0]!) !== 0;
    case FilterOperator.LT:
      return compare(value, values[0]!) < 0;
    case FilterOperator.LTE:
      return compare(value, values[0]!) <= 0;
    case FilterOperator.GT:
      return compare(value, values[0]!) > 0;
    case FilterOperator.GTE:
      return compare(value, values[0]!) >= 0;
    case FilterOperator.IN:
      return values.some((v) => compare(value, v) === 0);
    case FilterOperator.NOT_IN:
      return !values.some((v) => compare(value, v) === 0);
    case FilterOperator.BETWEEN:
      return compare(value, values[0]!) >= 0 && compare(value, values[1]!) <= 0;
    case FilterOperator.CONTAINS:
      return text.includes(needle);
    case FilterOperator.STARTS_WITH:
      return text.startsWith(needle);
    case FilterOperator.ENDS_WITH:
      return text.endsWith(needle);
    default:
      return true;
  }
}

interface Order {
  column: string;
  desc?: boolean;
  nulls: "first" | "last";
}

function ordered(rows: FixtureRow[], orders: Order[]): FixtureRow[] {
  return [...rows].sort((a, b) => {
    for (const order of orders) {
      const x = a[order.column];
      const y = b[order.column];
      if (isNull(x) || isNull(y)) {
        if (isNull(x) && isNull(y)) continue;
        return isNull(x) === (order.nulls === "first") ? -1 : 1;
      }
      const result = compare(x, y);
      if (result !== 0) return order.desc ? -result : result;
    }
    return 0;
  });
}

const DATE = /^\d{4}-\d{2}-\d{2}/;

function valueOf(value: FixtureValue, temporal = false): ValueInit {
  if (typeof value === "number") return Number.isInteger(value) ? { kind: { case: "intValue", value: BigInt(value) } } : { kind: { case: "doubleValue", value } };
  if (temporal) return { kind: { case: "temporalValue", value: String(value) } };
  return { kind: { case: "stringValue", value: String(value) } };
}

const filterOf = (ctx: Context, want: Want) => ({ column: want.column, operator: want.operator, values: (want.values ?? []).map((v) => valueOf(v, want.column === ctx.fixture.columns.date)) });
const sortOf = (order: Order) => ({ column: order.column, direction: order.desc ? SortDirection.DESC : SortDirection.ASC, nulls: order.nulls === "first" ? NullOrder.FIRST : NullOrder.LAST });

const keysOf = (ctx: Context, rows: Record<string, unknown>[]) => rows.map((r) => String(r[ctx.fixture.columns.key]));
const list = (keys: string[]) => (keys.length > 16 ? `[${keys.slice(0, 16).join(", ")}, ... ${keys.length} in all]` : `[${keys.join(", ")}]`);

/** The rows the checks get by key, in the key's own order. */
const byKey = (ctx: Context): Order => ({ column: ctx.fixture.columns.key, nulls: "last" });

function sameKeys(ctx: Context, query: QueryInit, got: Row[], expected: FixtureRow[], inOrder: boolean, hint: string): string {
  const key = ctx.fixture.columns.key;
  if (got.length > 0 && !(key in got[0]!)) return fail(`Sent ${say(query)}. The rows came back without the key column "${key}", so they cannot be told apart. Columns returned: [${Object.keys(got[0]!).join(", ")}].`);
  const have = keysOf(ctx, got);
  const want = keysOf(ctx, expected);
  const same = inOrder ? have.join("\u0000") === want.join("\u0000") : [...have].sort().join("\u0000") === [...want].sort().join("\u0000");
  if (!same) {
    const sameSet = [...have].sort().join("\u0000") === [...want].sort().join("\u0000");
    const missing = want.filter((k) => !have.includes(k));
    const extra = have.filter((k) => !want.includes(k));
    const difference = sameSet ? "" : ` ${missing.length > 0 ? `Missing: ${key} ${list(missing)}. ` : ""}${extra.length > 0 ? `Not expected: ${key} ${list(extra)}.` : ""}`.trimEnd();
    const what = inOrder && sameSet ? `the right ${have.length} rows in the wrong order: ${key} ${list(have)}` : `${have.length} rows with ${key} ${list(have)}`;
    return fail(`Sent ${say(query)}. Expected ${want.length} rows${inOrder ? ", in this order," : ""} with ${key} ${list(want)}; got ${what}.${difference} ${hint}`);
  }
  return `${have.length} of ${ctx.fixture.rows.length} rows, as expected.`;
}

const FILTER_HINT = "The backend must apply every filter itself and return only the rows that match.";

async function filtered(ctx: Context, wants: Want[]): Promise<string> {
  const query: QueryInit = { filters: wants.map((w) => filterOf(ctx, w)) };
  const expected = ctx.fixture.rows.filter((row) => wants.every((w) => keeps(row, w)));
  const answer = await execute(ctx, query);
  return sameKeys(ctx, query, answer.rows, expected, false, FILTER_HINT);
}

/** Non-null values of a column, smallest first. */
function valuesOf(ctx: Context, column: string): FixtureValue[] {
  return ctx.fixture.rows.map((r) => r[column] ?? null).filter((v) => !isNull(v)).sort(compare);
}

function middle(ctx: Context): number {
  const numbers = valuesOf(ctx, ctx.fixture.columns.number) as number[];
  if (numbers.length === 0) return skip(`The fixture's "${ctx.fixture.columns.number}" column has no values.`);
  return numbers[Math.floor(numbers.length / 2)]!;
}

/** The group values, most rows first. */
function groups(ctx: Context): string[] {
  const counts = new Map<string, number>();
  for (const row of ctx.fixture.rows) {
    const g = row[ctx.fixture.columns.group];
    if (!isNull(g)) counts.set(String(g), (counts.get(String(g)) ?? 0) + 1);
  }
  const names = [...counts].sort((a, b) => b[1] - a[1] || compare(a[0], b[0])).map(([name]) => name);
  if (names.length === 0) return skip(`The fixture's "${ctx.fixture.columns.group}" column has no values.`);
  return names;
}

const firstText = (ctx: Context) => String(ctx.fixture.rows[0]?.[ctx.fixture.columns.text] ?? "");

const close = (a: Cell, b: number | null): boolean => {
  if (b === null || a === null) return a === b;
  const x = Number(a);
  return Number.isFinite(x) && Math.abs(x - b) <= 1e-9 * Math.max(1, Math.abs(b));
};

// ---- the checks ----

/** Text a backend that pastes values into SQL would run or choke on. */
const PROBES = ["O'Brien", "x' OR '1'='1", "Robert'); DROP TABLE conformance_items;--", '" OR ""="', "back\\slash", "semi;colon -- comment"];

const REQUIRED = ["execute", "count", "explain", "cancel", "listSources", "listCatalogs", "listSchemas", "listTables", "describeTable", "listSnapshots"] as const;
const OPTIONAL = ["testSource", "listFiles"] as const;

function operatorCheck(id: string, title: string, wants: (ctx: Context) => Want[]): Check<Context> {
  return { id, title, run: (ctx) => filtered(ctx, wants(ctx)) };
}

function sortCheck(id: string, title: string, orders: (ctx: Context) => Order[]): Check<Context> {
  return {
    id,
    title,
    async run(ctx) {
      const order = [...orders(ctx), byKey(ctx)];
      const query: QueryInit = { sorts: order.map(sortOf) };
      const answer = await execute(ctx, query);
      return sameKeys(ctx, query, answer.rows, ordered(ctx.fixture.rows, order), true, "The backend must sort, and each sort carries its own null order: put nulls where that sort says. If a simpler check of this group fails too, fix that one first.");
    },
  };
}

interface GroupWant {
  count: number;
  filled: number;
  distinct: number;
  sum: number | null;
  avg: number | null;
  min: number | null;
  max: number | null;
}

function summarised(ctx: Context, rows: FixtureRow[]): Map<string, GroupWant> {
  const out = new Map<string, FixtureRow[]>();
  for (const row of rows) {
    const g = row[ctx.fixture.columns.group];
    const name = isNull(g) ? "\u0000null" : String(g);
    out.set(name, [...(out.get(name) ?? []), row]);
  }
  return new Map([...out].map(([name, members]) => [name, summary(ctx, members)]));
}

function summary(ctx: Context, members: FixtureRow[]): GroupWant {
  const numbers = members.map((r) => r[ctx.fixture.columns.number]).filter((v): v is number => typeof v === "number");
  const sum = numbers.reduce((a, b) => a + b, 0);
  return {
    count: members.length,
    filled: numbers.length,
    distinct: new Set(numbers).size,
    sum: numbers.length ? sum : null,
    avg: numbers.length ? sum / numbers.length : null,
    min: numbers.length ? Math.min(...numbers) : null,
    max: numbers.length ? Math.max(...numbers) : null,
  };
}

const AGGREGATES: { alias: keyof GroupWant; function: AggregateFunction; all?: boolean }[] = [
  { alias: "count", function: AggregateFunction.COUNT, all: true },
  { alias: "filled", function: AggregateFunction.COUNT },
  { alias: "distinct", function: AggregateFunction.COUNT_DISTINCT },
  { alias: "sum", function: AggregateFunction.SUM },
  { alias: "avg", function: AggregateFunction.AVG },
  { alias: "min", function: AggregateFunction.MIN },
  { alias: "max", function: AggregateFunction.MAX },
];

function groupCheck(id: string, title: string, aliases: (keyof GroupWant)[], grouped = true): Check<Context> {
  return {
    id,
    title,
    async run(ctx) {
      const { group, number } = ctx.fixture.columns;
      // Aliases are prefixed so none is a word SQL keeps for itself.
      const aggregates = AGGREGATES.filter((a) => aliases.includes(a.alias)).map((a) => ({ function: a.function, column: a.all ? "" : number, alias: `n_${a.alias}` }));
      const query: QueryInit = grouped ? { groupBy: [group], aggregates } : { aggregates };
      const answer = await execute(ctx, query);
      const want = grouped ? summarised(ctx, ctx.fixture.rows) : new Map([["all", summary(ctx, ctx.fixture.rows)]]);
      if (answer.rows.length !== want.size) {
        return fail(`Sent ${say(query)}. Expected ${want.size} ${grouped ? `rows, one for each value of ${group} (null is a group too)` : "row: aggregates with no grouping summarise every row into one"}; got ${answer.rows.length}${answer.rows.length === ctx.fixture.rows.length ? ", which is every row of the table: the grouping was not applied" : ""}. The backend must group and aggregate itself.`);
      }
      for (const row of answer.rows) {
        const name = grouped ? (row[group] === null || row[group] === undefined ? "\u0000null" : String(row[group])) : "all";
        const expected = want.get(name);
        if (!expected) return fail(`Sent ${say(query)}. A row came back for ${group} = ${show(row[group])}, which no row of the fixture has. Rows returned: ${show(answer.rows)}.`);
        for (const alias of aliases) {
          if (!(`n_${alias}` in row)) return fail(`Sent ${say(query)}. The output has no column "n_${alias}": each aggregate must come back under its alias. Columns returned: [${Object.keys(row).join(", ")}].`);
          if (!close(row[`n_${alias}`]!, expected[alias])) {
            return fail(`Sent ${say(query)}. For ${grouped ? `${group} = ${show(row[group])}` : "all rows"}, expected n_${alias} = ${show(expected[alias])}; got ${show(row[`n_${alias}`])}. ${alias === "filled" ? "COUNT with a column counts its non-null values. " : alias === "count" ? "COUNT with no column counts rows. " : ""}Nulls are left out of every aggregate.`);
          }
        }
      }
      return `${answer.rows.length} ${grouped ? "groups" : "row"}, each aggregate as expected.`;
    },
  };
}

function pageCheck(id: string, title: string, limit: number, offset: number): Check<Context> {
  return {
    id,
    title,
    async run(ctx) {
      const order = [byKey(ctx)];
      const query: QueryInit = { sorts: order.map(sortOf), page: { limit, offset: BigInt(offset) } };
      const answer = await execute(ctx, query);
      const expected = ordered(ctx.fixture.rows, order).slice(offset, offset + limit);
      if (answer.rows.length > limit) return fail(`Sent ${say(query)}. At most ${limit} rows may come back; got ${answer.rows.length}. Only the requested window is returned: the backend applies the page, the browser never trims rows.`);
      return sameKeys(ctx, query, answer.rows, expected, true, "The page is a window of the sorted, filtered result: skip `offset` rows, then return at most `limit`.");
    },
  };
}

async function count(ctx: Context, query: QueryInit): Promise<number> {
  const reply = await calling("count", () => ctx.source.count({ sourceId: ctx.sourceId, query: { baseSql: ctx.baseSql, ...query } }));
  return Number(reply.rowCount);
}

function errorShape(call: string, error: unknown): string {
  if (!(error instanceof Error)) return fail(`${call} failed by throwing ${show(error)}, which is not an Error. Throw an Error (QueryError from @surfaces-ui/data when you know the code or the place).`);
  const info = queryErrorInfo(error);
  if (info.message.trim() === "") return fail(`${call} failed with an Error that has no message. The message is what a person is shown: say what went wrong.`);
  const loose = error as { code?: unknown; line?: unknown; column?: unknown };
  if (error.name === "QueryError") {
    if (typeof loose.code !== "string" || !/^[A-Z0-9_]*$/.test(loose.code)) return fail(`${call} threw a QueryError whose code is ${show(loose.code)}. A code is a stable upper case word such as SYNTAX, UNKNOWN_COLUMN or NOT_READ_ONLY, or empty when unknown.`);
    for (const place of ["line", "column"] as const) {
      const n = loose[place];
      if (typeof n !== "number" || !Number.isInteger(n) || n < 0) return fail(`${call} threw a QueryError whose ${place} is ${show(n)}. It is the 1-based place in the SQL the person wrote, or 0 when unknown.`);
    }
  }
  return `Refused with${info.code ? ` code ${info.code} and` : ""} the message "${info.message.slice(0, 120)}".`;
}

/** Reads an execute stream that is expected to fail; resolves with how many parts came before it did. */
async function drain(stream: AsyncIterable<ExecuteResponse>): Promise<ExecuteResponse[]> {
  const parts: ExecuteResponse[] = [];
  for await (const part of stream) parts.push(part);
  return parts;
}

const sawRows = (parts: ExecuteResponse[]) => `a stream of [${parts.map((p) => p.part.case).join(", ")}]`;

const checks: Check<Context>[] = [
  {
    id: "methods.required",
    title: "Every required method is there",
    run(ctx) {
      const missing = REQUIRED.filter((name) => typeof ctx.source[name] !== "function");
      if (missing.length > 0) fail(`The adapter has no ${missing.join(", ")}. A DataSource has all of: ${REQUIRED.join(", ")}. A method the backend cannot serve is still there, and rejects with an error that says so (or, for listSnapshots and cancel, answers empty).`);
      return `${REQUIRED.length} methods.`;
    },
  },
  {
    id: "methods.optional",
    title: "An optional method is a function or is left out",
    run(ctx) {
      const source = ctx.source as unknown as Record<string, unknown>;
      const wrong = OPTIONAL.filter((name) => source[name] !== undefined && typeof source[name] !== "function");
      if (wrong.length > 0) fail(`${wrong.join(", ")} is set to something that is not a function. Leave an optional method out when the backend cannot serve it; components then say so.`);
      const there = OPTIONAL.filter((name) => typeof source[name] === "function");
      return there.length > 0 ? `Has ${there.join(" and ")}; ${OPTIONAL.filter((n) => !there.includes(n)).join(" and ") || "nothing"} left out.` : "testSource and listFiles are left out, which is allowed.";
    },
  },
  {
    id: "fixture.rows",
    title: "The base query returns the fixture's rows, every column and value",
    async run(ctx) {
      const answer = await execute(ctx, {});
      const { key } = ctx.fixture.columns;
      const names = Object.keys(ctx.fixture.rows[0] ?? {});
      const missing = names.filter((n) => !answer.table.schema.fields.some((f) => f.name === n));
      if (missing.length > 0) fail(`Sent "${ctx.baseSql}" to source "${ctx.sourceId}". The result has no column ${missing.map((m) => `"${m}"`).join(", ")}; it has [${answer.table.schema.fields.map((f) => f.name).join(", ")}]. Column names must match the fixture's exactly, in the same case.`);
      sameKeys(ctx, {}, answer.rows, ctx.fixture.rows, false, "Load the fixture into the table before running the checks, or pass the rows the table really holds.");
      const got = new Map(answer.rows.map((r) => [String(r[key]), r]));
      for (const row of ctx.fixture.rows) {
        const back = got.get(String(row[key]))!;
        for (const name of names) {
          const want = row[name] ?? null;
          const have = back[name] ?? null;
          const same = typeof want === "number" ? close(have, want) : typeof want === "string" && DATE.test(want) && typeof have === "string" ? have.slice(0, 10) === want.slice(0, 10) : have === want;
          if (!same) fail(`Row ${key} = ${show(row[key])}: expected ${name} = ${show(want)}; got ${show(have)}${have === "" && want === null ? " (an empty string is not a null)" : ""}. Values must come back as they are stored: numbers as numbers, text unchanged, a null as null.`);
        }
      }
      return `${answer.rows.length} rows and ${names.length} columns, every value as given.`;
    },
  },

  // The stream.
  {
    id: "stream.order",
    title: "The stream is one header, then batches, then one footer",
    async run(ctx) {
      const answer = await execute(ctx, {});
      const order = answer.parts.map((p) => p.part.case ?? "nothing");
      const ok = order[0] === "header" && order.at(-1) === "footer" && order.slice(1, -1).every((c) => c === "batch");
      if (!ok) fail(`The stream came as [${order.join(", ")}]. It must be exactly one header first, then zero or more batches, then exactly one footer, and nothing after it.`);
      return `header, ${order.length - 2} ${order.length - 2 === 1 ? "batch" : "batches"}, footer.`;
    },
  },
  {
    id: "stream.header",
    title: "The header names each column, in the order of the Arrow schema, and echoes the query id",
    async run(ctx) {
      const answer = await execute(ctx, {}, { queryId: "conformance-query-1" });
      const schema = answer.table.schema.fields.map((f) => f.name);
      const named = answer.header.columns.map((c) => c.name);
      if (named.join("\u0000") !== schema.join("\u0000")) fail(`header.columns names [${named.join(", ")}], but the Arrow schema has [${schema.join(", ")}]. header.columns holds one entry per result column, in schema order.`);
      if (answer.header.queryId !== "conformance-query-1") fail(`Sent queryId "conformance-query-1"; header.queryId came back as ${show(answer.header.queryId)}. The header echoes the request's query id, which is how a view knows whose rows these are.`);
      return `${named.length} columns, query id echoed.`;
    },
  },
  {
    id: "stream.footer",
    title: "The footer and each batch count the rows that were sent",
    async run(ctx) {
      const answer = await execute(ctx, {});
      const total = answer.table.numRows;
      if (Number(answer.footer.totalRowsReturned) !== total) fail(`The batches hold ${total} rows, but footer.totalRowsReturned is ${Number(answer.footer.totalRowsReturned)}. It is the number of rows in this stream.`);
      const said = answer.parts.flatMap((p) => (p.part.case === "batch" ? [Number(p.part.value.rowCount)] : []));
      const wrong = said.findIndex((n, i) => n !== answer.batchRows[i]);
      if (wrong >= 0) fail(`Batch ${wrong + 1} holds ${answer.batchRows[wrong]} rows, but its rowCount is ${said[wrong]}. batch.rowCount is the number of rows in that batch.`);
      const paged = await execute(ctx, { sorts: [sortOf(byKey(ctx))], page: { limit: 5, offset: 0n } });
      if (Number(paged.footer.totalRowsReturned) !== paged.table.numRows) fail(`Sent a page with limit 5: the batches hold ${paged.table.numRows} rows, but footer.totalRowsReturned is ${Number(paged.footer.totalRowsReturned)}. It counts the rows in this stream, not the rows that match (count gives those).`);
      return `${total} rows in ${said.length} ${said.length === 1 ? "batch" : "batches"}.`;
    },
  },
  {
    id: "stream.batch-rows",
    title: "No batch holds more rows than batchRows",
    async run(ctx) {
      const answer = await execute(ctx, {}, { batchRows: 5 });
      const most = Math.max(0, ...answer.batchRows);
      if (most > 5) fail(`Sent batchRows 5; a batch came back with ${most} rows. batchRows is an upper bound on the rows in one batch (encodeTable(table, request.batchRows) splits a table that way).`);
      if (answer.table.numRows !== ctx.fixture.rows.length) fail(`Sent batchRows 5 and no page; ${answer.table.numRows} rows came back, not all ${ctx.fixture.rows.length}. batchRows sizes the batches; it does not limit the result.`);
      return `${answer.batchRows.length} batches of at most ${most} rows.`;
    },
  },
  {
    id: "stream.empty",
    title: "A result with no rows is still a header with every column, and a footer",
    async run(ctx) {
      const query: QueryInit = { filters: [{ column: ctx.fixture.columns.text, operator: FilterOperator.EQ, values: [valueOf("conformance: no row holds this")] }] };
      const answer = await execute(ctx, query);
      if (answer.rows.length !== 0) fail(`Sent ${say(query)}. Expected no rows; got ${answer.rows.length}. ${FILTER_HINT}`);
      const want = Object.keys(ctx.fixture.rows[0] ?? {});
      const have = answer.table.schema.fields.map((f) => f.name);
      const missing = want.filter((n) => !have.includes(n));
      if (missing.length > 0) fail(`Sent ${say(query)}. With no rows, the Arrow schema must still have every column; it lacks [${missing.join(", ")}] and has [${have.join(", ")}]. A grid draws its headings from the schema.`);
      return "No rows, and the schema is whole.";
    },
  },

  // Filters, one operator each.
  operatorCheck("filter.eq", "EQ keeps rows equal to the value", (ctx) => [{ column: ctx.fixture.columns.group, operator: FilterOperator.EQ, values: [groups(ctx)[0]!] }]),
  operatorCheck("filter.neq", "NEQ keeps rows that differ, and never a null", (ctx) => [{ column: ctx.fixture.columns.group, operator: FilterOperator.NEQ, values: [groups(ctx)[0]!] }]),
  operatorCheck("filter.lt", "LT keeps rows below the value", (ctx) => [{ column: ctx.fixture.columns.number, operator: FilterOperator.LT, values: [middle(ctx)] }]),
  operatorCheck("filter.lte", "LTE keeps rows at or below the value", (ctx) => [{ column: ctx.fixture.columns.number, operator: FilterOperator.LTE, values: [middle(ctx)] }]),
  operatorCheck("filter.gt", "GT keeps rows above the value", (ctx) => [{ column: ctx.fixture.columns.number, operator: FilterOperator.GT, values: [middle(ctx)] }]),
  operatorCheck("filter.gte", "GTE keeps rows at or above the value", (ctx) => [{ column: ctx.fixture.columns.number, operator: FilterOperator.GTE, values: [middle(ctx)] }]),
  operatorCheck("filter.in", "IN keeps rows equal to any of the values", (ctx) => [{ column: ctx.fixture.columns.group, operator: FilterOperator.IN, values: groups(ctx).slice(0, 2) }]),
  operatorCheck("filter.not-in", "NOT_IN keeps rows equal to none of the values, and never a null", (ctx) => [{ column: ctx.fixture.columns.group, operator: FilterOperator.NOT_IN, values: groups(ctx).slice(0, 2) }]),
  operatorCheck("filter.between", "BETWEEN keeps rows from the first value to the second, both included", (ctx) => {
    const numbers = valuesOf(ctx, ctx.fixture.columns.number);
    if (numbers.length < 2) skip(`The fixture's "${ctx.fixture.columns.number}" column needs two values.`);
    return [{ column: ctx.fixture.columns.number, operator: FilterOperator.BETWEEN, values: [numbers[Math.floor(numbers.length / 4)]!, numbers[Math.floor((numbers.length * 3) / 4)]!] }];
  }),
  operatorCheck("filter.contains", "CONTAINS keeps rows whose text holds the value, whatever its case", (ctx) => [{ column: ctx.fixture.columns.text, operator: FilterOperator.CONTAINS, values: [firstText(ctx).slice(1, 4).toUpperCase()] }]),
  operatorCheck("filter.starts-with", "STARTS_WITH keeps rows whose text begins with the value, whatever its case", (ctx) => [{ column: ctx.fixture.columns.text, operator: FilterOperator.STARTS_WITH, values: [firstText(ctx).slice(0, 2).toUpperCase()] }]),
  operatorCheck("filter.ends-with", "ENDS_WITH keeps rows whose text ends with the value, whatever its case", (ctx) => [{ column: ctx.fixture.columns.text, operator: FilterOperator.ENDS_WITH, values: [firstText(ctx).slice(-2).toUpperCase()] }]),
  operatorCheck("filter.is-null", "IS_NULL keeps rows with no value", (ctx) => [{ column: ctx.fixture.columns.number, operator: FilterOperator.IS_NULL }]),
  operatorCheck("filter.is-not-null", "IS_NOT_NULL keeps rows with a value", (ctx) => [{ column: ctx.fixture.columns.number, operator: FilterOperator.IS_NOT_NULL }]),
  operatorCheck("filter.and", "Several filters all apply", (ctx) => [
    { column: ctx.fixture.columns.group, operator: FilterOperator.EQ, values: [groups(ctx)[0]!] },
    { column: ctx.fixture.columns.number, operator: FilterOperator.IS_NOT_NULL },
  ]),
  operatorCheck("filter.date", "A date is compared as a date", (ctx) => {
    const column = ctx.fixture.columns.date;
    if (!column) return skip("The fixture names no date column.");
    const dates = valuesOf(ctx, column);
    return [{ column, operator: FilterOperator.GTE, values: [dates[Math.floor(dates.length / 2)]!] }];
  }),
  {
    id: "filter.missing-column",
    title: "A filter on a column that is not there is refused or reported, never dropped in silence",
    async run(ctx) {
      const query: QueryInit = { filters: [{ column: "conformance_no_such_column", operator: FilterOperator.EQ, values: [valueOf("x")] }] };
      let answer: Answer;
      try {
        answer = await execute(ctx, query);
      } catch (error) {
        if (error instanceof Error && error.name === "AdapterRejection") return "Refused with an error.";
        throw error;
      }
      if (answer.rows.length === 0) return "No rows came back.";
      if (answer.header.notices.some((n) => n.code === "FILTER_COLUMN_MISSING")) return "The rows came back unfiltered, with a FILTER_COLUMN_MISSING notice that says so.";
      return fail(`Sent ${say(query)}. All ${answer.rows.length} rows came back and nothing said the filter was left out. Reject with an error, or leave the filter out and add a notice with code FILTER_COLUMN_MISSING to the header, so a person is never shown unfiltered rows as filtered.`);
    },
  },

  // Values are bound.
  {
    id: "bind.probes",
    title: "A value that looks like SQL is compared as text",
    async run(ctx) {
      const { text } = ctx.fixture.columns;
      let found = 0;
      for (const probe of PROBES) {
        const want: Want = { column: text, operator: FilterOperator.EQ, values: [probe] };
        const query: QueryInit = { filters: [filterOf(ctx, want)] };
        const expected = ctx.fixture.rows.filter((row) => keeps(row, want));
        const answer = await execute(ctx, query);
        found += expected.length;
        sameKeys(ctx, query, answer.rows, expected, false, "A filter value is bound as a parameter and compared as data. It is never pasted into SQL, where this one would change the query.");
      }
      const left = await execute(ctx, {});
      if (left.rows.length !== ctx.fixture.rows.length) fail(`After the probe values were sent, the table holds ${left.rows.length} rows, not ${ctx.fixture.rows.length}. A filter value changed the data: values must be bound, never pasted into SQL.`);
      return `${PROBES.length} probe values sent as EQ; each matched only the rows that hold that exact text (${found} in all), and the table is unchanged.`;
    },
  },
  {
    id: "bind.in",
    title: "Values in a list are each bound",
    async run(ctx) {
      const want: Want = { column: ctx.fixture.columns.text, operator: FilterOperator.IN, values: [...PROBES, firstText(ctx)] };
      const query: QueryInit = { filters: [filterOf(ctx, want)] };
      const answer = await execute(ctx, query);
      return sameKeys(ctx, query, answer.rows, ctx.fixture.rows.filter((row) => keeps(row, want)), false, "Each value of IN is bound as its own parameter.");
    },
  },
  {
    id: "bind.wildcards",
    title: "% and _ in a CONTAINS value are text, not wildcards",
    async run(ctx) {
      const { text } = ctx.fixture.columns;
      for (const needle of ["%", "_", "'"]) {
        const want: Want = { column: text, operator: FilterOperator.CONTAINS, values: [needle] };
        const query: QueryInit = { filters: [filterOf(ctx, want)] };
        const answer = await execute(ctx, query);
        sameKeys(ctx, query, answer.rows, ctx.fixture.rows.filter((row) => keeps(row, want)), false, needle === "'" ? "A quote in the value is text." : `"${needle}" is a wildcard in LIKE: escape it (LIKE ? ESCAPE '\\'), so it matches only itself.`);
      }
      return "%, _ and a quote each matched only the rows that hold them.";
    },
  },
  {
    id: "bind.wrong-type",
    title: "Text sent for a number column is refused or matches nothing",
    async run(ctx) {
      const query: QueryInit = { filters: [{ column: ctx.fixture.columns.number, operator: FilterOperator.EQ, values: [valueOf("1 OR 1=1")] }] };
      let answer: Answer;
      try {
        answer = await execute(ctx, query);
      } catch (error) {
        if (error instanceof Error && error.name === "AdapterRejection") return "Refused with an error.";
        throw error;
      }
      if (answer.rows.length > 0) fail(`Sent ${say(query)}. Expected an error or no rows; got ${answer.rows.length} rows. The text was read as SQL or as a number it is not: bind it as the text it is.`);
      return "No rows matched.";
    },
  },

  // Sorts.
  sortCheck("sort.asc-nulls-last", "Ascending, nulls last", (ctx) => [{ column: ctx.fixture.columns.number, nulls: "last" }]),
  sortCheck("sort.asc-nulls-first", "Ascending, nulls first", (ctx) => [{ column: ctx.fixture.columns.number, nulls: "first" }]),
  sortCheck("sort.desc-nulls-last", "Descending, nulls last", (ctx) => [{ column: ctx.fixture.columns.number, desc: true, nulls: "last" }]),
  sortCheck("sort.desc-nulls-first", "Descending, nulls first", (ctx) => [{ column: ctx.fixture.columns.number, desc: true, nulls: "first" }]),
  sortCheck("sort.several", "Several sorts apply in the order given", (ctx) => [
    { column: ctx.fixture.columns.group, nulls: "last" },
    { column: ctx.fixture.columns.number, desc: true, nulls: "first" },
  ]),
  {
    id: "sort.missing-column",
    title: "A sort on a column that is not there is refused",
    async run(ctx) {
      const query: QueryInit = { sorts: [{ column: "conformance_no_such_column", direction: SortDirection.ASC }] };
      const error = await refused(
        () => execute(ctx, query).catch((e: unknown) => Promise.reject(e instanceof Error && e.name === "AdapterRejection" ? (e as { thrown?: unknown }).thrown : e)),
        (answer) => `Sent ${say(query)}. Expected an error; got ${answer.rows.length} rows in whatever order they were in. A person who sorted would be shown unsorted rows as sorted: reject a sort on a column the result does not have.`,
      );
      return errorShape("execute", error);
    },
  },

  // Columns.
  {
    id: "columns.subset",
    title: "Only the columns asked for come back, in the order asked",
    async run(ctx) {
      const { number, key } = ctx.fixture.columns;
      const query: QueryInit = { columns: [number, key] };
      const answer = await execute(ctx, query);
      const have = answer.table.schema.fields.map((f) => f.name);
      if (have.join("\u0000") !== [number, key].join("\u0000")) fail(`Sent ${say(query)}. Expected the columns [${number}, ${key}] in that order; got [${have.join(", ")}]. The backend selects the columns; the rest are never sent.`);
      sameKeys(ctx, query, answer.rows, ctx.fixture.rows, false, "Choosing columns does not change which rows come back.");
      return `[${have.join(", ")}]`;
    },
  },
  {
    id: "columns.missing",
    title: "A column that is not there is refused",
    async run(ctx) {
      const query: QueryInit = { columns: [ctx.fixture.columns.key, "conformance_no_such_column"] };
      const error = await refused(
        () => execute(ctx, query).catch((e: unknown) => Promise.reject(e instanceof Error && e.name === "AdapterRejection" ? (e as { thrown?: unknown }).thrown : e)),
        (answer) => `Sent ${say(query)}. Expected an error; got columns [${answer.table.schema.fields.map((f) => f.name).join(", ")}]. Reject a column the result does not have.`,
      );
      return errorShape("execute", error);
    },
  },

  // Grouping and aggregates.
  groupCheck("group.count", "Grouping gives one row per value, null included, with COUNT of rows and of non-null values", ["count", "filled"]),
  groupCheck("group.sum-avg", "SUM and AVG leave nulls out", ["sum", "avg"]),
  groupCheck("group.min-max", "MIN and MAX leave nulls out", ["min", "max"]),
  groupCheck("group.count-distinct", "COUNT_DISTINCT counts each value once", ["distinct"]),
  groupCheck("group.none", "Aggregates with no grouping give one row", ["count", "sum"], false),
  {
    id: "group.filter-first",
    title: "Filters apply before grouping; sorts and the page apply to the grouped rows",
    async run(ctx) {
      const { group, number } = ctx.fixture.columns;
      const want: Want = { column: number, operator: FilterOperator.IS_NOT_NULL };
      const query: QueryInit = {
        filters: [filterOf(ctx, want)],
        groupBy: [group],
        aggregates: [{ function: AggregateFunction.COUNT, column: "", alias: "n_count" }],
        sorts: [{ column: "n_count", direction: SortDirection.DESC, nulls: NullOrder.LAST }, sortOf({ column: group, nulls: "last" })],
        page: { limit: 2, offset: 0n },
      };
      const answer = await execute(ctx, query);
      const all = [...summarised(ctx, ctx.fixture.rows.filter((row) => keeps(row, want)))].map(([name, s]) => ({ name: name === "\u0000null" ? null : name, count: s.count }));
      const expected = all.sort((a, b) => b.count - a.count || (a.name === null ? 1 : b.name === null ? -1 : compare(a.name, b.name))).slice(0, 2);
      const got = answer.rows.map((r) => ({ name: r[group] ?? null, count: Number(r.n_count) }));
      if (show(got) !== show(expected)) fail(`Sent ${say(query)}. Expected ${show(expected.map((e) => ({ [group]: e.name, n_count: e.count })))}; got ${show(answer.rows)}. Filters apply to the rows before they are grouped; sorts, columns and the page apply to the grouped output, and a sort may name an aggregate's alias.`);
      return `${got.length} groups: the largest first, counted after the filter.`;
    },
  },
  // Paging.
  pageCheck("page.first", "The first page is the first `limit` rows and no more", 5, 0),
  pageCheck("page.offset", "A later page skips `offset` rows", 5, 5),
  {
    id: "page.walk",
    title: "Pages cover every row once",
    async run(ctx) {
      const order = [byKey(ctx)];
      const seen: string[] = [];
      const size = 5;
      for (let offset = 0; offset < ctx.fixture.rows.length + size; offset += size) {
        const answer = await execute(ctx, { sorts: order.map(sortOf), page: { limit: size, offset: BigInt(offset) } });
        seen.push(...keysOf(ctx, answer.rows));
      }
      const want = keysOf(ctx, ordered(ctx.fixture.rows, order));
      if (seen.join("\u0000") !== want.join("\u0000")) fail(`Read pages of ${size} sorted by ${ctx.fixture.columns.key} until past the end. Expected each of the ${want.length} rows once, in order: ${list(want)}; got ${list(seen)}. With a sort that gives a total order, pages neither repeat nor miss a row; the same rows on every page mean the offset did not reach the backend.`);
      return `${Math.ceil(want.length / size)} pages of ${size}, every row once.`;
    },
  },
  {
    id: "page.past-end",
    title: "A page past the end is empty, not an error",
    async run(ctx) {
      const query: QueryInit = { sorts: [sortOf(byKey(ctx))], page: { limit: 5, offset: BigInt(ctx.fixture.rows.length + 50) } };
      const answer = await execute(ctx, query);
      if (answer.rows.length !== 0) fail(`Sent ${say(query)}. Expected no rows, since the table holds ${ctx.fixture.rows.length}; got ${answer.rows.length}. Rows here mean the offset did not reach the backend.`);
      return "No rows.";
    },
  },
  {
    id: "page.with-filter",
    title: "Filter, sort, columns and page work together",
    async run(ctx) {
      const { number, key } = ctx.fixture.columns;
      const want: Want = { column: number, operator: FilterOperator.IS_NOT_NULL };
      const order: Order[] = [{ column: number, desc: true, nulls: "last" }, byKey(ctx)];
      const query: QueryInit = { filters: [filterOf(ctx, want)], sorts: order.map(sortOf), columns: [key, number], page: { limit: 3, offset: 2n } };
      const answer = await execute(ctx, query);
      const expected = ordered(ctx.fixture.rows.filter((row) => keeps(row, want)), order).slice(2, 5);
      return sameKeys(ctx, query, answer.rows, expected, true, "Filter first, then sort, then skip `offset` rows and take `limit`. If a simpler check of the page or sort group fails too, fix that one first.");
    },
  },

  // Counts.
  {
    id: "count.all",
    title: "count gives the number of rows",
    async run(ctx) {
      const n = await count(ctx, {});
      if (n !== ctx.fixture.rows.length) fail(`count of the base query gave ${n}; the table holds ${ctx.fixture.rows.length} rows.`);
      return `${n} rows.`;
    },
  },
  {
    id: "count.filtered",
    title: "count agrees with the rows execute returns for the same filters",
    async run(ctx) {
      const want: Want = { column: ctx.fixture.columns.group, operator: FilterOperator.EQ, values: [groups(ctx)[0]!] };
      const query: QueryInit = { filters: [filterOf(ctx, want)] };
      const n = await count(ctx, query);
      const answer = await execute(ctx, query);
      const expected = ctx.fixture.rows.filter((row) => keeps(row, want)).length;
      if (n !== expected) fail(`Sent ${say(query)} to count. Expected ${expected}; got ${n}. count applies the filters, as execute does.`);
      if (n !== answer.rows.length) fail(`Sent ${say(query)} to count and to execute. count gave ${n}; execute returned ${answer.rows.length} rows. count applies the same filters as execute.`);
      return `${n} rows from both.`;
    },
  },
  {
    id: "count.ignores-page",
    title: "count ignores the sort and the page",
    async run(ctx) {
      const query: QueryInit = { sorts: [sortOf(byKey(ctx))], page: { limit: 2, offset: 4n } };
      const n = await count(ctx, query);
      if (n !== ctx.fixture.rows.length) fail(`Sent ${say(query)} to count. Expected ${ctx.fixture.rows.length}, the rows before paging; got ${n}. A grid asks for the count to know how many pages there are.`);
      return `${n} rows, whatever the page.`;
    },
  },
  {
    id: "count.grouped",
    title: "count of a grouped query is the number of groups",
    async run(ctx) {
      const query: QueryInit = { groupBy: [ctx.fixture.columns.group], aggregates: [{ function: AggregateFunction.COUNT, column: "", alias: "n_count" }] };
      const n = await count(ctx, query);
      const want = summarised(ctx, ctx.fixture.rows).size;
      if (n !== want) fail(`Sent ${say(query)} to count. Expected ${want}, one for each group; got ${n}.`);
      return `${n} groups.`;
    },
  },

  // Cancel and abort.
  {
    id: "abort.before",
    title: "execute with a signal already aborted does not return rows",
    async run(ctx) {
      const controller = new AbortController();
      controller.abort();
      await refused(
        () => drain(ctx.source.execute({ sourceId: ctx.sourceId, query: { baseSql: ctx.baseSql } }, { signal: controller.signal })),
        (parts) => `Called execute with a signal that was already aborted. Expected it to throw; got ${sawRows(parts)}. Pass options.signal to the request (fetch takes it as it is) and check signal.aborted before yielding.`,
      );
      return "Threw without returning rows.";
    },
  },
  {
    id: "abort.during",
    title: "Aborting during a stream stops it",
    async run(ctx) {
      const controller = new AbortController();
      const stream = ctx.source.execute({ sourceId: ctx.sourceId, query: { baseSql: ctx.baseSql }, batchRows: 1 }, { signal: controller.signal })[Symbol.asyncIterator]();
      const after: string[] = [];
      try {
        const first = await calling("execute", () => stream.next());
        if (first.done) fail("The stream ended before its header.");
        controller.abort();
        for (;;) {
          const next = await stream.next();
          if (next.done) break;
          after.push(next.value.part.case ?? "nothing");
        }
      } catch (error) {
        if (error instanceof Error && (error.name === "ConformanceFailure" || error.name === "AdapterRejection")) throw error;
        return `Threw after ${after.length} more ${after.length === 1 ? "part" : "parts"}.`;
      } finally {
        await stream.return?.().catch(() => undefined);
      }
      if (after.includes("footer")) fail(`Aborted the signal after the first part of a stream of single-row batches. Expected the stream to throw or stop; it went on to its footer, yielding [${after.join(", ")}]. Check options.signal.aborted before each part you yield: a check before the request is not enough when one reply is handed over as several batches.`);
      return "Stopped before the footer.";
    },
  },
  {
    id: "abort.count",
    title: "count with a signal already aborted is refused",
    async run(ctx) {
      const controller = new AbortController();
      controller.abort();
      await refused(
        () => ctx.source.count({ sourceId: ctx.sourceId, query: { baseSql: ctx.baseSql } }, { signal: controller.signal }),
        (reply) => `Called count with a signal that was already aborted. Expected it to reject; it answered ${Number(reply.rowCount)}. Every method takes options.signal; pass it to the request, or check signal.aborted first.`,
      );
      return "Rejected.";
    },
  },
  {
    id: "cancel.unknown",
    title: "cancel of a query that is not running answers, and does not claim to have cancelled",
    async run(ctx) {
      const reply = await calling("cancel", () => ctx.source.cancel({ queryId: "conformance-no-such-query" }));
      if (reply?.cancelled !== false) fail(`cancel of a query id nobody started answered ${show(reply)}. It must answer { cancelled: false }: true means a running query was stopped.`);
      return "Answered cancelled: false.";
    },
  },

  // Errors.
  {
    id: "error.unknown-table",
    title: "A query that cannot run is refused by execute and by count, with an Error a person can read",
    async run(ctx) {
      const bad = { sourceId: ctx.sourceId, query: { baseSql: "SELECT * FROM conformance_no_such_table" } };
      const thrown = await refused(
        () => drain(ctx.source.execute(bad)),
        (parts) => `Sent "${bad.query.baseSql}". Expected execute to throw; got ${sawRows(parts)}. A failure is an error thrown from the stream, never an empty result.`,
      );
      const seen = errorShape("execute", thrown);
      const counted = await refused(
        () => ctx.source.count(bad),
        (reply) => `Sent "${bad.query.baseSql}" to count. Expected it to reject; it answered ${Number(reply.rowCount)}.`,
      );
      errorShape("count", counted);
      return seen;
    },
  },
  {
    id: "error.syntax",
    title: "SQL that does not parse is refused",
    async run(ctx) {
      const bad = { sourceId: ctx.sourceId, query: { baseSql: "SELEC * FORM conformance_items WHERE" } };
      const thrown = await refused(
        () => drain(ctx.source.execute(bad)),
        (parts) => `Sent "${bad.query.baseSql}". Expected execute to throw; got ${sawRows(parts)}.`,
      );
      return errorShape("execute", thrown);
    },
  },

  // Read-only.
  {
    id: "readonly.write",
    title: "A statement that writes is refused",
    async run(ctx) {
      // Changes nothing even on a backend that wrongly runs it.
      const bad = { sourceId: ctx.sourceId, query: { baseSql: `DELETE FROM ${ctx.fixture.table} WHERE 1 = 0` } };
      const thrown = await refused(
        () => drain(ctx.source.execute(bad)),
        (parts) => `Sent "${bad.query.baseSql}" (which deletes nothing) as the base query. Expected execute to throw; got ${sawRows(parts)}. A DataSource runs one SELECT or WITH statement, read-only: refuse anything else before it reaches the database (code NOT_READ_ONLY).`,
      );
      return errorShape("execute", thrown);
    },
  },
  {
    id: "readonly.several",
    title: "Two statements in one query are refused",
    async run(ctx) {
      const bad = { sourceId: ctx.sourceId, query: { baseSql: `${ctx.baseSql}; ${ctx.baseSql}` } };
      const thrown = await refused(
        () => drain(ctx.source.execute(bad)),
        (parts) => `Sent two statements with a semicolon between them as the base query. Expected execute to throw; got ${sawRows(parts)}. A DataSource runs a single statement (code MULTIPLE_STATEMENTS).`,
      );
      return errorShape("execute", thrown);
    },
  },

  // The catalog.
  {
    id: "catalog.sources",
    title: "listSources lists the source",
    async run(ctx) {
      const reply = await calling("listSources", () => ctx.source.listSources({}));
      const ids = (reply.sources ?? []).map((s) => s.id);
      if (!ids.includes(ctx.sourceId)) fail(`listSources gave [${ids.join(", ")}], without "${ctx.sourceId}". Every source a query can name is listed, by the id execute takes.`);
      return `[${ids.join(", ")}]`;
    },
  },
  {
    id: "catalog.tables",
    title: "listTables lists the table, by page and by search",
    async run(ctx) {
      const names: string[] = [];
      let token = "";
      for (let page = 0; page < 200; page++) {
        const reply = await calling("listTables", () => ctx.source.listTables({ sourceId: ctx.sourceId, ...ctx.place, pageToken: token }));
        names.push(...reply.tables.map((t) => t.ref?.table ?? ""));
        token = reply.nextPageToken;
        if (!token) break;
      }
      const has = (all: string[]) => all.some((n) => n.toLowerCase() === ctx.fixture.table.toLowerCase());
      if (!has(names)) fail(`listTables for source "${ctx.sourceId}" gave ${names.length} tables, [${names.slice(0, 12).join(", ")}${names.length > 12 ? ", ..." : ""}], without "${ctx.fixture.table}". Each table is a TableSummary whose ref.table is its name.`);
      const found = await calling("listTables", () => ctx.source.listTables({ sourceId: ctx.sourceId, ...ctx.place, search: ctx.fixture.table.slice(1, -1).toUpperCase() }));
      if (!has(found.tables.map((t) => t.ref?.table ?? ""))) fail(`listTables with search "${ctx.fixture.table.slice(1, -1).toUpperCase()}" did not return "${ctx.fixture.table}". search is a substring of the table name, whatever its case.`);
      const none = await calling("listTables", () => ctx.source.listTables({ sourceId: ctx.sourceId, ...ctx.place, search: "conformance-no-table-has-this-name" }));
      if (none.tables.length > 0) fail(`listTables with a search that matches no table returned ${none.tables.length}. The backend applies search; it is not a hint.`);
      return `${names.length} ${names.length === 1 ? "table" : "tables"}; search finds it.`;
    },
  },
  {
    id: "catalog.describe",
    title: "describeTable gives the columns execute returns, in the same order",
    async run(ctx) {
      const listed = await calling("listTables", () => ctx.source.listTables({ sourceId: ctx.sourceId, ...ctx.place, search: ctx.fixture.table }));
      const ref = listed.tables.find((t) => t.ref?.table.toLowerCase() === ctx.fixture.table.toLowerCase())?.ref ?? { ...ctx.place, table: ctx.fixture.table };
      const reply = await calling("describeTable", () => ctx.source.describeTable({ sourceId: ctx.sourceId, ref }));
      if (!reply.table) return fail(`describeTable of "${ctx.fixture.table}" answered with no table. It answers { table: { summary, columns, ... } }, or rejects when there is no such table.`);
      const described = reply.table.columns.map((c) => c.name);
      if (described.length === 0) fail(`describeTable of "${ctx.fixture.table}" gave no columns.`);
      if (ctx.ownSql) return `${described.length} columns. Not compared with execute: the base query is the caller's own.`;
      const answer = await execute(ctx, { page: { limit: 1, offset: 0n } });
      const returned = answer.table.schema.fields.map((f) => f.name);
      if (described.join("\u0000") !== returned.join("\u0000")) fail(`describeTable names the columns [${described.join(", ")}]; execute returns [${returned.join(", ")}]. They must be the same names in the same order: a person picks a column in the schema browser and it is sent back in a filter or a sort.`);
      const rowCount = reply.table.rowCount;
      if (rowCount !== undefined && Number(rowCount) !== ctx.fixture.rows.length) fail(`describeTable says the table has ${Number(rowCount)} rows; it holds ${ctx.fixture.rows.length}. Leave rowCount out when it is not known.`);
      return `${described.length} columns, as execute returns them.`;
    },
  },
  {
    id: "catalog.missing-table",
    title: "describeTable of a table that is not there is refused",
    async run(ctx) {
      const thrown = await refused(
        () => ctx.source.describeTable({ sourceId: ctx.sourceId, ref: { ...ctx.place, table: "conformance_no_such_table" } }),
        (reply) => `describeTable of "conformance_no_such_table" answered ${show({ columns: reply.table?.columns.length ?? 0 })}. Expected it to reject with an Error that says there is no such table.`,
      );
      return errorShape("describeTable", thrown);
    },
  },
  {
    id: "catalog.browse",
    title: "listCatalogs, listSchemas and listSnapshots answer",
    async run(ctx) {
      const catalogs = await calling("listCatalogs", () => ctx.source.listCatalogs({ sourceId: ctx.sourceId }));
      const schemas = await calling("listSchemas", () => ctx.source.listSchemas({ sourceId: ctx.sourceId, catalog: ctx.place.catalog ?? catalogs.catalogs[0]?.name ?? "" }));
      const snapshots = await calling("listSnapshots", () => ctx.source.listSnapshots({ sourceId: ctx.sourceId, ref: { ...ctx.place, table: ctx.fixture.table } }));
      if (!Array.isArray(catalogs.catalogs) || !Array.isArray(schemas.schemas) || !Array.isArray(snapshots.snapshots)) fail("listCatalogs, listSchemas and listSnapshots each answer with a list, which may be empty (create(ListSnapshotsResponseSchema, {}) for a backend with no time travel).");
      return `${catalogs.catalogs.length} catalogs, ${schemas.schemas.length} schemas, ${snapshots.snapshots.length} snapshots.`;
    },
  },
  {
    id: "catalog.explain",
    title: "explain gives a plan, or says in words that it cannot",
    async run(ctx) {
      let reply: Awaited<ReturnType<DataSource["explain"]>>;
      try {
        reply = await ctx.source.explain({ sourceId: ctx.sourceId, query: { baseSql: ctx.baseSql } });
      } catch (error) {
        errorShape("explain", error);
        return skip(`The adapter does not explain queries, and says so: "${messageOf(error)}"`);
      }
      if (!reply || (reply.planText === "" && reply.planJson === "")) fail("explain answered with no planText and no planJson. Give the plan, or reject with an Error that says the backend does not explain queries.");
      return "A plan came back.";
    },
  },
  {
    id: "catalog.test-source",
    title: "testSource, when there, checks a source by id",
    async run(ctx) {
      if (!ctx.source.testSource) return skip("The adapter has no testSource, which is allowed.");
      const reply = await calling("testSource", () => ctx.source.testSource!({ target: { case: "id", value: ctx.sourceId } }));
      if (reply.ok !== true) fail(`testSource of "${ctx.sourceId}" answered ok: ${show(reply.ok)} with the message ${show(reply.message)}. The source answers queries, so its test must pass.`);
      return `ok: ${reply.message || "true"}`;
    },
  },
];

/** Every check `checkDataSource` runs, in order, for a list or a test per check. */
export const dataSourceChecks: readonly CheckInfo[] = checks.map(({ id, title }) => ({ id, title }));

/**
 * Runs the library's expectations of a `DataSource` against any adapter and
 * names what is wrong. The backend holds the fixture table (the standard one
 * unless `fixture` is given); the checks send requests and compare what
 * comes back with what the fixture's rows say should.
 *
 *   const report = await checkDataSource(mine, { sourceId: "shop" });
 *   console.log(formatReport(report));
 *
 * It only reads. The two statements it sends that are not queries change
 * nothing even on a backend that wrongly runs them.
 */
export function checkDataSource(source: DataSource, options: DataSourceConformanceOptions): Promise<ConformanceReport> {
  const fixture = options.fixture ?? conformanceFixture();
  const context: Context = { source, sourceId: options.sourceId, fixture, baseSql: options.baseSql ?? `SELECT * FROM ${fixture.table}`, ownSql: options.baseSql !== undefined, place: { ...(options.catalog ? { catalog: options.catalog } : {}), ...(options.schema ? { schema: options.schema } : {}) } };
  return runChecks("DataSource", checks, context, { ...options, subject: options.subject ?? (options.dialect ? `${options.sourceId} (${options.dialect})` : options.sourceId) });
}

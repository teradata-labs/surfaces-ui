import { DateMillisecond, Table } from "apache-arrow";
import type { DataSource } from "./datasource.js";
import { memoryDataSource } from "./memory.js";
import { vectorOf } from "./vectors.js";

type Row = Record<string, unknown>;

// A date ("2026-03-01") or a date and time ("2026-03-01T09:30:00Z"), as JSON writes them.
const DAY_ONLY = /^\d{4}-\d{2}-\d{2}$/;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)?$/;

export interface PageDataSourceOptions {
  /** ID the components name in `sourceId`. Defaults to "page". */
  sourceId?: string;
  /** Where the tables sit in the data model, "/" between parts. Defaults to "tables". */
  path?: string;
}

const isRow = (value: unknown): value is Row => typeof value === "object" && value !== null && !Array.isArray(value);

/**
 * Rows as JSON writes them, made ready to query: every row gets every column
 * (a key missing from a row is null), and a column whose values are all ISO
 * dates becomes dates, so charts can group it by day, month or year.
 */
export function plainRows(rows: readonly Row[]): Row[] {
  const columns: string[] = [];
  const seen = new Set<string>();
  for (const row of rows) {
    for (const key of Object.keys(row)) {
      if (!seen.has(key)) {
        seen.add(key);
        columns.push(key);
      }
    }
  }
  const dates = new Set(
    columns.filter((c) => {
      const values = rows.map((r) => r[c]).filter((v) => v != null);
      return values.length > 0 && values.every((v) => typeof v === "string" && ISO_DATE.test(v) && !Number.isNaN(Date.parse(v)));
    }),
  );
  return rows.map((row) =>
    Object.fromEntries(
      columns.map((c) => {
        const value = row[c] ?? null;
        return [c, value !== null && dates.has(c) ? new Date(Date.parse(value as string)) : value];
      }),
    ),
  );
}

/**
 * The tables a page carries in its own data, by name: `{tables: {bills: [{…}, …]}}`.
 * Throws, naming the table, when one is not a list of rows.
 */
export function pageTables(data: unknown, path = "tables"): Record<string, Row[]> {
  let at: unknown = data;
  for (const part of path.split("/").filter(Boolean)) at = isRow(at) ? at[part] : undefined;
  if (at === undefined) return {};
  if (!isRow(at)) throw new Error(`The page's "${path}" should hold tables by name, each a list of rows.`);
  const tables: Record<string, Row[]> = {};
  for (const [name, rows] of Object.entries(at)) {
    if (!Array.isArray(rows) || !rows.every(isRow)) throw new Error(`The table "${name}" should be a list of rows, each an object of column values.`);
    tables[name] = plainRows(rows);
  }
  return tables;
}

/**
 * A data source over the rows a page carries itself, so a page works with no
 * server: components name it in `sourceId` ("page") and read a table with
 * `SELECT * FROM <name>`. Sorting, filtering, grouping and paging run in the
 * page, which suits the few thousand rows a page holds.
 */
export function pageDataSource(data: unknown, options: PageDataSourceOptions = {}): DataSource {
  const tables = pageTables(data, options.path);
  const raw = rawTables(data, options.path);
  return memoryDataSource({ sourceId: options.sourceId ?? "page", tables: Object.fromEntries(Object.entries(tables).map(([name, rows]) => [name, withDays(rows, raw[name] ?? [])])) });
}

function rawTables(data: unknown, path = "tables"): Record<string, Row[]> {
  let at: unknown = data;
  for (const part of path.split("/").filter(Boolean)) at = isRow(at) ? at[part] : undefined;
  return isRow(at) ? (at as Record<string, Row[]>) : {};
}

/**
 * A column whose values were all written as days ("2026-03-01", with no time) is a date column, so it reads as a
 * day everywhere (a grid writes "2026-03-01", not "2026-03-01 00:00:00"). The rest are built as `memoryDataSource`
 * builds rows. Returns the rows as they were when no column is days.
 */
function withDays(rows: Row[], written: readonly Row[]): Row[] | Table {
  const columns = Object.keys(rows[0] ?? {});
  const days = new Set(
    columns.filter((c) => {
      const values = written.map((r) => r[c]).filter((v) => v != null);
      return values.length > 0 && values.every((v) => typeof v === "string" && DAY_ONLY.test(v));
    }),
  );
  if (days.size === 0) return rows;
  return new Table(Object.fromEntries(columns.map((c) => [c, vectorOf(rows.map((r) => r[c] ?? null), days.has(c) ? new DateMillisecond() : undefined)])));
}

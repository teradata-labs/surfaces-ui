// The standard fixture: one small table a backend loads, so the checks know every row they should get back.

/** A cell of a fixture row: text, a number, a date as `YYYY-MM-DD` text, or null. */
export type FixtureValue = string | number | null;
export type FixtureRow = Record<string, FixtureValue>;

/** Which column of the fixture plays which part in the checks. */
export interface FixtureColumns {
  /** Unique and never null: tells rows apart, and gives every sort a total order. A whole number or text. */
  key: string;
  /** Text, never null. Filtered with contains, starts with and ends with, and with the injection probes. */
  text: string;
  /** Text with few distinct values, some null. Grouped by. Its values must sort the same in any collation. */
  group: string;
  /** A number, some null. Compared, sorted, summed and averaged. */
  number: string;
  /** A date. Optional: without it the date filter is skipped. */
  date?: string;
}

export interface ConformanceFixture {
  /** The table as the catalog names it. */
  table: string;
  /** Every row of the table. */
  rows: FixtureRow[];
  columns: FixtureColumns;
}

export const CONFORMANCE_TABLE = "conformance_items";

/**
 * The standard rows. Four of the names are probes: a quote, a condition
 * that is always true if pasted into SQL, the wildcards of LIKE, and a
 * second statement. A backend that binds values returns each as the text it is.
 */
export const conformanceRows: readonly FixtureRow[] = [
  { id: 1, name: "apple", category: "fruit", quantity: 10, price: 1.5, added: "2024-01-05" },
  { id: 2, name: "Banana", category: "fruit", quantity: 25, price: 0.25, added: "2024-01-20" },
  { id: 3, name: "cherry", category: "fruit", quantity: null, price: 12, added: "2024-02-11" },
  { id: 4, name: "hammer", category: "tool", quantity: 3, price: 19.5, added: "2024-02-28" },
  { id: 5, name: "wrench", category: "tool", quantity: 7, price: 14.5, added: "2024-03-03" },
  { id: 6, name: "saw", category: "tool", quantity: 3, price: 22, added: "2024-03-15" },
  { id: 7, name: "kite", category: "toy", quantity: 12, price: 8.75, added: "2024-04-01" },
  { id: 8, name: "yo-yo", category: "toy", quantity: 40, price: 3, added: "2024-04-22" },
  { id: 9, name: "O'Brien", category: null, quantity: 5, price: 2, added: "2024-05-09" },
  { id: 10, name: "x' OR '1'='1", category: "toy", quantity: 1, price: 1, added: "2024-05-30" },
  { id: 11, name: "100%_done", category: "tool", quantity: null, price: 5.5, added: "2024-06-14" },
  { id: 12, name: "Robert'); DROP TABLE conformance_items;--", category: "fruit", quantity: 8, price: 4, added: "2024-06-30" },
];

/** The standard fixture: `conformance_items`, twelve rows, six columns. */
export function conformanceFixture(table: string = CONFORMANCE_TABLE): ConformanceFixture {
  return { table, rows: conformanceRows.map((row) => ({ ...row })), columns: { key: "id", text: "name", group: "category", number: "quantity", date: "added" } };
}

const COLUMNS = ["id", "name", "category", "quantity", "price", "added"] as const;

/** The standard rows as CSV with a header line. A null is an empty field; text with a quote or comma is quoted. */
export function conformanceFixtureCsv(): string {
  const cell = (value: FixtureValue) => {
    if (value === null) return "";
    const text = String(value);
    return /[",\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
  };
  return `${[COLUMNS.join(","), ...conformanceRows.map((row) => COLUMNS.map((c) => cell(row[c] ?? null)).join(","))].join("\n")}\n`;
}

export type FixtureDialect = "duckdb" | "postgres" | "teradata";

const CREATE: Record<FixtureDialect, (table: string) => string> = {
  duckdb: (t) => `CREATE TABLE ${t} (id INTEGER NOT NULL, name VARCHAR NOT NULL, category VARCHAR, quantity INTEGER, price DOUBLE, added DATE)`,
  postgres: (t) => `CREATE TABLE ${t} (id INTEGER NOT NULL PRIMARY KEY, name VARCHAR(80) NOT NULL, category VARCHAR(20), quantity INTEGER, price DOUBLE PRECISION, added DATE)`,
  teradata: (t) => `CREATE MULTISET TABLE ${t} (id INTEGER NOT NULL, name VARCHAR(80) CHARACTER SET UNICODE NOT NULL, category VARCHAR(20), quantity INTEGER, price FLOAT, added DATE) PRIMARY INDEX (id)`,
};

/**
 * The statements that make and fill the standard table, one a string, to
 * run in order with the backend's own tool before the checks. They are a
 * list because a name holds a semicolon: do not join and split them.
 */
export function conformanceFixtureSql(dialect: FixtureDialect, table: string = CONFORMANCE_TABLE): string[] {
  const text = (value: FixtureValue) => (value === null ? "NULL" : `'${String(value).replaceAll("'", "''")}'`);
  const number = (value: FixtureValue) => (value === null ? "NULL" : String(value));
  return [
    CREATE[dialect](table),
    ...conformanceRows.map((row) => `INSERT INTO ${table} (id, name, category, quantity, price, added) VALUES (${number(row.id!)}, ${text(row.name!)}, ${text(row.category ?? null)}, ${number(row.quantity ?? null)}, ${number(row.price!)}, DATE ${text(row.added!)})`),
  ];
}

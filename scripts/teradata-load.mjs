// Loads what the live Teradata suites read into one Teradata database, through the `teradatasql` driver installed
// outside this repo (this repo never installs one): the conformance fixture and the retail sample.
//
//   SURFACES_TEST_TERADATA_HOST=host.example.com SURFACES_TEST_TERADATA_USER=demo TERADATA_PASSWORD=... \
//   SURFACES_TEST_TERADATA_DATABASE=surfaces_demo \
//   node scripts/teradata-load.mjs [--fixture] [--retail] [--replace]
//
// With neither --fixture nor --retail it loads both. A table already there is left alone unless --replace is given,
// so a second run changes nothing. The user needs CREATE TABLE and INSERT in the database; the suites themselves
// read through a read-only engine. Build first: pnpm exec turbo run build --filter=@surfaces-ui/seeds --filter=@surfaces-ui/data
import fs from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const args = new Set(process.argv.slice(2));
const replace = args.has("--replace");
const both = !args.has("--fixture") && !args.has("--retail");

const host = process.env.SURFACES_TEST_TERADATA_HOST;
const database = process.env.SURFACES_TEST_TERADATA_DATABASE;
if (!host || !database) {
  console.error("Set SURFACES_TEST_TERADATA_HOST, SURFACES_TEST_TERADATA_USER, TERADATA_PASSWORD and SURFACES_TEST_TERADATA_DATABASE.");
  process.exit(2);
}
if (!/^[A-Za-z_][A-Za-z0-9_]{0,127}$/.test(database)) {
  console.error("SURFACES_TEST_TERADATA_DATABASE must be a plain name.");
  process.exit(2);
}

const driverDir = process.env.SURFACES_TERADATA_DRIVER ?? path.join(os.homedir(), ".cache", "surfaces", "teradata-driver");
const td = createRequire(path.join(driverDir, "package.json"))("teradatasql");
const duckdb = createRequire(path.join(root, "packages/engine-duckdb/package.json"))("@duckdb/node-bindings");

const q = (name) => `"${name.replaceAll('"', '""')}"`;
const table = (name) => `${q(database)}.${q(name)}`;

const connection = await td.connectAsync({ host, user: process.env.SURFACES_TEST_TERADATA_USER ?? "", password: process.env.TERADATA_PASSWORD ?? "", encryptdata: "true" });
const cursor = connection.cursor();
const run = (sql, params) => cursor.executeAsync(sql, params);

/** True when the table exists; with --replace, drops it first and answers false. */
async function exists(name) {
  await run(`SELECT COUNT(*) FROM DBC.TablesV WHERE DatabaseName = ? AND TableName = ?`, [database, name]);
  const found = Number(cursor.fetchall()[0][0]) > 0;
  if (found && replace) {
    await run(`DROP TABLE ${table(name)}`);
    return false;
  }
  return found;
}

async function loadFixture() {
  const { conformanceFixtureSql, CONFORMANCE_TABLE } = await import(path.join(root, "packages/data/dist/conformance/index.js"));
  if (await exists(CONFORMANCE_TABLE)) return console.log(`${CONFORMANCE_TABLE}: already there (--replace to load it again)`);
  const statements = conformanceFixtureSql("teradata", `${q(database)}.${CONFORMANCE_TABLE}`);
  for (const statement of statements) await run(statement);
  console.log(`${CONFORMANCE_TABLE}: ${statements.length - 1} rows`);
}

/** DuckDB's type for a column, as Teradata's; text gets a length from the longest value. */
function teradataType(type, longest) {
  const t = type.toUpperCase();
  if (t === "INTEGER" || t === "INT") return "INTEGER";
  if (t === "BIGINT" || t === "HUGEINT" || t === "UINTEGER") return "BIGINT";
  if (t === "SMALLINT" || t === "USMALLINT") return "SMALLINT";
  if (t === "TINYINT" || t === "UTINYINT" || t === "BOOLEAN") return "BYTEINT";
  if (t === "DOUBLE" || t === "FLOAT" || t === "REAL") return "FLOAT";
  if (/^DECIMAL\(\d+,\s*\d+\)$/.test(t)) return t.replace(/\s/g, "");
  if (t === "DATE") return "DATE";
  if (t === "TIMESTAMP" || t === "TIMESTAMP_US" || t === "TIMESTAMP_MS") return "TIMESTAMP(6)";
  if (t === "TIMESTAMP WITH TIME ZONE") return "TIMESTAMP(6) WITH TIME ZONE";
  if (t === "VARCHAR") return `VARCHAR(${Math.min(32000, Math.max(16, Math.ceil(longest / 16) * 16))}) CHARACTER SET UNICODE`;
  throw new Error(`No Teradata type for DuckDB's ${type}.`);
}

/** The value as the driver takes it: dates and times as text that a CAST in the statement reads. */
const marker = (tdType) => (tdType === "DATE" ? "CAST(? AS DATE)" : tdType.startsWith("TIMESTAMP") ? `CAST(? AS ${tdType})` : "?");

async function loadRetail() {
  const { seedById } = await import(path.join(root, "packages/seeds/dist/index.js"));
  const seed = seedById("retail");
  const dir = path.join(root, "packages/seeds/data/retail");
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "surfaces-td-"));
  const db = await duckdb.open(":memory:");
  const duck = await duckdb.connect(db);
  const viaJson = async (sql) => {
    const file = path.join(scratch, `${Math.random().toString(36).slice(2)}.json`);
    await duckdb.query(duck, `COPY (${sql}) TO '${file}' (FORMAT json)`);
    const rows = fs.readFileSync(file, "utf8").split("\n").filter(Boolean).map((line) => JSON.parse(line));
    fs.rmSync(file);
    return rows;
  };
  try {
    await duckdb.query(duck, "SET TimeZone = 'UTC'");
    for (const spec of seed.tables) {
      const file = path.join(dir, `${spec.name}.parquet`).replaceAll("'", "''");
      if (await exists(spec.name)) {
        console.log(`${spec.name}: already there (--replace to load it again)`);
        continue;
      }
      const columns = await viaJson(`DESCRIBE SELECT * FROM '${file}'`);
      const lengths = (await viaJson(`SELECT ${columns.map((c) => (c.column_type === "VARCHAR" ? `max(length(${q(c.column_name)}))` : "0")).map((e, i) => `${e} AS c${i}`).join(", ")} FROM '${file}'`))[0];
      const types = columns.map((c, i) => teradataType(c.column_type, Number(lengths[`c${i}`] ?? 0)));
      const key = spec.primaryKey.length ? spec.primaryKey : [columns[0].column_name];
      await run(`CREATE MULTISET TABLE ${table(spec.name)} (${columns.map((c, i) => `${q(c.column_name)} ${types[i]}`).join(", ")}) PRIMARY INDEX (${key.map(q).join(", ")})`);
      await run(`COMMENT ON TABLE ${table(spec.name)} AS '${spec.description.replaceAll("'", "''").slice(0, 255)}'`);
      for (const column of spec.columns) {
        if (!columns.some((c) => c.column_name === column.name)) continue;
        await run(`COMMENT ON COLUMN ${table(spec.name)}.${q(column.name)} AS '${column.description.replaceAll("'", "''").slice(0, 255)}'`);
      }
      // Text, so a value's form does not depend on the JSON writer: dates as YYYY-MM-DD, times with their fraction.
      const select = columns.map((c, i) => (types[i] === "DATE" ? `strftime(${q(c.column_name)}, '%Y-%m-%d')` : types[i].startsWith("TIMESTAMP") ? `strftime(${q(c.column_name)}, '%Y-%m-%d %H:%M:%S.%f')` : q(c.column_name)));
      const rows = (await viaJson(`SELECT ${select.map((e, i) => `${e} AS c${i}`).join(", ")} FROM '${file}' ORDER BY ${key.map(q).join(", ")}`)).map((row) => columns.map((_, i) => {
        const value = row[`c${i}`];
        return typeof value === "boolean" ? Number(value) : value ?? null;
      }));
      const insert = `INSERT INTO ${table(spec.name)} VALUES (${types.map(marker).join(", ")})`;
      for (let at = 0; at < rows.length; at += 5000) await run(insert, rows.slice(at, at + 5000));
      await run(`COLLECT STATISTICS COLUMN (${key.map(q).join(", ")}) ON ${table(spec.name)}`);
      console.log(`${spec.name}: ${rows.length} rows`);
    }
  } finally {
    duckdb.disconnect_sync(duck);
    duckdb.close_sync(db);
    fs.rmSync(scratch, { recursive: true, force: true });
  }
}

try {
  if (both || args.has("--fixture")) await loadFixture();
  if (both || args.has("--retail")) await loadRetail();
} finally {
  cursor.close();
  await connection.closeAsync();
}

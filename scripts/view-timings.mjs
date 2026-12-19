// Times what a grid, a chart and the catalog ask of a source, on a running dev server, over Connect as a browser asks.
// Each step runs once cold and then --runs more times; the report gives the cold time, the median and the slowest.
// The steps read the retail sample's tables, unqualified, so a source must hold them in its default database
// (the DuckDB "retail" source does; scripts/teradata-load.mjs loads them into Teradata).
//
//   pnpm serve   (with SURFACES_TERADATA_HOST and SURFACES_TERADATA_DATABASE set for the Teradata source)
//   node scripts/view-timings.mjs --sources retail,teradata [--runs 5] [--server http://127.0.0.1:5220] [--out file.json]
//
// The dev server keeps DuckDB results for views of one query, so DuckDB's repeat times can be a stored result;
// Teradata keeps none. Compare cold times across engines, and repeats within one.
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(path.join(root, "apps/recipes/package.json"));
const load = (name) => import(pathToFileURL(require.resolve(name)).href);
const { connectDataSource } = await load("@surfaces-ui/client-connect");
const { collect, toRows } = await load("@surfaces-ui/data");
const { createConnectTransport } = await load("@connectrpc/connect-node");
const { AggregateFunction, FilterOperator, SortDirection } = await load("@surfaces-ui/proto");

const argv = process.argv.slice(2);
const arg = (name, fallback) => {
  const at = argv.indexOf(`--${name}`);
  return at >= 0 ? argv[at + 1] : fallback;
};
const sources = arg("sources", "retail").split(",").map((s) => s.trim()).filter(Boolean);
const runs = Math.max(1, Number(arg("runs", "5")));
const server = arg("server", "http://127.0.0.1:5220");
const out = arg("out");

const data = connectDataSource({ transport: createConnectTransport({ baseUrl: server, httpVersion: "1.1" }) });
const s = (value) => ({ kind: { case: "stringValue", value } });
const JOIN = "SELECT o.ordered_at, o.channel, o.status, i.line_amount FROM orders o JOIN order_items i ON i.order_id = o.order_id";

/** Each step returns a row count, so a step that quietly returned nothing shows. */
const steps = (sourceId) => [
  ["Test the connection", async () => ((await data.testSource({ target: { case: "id", value: sourceId } })).ok ? 1 : 0)],
  ["List tables", async () => {
    const schemas = (await data.listSchemas({ sourceId })).schemas;
    const schema = schemas.find((d) => /retail|demo|surfaces/i.test(d.name))?.name ?? schemas[0]?.name ?? "";
    return (await data.listTables({ sourceId, schema, pageSize: 100 })).tables.length;
  }],
  ["First page of orders (100 rows)", async () => rows(sourceId, { baseSql: "SELECT * FROM orders", page: { limit: 100 } })],
  ["Sorted by ordered_at, newest first", async () => rows(sourceId, { baseSql: "SELECT * FROM orders", sorts: [{ column: "ordered_at", direction: SortDirection.DESC }], page: { limit: 100 } })],
  ["Filtered to channel = app, sorted", async () => rows(sourceId, { baseSql: "SELECT * FROM orders", filters: [{ column: "channel", operator: FilterOperator.EQ, values: [s("app")] }], sorts: [{ column: "ordered_at", direction: SortDirection.DESC }], page: { limit: 100 } })],
  ["Count of the filtered orders", async () => Number((await data.count({ sourceId, query: { baseSql: "SELECT * FROM orders", filters: [{ column: "channel", operator: FilterOperator.EQ, values: [s("app")] }] } })).rowCount)],
  ["Page 100 of orders (offset 9,900)", async () => rows(sourceId, { baseSql: "SELECT * FROM orders", sorts: [{ column: "order_id" }], page: { offset: 9900, limit: 100 } })],
  ["Orders joined to lines, first page", async () => rows(sourceId, { baseSql: JOIN, page: { limit: 100 } })],
  ["Revenue by channel (chart)", async () => rows(sourceId, { baseSql: JOIN, groupBy: ["channel"], aggregates: [{ function: AggregateFunction.SUM, column: "line_amount", alias: "revenue" }], sorts: [{ column: "revenue", direction: SortDirection.DESC }] })],
];

async function rows(sourceId, query) {
  return toRows((await collect(data.execute({ sourceId, query }))).table).length;
}

const median = (xs) => {
  const sorted = [...xs].sort((a, b) => a - b);
  return sorted[Math.floor((sorted.length - 1) / 2)];
};

const results = [];
for (const sourceId of sources) {
  for (const [step, fn] of steps(sourceId)) {
    const times = [];
    let count;
    let error;
    for (let i = 0; i <= runs; i++) {
      const started = performance.now();
      try {
        count = await fn();
      } catch (e) {
        error = String(e?.message ?? e).split("\n")[0].slice(0, 200);
        break;
      }
      times.push(performance.now() - started);
    }
    const [cold, ...warm] = times;
    results.push({ source: sourceId, step, rows: count, coldMs: cold, medianMs: warm.length ? median(warm) : undefined, maxMs: warm.length ? Math.max(...warm) : undefined, error });
    const ms = (v) => (v === undefined ? "-" : `${Math.round(v)} ms`);
    console.log(`${sourceId.padEnd(10)} ${step.padEnd(38)} ${error ? `FAILED: ${error}` : `cold ${ms(cold)}, median ${ms(results.at(-1).medianMs)}, slowest ${ms(results.at(-1).maxMs)} (${count} rows)`}`);
  }
}

// The same question must get the same number of rows from every source, or a fast answer is a wrong one.
const mismatches = [];
for (const step of new Set(results.map((r) => r.step))) {
  if (step === "Test the connection" || step === "List tables") continue;
  const counts = results.filter((r) => r.step === step && !r.error).map((r) => `${r.source} ${r.rows}`);
  if (new Set(counts.map((c) => c.split(" ").at(-1))).size > 1) mismatches.push(`${step}: ${counts.join(", ")}`);
}
for (const m of mismatches) console.log(`ROWS DIFFER  ${m}`);

if (out) {
  fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true });
  fs.writeFileSync(out, `${JSON.stringify({ server, runs, at: new Date().toISOString(), results, mismatches }, null, 2)}\n`);
}
process.exitCode = results.some((r) => r.error) || mismatches.length > 0 ? 1 : 0;

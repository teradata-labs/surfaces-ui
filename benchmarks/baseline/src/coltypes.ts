// Prints the DuckDB column types the Surfaces side's data source gives each fixture table (no model calls).
// Usage: node src/coltypes.ts <set> [fixturesDir] [parquet|csv]   (set: main | holdout | holdout2 | holdout3)
import { mkdtempSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { openSources } from "@surfaces-ui/dev-server";
import { loadFixtures } from "./fixtures.ts";
import { tablesOfSet } from "./tables.ts";
import { writeDuckDbFiles } from "./dataserver.ts";

const set = (process.argv[2] ?? "holdout2") as "main" | "holdout" | "holdout2" | "holdout3" | "choice";
const format = (process.argv[4] ?? "parquet") as "parquet" | "csv";
const dir = path.resolve(process.argv[3] ?? "fixtures");
const specs = tablesOfSet(set);
const fixtures = loadFixtures(dir, specs.map((s) => s.name));
const work = mkdtempSync(path.join(os.tmpdir(), "coltypes-"));
const sources = await openSources({ sources: [{ id: "t", engine: "duckdb", tables: await writeDuckDbFiles(path.join(work, "data"), specs, fixtures, format) }] }, work);
const engine = sources[0]!.engine;
for (const spec of specs) {
  const result = await engine.execute(`DESCRIBE "${spec.name}"`, []);
  const types: string[] = [];
  for await (const batch of result.batches) for (const row of batch.toArray()) types.push(`${row.column_name}:${row.column_type}`);
  console.log(`${spec.name}\t${types.join(" ")}`);
}
process.exit(0);

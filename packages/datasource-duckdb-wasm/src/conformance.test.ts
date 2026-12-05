// The adapter conformance suite against DuckDB in the page, with the standard fixture made from its SQL.
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { createDuckDB, NODE_RUNTIME, VoidLogger } from "@duckdb/duckdb-wasm/blocking";
import { checkDataSource, conformanceFixtureSql, dataSourceChecks, vitestConformance } from "@surfaces-ui/data/conformance";
import { beforeAll, describe, it } from "vitest";
import { createDuckDbWasmDataSource } from "./index.js";

const require = createRequire(import.meta.url);
const dist = path.dirname(require.resolve("@duckdb/duckdb-wasm/dist/duckdb-mvp.wasm"));

vitestConformance({ beforeAll, describe, it }, "DuckDB in the page", dataSourceChecks, async () => {
  const db = await createDuckDB(
    {
      mvp: { mainModule: path.join(dist, "duckdb-mvp.wasm"), mainWorker: path.join(dist, "duckdb-node-mvp.worker.cjs") },
      eh: { mainModule: path.join(dist, "duckdb-eh.wasm"), mainWorker: path.join(dist, "duckdb-node-eh.worker.cjs") },
    },
    new VoidLogger(),
    NODE_RUNTIME,
  );
  await db.instantiate();
  db.open({});
  const wasm = await createDuckDbWasmDataSource({ bindings: db, connect: () => db.connect().useUnsafe((_, id) => id), sources: [{ id: "conformance" }] });
  await wasm.engine("conformance").runStatements(conformanceFixtureSql("duckdb"));
  const report = await checkDataSource(wasm.dataSource, { sourceId: "conformance", subject: "datasource-duckdb-wasm", dialect: "duckdb" });
  // For the table of results in the docs: one line of JSON per report.
  if (process.env.SURFACES_CONFORMANCE_OUT) fs.appendFileSync(process.env.SURFACES_CONFORMANCE_OUT, `${JSON.stringify(report)}\n`);
  return report;
});

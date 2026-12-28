// A zero-spend check of the live-query path: a hand-written page (no model) is drawn against real Teradata through the
// harness's data server, and the statements it ran are counted. Not part of a run: `node src/livecheck.ts`. The page reads Teradata
// alone, so it needs no pulled fixtures (invented ones stand in for the DuckDB sources the data server also opens).
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Ledger } from "./cost.ts";
import { loadSecrets } from "./env.ts";
import { FakeModel } from "./fake.ts";
import { syntheticFixtures } from "./fixtures.ts";
import { Bench } from "./runner.ts";
import { Store } from "./store.ts";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const work = path.join(root, ".work");
const label = "livecheck";
const messages = [
  { version: "1.0", createSurface: { surfaceId: "main", catalogId: "urn:surfaces:catalog:analytics:v1" } },
  {
    version: "1.0",
    updateComponents: {
      surfaceId: "main",
      components: [
        { id: "root", component: "Column", children: ["m", "c", "bad"] },
        { id: "m", component: "Metric", sourceId: "teradata", sql: "SELECT * FROM loyalty.D_Purchase_Enriched", aggregate: "sum", column: "total_amount", label: "Revenue", format: "currency" },
        { id: "c", component: "Chart", sourceId: "teradata", sql: "SELECT * FROM loyalty.D_Purchase_Enriched", type: "bar", x: "tier_code", y: [{ column: "total_amount", aggregate: "sum", label: "Revenue" }] },
        { id: "bad", component: "DataGrid", sourceId: "teradata", sql: "SELECT no_such_column FROM loyalty.D_Purchase_Enriched", height: 200 },
      ],
    },
  },
];
mkdirSync(path.join(work, label, "raw"), { recursive: true });
const id = "live-claude-sonnet-5-5-e5-build-r1";
writeFileSync(path.join(work, label, "raw", `${id}.txt`), `\`\`\`json\n${JSON.stringify(messages)}\n\`\`\``);
const store = new Store(path.join(work, label, "calls.json"));
store.put({ id, side: "live", model: "claude-sonnet-5-5", eval: "e5", turn: "build", run: 1, maxTokens: 1, status: "ok", rawFile: `raw/${id}.txt`, at: "" });
const bench = new Bench(
  { label, models: ["claude-sonnet-5-5"], sides: ["live"], evals: ["e5"], runs: [1], maxTokens: 1, concurrency: 1, workRoot: work, fixtures: syntheticFixtures(), secrets: loadSecrets(), fake: false, viewerPort: 5241, dataPort: 5242, judgeModel: "none" },
  new FakeModel(new Ledger(undefined, 1)),
  new Ledger(undefined, 1),
  store,
);
await bench.render();
const record = store.get(id)!;
// "failed" counts statements, not mistakes: the one bad grid is run by the grid and checked again by the engine (an EXPLAIN), and the page is
// drawn more than once while it is probed, so it is the distinct errors that are the one deliberate slip.
console.log(JSON.stringify({ live: record.live, distinctErrors: record.live?.errors.length, alerts: record.render?.alerts, notices: record.render?.notices }, null, 1));

import { writeFileSync } from "node:fs";
import path from "node:path";
import { type Secrets } from "./env.ts";
import { rowsFrom, saveFixture, syntheticFixtures } from "./fixtures.ts";
import { TABLES, tablesOfSet } from "./tables.ts";
import { connect, query } from "./teradata.ts";

/** What the live-query track tells the model: the real tables' names, columns, types and counts, never rows. */
export interface LiveTable {
  qualified: string;
  columns: { name: string; type: string }[];
  rows: number;
}
export const LIVE_TABLES: Record<"loyalty" | "telco", { database: string; tables: string[] }> = {
  loyalty: { database: "loyalty", tables: ["D_Member_Enriched", "D_Purchase_Enriched", "D_Purchase_Item_Current", "D_Menu_Item_Enriched", "D_Tier_Current", "D_Reward_Current"] },
  telco: { database: "showcase_demos", tables: ["telco_network_kpi", "telco_network_events", "telco_cell_topology"] },
};
const HIDDEN = /^(email_address|phone_number)$/i;

/** Pulls each eval table from Teradata once and saves it under `dir`; also writes the live schema. */
export async function pull(secrets: Secrets, dir: string, log: (line: string) => void = console.log, set: "main" | "holdout" | "holdout2" | "holdout3" = "main", only?: string[]) {
  const connection = await connect(secrets);
  try {
    for (const spec of tablesOfSet(set).filter((t) => !only || only.includes(t.name))) {
      const result = await query(connection, spec.sql);
      const rows = rowsFrom(spec, result.names, result.rows);
      saveFixture(dir, { name: spec.name, rows });
      log(`  ${spec.name}: ${rows.length} rows`);
    }
    // The live-query schema belongs to the main set (its evals 5 and 6); the holdout sets have no live track.
    if (set !== "main" || only) return;
    const live: Record<string, LiveTable[]> = {};
    for (const [group, { database, tables }] of Object.entries(LIVE_TABLES)) {
      live[group] = [];
      for (const table of tables) {
        const shape = await query(connection, `SELECT TOP 1 * FROM ${database}.${table}`);
        const counted = await query(connection, `SELECT COUNT(*) FROM ${database}.${table}`);
        live[group]!.push({ qualified: `${database}.${table}`, columns: shape.names.map((name, i) => ({ name, type: shape.types[i] ?? "" })).filter((col) => !HIDDEN.test(col.name)), rows: Number(counted.rows[0]?.[0] ?? 0) });
      }
      log(`  live schema ${group}: ${live[group]!.length} tables`);
    }
    writeFileSync(path.join(dir, "live-schema.json"), `${JSON.stringify(live, null, 1)}\n`);
  } finally {
    await connection.closeAsync();
  }
}

/** Writes invented rows with the same columns, so everything can be tried with no database. */
export function pullSynthetic(dir: string, log: (line: string) => void = console.log) {
  const fixtures = syntheticFixtures();
  for (const fixture of Object.values(fixtures)) {
    saveFixture(dir, fixture);
    log(`  ${fixture.name}: ${fixture.rows.length} invented rows`);
  }
  const live: Record<string, LiveTable[]> = {};
  for (const [group, { database, tables }] of Object.entries(LIVE_TABLES)) {
    live[group] = tables.map((table) => ({ qualified: `${database}.${table}`, columns: [{ name: "example_column", type: "VARCHAR(10)" }], rows: 100 }));
  }
  writeFileSync(path.join(dir, "live-schema.json"), `${JSON.stringify(live, null, 1)}\n`);
}

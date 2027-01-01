import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { type Secrets, redact } from "./env.ts";
import { rowsFrom, saveFixture, syntheticFixtures } from "./fixtures.ts";
import { isHiddenColumn } from "./liveguard.ts";
import { tablesOfSet } from "./tables.ts";
import { type Connection, connect, currentDatabase, query } from "./teradata.ts";

/** What the live-query track tells the model: the real tables' names, columns, types and counts, never rows. */
export interface LiveTable {
  qualified: string;
  /** Shaped tables only: what the table is, in the words the DuckDB side's prompt uses (`tables.ts`). */
  description?: string;
  columns: { name: string; type: string }[];
  rows: number;
}
export type LiveGroup = "loyalty" | "telco" | "bank" | "parts";
/**
 * The base tables each live group shows the model: the ones the evals' queries in `tables.ts` read, and no view or backup copy.
 * Columns that are never shown or fetched (names, the customer number, contact details, free text, buyer codes, who reported a delay,
 * engine serials) are left out of the schema by `liveguard.ts` and refused in any statement.
 */
export const LIVE_TABLES: Record<LiveGroup, { database: string; tables: string[] }> = {
  loyalty: { database: "loyalty", tables: ["D_Member_Enriched", "D_Purchase_Enriched", "D_Purchase_Item_Current", "D_Menu_Item_Enriched", "D_Tier_Current", "D_Reward_Current"] },
  telco: { database: "showcase_demos", tables: ["telco_network_kpi", "telco_network_events", "telco_cell_topology"] },
  bank: { database: "customer_intelligence", tables: ["customer_account_detail", "customer_activity", "customer_profile", "customer_service", "dp_complaints", "dp_credit", "dp_fraud_cases", "dp_journey", "dp_offers", "dp_payments", "dp_relationship"] },
  parts: { database: "GEA_PARTS_DEMO", tables: ["SUPPLIER", "PART_MASTER", "PURCHASE_ORDER", "PO_LINE_ITEM", "DELAY_EVENT", "PART_MOVEMENT", "WORK_ORDER", "WO_DEPENDENCY"] },
};
/** The live groups an eval set's live track reads (`def.source`). The third holdout has no live track. */
export const LIVE_GROUPS_OF_SET: Record<"main" | "holdout" | "holdout2" | "holdout3" | "choice", LiveGroup[]> = { main: ["loyalty", "telco"], holdout: ["bank"], holdout2: ["parts"], holdout3: [], choice: [] };

/**
 * How the live track shows the model the data. `shaped`: views in the account's own database, one per DuckDB table of the set, with the
 * same names and columns (`views.ts` makes them), so the model is shown the tables the DuckDB runs had. `base`: the real base tables.
 */
export type LiveTables = "shaped" | "base";
export const liveTablesOf = (v: string | undefined, set: "main" | "holdout" | "holdout2" | "holdout3" | "choice"): LiveTables => {
  if (v !== undefined && v !== "shaped" && v !== "base") throw new Error(`--live-tables ${v}: expected shaped or base.`);
  return v ?? (set === "holdout" || set === "holdout2" ? "shaped" : "base");
};
/** The key of a group's shaped tables in live-schema.json; the base group keeps its own key. */
export const shapedKey = (group: "bank" | "parts") => `${group}_views` as const;

export interface PullOptions {
  /** Only the tables named. */
  only?: string[];
  /** Write only the live schema (names, types, counts; no row of any table is read), leaving the fixtures as they are. */
  liveSchemaOnly?: boolean;
}

/** The live schema file's content so far: groups already written by another set's pull are kept. */
function readLiveSchema(dir: string): Record<string, LiveTable[]> {
  const file = path.join(dir, "live-schema.json");
  try {
    return existsSync(file) ? (JSON.parse(readFileSync(file, "utf8")) as Record<string, LiveTable[]>) : {};
  } catch {
    return {};
  }
}

/** One live table's shape: its columns and types (read with `WHERE 1 = 0`, so no row is fetched), less the columns never shown, and its row count. */
export async function liveTable(connection: Awaited<ReturnType<typeof connect>>, database: string, table: string): Promise<LiveTable> {
  const shape = await query(connection, `SELECT * FROM ${database}.${table} WHERE 1 = 0`, { metadataOnly: true });
  const counted = await query(connection, `SELECT COUNT(*) FROM ${database}.${table}`);
  return { qualified: `${database}.${table}`, columns: shape.names.map((name, i) => ({ name, type: shape.types[i] ?? "" })).filter((col) => !isHiddenColumn(table, col.name)), rows: Number(counted.rows[0]?.[0] ?? 0) };
}

/** The shaped tables of a set: each DuckDB table of the set as the view in `database` (the account's own), read with no row fetched. */
export async function liveViewTables(connection: Connection, database: string, set: "holdout" | "holdout2"): Promise<LiveTable[]> {
  const out: LiveTable[] = [];
  for (const spec of tablesOfSet(set)) out.push({ ...(await liveTable(connection, database, spec.name)), description: spec.description });
  return out;
}

/**
 * Pulls each eval table from Teradata once and saves it under `dir`; also writes the live schema of the set's live groups,
 * merged into what live-schema.json already holds, so pulling one set does not drop another's groups.
 */
export async function pull(secrets: Secrets, dir: string, log: (line: string) => void = console.log, set: "main" | "holdout" | "holdout2" | "holdout3" | "choice" = "main", options: PullOptions | string[] = {}) {
  const { only, liveSchemaOnly } = Array.isArray(options) ? { only: options, liveSchemaOnly: false } : options;
  const connection = await connect(secrets);
  try {
    if (!liveSchemaOnly)
      for (const spec of tablesOfSet(set).filter((t) => !only || only.includes(t.name))) {
        const result = await query(connection, spec.sql);
        const rows = rowsFrom(spec, result.names, result.rows);
        saveFixture(dir, { name: spec.name, rows });
        log(`  ${spec.name}: ${rows.length} rows`);
      }
    // The live-query schema: the groups this set's live evals read. A pull of some tables only leaves it alone, unless it is asked for alone.
    if (only && !liveSchemaOnly) return;
    const live = readLiveSchema(dir);
    for (const group of LIVE_GROUPS_OF_SET[set]) {
      const { database, tables } = LIVE_TABLES[group];
      live[group] = [];
      for (const table of tables) {
        const shown = await liveTable(connection, database, table);
        live[group]!.push(shown);
        log(`  live ${shown.qualified}: ${shown.columns.length} columns, ${shown.rows} rows`);
      }
      log(`  live schema ${group}: ${live[group]!.length} tables`);
    }
    // The shaped tables: the views of `views --set`, in the account's own database. Missing views leave the base groups usable.
    if (set === "holdout" || set === "holdout2") {
      const group = set === "holdout" ? ("bank" as const) : ("parts" as const);
      try {
        const database = await currentDatabase(connection);
        live[shapedKey(group)] = await liveViewTables(connection, database, set);
        log(`  live schema ${shapedKey(group)}: ${live[shapedKey(group)]!.length} views, ${live[shapedKey(group)]!.reduce((n, t) => n + t.columns.length, 0)} columns`);
      } catch (error) {
        log(`  live schema ${shapedKey(group)} NOT written: ${redact(error instanceof Error ? error.message : String(error), secrets).split("\n")[0]!.slice(0, 200)}. Run: node src/cli.ts views --set ${set} --apply`);
      }
    }
    mkdirSync(dir, { recursive: true });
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
  // The shaped tables for the two holdout sets, in an invented database: the same names and columns as the DuckDB tables.
  for (const [set, group] of [["holdout", "bank"], ["holdout2", "parts"]] as const) {
    live[shapedKey(group)] = tablesOfSet(set).map((spec) => ({ qualified: `fakedb.${spec.name}`, description: spec.description, columns: spec.columns.map((col) => ({ name: col.name, type: { int: "INTEGER", num: "DECIMAL(14,2)", text: "VARCHAR(40)", date: "DATE" }[col.kind] })), rows: 100 }));
  }
  writeFileSync(path.join(dir, "live-schema.json"), `${JSON.stringify(live, null, 1)}\n`);
}

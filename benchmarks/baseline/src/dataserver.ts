import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { type SurfacesConfig, createSurfacesServer, openSources, serverOptions } from "@surfaces-ui/dev-server";
import type { Secrets } from "./env.ts";
import { type Fixtures, toCsv } from "./fixtures.ts";
import { type TableSpec, TABLES } from "./tables.ts";
import { type LiveTables, LIVE_TABLES } from "./pull.ts";
import { connect, currentDatabase, loggedConnection } from "./teradata.ts";

/** The Teradata databases the live source lists: those of the loyalty, telco, bank and parts groups. */
export const LIVE_DATABASES = Object.values(LIVE_TABLES).map((g) => g.database);

type DuckDbTable = Extract<NonNullable<SurfacesConfig["sources"]>[number], { engine: "duckdb" }>["tables"][number];

export interface DataServer {
  url: string;
  port: number;
  /** Statements the live Teradata source ran, with timing and failures. */
  statements: { sql: string; ms: number; error?: string }[];
  close(): Promise<void>;
}

const DUCK_TYPE = { int: "BIGINT", num: "DOUBLE", text: "VARCHAR", date: "DATE" } as const;

/**
 * The files DuckDB reads for each fixture table. The CSV the model reads (and the HTML side fetches) carries no types,
 * and DuckDB sniffs them: a text column like "09:12" became a TIME, "Yes"/"No" became BOOLEAN. So the Surfaces side's
 * tables are read from the same CSV through `read_csv(columns = {...})`, with each column's type taken from the table's
 * spec (`tables.ts`), and written once as Parquet, which carries the types. `csv` writes the CSV files as they were,
 * for the before and after comparison in `coltypes.ts`. The CSV files themselves (prompt, HTML `data/`) are untouched.
 */
export async function writeDuckDbFiles(dir: string, specs: TableSpec[], fixtures: Fixtures, format: "parquet" | "csv" = "parquet"): Promise<DuckDbTable[]> {
  mkdirSync(dir, { recursive: true });
  const out: DuckDbTable[] = [];
  const staged: { spec: TableSpec; csv: string; parquet: string }[] = [];
  for (const spec of specs) {
    const fixture = fixtures[spec.name];
    if (!fixture) continue;
    const csv = path.join(dir, `${spec.name}.csv`);
    writeFileSync(csv, toCsv(spec, fixture.rows));
    if (format === "csv") out.push({ name: spec.name, format: "csv", path: csv });
    else staged.push({ spec, csv, parquet: path.join(dir, `${spec.name}.parquet`) });
  }
  if (staged.length === 0) return out;
  // A throwaway DuckDB over the CSV files, only to convert them with explicit column types.
  const [source] = await openSources({ sources: [{ id: "stage", engine: "duckdb", tables: staged.map((t) => ({ name: t.spec.name, format: "csv" as const, path: t.csv })) }] }, dir);
  try {
    for (const { spec, csv, parquet } of staged) {
      const quote = (v: string) => `'${v.replaceAll("'", "''")}'`;
      const columns = spec.columns.map((col) => `${quote(col.name)}: '${DUCK_TYPE[col.kind]}'`).join(", ");
      const result = await source!.engine.execute(`COPY (SELECT * FROM read_csv(${quote(csv)}, header = true, columns = {${columns}})) TO ${quote(parquet)} (FORMAT parquet)`, []);
      for await (const batch of result.batches) void batch;
      out.push({ name: spec.name, format: "parquet", path: parquet });
    }
  } finally {
    await source!.engine.close();
  }
  return out;
}

/**
 * The data server a developer would run with `surfaces-dev`: the fixtures as DuckDB tables in two sources (`loyalty`,
 * `telco`, `bank` and `parts`), and, for the live track, Teradata over a direct driver connection as the source `teradata`. The
 * Surfaces side's pages are drawn against it, in the same package code as anyone's.
 */
export async function startDataServer(options: { fixtures: Fixtures; workDir: string; port: number; live?: Secrets; fakeLive?: boolean; liveTables?: LiveTables }): Promise<DataServer> {
  const dataDir = path.join(options.workDir, "data");
  mkdirSync(dataDir, { recursive: true });
  const files = new Map((await writeDuckDbFiles(dataDir, TABLES, options.fixtures)).map((t) => [t.name, t]));
  const statements: DataServer["statements"] = [];
  const duck = (group: "loyalty" | "telco" | "bank" | "parts", displayName: string) => ({
    id: group,
    displayName,
    engine: "duckdb" as const,
    tables: TABLES.filter((t) => t.group === group && files.has(t.name)).map((t) => ({ ...files.get(t.name)!, comment: t.description })),
  });
  // Shaped mode: the account's own database (where the views are) is listed too, read from the connection now. It is redacted from anything logged.
  let liveDatabases = LIVE_DATABASES;
  if (options.live && options.liveTables === "shaped") {
    const connection = await connect(options.live);
    try {
      const own = await currentDatabase(connection);
      options.live.FIELD_DATABASE = own;
      liveDatabases = [...LIVE_DATABASES, own];
    } finally {
      await connection.closeAsync();
    }
  }
  const config: SurfacesConfig = {
    sources: [
      duck("loyalty", "Loyalty program"),
      duck("telco", "Telco network"),
      duck("bank", "Retail bank"),
      duck("parts", "Engine parts supply chain"),
      ...(options.fakeLive ? [{ id: "teradata", displayName: "Teradata (fake: the fixtures)", engine: "duckdb" as const, tables: TABLES.filter((t) => files.has(t.name)).map((t) => files.get(t.name)!) }] : []),
      ...(options.live
        ? [
            {
              id: "teradata",
              displayName: "Teradata",
              engine: "teradata" as const,
              transport: "driver" as const,
              address: "teradata",
              connect: loggedConnection(options.live, (entry) => statements.push(entry)),
              databases: liveDatabases,
            },
          ]
        : []),
    ],
  };
  const sources = await openSources(config, options.workDir);
  const server = await createSurfacesServer(await serverOptions(config, sources, options.workDir));
  const { url, port } = await server.listen(options.port);
  return { url, port, statements, close: () => server.close() };
}

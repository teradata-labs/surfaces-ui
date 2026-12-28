import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import { homedir } from "node:os";
import path from "node:path";
import { type DriverConnection } from "@surfaces-ui/engine-teradata";
import { type Secrets, redact } from "./env.ts";
import { refusal } from "./liveguard.ts";
import { FORBIDDEN_COLUMNS } from "./tables.ts";

type Cursor = { executeAsync(sql: string, params?: unknown[]): Promise<unknown>; fetchall(): unknown; fetchmany(count: number): unknown; readonly description?: unknown; close(): unknown };
type Connection = { cursor(): Cursor; closeAsync(): Promise<unknown> };

/** teradatasql installed outside the repo, as `surfaces.config.ts` expects: `SURFACES_TERADATA_DRIVER`, else `~/.cache/surfaces/teradata-driver`. */
export function loadDriver(env: Record<string, string | undefined> = process.env) {
  const dir = env.SURFACES_TERADATA_DRIVER ?? path.join(homedir(), ".cache", "surfaces", "teradata-driver");
  if (!existsSync(path.join(dir, "node_modules", "teradatasql"))) throw new Error(`teradatasql is not installed in ${dir}. Run: npm install --prefix ${dir} teradatasql`);
  return createRequire(path.join(dir, "package.json"))("teradatasql") as { connectAsync(params: Record<string, string>): Promise<Connection> };
}

/** Opens a connection from FIELD_HOST, FIELD_USER and FIELD_PASSWORD. Errors are redacted: a driver's message can repeat its settings. */
export async function connect(secrets: Secrets): Promise<Connection> {
  if (!secrets.FIELD_HOST || !secrets.FIELD_USER || !secrets.FIELD_PASSWORD) throw new Error("FIELD_HOST, FIELD_USER and FIELD_PASSWORD are needed to reach Teradata.");
  try {
    return await loadDriver().connectAsync({ host: secrets.FIELD_HOST, user: secrets.FIELD_USER, password: secrets.FIELD_PASSWORD, encryptdata: "true", column_type: "true" });
  } catch (error) {
    throw new Error(`Could not open the Teradata connection: ${redact(error instanceof Error ? error.message : String(error), secrets).split("\n")[0]}`);
  }
}

/**
 * Runs one read-only statement; refuses anything that names a contact-detail column or a column the live track never fetches
 * (`liveguard.ts`). `metadataOnly` is for reading a table's column names and types: the statement must have `WHERE 1 = 0`, so no
 * row is fetched, and only then may it be `SELECT *`. Returns column names (types removed) and rows.
 */
export async function query(connection: Connection, sql: string, options: { metadataOnly?: boolean } = {}): Promise<{ names: string[]; types: string[]; rows: unknown[][] }> {
  if (FORBIDDEN_COLUMNS.test(sql)) throw new Error("This benchmark never fetches email_address or phone_number.");
  if (options.metadataOnly && !/\bwhere\s+1\s*=\s*0\s*$/i.test(sql)) throw new Error("A metadata-only statement must end with WHERE 1 = 0, so that it fetches no row.");
  const refused = refusal(sql, { allowStar: options.metadataOnly === true });
  if (refused) throw new Error(`This benchmark refuses this statement: ${refused}.`);
  if (!/^\s*(SELECT|WITH)\b/i.test(sql)) throw new Error("Only SELECT statements are run.");
  const cursor = connection.cursor();
  try {
    await cursor.executeAsync(sql);
    const description = Array.isArray(cursor.description) ? (cursor.description as unknown[][]) : [];
    const split = description.map((d) => String(d[0] ?? "").split("\t"));
    const rows = (cursor.fetchall() as unknown[][] | null) ?? [];
    return { names: split.map((s) => s[0]!), types: split.map((s) => s[1] ?? ""), rows };
  } finally {
    await Promise.resolve(cursor.close()).catch(() => {});
  }
}

/**
 * The connection the dev server's Teradata source opens, with every statement it runs written to `log` (the SQL, how
 * long it took, and whether it failed). Used by the live-query track to count valid and invalid queries.
 */
export function loggedConnection(secrets: Secrets, log: (entry: { sql: string; ms: number; error?: string }) => void): () => Promise<DriverConnection> {
  return async () => {
    const connection = await connect(secrets);
    return {
      cursor() {
        const cursor = connection.cursor();
        return {
          async execute(sql: string, params?: unknown[]) {
            const refused = FORBIDDEN_COLUMNS.test(sql) || /\bselect\s+(\w+\.)?\*\s+from\s+(\w+\.)?d_member/i.test(sql) ? "contact details are never fetched" : refusal(sql);
            if (refused) {
              log({ sql, ms: 0, error: `blocked by the harness: ${refused}` });
              throw new Error(`This benchmark refuses this statement: ${refused}.`);
            }
            const started = Date.now();
            try {
              const result = await cursor.executeAsync(sql, params);
              log({ sql, ms: Date.now() - started });
              return result;
            } catch (error) {
              log({ sql, ms: Date.now() - started, error: redact(error instanceof Error ? error.message : String(error), secrets).split("\n")[0]!.slice(0, 300) });
              throw error;
            }
          },
          fetchall: () => cursor.fetchall(),
          fetchmany: (count: number) => cursor.fetchmany(count),
          get description() {
            return cursor.description;
          },
          close: () => cursor.close(),
        };
      },
      close: () => connection.closeAsync(),
    };
  };
}

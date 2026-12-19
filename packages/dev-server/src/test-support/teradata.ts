// How the live Teradata tests reach a real system, in one place: through the `teradatasql` driver installed outside
// this repo (which never installs one), or through Teradata Query Service. Used only by tests; not built.
import type { Engine } from "@surfaces-ui/engine";
import { type DriverConnection, createTeradataEngine, driverClient } from "@surfaces-ui/engine-teradata";
import { createRequire } from "node:module";
import { homedir } from "node:os";
import path from "node:path";
import { envSecrets } from "../config.js";

/**
 *   SURFACES_TEST_TERADATA=https://vantage.example.com:1443   (Query Service, up to /systems)
 *   SURFACES_TEST_TERADATA_SYSTEM=prod                        (the system name in Query Service)
 *   SURFACES_TEST_TERADATA_USER=reader                        (not needed with a JWT)
 *   TERADATA_TEST_PASSWORD=...   or   TERADATA_TEST_TOKEN=... (the secret, named TERADATA_TEST)
 *
 * or, through the driver:
 *
 *   SURFACES_TEST_TERADATA_HOST=host.example.com
 *   SURFACES_TEST_TERADATA_USER=reader
 *   TERADATA_PASSWORD=...
 *   SURFACES_TERADATA_DRIVER=/path/to/folder   (default ~/.cache/surfaces/teradata-driver)
 *
 * Suites that read loaded tables (conformance, the retail sample) also need the database that holds them:
 *
 *   SURFACES_TEST_TERADATA_DATABASE=surfaces_demo   (loaded by scripts/teradata-load.mjs)
 */
export const teradataLive = {
  address: process.env.SURFACES_TEST_TERADATA,
  host: process.env.SURFACES_TEST_TERADATA_HOST,
  database: process.env.SURFACES_TEST_TERADATA_DATABASE,
  get configured() {
    return !!(this.address || this.host);
  },
  get transport() {
    return this.host ? "teradatasql driver" : "Query Service";
  },
};

/** A driver connection over teradatasql from the folder it was installed in, with its async calls. */
export function teradatasqlConnection(): () => Promise<DriverConnection> {
  const dir = process.env.SURFACES_TERADATA_DRIVER ?? path.join(homedir(), ".cache", "surfaces", "teradata-driver");
  type Cursor = { executeAsync(sql: string, params?: unknown[]): Promise<unknown>; fetchall(): unknown; fetchmany(count: number): unknown; readonly description?: unknown; close(): unknown };
  const td = createRequire(path.join(dir, "package.json"))("teradatasql") as {
    connectAsync(params: Record<string, string>): Promise<{ cursor(): Cursor; closeAsync(): Promise<unknown> }>;
  };
  return async () => {
    const connection = await td.connectAsync({ host: teradataLive.host!, user: process.env.SURFACES_TEST_TERADATA_USER ?? "", password: process.env.TERADATA_PASSWORD ?? "", encryptdata: "true", column_type: "true" });
    return {
      cursor() {
        const cursor = connection.cursor();
        return {
          execute: (sql: string, params?: unknown[]) => cursor.executeAsync(sql, params),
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

/** The engine over whichever transport the settings name: the driver when a host is given, else Query Service. */
export function teradataLiveEngine(): Promise<Engine> {
  return teradataLive.host
    ? createTeradataEngine({ client: driverClient(teradatasqlConnection()), address: teradataLive.host })
    : createTeradataEngine({
        baseUrl: teradataLive.address!,
        system: process.env.SURFACES_TEST_TERADATA_SYSTEM ?? "",
        user: process.env.SURFACES_TEST_TERADATA_USER,
        secret: "TERADATA_TEST",
        resolveSecret: envSecrets(),
      });
}

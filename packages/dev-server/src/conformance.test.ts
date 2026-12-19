// The adapter conformance suite against what the dev server ships: the Connect client over DuckDB, and the
// file-backed forms, operations and surface library, each reached as a page reaches it.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createConnectTransport } from "@connectrpc/connect-node";
import { connectDataSource, connectForms, connectOperations, connectSurfaceLibrary } from "@surfaces-ui/client-connect";
import {
  type ConformanceReport,
  checkDataSource,
  checkForms,
  checkOperations,
  checkSurfaceLibrary,
  conformanceFixtureCsv,
  conformanceForm,
  conformanceOperations,
  dataSourceChecks,
  formsChecks,
  operationsChecks,
  surfaceLibraryChecks,
  vitestConformance,
} from "@surfaces-ui/data/conformance";
import { createDuckDbEngine } from "@surfaces-ui/engine-duckdb";
import { SourceKind } from "@surfaces-ui/proto";
import { afterAll, beforeAll, describe, it } from "vitest";
import { openSources, serverOptions } from "./config.js";
import { type SurfacesServer, createSurfacesServer } from "./server.js";
import { fileForms, fileOperations, fileSurfaceLibrary } from "./stores.js";
import { teradataLive, teradataLiveEngine } from "./test-support/teradata.js";

let server: SurfacesServer | undefined;
let dir: string;
let url: string;

/** The server, started once for every suite in this file. */
async function started(): Promise<string> {
  if (url) return url;
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "surfaces-conformance-"));
  fs.writeFileSync(path.join(dir, "conformance_items.csv"), conformanceFixtureCsv());
  const config = {
    sources: [{ id: "conformance", engine: "duckdb" as const, tables: [{ name: "conformance_items", format: "csv" as const, path: "conformance_items.csv" }] }],
    discovery: { storeDir: path.join(dir, "store") },
    forms: [conformanceForm],
    operations: conformanceOperations(),
    // The session a real server has: here a header, read on the server.
    operationActor: (headers: Headers) => (headers.get("x-test-user") ? { id: headers.get("x-test-user")!, name: headers.get("x-test-user")! } : undefined),
  };
  server = await createSurfacesServer(await serverOptions(config, await openSources(config, dir), dir));
  ({ url } = await server.listen(0));
  return url;
}
const transport = (user?: string) => createConnectTransport({ baseUrl: url, httpVersion: "1.1", interceptors: user ? [(next) => (req) => (req.header.set("x-test-user", user), next(req))] : [] });
const said = (report: ConformanceReport) => {
  // For the table of results in the docs: one line of JSON per report.
  if (process.env.SURFACES_CONFORMANCE_OUT) fs.appendFileSync(process.env.SURFACES_CONFORMANCE_OUT, `${JSON.stringify(report)}\n`);
  return report;
};
const vitest = { beforeAll, describe, it };

afterAll(async () => {
  await server?.close();
  if (dir) fs.rmSync(dir, { recursive: true, force: true });
});

vitestConformance(vitest, "connectDataSource over the dev server on DuckDB", dataSourceChecks, async () => {
  await started();
  return said(await checkDataSource(connectDataSource({ transport: transport() }), { sourceId: "conformance", subject: "client-connect, dev server, DuckDB", dialect: "duckdb" }));
});

vitestConformance(vitest, "connectForms over fileForms", formsChecks, async () => {
  await started();
  return said(await checkForms(connectForms({ transport: transport() }), { subject: "client-connect, dev server, fileForms" }));
});

vitestConformance(vitest, "connectOperations over fileOperations", operationsChecks, async () => {
  await started();
  return said(await checkOperations(connectOperations({ transport: transport("u-ana") }), { subject: "client-connect, dev server, fileOperations", anonymous: connectOperations({ transport: transport() }), other: connectOperations({ transport: transport("u-ben") }) }));
});

vitestConformance(vitest, "connectSurfaceLibrary over fileSurfaceLibrary", surfaceLibraryChecks, async () => {
  await started();
  return said(await checkSurfaceLibrary(connectSurfaceLibrary({ transport: transport() }), { subject: "client-connect, dev server, fileSurfaceLibrary" }));
});

// The same stores with no server in between.
const local = fs.mkdtempSync(path.join(os.tmpdir(), "surfaces-conformance-stores-"));
afterAll(() => fs.rmSync(local, { recursive: true, force: true }));

vitestConformance(vitest, "fileForms", formsChecks, async () => said(await checkForms(fileForms(path.join(local, "forms"), [conformanceForm]), { subject: "fileForms" })));
vitestConformance(vitest, "fileSurfaceLibrary", surfaceLibraryChecks, async () => said(await checkSurfaceLibrary(fileSurfaceLibrary(path.join(local, "surfaces")), { subject: "fileSurfaceLibrary" })));
vitestConformance(vitest, "fileOperations", operationsChecks, async () => {
  const handler = fileOperations(path.join(local, "operations"), conformanceOperations());
  const as = (actor?: { id: string; name: string }) => ({ ...handler, run: (request: Parameters<typeof handler.run>[0]) => handler.runAs(actor, request) });
  return said(await checkOperations(as({ id: "u-ana", name: "Ana" }), { subject: "fileOperations", anonymous: as(), other: as({ id: "u-ben", name: "Ben" }) }));
});

/**
 * The same checks on a real Postgres, reached through DuckDB's Postgres extension. It needs a database that holds
 * the fixture (`conformanceFixtureSql("postgres")`, run with psql), so it only runs when told where one is:
 *
 *   SURFACES_TEST_POSTGRES_CONFORMANCE="host=127.0.0.1 port=5432 dbname=conformance user=reader"
 *   SURFACES_TEST_POSTGRES_PASSWORD=...
 */
const postgres = process.env.SURFACES_TEST_POSTGRES_CONFORMANCE;
describe.skipIf(!postgres)("Postgres", () => {
  let pg: SurfacesServer | undefined;
  afterAll(() => pg?.close());
  vitestConformance(vitest, "the dev server on Postgres through DuckDB", dataSourceChecks, async () => {
    const engine = await createDuckDbEngine({ tables: [], catalogs: [{ name: "pg", kind: "postgres", uri: postgres!, secret: "PGTEST" }], resolveSecret: (name) => (name === "PGTEST" ? { password: process.env.SURFACES_TEST_POSTGRES_PASSWORD } : undefined) });
    pg = await createSurfacesServer({ sources: [{ id: "pg", engine }] });
    return said(await checkDataSource(pg.dataSource, { sourceId: "pg", catalog: "pg", schema: "public", baseSql: "SELECT * FROM pg.public.conformance_items", subject: "dev server, Postgres 16 through DuckDB", dialect: "postgres" }));
  });
});

/**
 * The same checks on a real Teradata system, through the driver or Query Service (`test-support/teradata.ts`). The
 * fixture must be loaded first, into the database SURFACES_TEST_TERADATA_DATABASE names:
 * `node scripts/teradata-load.mjs --fixture` runs `conformanceFixtureSql("teradata")` there.
 */
describe.skipIf(!teradataLive.configured || !teradataLive.database)("Teradata", () => {
  let td: SurfacesServer | undefined;
  afterAll(() => td?.close());
  vitestConformance(vitest, `the dev server on Teradata (${teradataLive.transport})`, dataSourceChecks, async () => {
    td = await createSurfacesServer({ sources: [{ id: "td", kind: SourceKind.TERADATA, engine: await teradataLiveEngine() }], discovery: false });
    const database = teradataLive.database!;
    return said(await checkDataSource(td.dataSource, { sourceId: "td", schema: database, baseSql: `SELECT * FROM ${database}.conformance_items`, subject: `dev server, Teradata (${teradataLive.transport})`, dialect: "teradata" }));
  });
});

import fs from "node:fs";
import { createConnectTransport } from "@connectrpc/connect-node";
import { connectDataSource } from "@surfaces-ui/client-connect";
import type { DataSource } from "@surfaces-ui/data";
import { type SurfacesServer, createSurfacesServer, openSources, serverOptions } from "@surfaces-ui/dev-server";
import { type AppDocument, analyticsCatalog, parseApp, validateApp, validateAppData } from "@surfaces-ui/spec";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

/**
 * The app `create-surfaces` writes, checked against the retail sample as the dev server serves it: DuckDB behind
 * the Connect services, reached over HTTP as a browser reaches it.
 */
const template = JSON.parse(fs.readFileSync(new URL("../../../../packages/create-surfaces/template/src/app.json", import.meta.url), "utf8"));
const read = (document: unknown): AppDocument => {
  const parsed = parseApp(document);
  if (!("app" in parsed)) throw new Error(JSON.stringify(parsed.problems));
  expect(validateApp(parsed.app, analyticsCatalog)).toEqual([]);
  return parsed.app;
};

let server: SurfacesServer;
let data: DataSource;
beforeAll(async () => {
  const config = { seeds: true };
  server = await createSurfacesServer({ ...(await serverOptions(config, await openSources(config, process.cwd()), process.cwd())), discovery: false });
  const { url } = await server.listen(0);
  data = connectDataSource({ transport: createConnectTransport({ baseUrl: url, httpVersion: "1.1" }) });
}, 120_000);
afterAll(() => server?.close());

describe("the template's app against the retail sample", () => {
  it("passes: every source, statement and column is real", async () => {
    const report = await validateAppData(read(template), analyticsCatalog, data);
    expect(report.problems).toEqual([]);
    expect(report.skipped).toEqual([]);
    // Eight components read data, over three distinct statements.
    expect(report.queries).toBe(3);
    console.log(`template app against the dev server: ${report.queries} queries, ${report.elapsedMs} ms`);
  });

  it("names a wrong column, a wrong table, a wrong rowKey and a wrong source: four problems", async () => {
    const wrong = structuredClone(template);
    const component = (route: string, id: string) => wrong.pages.find((p: { route: string }) => p.route === route).page.components.find((c: { id: string }) => c.id === id);
    component("/", "by-channel").x = "chanel";
    component("/orders/[id]", "lines").sql = "SELECT * FROM order_lines";
    component("/orders", "grid").rowKey = "id";
    component("/", "trend").sourceId = "sales";
    const report = await validateAppData(read(wrong), analyticsCatalog, data);
    const printed = report.problems.map((p) => `${p.path}: ${p.message}`).join("\n");
    console.log(printed);
    expect(report.problems).toHaveLength(4);
    expect(report.problems.map((p) => p.path)).toEqual(["/pages/0/page/trend/sourceId", "/pages/0/page/by-channel/x", "/pages/1/page/grid/rowKey", "/pages/2/page/lines/sql"]);
    expect(printed).toContain('"sales" is not a source. Sources: ');
    expect(printed).toContain('"chanel" is not a column of this component\'s query. Columns: ordered_at, channel, status, line_amount.');
    expect(printed).toContain('"id" is not a column of this component\'s query. Columns: order_id, ordered_at, channel, status, store_id.');
    expect(printed).toMatch(/\/pages\/2\/page\/lines\/sql: The query failed: .*order_lines/);
  });
});

/**
 * The same template app against another source of a running dev server, with every `sourceId` moved to it: how the
 * retail sample loaded into Teradata (`scripts/teradata-load.mjs`) was checked. Runs only when told where:
 *
 *   SURFACES_TEST_APP_SERVER=http://127.0.0.1:5220   SURFACES_TEST_APP_SOURCE=teradata
 */
const otherServer = process.env.SURFACES_TEST_APP_SERVER;
const otherSource = process.env.SURFACES_TEST_APP_SOURCE;
describe.skipIf(!otherServer || !otherSource)(`the template's app on the source "${otherSource}" of a running server`, () => {
  it("passes: every source, statement and column is real", { timeout: 300_000 }, async () => {
    const moved = JSON.parse(JSON.stringify(template).replaceAll('"sourceId":"retail"', `"sourceId":${JSON.stringify(otherSource)}`));
    const remote = connectDataSource({ transport: createConnectTransport({ baseUrl: otherServer!, httpVersion: "1.1" }) });
    const report = await validateAppData(read(moved), analyticsCatalog, remote);
    console.log(`template app on ${otherSource}: ${report.queries} queries, ${report.elapsedMs} ms`);
    for (const problem of report.problems) console.log(`${problem.path}: ${problem.message}`);
    expect(report.problems).toEqual([]);
    expect(report.skipped).toEqual([]);
    expect(report.queries).toBe(3);
  });
});

import fs from "node:fs";
import { type DescMessage, fromJson, toJson } from "@bufbuild/protobuf";
import { collect, memoryDataSource } from "@surfaces-ui/data";
import { checkDataSource, conformanceRows, dataSourceChecks, vitestConformance } from "@surfaces-ui/data/conformance";
import {
  CountRequestSchema,
  CountResponseSchema,
  DescribeTableRequestSchema,
  DescribeTableResponseSchema,
  ExecuteRequestSchema,
  ListCatalogsRequestSchema,
  ListCatalogsResponseSchema,
  ListSchemasRequestSchema,
  ListSchemasResponseSchema,
  ListSourcesRequestSchema,
  ListSourcesResponseSchema,
  ListTablesRequestSchema,
  ListTablesResponseSchema,
  NoticeSchema,
} from "@surfaces-ui/proto";
import { tableToIPC } from "apache-arrow";
import { beforeAll, describe, it } from "vitest";
import { httpDataSource } from "./httpDataSource.js";

/**
 * Plays your server, holding the standard fixture. Like the real `fetch`, it
 * refuses a request whose signal is already aborted.
 */
function fixtureServer(): typeof globalThis.fetch {
  const backend = memoryDataSource({ sourceId: "shop", tables: { conformance_items: conformanceRows.map((row) => ({ ...row, added: new Date(`${row.added}T00:00:00Z`) })) } });
  const unary: Record<string, [DescMessage, DescMessage, (request: any) => Promise<any>]> = {
    "/count": [CountRequestSchema, CountResponseSchema, (r) => backend.count(r)],
    "/sources": [ListSourcesRequestSchema, ListSourcesResponseSchema, (r) => backend.listSources(r)],
    "/catalogs": [ListCatalogsRequestSchema, ListCatalogsResponseSchema, (r) => backend.listCatalogs(r)],
    "/schemas": [ListSchemasRequestSchema, ListSchemasResponseSchema, (r) => backend.listSchemas(r)],
    "/tables": [ListTablesRequestSchema, ListTablesResponseSchema, (r) => backend.listTables(r)],
    "/describe": [DescribeTableRequestSchema, DescribeTableResponseSchema, (r) => backend.describeTable(r)],
  };
  return async (input, init) => {
    if (init?.signal?.aborted) throw new DOMException("This operation was aborted", "AbortError");
    const path = new URL(String(input)).pathname.replace(/^\/api/, "");
    const body = JSON.parse(String(init?.body));
    try {
      if (path === "/query") {
        const result = await collect(backend.execute(fromJson(ExecuteRequestSchema, body)));
        return new Response(new Uint8Array(tableToIPC(result.table, "stream")), { headers: { "content-type": "application/vnd.apache.arrow.stream", "x-notices": encodeURIComponent(JSON.stringify(result.header.notices.map((n) => toJson(NoticeSchema, n)))) } });
      }
      const [requestSchema, responseSchema, handle] = unary[path]!;
      return Response.json(toJson(responseSchema, await handle(fromJson(requestSchema, body))));
    } catch (error) {
      return Response.json({ message: (error as Error).message }, { status: 400 });
    }
  };
}

// One test per check: a rule the adapter breaks shows up by name, with what was sent and what came back.
vitestConformance({ beforeAll, describe, it }, "httpDataSource keeps every rule of a DataSource", dataSourceChecks, async () => {
  const report = await checkDataSource(httpDataSource({ baseUrl: "https://example.test/api", fetch: fixtureServer() }), { sourceId: "shop", subject: "own-datasource recipe (httpDataSource)" });
  if (process.env.SURFACES_CONFORMANCE_OUT) fs.appendFileSync(process.env.SURFACES_CONFORMANCE_OUT, `${JSON.stringify(report)}\n`);
  return report;
});

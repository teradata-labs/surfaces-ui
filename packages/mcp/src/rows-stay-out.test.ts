import { Client } from "@modelcontextprotocol/client";
import { InMemoryTransport, McpServer } from "@modelcontextprotocol/server";
import { memoryDataSource } from "@surfaces-ui/data";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { RPC_TOOL, registerSurfacesApps } from "./index.js";

// The claim under test: what a view draws never reaches the model. Every value in this table is a marker that
// appears nowhere else, so if one turns up in the answer of a tool the model can call, a row got through.
const NAMES = ["Zylpha-Quorrin-771", "Vextra-Molund-482", "Ostrik-Pellam-903", "Irwyn-Dastel-615"];
const customers = NAMES.map((name, i) => ({ customer_id: 91_827_364_500 + i, full_name: name, email: `${name.toLowerCase()}@markers.example`, balance: 73_519.25 + i * 1000.5, segment: `Segment-Kq${i}Xw` }));
const markers = customers.flatMap((c) => [c.full_name, c.email, String(c.customer_id), String(c.balance), c.segment]);

let client: Client;
beforeAll(async () => {
  const server = new McpServer({ name: "test", version: "0" });
  registerSurfacesApps(server, { dataSource: memoryDataSource({ sourceId: "bank", tables: { customers } }), appHtml: "<!doctype html><title>stub</title>" });
  const [a, b] = InMemoryTransport.createLinkedPair();
  client = new Client({ name: "host", version: "0" });
  await Promise.all([server.connect(a), client.connect(b)]);
});
afterAll(() => client?.close());

const SQL = "SELECT * FROM customers";
/** One call to each tool the model can use, as a model would make it to look at this table. */
const asked: Record<string, Record<string, unknown>> = {
  list_tables: {},
  describe_table: { table: "customers" },
  show_data_grid: { sql: SQL, title: "Customers" },
  show_query_result: { sql: SQL },
  show_chart: { sql: SQL, type: "bar", x: "segment", y: [{ column: "balance", aggregate: "sum" }] },
  show_pivot_table: { sql: SQL, rows: ["segment"], measures: [{ column: "balance", aggregate: "sum" }] },
  open_sql_editor: { sql: SQL },
  show_schema_explorer: {},
  get_component_docs: { component: "DataGrid" },
  render_surface: {
    messages: [
      { version: "1.0", createSurface: { surfaceId: "main", catalogId: "urn:surfaces:catalog:analytics:v1" } },
      { version: "1.0", updateComponents: { surfaceId: "main", components: [{ id: "root", component: "DataGrid", sourceId: "bank", sql: SQL, height: 300 }] } },
    ],
  },
  show_dashboard: { spec: { root: "grid", elements: { grid: { type: "DataGrid", props: { sourceId: "bank", sql: SQL, height: 300 } } } } },
};

describe("rows stay out of what the model is given", () => {
  it("covers every tool the model can call", async () => {
    const { tools } = await client.listTools();
    const forModel = tools.filter((t) => !(t._meta as { ui?: { visibility?: string[] } } | undefined)?.ui?.visibility?.every((v) => v === "app")).map((t) => t.name);
    // A tool added later must be added here too, or this proof has a hole in it.
    expect(forModel.sort()).toEqual(Object.keys(asked).sort());
  });

  it("returns no value of any row from a tool the model can call, in its text, its view or its metadata", async () => {
    for (const [name, args] of Object.entries(asked)) {
      const result = await client.callTool({ name, arguments: args });
      expect(result.isError, `${name} should have run`).not.toBe(true);
      const everything = JSON.stringify(result);
      for (const marker of markers) expect(everything.includes(marker), `${name} gave the model "${marker}"`).toBe(false);
    }
  });

  it("does give the model what it needs to work: names, types and how many rows", async () => {
    const described = await client.callTool({ name: "describe_table", arguments: { table: "customers" } });
    expect(JSON.stringify(described)).toContain("full_name");
    const shown = await client.callTool({ name: "show_data_grid", arguments: { sql: SQL } });
    expect(JSON.stringify(shown)).toContain("4 rows");
  });

  it("keeps the channel that does carry rows for the view alone", async () => {
    const { tools } = await client.listTools();
    const channel = tools.find((t) => t.name === RPC_TOOL)!;
    expect((channel._meta as { ui: { visibility: string[] } }).ui.visibility).toEqual(["app"]);
    // And it is where the rows are, so the checks above are not passing on an empty table.
    const rows = await client.callTool({ name: RPC_TOOL, arguments: { method: "execute", request: { sourceId: "bank", query: { baseSql: SQL } } } });
    expect(rows.isError).not.toBe(true);
    expect(JSON.stringify(rows).length).toBeGreaterThan(200);
  });
});

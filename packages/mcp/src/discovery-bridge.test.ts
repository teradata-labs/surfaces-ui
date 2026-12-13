import { Client } from "@modelcontextprotocol/client";
import { InMemoryTransport, McpServer } from "@modelcontextprotocol/server";
import { type Discovery, memoryDataSource } from "@surfaces-ui/data";
import { createDiscovery } from "@surfaces-ui/discovery";
import { create, toJsonString } from "@bufbuild/protobuf";
import { GetObjectResponseSchema, GetRelatedResponseSchema, SearchResponseSchema } from "@surfaces-ui/proto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type CallTool, DISCOVERY_RPC_TOOL, mcpDiscovery, registerSurfacesApps } from "./index.js";

// The app page's discovery components reach the server's catalog search through one hidden tool. These tests
// drive the page's side (`mcpDiscovery`) against a real server and the reference backend, as a host would.
const orders = Array.from({ length: 12 }, (_, i) => ({ order_id: i + 1, customer_id: (i % 4) + 1, amount: i * 2.5 }));
const customers = Array.from({ length: 4 }, (_, i) => ({ customer_id: i + 1, region: ["EU", "NA"][i % 2]! }));
const dataSource = memoryDataSource({ sourceId: "shop", tables: { orders, customers } });

const clients: Client[] = [];
async function connect(discovery: Parameters<typeof registerSurfacesApps>[1]["discovery"]) {
  const server = new McpServer({ name: "test", version: "0" });
  registerSurfacesApps(server, { dataSource, ...(discovery ? { discovery } : {}), appHtml: "<!doctype html><title>stub</title>" });
  const [a, b] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "host", version: "0" });
  await Promise.all([server.connect(a), client.connect(b)]);
  clients.push(client);
  const callTool: CallTool = (name, args) => client.callTool({ name, arguments: args });
  return { client, page: mcpDiscovery(callTool) };
}

let client: Client;
let page: Discovery;
beforeAll(async () => {
  ({ client, page } = await connect(createDiscovery({ dataSource })));
});
afterAll(() => Promise.all(clients.map((c) => c.close())));

describe("the app page's catalog channel", () => {
  it("is hidden from the model and marked read-only", async () => {
    const tool = (await client.listTools()).tools.find((t) => t.name === DISCOVERY_RPC_TOOL)!;
    expect((tool._meta as { ui: { visibility: string[] } }).ui.visibility).toEqual(["app"]);
    expect(tool.annotations).toMatchObject({ readOnlyHint: true, destructiveHint: false });
  });

  it("searches the catalog", async () => {
    const found = await page.search({ query: "orders" });
    expect(found.hits.map((hit) => hit.object?.ref?.table)).toContain("orders");
  });

  it("gives one table's detail and what it joins to", async () => {
    const ref = { sourceId: "shop", table: "orders" };
    const { profile } = await page.getObject({ ref });
    expect(toJsonString(GetObjectResponseSchema, create(GetObjectResponseSchema, { profile }))).toContain("order_id");
    const related = await page.getRelated({ ref });
    expect(toJsonString(GetRelatedResponseSchema, related)).toContain("customers");
  });

  it("answers a question whole, ending with who answered", async () => {
    const parts = [];
    for await (const part of page.ask({ question: "Where are the orders?" })) parts.push(part);
    expect(parts.at(-1)?.part.case).toBe("done");
  });

  it("lists context packs and renders one that is not saved", async () => {
    expect((await page.listContextPacks({})).packs).toEqual([]);
    const rendered = await page.renderContextPack({ target: { case: "pack", value: { name: "Orders", items: [{ ref: { sourceId: "shop", table: "orders" } }] } } });
    expect(rendered.text).toContain("orders");
  });

  it("saves nothing: the page refuses in words, and the server has no such call", async () => {
    await expect(page.saveContextPack({ pack: { name: "Orders" } })).rejects.toThrow("Saving a context pack is not offered in this app.");
    await expect(page.saveDescription({ ref: { sourceId: "shop", table: "orders" } })).rejects.toThrow("not offered");
    await expect(page.setCertification({ ref: { sourceId: "shop", table: "orders" } })).rejects.toThrow("not offered");
    await expect(page.deleteContextPack({ id: "x" })).rejects.toThrow("not offered");
    for (const method of ["saveContextPack", "saveDescription", "setCertification", "deleteContextPack"]) {
      const result = await client.callTool({ name: DISCOVERY_RPC_TOOL, arguments: { method, request: {} } });
      expect(result.isError, method).toBe(true);
    }
    expect((await page.listContextPacks({})).packs).toEqual([]);
  });

  it("says so when the server has no catalog search", async () => {
    const bare = await connect(undefined);
    await expect(bare.page.search({ query: "orders" })).rejects.toThrow("This server has no catalog search set up.");
  });

  it("says so when the server's search offers less than the page asks for", async () => {
    const searchOnly = await connect({ search: async () => create(SearchResponseSchema, {}) });
    expect((await searchOnly.page.search({ query: "orders" })).hits).toEqual([]);
    await expect(searchOnly.page.getObject({ ref: { sourceId: "shop", table: "orders" } })).rejects.toThrow("does not offer that");
  });
});

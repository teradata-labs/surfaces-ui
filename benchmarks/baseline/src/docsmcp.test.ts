import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { componentDocsTool } from "@surfaces-ui/agent";
import { analyticsCatalog, componentDocs } from "@surfaces-ui/spec";
import { DOCS_NAMES, DOCS_TOOL_DEFINITION, handle } from "./docsmcp.ts";

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), "docsmcp.ts");
const rpc = (id: number, method: string, params?: Record<string, unknown>) => ({ jsonrpc: "2.0", id, method, ...(params ? { params } : {}) });

describe("the docs MCP server (in process)", () => {
  it("lists exactly one tool, the library's own, unchanged", async () => {
    const out = (await handle(rpc(1, "tools/list"))) as { result: { tools: { name: string; description: string; inputSchema: unknown }[] } };
    const library = componentDocsTool({ names: Object.keys(analyticsCatalog.components), docs: (n) => componentDocs(analyticsCatalog, n) });
    expect(out.result.tools).toHaveLength(1);
    expect(out.result.tools[0]).toEqual({ name: "component_docs", description: library.description, inputSchema: library.inputSchema });
  });
  it("accepts every component of the catalog, and no other", () => {
    expect(DOCS_NAMES).toEqual(Object.keys(analyticsCatalog.components));
    expect(DOCS_NAMES).toContain("PlanReview");
    expect((DOCS_TOOL_DEFINITION.inputSchema as { properties: { names: { items: { enum: string[] } } } }).properties.names.items.enum).toEqual(DOCS_NAMES);
  });
  it("answers tools/call with the library's docs for a listed component", async () => {
    const out = (await handle(rpc(2, "tools/call", { name: "component_docs", arguments: { names: ["SqlProposal", "PlanReview"] } }))) as { result: { content: { text: string }[]; isError?: boolean } };
    expect(out.result.isError).toBeUndefined();
    expect(out.result.content[0]!.text).toBe(componentDocs(analyticsCatalog, ["SqlProposal", "PlanReview"]));
    expect(out.result.content[0]!.text).toMatch(/^### SqlProposal/);
    expect(out.result.content[0]!.text).toMatch(/^Example: `/m);
  });
  it("answers an unknown component, an empty list and a wrong tool with an error", async () => {
    const unknown = (await handle(rpc(3, "tools/call", { name: "component_docs", arguments: { names: ["Nope"] } }))) as { result: { isError: boolean; content: { text: string }[] } };
    expect(unknown.result.isError).toBe(true);
    expect(unknown.result.content[0]!.text).toMatch(/Not in the catalog: Nope/);
    const empty = (await handle(rpc(4, "tools/call", { name: "component_docs", arguments: { names: [] } }))) as { result: { isError: boolean } };
    expect(empty.result.isError).toBe(true);
    const wrong = (await handle(rpc(5, "tools/call", { name: "get_component_docs", arguments: {} }))) as { error: { code: number } };
    expect(wrong.error.code).toBe(-32602);
  });
  it("sends no instructions, resources or prompts, and says nothing to a notification", async () => {
    const init = (await handle(rpc(6, "initialize", { protocolVersion: "2025-03-26" }))) as { result: Record<string, unknown> };
    expect(init.result.protocolVersion).toBe("2025-03-26");
    expect(init.result.capabilities).toEqual({ tools: {} });
    expect(init.result).not.toHaveProperty("instructions");
    expect(await handle({ jsonrpc: "2.0", method: "notifications/initialized" })).toBeUndefined();
  });
});

describe("the docs MCP server (as a process, over stdio)", () => {
  it("answers initialize, tools/list and tools/call in order, one JSON object per line", async () => {
    const child = spawn(process.execPath, [script], { stdio: ["pipe", "pipe", "inherit"] });
    let out = "";
    child.stdout.on("data", (c) => (out += c));
    const closed = new Promise<void>((resolve) => child.on("close", () => resolve()));
    child.stdin.end([rpc(1, "initialize", { protocolVersion: "2025-06-18" }), { jsonrpc: "2.0", method: "notifications/initialized" }, rpc(2, "tools/list"), rpc(3, "tools/call", { name: "component_docs", arguments: { names: ["ActionReceipt"] } }), rpc(4, "tools/call", { name: "component_docs", arguments: { names: ["Nope"] } })].map((m) => JSON.stringify(m)).join("\n") + "\n");
    await closed;
    const replies = out.trim().split("\n").map((l) => JSON.parse(l) as { id: number; result?: { tools?: unknown[]; content?: { text: string }[]; isError?: boolean } });
    expect(replies.map((r) => r.id)).toEqual([1, 2, 3, 4]);
    expect(replies[1]!.result!.tools).toHaveLength(1);
    expect(replies[2]!.result!.content![0]!.text).toMatch(/^### ActionReceipt/);
    expect(replies[3]!.result!.isError).toBe(true);
  }, 30_000);
});

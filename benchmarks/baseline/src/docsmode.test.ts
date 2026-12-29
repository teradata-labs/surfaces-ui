import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { buildArgs, joinContinuation } from "./claudecode.ts";
import { Ledger } from "./cost.ts";
import { DOCS_TOOL_ID, docsRecord } from "./docs.ts";
import { DOCS_ESTIMATE, estimate } from "./estimate.ts";
import { EVALS } from "./evals.ts";
import { FakeModel } from "./fake.ts";
import { syntheticFixtures } from "./fixtures.ts";
import type { Model, ModelReply, ModelRequest } from "./gateway.ts";
import { compareRequests } from "./ccprobe.ts";
import { docsSection } from "./report.ts";
import { Bench, type Options, plan } from "./runner.ts";
import { Store, type CallRecord } from "./store.ts";

const flagValue = (args: string[], flag: string) => args[args.indexOf(flag) + 1];

describe("arguments in docs mode", () => {
  const plain = buildArgs({ model: "claude-sonnet-5-5", systemPrompt: "S" });
  const docs = buildArgs({ model: "claude-sonnet-5-5", systemPrompt: "S", docs: { mcpConfigFile: "/tmp/x.json" } });
  it("are the plain call's, byte for byte, when the mode is off", () => {
    expect(plain).toContain("--safe-mode");
    expect(plain).not.toContain("--restricted");
    expect(plain).not.toContain("--allowedTools");
    expect(JSON.parse(flagValue(plain, "--mcp-config")!)).toEqual({ mcpServers: {} });
  });
  it("point at the docs server, allow its one tool, and use --restricted in place of --safe-mode", () => {
    expect(flagValue(docs, "--mcp-config")).toBe("/tmp/x.json");
    expect(flagValue(docs, "--allowedTools")).toBe(DOCS_TOOL_ID);
    expect(docs).toContain("--restricted");
    expect(docs).not.toContain("--safe-mode");
  });
  it("keep every other setting and add nothing that skips permissions", () => {
    const strip = (a: string[]) => a.filter((x, i) => ![ "--safe-mode", "--restricted", "--allowedTools", DOCS_TOOL_ID, '{"mcpServers":{}}', "/tmp/x.json"].includes(x) || (x === "--mcp-config" && i < 0));
    expect(strip(docs)).toEqual(strip(plain));
    expect(flagValue(docs, "--tools")).toBe("");
    expect(docs).toContain("--strict-mcp-config");
    expect(flagValue(docs, "--setting-sources")).toBe("");
    for (const bad of ["--dangerously-skip-permissions", "--permission-mode", "--bare", "--settings"]) expect(docs).not.toContain(bad);
  });
});

const row = (type: string, content: unknown, id?: string) => JSON.stringify({ type, message: { ...(id ? { id } : {}), role: type, content } });
describe("joinContinuation with tool calls", () => {
  const user = (t: string) => row("user", t);
  const say = (t: string, id: string) => row("assistant", [{ type: "text", text: t }], id);
  const use = (id: string, mid: string) => row("assistant", [{ type: "tool_use", id, name: DOCS_TOOL_ID, input: { names: ["A"] } }], mid);
  const result = (id: string) => row("user", [{ type: "tool_result", tool_use_id: id, content: "docs" }]);
  it("joins only what was written after the last tool result, not the chatter before a call", () => {
    const t = [user("build"), say("Let me look.", "m1"), use("t1", "m1"), result("t1"), say("```json\n{\"a\":1", "m2"), say("}\n```", "m3")].join("\n");
    expect(joinContinuation(t)).toEqual({ text: "```json\n{\"a\":1}\n```", pieces: 2 });
  });
  it("counts turns by real user messages, so a later turn is found after tool rows", () => {
    const t = [user("build"), say("look", "m1"), use("t1", "m1"), result("t1"), say("BUILD", "m2"), user("edit"), say("EDIT", "m3")].join("\n");
    expect(joinContinuation(t, 0)!.text).toBe("BUILD");
    expect(joinContinuation(t, 1)!.text).toBe("EDIT");
    expect(joinContinuation(t)!.text).toBe("EDIT");
  });
  it("is as it was when there are no tool rows", () => {
    const t = [user("a"), say("one", "m1"), say("two", "m2"), user("b"), say("three", "m3")].join("\n");
    expect(joinContinuation(t, 0)).toEqual({ text: "onetwo", pieces: 2 });
    expect(joinContinuation(t)).toEqual({ text: "three", pieces: 1 });
  });
});

const fixtures = syntheticFixtures();
describe("estimate with the docs tool", () => {
  const chains = plan({ models: ["claude-sonnet-5-5"], sides: ["surfaces", "html"], evals: ["e1"], runs: [1] });
  const run = (docs?: typeof DOCS_ESTIMATE) => estimate({ chains, fixtures, turns: "both", maxTokens: 40000, ...(docs ? { docs } : {}) });
  it("adds cost to the Surfaces rows and leaves the HTML rows alone", () => {
    const off = run();
    const on = run(DOCS_ESTIMATE);
    const key = (e: typeof off, side: string) => e.rows[`claude-sonnet-5-5 / ${side}`]!;
    expect(key(on, "surfaces").expected).toBeGreaterThan(key(off, "surfaces").expected);
    expect(key(on, "surfaces").ceiling).toBeGreaterThan(key(off, "surfaces").ceiling);
    expect(key(on, "html")).toEqual(key(off, "html"));
    expect(key(on, "surfaces").calls).toBe(key(off, "surfaces").calls);
  });
  it("grows with the number of components asked for", () => {
    expect(run({ ...DOCS_ESTIMATE, components: 8 }).generation).toBeGreaterThan(run(DOCS_ESTIMATE).generation);
  });
});

describe("a run in docs mode", () => {
  const seen: ModelRequest[] = [];
  const spy = (ledger: Ledger): Model => {
    const fake = new FakeModel(ledger);
    return { call: (r: ModelRequest): Promise<ModelReply> => (seen.push(r), fake.call(r).then((x) => (r.meta?.docs ? { ...x, docs: { offered: true, isolation: "restricted", calls: 1, errors: 0, names: ["PlanReview"], resultChars: 900, resultTokensEst: 300, perCall: [{ names: ["PlanReview"], resultChars: 900, isError: false }] } } : x))) };
  };
  it("marks only the Surfaces side's requests, and stores the tool use on its records", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "bench-"));
    const ledger = new Ledger(path.join(dir, "ledger.jsonl"), 100);
    const store = new Store(path.join(dir, "calls.json"));
    const options: Options = { label: "t", models: ["claude-sonnet-5-5"], sides: ["surfaces", "html"], evals: [EVALS[0]!.id], runs: [1], maxTokens: 40000, concurrency: 1, workRoot: dir, fixtures, secrets: {}, fake: true, viewerPort: 1, dataPort: 2, judgeModel: "x", turns: "both", docsTool: true };
    await new Bench(options, spy(ledger), ledger, store, () => {}).generate();
    expect(seen.filter((r) => r.meta?.docs).every((r) => r.meta?.side === "surfaces")).toBe(true);
    expect(seen.filter((r) => r.meta?.side === "surfaces").every((r) => r.meta?.docs === true)).toBe(true);
    expect(seen.filter((r) => r.meta?.side === "html").some((r) => r.meta?.docs)).toBe(false);
    expect(store.calls.filter((c) => c.side === "surfaces").every((c) => c.docs?.calls === 1)).toBe(true);
    expect(store.calls.filter((c) => c.side === "html").every((c) => c.docs === undefined)).toBe(true);
  });
  it("records the mode and its isolation, and is null when off", () => {
    expect(docsRecord(false)).toBeNull();
    expect(JSON.stringify(docsRecord(true, { name: "component_docs", description: "d", inputSchema: {} }, ["A"]))).toMatch(/--restricted in place of --safe-mode/);
  });
  it("reports the tool's use in a table", () => {
    const c = { id: "x", side: "surfaces", model: "m", eval: "e1", turn: "build", run: 1, maxTokens: 1, status: "ok", at: "", docs: { offered: true, isolation: "restricted", calls: 2, errors: 0, names: ["A", "B", "A"], resultChars: 600, resultTokensEst: 200, perCall: [] } } as CallRecord;
    const text = docsSection([c]);
    expect(text).toMatch(/\| m \| build \| 1 \| 100% \(1\/1\) \| 3 \| 2 \| 200 \| 0 \|/);
    expect(text).toContain("A (2), B (1)");
  });
});

describe("comparing two requests", () => {
  const body = (extra: Record<string, unknown> = {}) => ({ model: "m", system: [{ text: "s" }], messages: [], tools: [], metadata: { user_id: '{"session_id":"AAA","x":1}' }, ...extra });
  it("ignores the session id and lists every other difference, tools and header included", () => {
    expect(compareRequests({ body: body(), beta: "a" }, { body: { ...body(), metadata: { user_id: '{"session_id":"BBB","x":1}' } }, beta: "a" })).toEqual([]);
    const d = compareRequests({ body: body(), beta: "a" }, { body: { ...body(), tools: [{ name: "t" }], max_tokens: 5 }, beta: "b" });
    expect(d).toEqual(expect.arrayContaining([expect.stringMatching(/^tools: none became t$/), expect.stringMatching(/^max_tokens:/), "anthropic-beta header: a became b"]));
  });
});

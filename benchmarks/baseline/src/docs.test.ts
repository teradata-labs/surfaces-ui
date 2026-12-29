import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { DOCS_SCRIPT, DOCS_TOOL_ID, docsCallsOf, docsConfig, docsRecord, isRealUser, otherToolCalls, writeDocsConfig } from "./docs.ts";

const row = (type: string, content: unknown, extra: Record<string, unknown> = {}, id?: string) => JSON.stringify({ type, ...extra, message: { ...(id ? { id } : {}), role: type, content } });
const user = (text: string) => row("user", text);
const use = (id: string, names: string[], msg = "msg_a") => row("assistant", [{ type: "tool_use", id, name: DOCS_TOOL_ID, input: { names } }], {}, msg);
const result = (id: string, text: string, is_error = false) => row("user", [{ type: "tool_result", tool_use_id: id, content: [{ type: "text", text }], ...(is_error ? { is_error } : {}) }]);
const say = (text: string, msg: string) => row("assistant", [{ type: "text", text }], {}, msg);

// A build that looks up two components in one call, one more in a second call, and answers; then an edit that looks up nothing.
const transcript = [
  user("Build the page."),
  say("I will check the docs first.", "m1"),
  use("t1", ["PlanReview", "SqlProposal"], "m1"),
  result("t1", "a".repeat(2000)),
  use("t2", ["RunHistory"], "m2"),
  result("t2", "b".repeat(700)),
  say("```json\n{}\n```", "m3"),
  user("Now change it."),
  say("```json\n{}\n```", "m4"),
].join("\n");

describe("counting the docs tool from a transcript", () => {
  it("counts the calls of a turn, the names asked for and the size of each result", () => {
    const build = docsCallsOf(transcript, 0);
    expect(build.calls).toBe(2);
    expect(build.names).toEqual(["PlanReview", "SqlProposal", "RunHistory"]);
    expect(build.resultChars).toBe(2700);
    expect(build.resultTokensEst).toBe(900);
    expect(build.perCall.map((c) => c.resultChars)).toEqual([2000, 700]);
    expect(build.errors).toBe(0);
  });
  it("counts the last turn by default and none for a turn that asked for nothing", () => {
    expect(docsCallsOf(transcript).calls).toBe(0);
    expect(docsCallsOf(transcript, 1)).toMatchObject({ calls: 0, names: [], resultChars: 0 });
  });
  it("does not take a tool_result row for a person's message", () => {
    const rows = transcript.split("\n").map((l) => JSON.parse(l));
    expect(rows.filter(isRealUser)).toHaveLength(2);
  });
  it("counts an error result, a result of plain text, and a call that got no result", () => {
    const t = [user("x"), use("e1", ["Nope"]), result("e1", "Not in the catalog: Nope.", true), use("e2", ["Message"], "m9"), row("user", [{ type: "tool_result", tool_use_id: "e2", content: "plain" }])].join("\n");
    expect(docsCallsOf(t)).toMatchObject({ calls: 2, errors: 1, resultChars: 25 + 5 });
    expect(docsCallsOf([user("x"), use("lost", ["Message"])].join("\n"))).toMatchObject({ calls: 1, errors: 1, resultChars: 0 });
  });
  it("counts a tool_use that Claude Code wrote as several rows once", () => {
    const t = [user("x"), use("d1", ["Message"], "same"), use("d1", ["Message"], "same"), result("d1", "ok")].join("\n");
    expect(docsCallsOf(t).calls).toBe(1);
  });
  it("reports any other tool the model called", () => {
    const t = [user("x"), row("assistant", [{ type: "tool_use", id: "b", name: "Bash", input: {} }], {}, "m")].join("\n");
    expect(otherToolCalls(t)).toEqual(["Bash"]);
    expect(otherToolCalls(transcript, 0)).toEqual([]);
  });
});

describe("the MCP configuration", () => {
  it("starts the docs script under node, as the only server", () => {
    const c = docsConfig() as { mcpServers: Record<string, { type: string; command: string; args: string[] }> };
    expect(Object.keys(c.mcpServers)).toEqual(["surfaces_docs"]);
    expect(c.mcpServers.surfaces_docs).toEqual({ type: "stdio", command: process.execPath, args: [DOCS_SCRIPT] });
    expect(DOCS_TOOL_ID).toBe("mcp__surfaces_docs__component_docs");
  });
  it("is written to a file", () => {
    const { file, log } = writeDocsConfig(mkdtempSync(path.join(tmpdir(), "docs-")), undefined, undefined, "one");
    expect(JSON.parse(readFileSync(file, "utf8"))).toEqual(docsConfig(DOCS_SCRIPT, process.execPath, log));
    expect(path.basename(file)).toBe("one.json");
  });
});

describe("what a run records", () => {
  it("is null with the mode off, and the tool's size with it on", () => {
    expect(docsRecord(false)).toBeNull();
    expect(docsRecord(true, { name: "component_docs", description: "abc", inputSchema: { a: 1 } }, ["A", "B"])).toMatchObject({ tool: DOCS_TOOL_ID, sides: ["surfaces", "elements"], names: 2, descriptionChars: 3 });
  });
});

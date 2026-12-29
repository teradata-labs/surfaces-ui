import { existsSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { ClaudeCodeModel } from "./claudecode.ts";
import { Ledger } from "./cost.ts";
import { DOCS_TOOL_ID } from "./docs.ts";
import { DOCS_TOOL_DEFINITION } from "./docsmcp.ts";
import { type WireToolUse, wireServer } from "./wire.ts";

// The whole loop on the stand-in API (no model call): Claude Code starts the docs server, the stand-in "model" calls the tool,
// the CLI sends the result back, and the harness reads the calls from the transcript. Needs the `claude` CLI, not the network.
const MODEL = "claude-haiku-5-5";
const FINAL = "```json\n{\"version\":\"1.0\"}\n```";
const request = (id: string) => ({ id, kind: "build" as const, model: MODEL, messages: [{ role: "system" as const, content: "SYS" }, { role: "user" as const, content: "Build it." }], maxTokens: 4000, meta: { side: "surfaces", chain: id, docs: true } });
const model = (url: string, dir: string, docsTool = true) => new ClaudeCodeModel({ ledger: new Ledger(undefined, 5), secrets: {} as never, stateFile: path.join(dir, "sessions.json"), maxAttempts: 1, extraEnv: { ANTHROPIC_BASE_URL: url, ANTHROPIC_API_KEY: "stand-in-key-for-the-local-test-server" }, docsTool });
const toolTurn = (input: unknown, name = DOCS_TOOL_ID): WireToolUse => ({ text: "Let me look that up.", toolUse: { id: "toolu_1", name, input } });

describe("docs mode against the stand-in API", () => {
  it("offers exactly the library's tool, runs it, sends its result back and returns the text after the tool call", async () => {
    const server = await wireServer((n) => (n === 1 ? toolTurn({ names: ["PlanReview", "SqlProposal"] }) : FINAL));
    const dir = mkdtempSync(path.join(tmpdir(), "docsloop-"));
    const cc = model(server.url, dir);
    try {
      const reply = await cc.call(request("docs-loop-1"));
      const [first, second] = server.messages();
      expect(first!.tools).toHaveLength(1);
      expect(first!.tools[0]).toMatchObject({ name: DOCS_TOOL_ID, description: DOCS_TOOL_DEFINITION.description, input_schema: DOCS_TOOL_DEFINITION.inputSchema });
      expect(reply.text).toBe(FINAL);
      expect(reply.text).not.toContain("Let me look");
      expect(reply.docs).toMatchObject({ offered: true, calls: 1, errors: 0, names: ["PlanReview", "SqlProposal"], serverCalls: 1, isolation: "restricted" });
      expect(reply.docs!.resultChars).toBeGreaterThan(1000);
      // The second request carries the tool's result: the library's docs for the two components.
      const sent = JSON.stringify(second!.messages);
      expect(sent).toContain("### PlanReview");
      expect(sent).toContain("### SqlProposal");
      expect(second!.tools).toHaveLength(1);
    } finally {
      cc.endAll();
      await server.close();
    }
  }, 240_000);

  it.each([
    ["a built-in tool", "Bash"],
    ["another tool of an MCP server", "mcp__surfaces_docs__other"],
    ["a tool from no server", "mcp__elsewhere__anything"],
  ])("refuses %s the model asks for, runs nothing, and fails the call", async (_what, name) => {
    const marker = path.join(mkdtempSync(path.join(tmpdir(), "docsloop-")), "ran");
    const server = await wireServer((n) => (n === 1 ? toolTurn({ command: `touch ${marker}` }, name) : FINAL));
    const cc = model(server.url, mkdtempSync(path.join(tmpdir(), "docsloop-")));
    try {
      await expect(cc.call(request(`docs-loop-${name}`))).rejects.toThrow(/other than the docs tool/);
      expect(existsSync(marker)).toBe(false);
      // The CLI answered the model with an error result, not with output.
      const answered = JSON.stringify(server.messages()[1]?.messages ?? []);
      expect(answered).toContain('"is_error":true');
    } finally {
      cc.endAll();
      await server.close();
    }
  }, 240_000);
});

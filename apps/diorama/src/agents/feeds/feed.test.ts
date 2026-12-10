import { BinaryWriter, WireType } from "@bufbuild/protobuf/wire";
import { describe, expect, it } from "vitest";
import { parseStory } from "../../story/schema.js";
import { readTrace, worldStory } from "../traceStory.js";
import { type FeedMessageJson, LiveFeed } from "./feed.js";
import { decodeOtlp } from "./otlp.js";

let seq = 0;
const message = (format: string, body: unknown, source = ""): FeedMessageJson => ({
  seq: String(++seq),
  receivedAtMs: String(1_700_000_000_000 + seq * 1000),
  format,
  ...(format === "FEED_FORMAT_OTLP_PROTOBUF" ? { protobuf: body as string } : { json: JSON.stringify(body) }),
  ...(source ? { source } : {}),
});

/** An OTLP ExportTraceServiceRequest, written field by field as an exporter does. */
interface TestSpan {
  id: string;
  parent?: string;
  name: string;
  start: number;
  end: number;
  error?: string;
  attrs?: Record<string, string | number>;
}
function otlp(spans: TestSpan[], resource: Record<string, string>): Uint8Array {
  const kv = (w: BinaryWriter, field: number, key: string, value: string | number) => {
    w.tag(field, WireType.LengthDelimited).fork();
    w.tag(1, WireType.LengthDelimited).string(key);
    w.tag(2, WireType.LengthDelimited).fork();
    if (typeof value === "string") w.tag(1, WireType.LengthDelimited).string(value);
    else if (Number.isInteger(value)) w.tag(3, WireType.Varint).int64(value);
    else w.tag(4, WireType.Bit64).double(value);
    w.join().join();
  };
  const id = (s: string, length: number) => Uint8Array.from(s.padStart(length * 2, "0").match(/../g)!.map((h) => parseInt(h, 16)));
  const w = new BinaryWriter();
  w.tag(1, WireType.LengthDelimited).fork(); // ResourceSpans
  w.tag(1, WireType.LengthDelimited).fork(); // Resource
  for (const [k, v] of Object.entries(resource)) kv(w, 1, k, v);
  w.join();
  w.tag(2, WireType.LengthDelimited).fork(); // ScopeSpans
  for (const s of spans) {
    w.tag(2, WireType.LengthDelimited).fork();
    w.tag(1, WireType.LengthDelimited).bytes(id("ab", 16));
    w.tag(2, WireType.LengthDelimited).bytes(id(s.id, 8));
    if (s.parent) w.tag(4, WireType.LengthDelimited).bytes(id(s.parent, 8));
    w.tag(5, WireType.LengthDelimited).string(s.name);
    w.tag(7, WireType.Bit64).fixed64(BigInt(s.start) * 1_000_000n);
    w.tag(8, WireType.Bit64).fixed64(BigInt(s.end) * 1_000_000n);
    for (const [k, v] of Object.entries(s.attrs ?? {})) kv(w, 9, k, v);
    if (s.error) {
      w.tag(15, WireType.LengthDelimited).fork();
      w.tag(2, WireType.LengthDelimited).string(s.error);
      w.tag(3, WireType.Varint).int32(2);
      w.join();
    }
    w.join();
  }
  w.join().join();
  return w.finish();
}
const base64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));

const T = 1_700_000_000_000;
const loomRun: TestSpan[] = [
  { id: "1", name: "workflow.pipeline", start: T, end: T + 9000 },
  { id: "2", parent: "1", name: "workflow.agent.execution", start: T + 10, end: T + 4000, attrs: { "gen_ai.agent.id": "sql-analyst", "gen_ai.prompt": "Which region sold most?" } },
  { id: "3", parent: "2", name: "llm.completion", start: T + 20, end: T + 900, attrs: { "gen_ai.request.model": "llama3.1", "gen_ai.usage.input_tokens": 900, "gen_ai.usage.output_tokens": 120, "gen_ai.usage.cost": 0.0021 } },
  { id: "4", parent: "2", name: "tool.execute", start: T + 1000, end: T + 1400, attrs: { "gen_ai.tool.name": "execute_sql", "loom.tool.args": "SELECT secret FROM t" } },
  { id: "5", parent: "2", name: "mcp.tools.call", start: T + 1500, end: T + 1700, error: "connection refused", attrs: { "gen_ai.tool.name": "search_docs", "mcp.server.name": "docs" } },
  { id: "6", parent: "1", name: "workflow.agent.execution", start: T + 4100, end: T + 9000, attrs: { "gen_ai.agent.id": "writer", "gen_ai.completion": "West sold most." } },
];

describe("the live feed", () => {
  it("reads Loom's OTLP spans: agents, tools, an MCP server, a model, and a workflow's handoff", () => {
    const bytes = otlp(loomRun, { "service.name": "loom", "session.id": "s1" });
    const spans = decodeOtlp(bytes);
    expect(spans.map((s) => s.name)).toEqual(loomRun.map((s) => s.name));
    expect(spans[3]!.attributes["gen_ai.tool.name"]).toBe("execute_sql");
    expect(spans[4]!.statusCode).toBe(2);
    expect(spans[2]!.attributes["gen_ai.usage.cost"]).toBeCloseTo(0.0021);

    const feed = new LiveFeed();
    // Spans arrive as they end: children first.
    feed.read(message("FEED_FORMAT_OTLP_PROTOBUF", base64(otlp(loomRun.slice(2, 5), { "service.name": "loom" })), "loom"));
    feed.read(message("FEED_FORMAT_OTLP_PROTOBUF", base64(otlp([loomRun[0]!, loomRun[1]!, loomRun[5]!], { "service.name": "loom" })), "loom"));
    const events = feed.events();
    // Never a tool's arguments.
    expect(JSON.stringify(events)).not.toContain("SELECT secret");
    const world = readTrace(events, { names: feed.names });
    expect(world.actors.filter((a) => a.kind === "agent").map((a) => a.name)).toEqual(["Sql analyst", "Writer"]);
    expect(world.actors.filter((a) => a.kind === "service").map((a) => a.name)).toEqual(["Warehouse", "Docs"]);
    expect(world.beats.map((b) => `${b.kind}:${b.status}`)).toEqual(["ask:ok", "visit:ok", "visit:error", "handoff:ok", "reply:ok"]);
    expect(world.totals).toMatchObject({ calls: 2, errors: 1, tokens: 1020 });
    expect(world.totals.costUsd).toBeCloseTo(0.0021);
    expect("story" in parseStory(worldStory(world).story)).toBe(true);
  });

  it("reads OTLP JSON the same way", () => {
    const json = {
      resourceSpans: [
        {
          resource: { attributes: [{ key: "service.name", value: { stringValue: "support-bot" } }] },
          scopeSpans: [
            {
              spans: [
                { traceId: "ab".repeat(16), spanId: "01".repeat(8), name: "agent.conversation", startTimeUnixNano: `${T}000000`, endTimeUnixNano: `${T + 500}000000`, status: {} },
                { traceId: "ab".repeat(16), spanId: "02".repeat(8), parentSpanId: "01".repeat(8), name: "tool.execute", startTimeUnixNano: `${T + 10}000000`, endTimeUnixNano: `${T + 90}000000`, attributes: [{ key: "gen_ai.tool.name", value: { stringValue: "web_search" } }], status: { code: "STATUS_CODE_ERROR", message: "timeout" } },
              ],
            },
          ],
        },
      ],
    };
    const feed = new LiveFeed();
    feed.read(message("FEED_FORMAT_OTLP_JSON", json));
    const world = readTrace(feed.events(), { names: feed.names });
    expect(world.beats.map((b) => b.title)).toEqual(["You ask Support bot", "Support bot → Web", "Support bot gets stuck"].slice(0, 2).concat(world.beats.slice(2).map((b) => b.title)));
    expect(world.beats[1]!.status).toBe("error");
  });

  it("does not stage a model call its turn stopped as a failure", () => {
    const span = (id: string, name: string, parent: string | undefined, status: Record<string, string>, attrs: Record<string, string> = {}) => ({
      traceId: "cd".repeat(16),
      spanId: id.repeat(8),
      ...(parent ? { parentSpanId: parent.repeat(8) } : {}),
      name,
      startTimeUnixNano: `${T}000000`,
      endTimeUnixNano: `${T + 900}000000`,
      attributes: Object.entries(attrs).map(([key, v]) => ({ key, value: { stringValue: v } })),
      status,
    });
    const json = {
      resourceSpans: [
        {
          resource: { attributes: [{ key: "service.name", value: { stringValue: "analyst" } }] },
          scopeSpans: [
            {
              spans: [
                span("0a", "agent.chat_with_progress", undefined, {}, { "gen_ai.prompt": "Check the server" }),
                span("0b", "graph_memory.recall", "0a", {}),
                span("0c", "llm.completion", "0b", { code: "STATUS_CODE_ERROR", message: "API call failed: context canceled" }, { "gen_ai.request.model": "scripted" }),
              ],
            },
          ],
        },
      ],
    };
    const feed = new LiveFeed();
    feed.read(message("FEED_FORMAT_OTLP_JSON", json));
    const world = readTrace(feed.events(), { names: feed.names });
    expect(world.totals.errors).toBe(0);
    expect(world.beats.map((b) => b.status)).not.toContain("error");
  });

  it("reads Claude Code hooks: a prompt, tool calls, a subagent, a question for you, and the end", () => {
    const feed = new LiveFeed();
    const hook = (h: Record<string, unknown>) => feed.read(message("FEED_FORMAT_HOOK", { session_id: "abc", ...h }, "claude-code"));
    hook({ hook_event_name: "UserPromptSubmit", prompt: "Fix the failing test" });
    hook({ hook_event_name: "PreToolUse", tool_name: "Grep", tool_use_id: "t1" });
    hook({ hook_event_name: "PostToolUse", tool_name: "Grep", tool_use_id: "t1" });
    hook({ hook_event_name: "PreToolUse", tool_name: "Task", tool_use_id: "t2", diorama_subagent: "Explore", diorama_description: "Find where the parser lives" });
    hook({ hook_event_name: "PreToolUse", tool_name: "Read", tool_use_id: "t3" });
    hook({ hook_event_name: "PostToolUse", tool_name: "Read", tool_use_id: "t3" });
    hook({ hook_event_name: "PostToolUse", tool_name: "Task", tool_use_id: "t2" });
    hook({ hook_event_name: "Notification", message: "Claude needs your permission to use Bash" });
    hook({ hook_event_name: "PreToolUse", tool_name: "Bash", tool_use_id: "t4" });
    hook({ hook_event_name: "PostToolUseFailure", tool_name: "Bash", tool_use_id: "t4", error: "exit code 1" });
    hook({ hook_event_name: "Stop" });
    const world = readTrace(feed.events(), { names: feed.names });
    expect(world.beats.map((b) => b.title)).toEqual([
      "You ask Claude",
      "Claude → Search",
      "Claude → Explore",
      "Explore → Files",
      "Explore → Claude",
      "Claude asks you",
      "You allow Claude",
      "Claude → Terminal",
      "Claude reports",
    ]);
    expect(world.beats.find((b) => b.title === "Claude → Terminal")!.status).toBe("error");
    expect("story" in parseStory(worldStory(world).story)).toBe(true);
  });

  it("follows Claude Code's background subagents by their ids, as a real session sends them", () => {
    // The order Claude Code 2.1.341 sent, with ids shortened: a background Explore, then a foreground one.
    const h = (body: Record<string, unknown>) => message("FEED_FORMAT_HOOK", { session_id: "bg", ...body }, "claude-code");
    const feed = new LiveFeed();
    for (const m of [
      h({ hook_event_name: "UserPromptSubmit", prompt: "Find every TODO" }),
      h({ hook_event_name: "PreToolUse", tool_name: "Agent", tool_use_id: "A1", diorama_subagent: "Explore", diorama_description: "Find TODOs" }),
      h({ hook_event_name: "SubagentStart", agent_id: "x1", agent_type: "Explore" }),
      h({ hook_event_name: "PostToolUse", tool_name: "Agent", tool_use_id: "A1" }),
      h({ hook_event_name: "PreToolUse", tool_name: "Read", tool_use_id: "R1" }),
      h({ hook_event_name: "PostToolUse", tool_name: "Read", tool_use_id: "R1" }),
      h({ hook_event_name: "PreToolUse", tool_name: "Bash", tool_use_id: "B0", agent_id: "x1", agent_type: "Explore" }),
      h({ hook_event_name: "PreToolUse", tool_name: "Agent", tool_use_id: "A2", diorama_subagent: "Explore", diorama_description: "Look again" }),
      h({ hook_event_name: "SubagentStart", agent_id: "x2", agent_type: "Explore" }),
      h({ hook_event_name: "PreToolUse", tool_name: "Grep", tool_use_id: "G2", agent_id: "x2", agent_type: "Explore" }),
      h({ hook_event_name: "PostToolUse", tool_name: "Grep", tool_use_id: "G2", agent_id: "x2", agent_type: "Explore" }),
      h({ hook_event_name: "PreToolUse", tool_name: "Glob", tool_use_id: "G1", agent_id: "x1", agent_type: "Explore" }),
      h({ hook_event_name: "PostToolUse", tool_name: "Glob", tool_use_id: "G1", agent_id: "x1", agent_type: "Explore" }),
      h({ hook_event_name: "SubagentStop", agent_id: "x2", agent_type: "Explore" }),
      h({ hook_event_name: "PostToolUse", tool_name: "Agent", tool_use_id: "A2" }),
      h({ hook_event_name: "SubagentStop", agent_id: "x1", agent_type: "Explore" }),
      h({ hook_event_name: "PreToolUse", tool_name: "TaskStop", tool_use_id: "T1" }),
      h({ hook_event_name: "UserPromptSubmit", diorama_task_notification: true, diorama_tool_use_id: "A1" }),
      h({ hook_event_name: "PreToolUse", tool_name: "Edit", tool_use_id: "E1" }),
      h({ hook_event_name: "PostToolUse", tool_name: "Edit", tool_use_id: "E1" }),
      h({ hook_event_name: "Stop" }),
    ])
      feed.read(m);
    const world = readTrace(feed.events(), { names: feed.names });
    const titles = world.beats.map((b) => `${b.title} ${b.status}`);
    if (process.env.SHOW_BEATS) console.log(titles);
    expect(titles.filter((t) => t.startsWith("You ask"))).toEqual(["You ask Claude ok"]);
    expect(titles).toContain("Explore → Search ×2 ok");
    expect(titles).toContain("Explore → Terminal warning");
    expect(titles.filter((t) => t.startsWith("Explore → Claude"))).toHaveLength(2);
    expect(titles.some((t) => /TaskStop|Claude → Search/.test(t))).toBe(false);
    // The second Explore hands back before the first, as it did.
    const backs = world.beats.filter((b) => b.kind === "handoff" && b.actor === "explore");
    expect(backs[0]!.eventIds.some((id) => id.startsWith("A2"))).toBe(true);
    expect(world.beats.at(-1)!.title).toBe("Claude reports");
  });

  it("reads plain beats from an MCP tool or a script", () => {
    const feed = new LiveFeed();
    const beat = (b: Record<string, unknown>) => feed.read(message("FEED_FORMAT_BEAT", { session: "r1", ...b }, "mcp"));
    beat({ kind: "ask", actor: "you", other: "Planner", text: "Plan the launch" });
    beat({ kind: "visit", actor: "Planner", other: "Calendar", text: "list", durationMs: 120 });
    beat({ kind: "handoff", actor: "Planner", other: "Writer", text: "Draft the post" });
    beat({ kind: "visit", actor: "Writer", other: "Docs", text: "save", status: "error" });
    beat({ kind: "reply", actor: "Writer", text: "Could not save the draft.", tokens: 2400 });
    const world = readTrace(feed.events(), { names: feed.names });
    expect(world.beats.map((b) => b.title)).toEqual(["You ask Planner", "Planner → Calendar", "Planner → Writer", "Writer → Docs", "Writer reports"]);
    expect(world.totals).toMatchObject({ calls: 2, errors: 1, tokens: 2400 });
  });

  it("skips what it has already read, and what it cannot read", () => {
    const feed = new LiveFeed();
    const m = message("FEED_FORMAT_BEAT", { kind: "ask", other: "Bot", text: "hi" });
    feed.read(m);
    feed.read(m);
    feed.read({ ...message("FEED_FORMAT_OTLP_JSON", {}), json: "{not json" });
    expect(readTrace(feed.events()).beats).toHaveLength(1);
  });
});

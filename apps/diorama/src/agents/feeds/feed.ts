import type { JsonRecord, TraceEvent, TraceStatus } from "@surfaces-ui/trace";
import { placeFor } from "../traceStory.js";
import { type AttrValue, type Span, decodeOtlp, parseOtlpJson } from "./otlp.js";

/**
 * A live feed read into trace events, so `readTrace` makes the same story of it as of any recorder's trace. Messages
 * come from Diorama's feed relay (`server/feed.ts`, `desktop/feed.go`) as `FeedMessage`s in their JSON form:
 *
 * - OTLP spans, from Loom or any OpenTelemetry exporter. Loom's span names (`agent.conversation`, `llm.completion`,
 *   `tool.execute`, `mcp.tools.call`, `workflow.*`, `interrupt.send`, `judge.evaluation`, `guardrail.check`) and the
 *   GenAI semantic conventions (`gen_ai.agent.id`, `gen_ai.tool.name`, `gen_ai.usage.*`) decide what each span is.
 * - Claude Code hook payloads: a prompt starts a turn, each tool call is a visit, the Task tool hands over to a
 *   subagent, a notification is a question for you, and Stop ends the turn.
 * - `FeedBeat`s, said plainly by an MCP tool or a script.
 * - Trace events a Surfaces UI recorder wrote, as they are.
 *
 * What is kept is what a trace keeps: names, statuses, timings, token counts and short text. Tool arguments and
 * results are never read, whatever a span or a hook carries.
 */
export interface FeedMessageJson {
  seq: string;
  receivedAtMs: string;
  format: string;
  json?: string;
  protobuf?: string;
  source?: string;
}

const TEXT = 300;
const clip = (v: unknown, max = TEXT) => {
  const s = typeof v === "string" ? v.replace(/\s+/g, " ").trim() : v === undefined || v === null ? "" : String(v);
  return s.length <= max ? s : `${s.slice(0, max - 1)}…`;
};
const n = (v: AttrValue | unknown) => (typeof v === "number" ? v : typeof v === "string" && v.trim() && Number.isFinite(Number(v)) ? Number(v) : 0);
const titled = (s: string) => (s ? s[0]!.toUpperCase() + s.slice(1) : s);
const hexId = (seed: string, length: number) => {
  // A stable id of the right length for a hook or a beat, which carry none of their own.
  let h1 = 0x811c9dc5;
  let out = "";
  for (let round = 0; out.length < length; round++) {
    for (let i = 0; i < seed.length; i++) h1 = Math.imul(h1 ^ seed.charCodeAt(i) ^ round, 0x01000193) >>> 0;
    out += h1.toString(16).padStart(8, "0");
  }
  return out.slice(0, length);
};

export class LiveFeed {
  /** The last feed message read, to ask for what came after it when the stream reconnects. */
  lastSeq = 0;
  /** What to call each agent, by the id its events carry. */
  readonly names: Record<string, string> = {};
  /** Who sent what was read: "loom", "claude-code". */
  readonly sources = new Set<string>();
  private readonly spans = new Map<string, Span>();
  /** Which agent each session is with, when the spans do not say: the page asks Loom. */
  private readonly sessionAgents = new Map<string, string>();
  private readonly own = new Map<string, TraceEvent>();
  private readonly hooks = new Map<string, HookSession>();
  private readonly beatRuns = new Map<string, Map<string, TraceEvent>>();
  private order = 0;
  private version = 0;
  private built: { version: number; events: TraceEvent[] } = { version: -1, events: [] };

  read(message: FeedMessageJson): void {
    const seq = Number(message.seq);
    if (seq && seq <= this.lastSeq) return;
    if (seq) this.lastSeq = seq;
    if (message.source) this.sources.add(message.source);
    const at = Number(message.receivedAtMs) || Date.now();
    try {
      switch (message.format) {
        case "FEED_FORMAT_OTLP_PROTOBUF":
          if (message.protobuf) for (const s of decodeOtlp(Uint8Array.from(atob(message.protobuf), (c) => c.charCodeAt(0)))) this.spans.set(s.spanId, s);
          break;
        case "FEED_FORMAT_OTLP_JSON":
          for (const s of parseOtlpJson(JSON.parse(message.json ?? "{}"))) this.spans.set(s.spanId, s);
          break;
        case "FEED_FORMAT_HOOK":
          this.hook(JSON.parse(message.json ?? "{}") as JsonRecord, at);
          break;
        case "FEED_FORMAT_BEAT":
          this.beat(JSON.parse(message.json ?? "{}") as JsonRecord, at);
          break;
        case "FEED_FORMAT_TRACE_EVENTS": {
          const value = JSON.parse(message.json ?? "[]") as unknown;
          const list = Array.isArray(value) ? value : ((value as { events?: unknown[] })?.events ?? []);
          for (const e of list as TraceEvent[]) if (e && typeof e.id === "string" && typeof e.kind === "string") this.own.set(e.id, { ...e, seq: (e.seq ?? 0) + 0 });
          break;
        }
        default:
          return;
      }
    } catch {
      // A message that cannot be read is skipped; the feed goes on.
      return;
    }
    this.version++;
  }

  /** Sessions whose turns name no agent, for the page to look up. */
  unnamedSessions(): string[] {
    const out = new Set<string>();
    for (const s of this.spans.values()) {
      if (roleOf(s) !== "agent") continue;
      const session = sessionOf(s);
      const named = s.attributes["gen_ai.agent.id"] ?? s.attributes["gen_ai.agent.name"] ?? s.attributes["agent.id"] ?? s.resource["agent.id"];
      if (session && named === undefined && !this.sessionAgents.has(session)) out.add(session);
    }
    return [...out];
  }

  /** Says which agent a session is with. */
  nameSession(session: string, agentId: string): void {
    if (!agentId || this.sessionAgents.get(session) === agentId) return;
    this.sessionAgents.set(session, agentId);
    this.version++;
  }

  clear(): void {
    this.spans.clear();
    this.own.clear();
    this.hooks.clear();
    this.beatRuns.clear();
    this.sources.clear();
    this.version++;
  }

  /** Everything read, as trace events in the order things started. */
  events(): TraceEvent[] {
    if (this.built.version === this.version) return this.built.events;
    const events = [...this.own.values(), ...spanEvents([...this.spans.values()], this.names, this.sessionAgents)].sort((a, b) => a.seq - b.seq);
    this.built = { version: this.version, events };
    return events;
  }

  // -- Claude Code hooks ------------------------------------------------------------------------------------------

  private hook(h: JsonRecord, at: number) {
    const event = String(h.hook_event_name ?? "");
    const session = String(h.session_id ?? "session");
    const s: HookSession = this.hooks.get(session) ?? { turn: undefined, turns: 0, tasks: [], approval: undefined, calls: new Map(), saysWho: false };
    this.hooks.set(session, s);
    this.names.claude = "Claude";
    const runId = clip(h.agent_id, 64);
    if (runId) s.saysWho = true;
    const mainTurn = (): TraceEvent => {
      if (!s.turn) s.turn = this.startTurn(`hook:${session}:${++s.turns}`, hexId(`${session}:${s.turns}`, 32), "claude", "", at);
      return s.turn;
    };
    /** The subagent `agent_id` names, met for the first time if need be (a subagent Claude Code started on its own). */
    const taskFor = (id: string): HookTask => {
      const known = s.tasks.find((t) => t.runId === id);
      if (known) return known;
      const type = clip(h.agent_type || "subagent", 40);
      const agentId = type.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "subagent";
      this.names[agentId] ??= titled(type);
      const parent = mainTurn();
      const handoff = `${id}:handoff`;
      this.own.set(handoff, this.event({ id: handoff, traceId: parent.traceId, kind: "event", name: "handoff", status: "ok", time: at, detail: { from: agentIdOf(parent), to: agentId, text: "Over to you." } }));
      const task: HookTask = { id, turn: this.startTurn(`${id}:turn`, parent.traceId, agentId, "", at), agentId, parent: agentIdOf(parent), runId: id };
      s.tasks.push(task);
      return task;
    };
    /** A subagent is done: it hands back, and calls it left open are closed. */
    const handBack = (task: HookTask, failed: boolean, error?: string) => {
      if (task.stopped) return;
      task.stopped = true;
      closeCalls(task.turn.id);
      this.endTurn(task.turn, at, failed ? "error" : "ok", failed ? error : undefined);
      const back = `${task.id}:back`;
      this.own.set(back, this.event({ id: back, traceId: task.turn.traceId, kind: "event", name: "handoff", status: failed ? "error" : "ok", time: at + 0.5, detail: { from: task.agentId, to: task.parent, text: failed ? "I could not finish." : "Done: here is what I found." } }));
    };
    /** Calls that never heard back (refused, or the turn ended first) stop where they are. */
    const closeCalls = (parentId?: string) => {
      for (const [id, call] of s.calls) {
        if (parentId && call.parentId !== parentId) continue;
        s.calls.delete(id);
        call.status = "warning";
        call.durationMs = Math.max(0, at - call.time);
        call.detail = { ...call.detail, response: {}, error: { message: "It did not finish." } };
        this.version++;
      }
    };
    const turnFor = (): TraceEvent => {
      // Tool calls made while a subagent works are its own: by its id when Claude Code says, else the latest still at work.
      if (runId) return taskFor(runId).turn;
      const task = s.saysWho ? undefined : s.tasks.filter((t) => !t.stopped).at(-1);
      if (task) return task.turn;
      if (!s.turn) s.turn = this.startTurn(`hook:${session}:${++s.turns}`, hexId(`${session}:${s.turns}`, 32), "claude", "", at);
      return s.turn;
    };
    const answer = (allow: boolean) => {
      const asked = s.approval;
      if (!asked) return;
      s.approval = undefined;
      asked.turn.detail = { ...asked.turn.detail, waitingForApproval: false };
      const agentId = String((asked.turn.detail.request as JsonRecord | undefined)?.agentId ?? "claude");
      const id = `${asked.id}:answer`;
      this.own.set(id, this.event({ id, traceId: asked.turn.traceId, kind: "agent", name: "turn: approval", status: "ok", time: at, detail: { request: { agentId, input: { case: "approval", id: asked.id, allow } } } }));
    };
    switch (event) {
      case "UserPromptSubmit": {
        // A background subagent reporting back comes in as a prompt; it is a handoff, not you asking.
        if (h.diorama_task_notification === true || /^\s*<task-notification>/.test(String(h.prompt ?? ""))) {
          const task = s.tasks.find((t) => t.id === h.diorama_tool_use_id && !t.stopped);
          if (task) handBack(task, false);
          break;
        }
        answer(false);
        if (s.turn) this.endTurn(s.turn, at, "ok");
        s.turn = this.startTurn(`hook:${session}:${++s.turns}`, hexId(`${session}:${s.turns}`, 32), "claude", clip(h.prompt, 200), at);
        break;
      }
      case "PreToolUse": {
        answer(true);
        const tool = String(h.tool_name ?? "tool");
        if (HOUSEKEEPING.test(tool)) break;
        const id = String(h.tool_use_id ?? `${session}:${at}`);
        const parent = turnFor();
        if (tool === "Task" || tool === "Agent") {
          // A subagent: Claude hands over, the subagent works, and hands back when the tool returns.
          const type = clip(h.diorama_subagent || "subagent", 40);
          const agentId = type.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "subagent";
          this.names[agentId] = titled(type);
          const handoff = `${id}:handoff`;
          this.own.set(handoff, this.event({ id: handoff, traceId: parent.traceId, kind: "event", name: "handoff", status: "ok", time: at, detail: { from: agentIdOf(parent), to: agentId, text: clip(h.diorama_description || "Over to you.", 140) } }));
          const turn = this.startTurn(`${id}:turn`, parent.traceId, agentId, clip(h.diorama_description, 140), at);
          s.tasks.push({ id, turn, agentId, parent: agentIdOf(parent) });
          break;
        }
        const place = placeFor(tool);
        const call = this.event({ id: `${id}:call`, traceId: parent.traceId, parentId: parent.id, kind: "service", name: `${place}.${tool}`, status: "running", time: at, detail: { request: {}, tool } });
        s.calls.set(id, call);
        this.own.set(call.id, call);
        break;
      }
      case "PostToolUse":
      case "PostToolUseFailure": {
        const id = String(h.tool_use_id ?? "");
        const failed = event === "PostToolUseFailure" || h.is_error === true;
        const task = s.tasks.find((t) => t.id === id);
        if (task) {
          // A subagent that started and has not stopped runs in the background: it hands back when it stops.
          if (task.runId && !task.stopped && !failed) break;
          handBack(task, failed, clip(h.error, 160));
          break;
        }
        const call = s.calls.get(id);
        if (!call) break;
        s.calls.delete(id);
        call.status = failed ? "error" : "ok";
        call.durationMs = Math.max(0, at - call.time);
        call.detail = { ...call.detail, response: {}, ...(failed ? { error: { message: clip(h.error || "it failed", 160) } } : {}) };
        break;
      }
      case "Notification": {
        // "Claude needs your permission to use Bash": a question for you, answered by what happens next.
        const message = clip(h.message, 160);
        if (!/permission|approve|allow|waiting|input/i.test(message)) break;
        const turn = turnFor();
        const id = `${turn.id}:ask:${at}`;
        s.approval = { id, turn };
        turn.detail = { ...turn.detail, approvals: [...((turn.detail.approvals as JsonRecord[] | undefined) ?? []), { id, title: message, seq: at + ++this.order * 1e-6 }], waitingForApproval: true };
        turn.status = "running";
        break;
      }
      case "SubagentStart": {
        // The subagent the latest Task or Agent call started: its tool calls will carry this id.
        if (!runId) break;
        const type = String(h.agent_type ?? "").toLowerCase().replace(/[^a-z0-9]+/g, "-");
        const task = [...s.tasks].reverse().find((t) => !t.runId && !t.stopped && (!type || t.agentId === type)) ?? [...s.tasks].reverse().find((t) => !t.runId && !t.stopped);
        if (task) task.runId = runId;
        else taskFor(runId);
        break;
      }
      case "SubagentStop": {
        const task = runId ? s.tasks.find((t) => t.runId === runId) : undefined;
        if (task) handBack(task, false);
        break;
      }
      case "Stop":
      case "SessionEnd": {
        answer(false);
        closeCalls();
        // Background subagents may still be at work after Claude stops; those that are not are done with.
        for (const t of s.tasks) if (!t.runId || t.stopped) this.endTurn(t.turn, at, "warning");
        s.tasks = s.tasks.filter((t) => t.runId && !t.stopped);
        if (s.turn) this.endTurn(s.turn, at, "ok", undefined, clip(h.diorama_reply || "Done.", 200));
        s.turn = undefined;
        break;
      }
      default:
        break;
    }
  }

  // -- Beats --------------------------------------------------------------------------------------------------------

  private beat(b: JsonRecord, at: number) {
    const session = String(b.session ?? "");
    const run = this.beatRuns.get(session) ?? new Map<string, TraceEvent>();
    this.beatRuns.set(session, run);
    const id = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "agent";
    const actorName = clip(b.actor || "Agent", 40);
    const otherName = clip(b.other, 40);
    const actor = id(actorName);
    this.names[actor] = actorName;
    const status = (["ok", "running", "warning", "error"].includes(String(b.status)) ? String(b.status) : "ok") as TraceStatus;
    const text = clip(b.text, 200);
    const traceId = hexId(`beat:${session}`, 32);
    const key = `beat:${session}:${++this.order}`;
    const turnOf = (agent: string, asked = ""): TraceEvent => {
      let t = run.get(agent);
      if (!t || t.status !== "running") {
        t = this.startTurn(`${key}:turn:${agent}`, traceId, agent, asked, at);
        run.set(agent, t);
      }
      return t;
    };
    const usage: JsonRecord = n(b.tokens) || n(b.costUsd) ? { usage: { inputTokens: n(b.tokens), outputTokens: 0, ...(n(b.costUsd) ? { costUsd: n(b.costUsd) } : {}) } } : {};
    switch (String(b.kind)) {
      case "ask": {
        // Someone asks an agent: you, when no one else is named.
        const to = id(otherName || actorName);
        this.names[to] = otherName || actorName;
        run.get(to) && this.endTurn(run.get(to)!, at, "ok");
        turnOf(to, text);
        break;
      }
      case "handoff": {
        const to = id(otherName || "agent");
        this.names[to] = otherName || "Agent";
        this.own.set(key, this.event({ id: key, traceId, kind: "event", name: "handoff", status, time: at, detail: { from: actor, to, text } }));
        const prev = run.get(actor);
        if (prev && prev.status === "running") this.endTurn(prev, at, "ok");
        turnOf(to, text);
        break;
      }
      case "visit": {
        const turn = turnOf(actor);
        const place = otherName || "Service";
        const ms = n(b.durationMs);
        this.own.set(key, this.event({ id: key, traceId, parentId: turn.id, kind: "service", name: `${place}.${clip(text, 40) || "call"}`, status, time: at - ms, ...(ms ? { durationMs: ms } : {}), detail: { request: {}, response: {}, ...(status === "error" ? { error: { message: text || "it failed" } } : {}) } }));
        break;
      }
      case "approval": {
        const turn = turnOf(actor);
        turn.detail = { ...turn.detail, approvals: [{ id: key, title: text || "May I go ahead?" }], waitingForApproval: status === "running" };
        if (status !== "running") this.endTurn(turn, at, "ok");
        break;
      }
      case "problem": {
        const turn = turnOf(actor);
        this.endTurn(turn, at, "error", text || "something went wrong");
        break;
      }
      default: {
        // A reply, or a note: what the agent says.
        const turn = turnOf(actor);
        turn.detail = { ...turn.detail, ...usage };
        this.endTurn(turn, at, status === "running" ? "ok" : status, undefined, text || "Done.");
      }
    }
  }

  // -- Building events --------------------------------------------------------------------------------------------

  private event(e: Omit<TraceEvent, "seq" | "spanId"> & { spanId?: string }): TraceEvent {
    return { spanId: hexId(e.id, 16), ...e, seq: e.time + ++this.order * 1e-6 } as TraceEvent;
  }

  private startTurn(id: string, traceId: string, agentId: string, text: string, at: number): TraceEvent {
    const turn = this.event({ id, traceId, kind: "agent", name: "turn: text", status: "running", time: at, detail: { request: { agentId, input: { case: "text", text } }, steps: [] } });
    this.own.set(id, turn);
    return turn;
  }

  private endTurn(turn: TraceEvent, at: number, status: TraceStatus, error?: string, text?: string) {
    if (turn.status !== "running" && !turn.detail.waitingForApproval) return;
    turn.status = status;
    turn.durationMs = Math.max(0, at - turn.time);
    turn.detail = { ...turn.detail, ...(text ? { text } : {}), ...(error ? { error: { message: error } } : {}), waitingForApproval: false };
    this.version++;
  }
}

/** A subagent Claude handed work to: the Task or Agent call, and the subagent's own id once it has started. */
interface HookTask {
  id: string;
  turn: TraceEvent;
  agentId: string;
  parent: string;
  /** Claude Code's id for the running subagent (`agent_id` from SubagentStart), which its tool calls carry. */
  runId?: string;
  stopped?: boolean;
}

interface HookSession {
  turn: TraceEvent | undefined;
  turns: number;
  tasks: HookTask[];
  approval: { id: string; turn: TraceEvent } | undefined;
  calls: Map<string, TraceEvent>;
  /** This Claude Code says which subagent each tool call is from (2.1 and later): calls are placed by that, not by order. */
  saysWho: boolean;
}

/**
 * Claude Code's own housekeeping, not work in the world: waiting, stopping a background task, finding a tool. Left out
 * of the story.
 */
const HOUSEKEEPING = /^(TaskStop|TaskOutput|TaskGet|TaskList|KillShell|BashOutput|ScheduleWakeup|Monitor|ToolSearch|ListMcpResourcesTool|ReadMcpResourceTool|EnterPlanMode|ExitPlanMode)$/;

const agentIdOf = (turn: TraceEvent) => String((turn.detail.request as JsonRecord | undefined)?.agentId ?? "agent");

// -- OTLP spans ------------------------------------------------------------------------------------------------------

type SpanRole = "agent" | "model" | "tool" | "group" | "handoff";

/** An agent's turn: Loom's `agent.chat_with_progress` (what its gateway runs), `agent.conversation`, a workflow's step, or a GenAI `invoke_agent`. */
const AGENT_SPANS = /^agent\.(chat|chat_with_progress|conversation|run|turn|stream)$/;
/** A tool, an MCP call, a query, a guardrail or a judge. Everything else a runtime traces (its stores, its queues) is not part of the story. */
const TOOL_SPANS = new Set(["tool.execute", "agent.tool_execution", "mcp.tools.call", "backend.query", "guardrail.check", "judge.evaluation"]);

function roleOf(s: Span): SpanRole {
  const op = String(s.attributes["gen_ai.operation.name"] ?? "");
  if (s.name === "interrupt.send") return "handoff";
  if (AGENT_SPANS.test(s.name) || s.name === "workflow.agent.execution" || op === "invoke_agent") return "agent";
  if (/^llm\./.test(s.name) || /^(chat|text_completion|generate_content)$/.test(op)) return "model";
  if (TOOL_SPANS.has(s.name) || op === "execute_tool" || s.attributes["gen_ai.tool.name"] !== undefined) return "tool";
  return "group";
}

const sessionOf = (s: Span) => {
  const v = s.attributes["session.id"] ?? s.attributes["gen_ai.conversation.id"] ?? s.attributes["loom.session_id"] ?? s.resource["session.id"];
  return v === undefined ? "" : String(v);
};

function agentOf(s: Span, sessions: Map<string, string>): string {
  const named = s.attributes["gen_ai.agent.id"] ?? s.attributes["gen_ai.agent.name"] ?? s.attributes["agent.id"] ?? s.attributes["loom.agent.id"] ?? s.resource["agent.id"];
  if (named !== undefined) return String(named);
  // Loom's turn span names its session, not its agent: the page asks Loom which agent the session is with.
  return sessions.get(sessionOf(s)) ?? String(s.resource["service.name"] ?? "agent");
}

/** Spans as trace events: agents as turns, tools and services as calls, model calls as calls to "Model", workflows as handoffs. */
function spanEvents(spans: Span[], names: Record<string, string>, sessions: Map<string, string>): TraceEvent[] {
  const byId = new Map(spans.map((s) => [s.spanId, s]));
  const out: TraceEvent[] = [];
  const sorted = [...spans].sort((a, b) => a.start - b.start);
  const order = new Map(sorted.map((s, i) => [s.spanId, i]));
  const seq = (s: Span, shift = 0) => s.start + (order.get(s.spanId) ?? 0) * 1e-6 + shift;
  // A call stopped because its turn ended (Loom cancels memory work in the background then) is stopped, not failed.
  const cancelled = (s: Span) => /\bcontext canceled\b|\bcancell?ed\b/i.test(s.statusMessage ?? "");
  const status = (s: Span): TraceStatus => (s.statusCode === 2 ? (cancelled(s) ? "warning" : "error") : s.end ? "ok" : "running");
  const usage = (s: Span): JsonRecord => {
    const a = s.attributes;
    const input = n(a["gen_ai.usage.input_tokens"] ?? a["gen_ai.usage.prompt_tokens"]);
    const output = n(a["gen_ai.usage.output_tokens"] ?? a["gen_ai.usage.completion_tokens"]);
    const cost = n(a["gen_ai.usage.cost"] ?? a["loom.cost.total_usd"] ?? a["llm.cost"]);
    return input || output || cost ? { usage: { inputTokens: input, outputTokens: output, ...(cost ? { costUsd: cost } : {}) } } : {};
  };
  /** Agent spans that have model calls under them carry their usage there; counting it twice would double it. */
  const modelled = new Set<string>();
  for (const s of spans) {
    if (roleOf(s) !== "model" || !Object.keys(usage(s)).length) continue;
    for (let p = s.parentSpanId ? byId.get(s.parentSpanId) : undefined, hops = 0; p && hops < 32; p = p.parentSpanId ? byId.get(p.parentSpanId) : undefined, hops++)
      if (roleOf(p) === "agent") {
        modelled.add(p.spanId);
        break;
      }
  }
  /** The span an event hangs under: the nearest ancestor that is kept (groups are not). */
  const parentOf = (s: Span): string | undefined => {
    for (let p = s.parentSpanId ? byId.get(s.parentSpanId) : undefined, hops = 0; p && hops < 32; p = p.parentSpanId ? byId.get(p.parentSpanId) : undefined, hops++) if (roleOf(p) !== "group") return p.spanId;
    return undefined;
  };
  const base = (s: Span, shift = 0) => ({
    id: s.spanId,
    seq: seq(s, shift),
    time: s.start,
    traceId: s.traceId,
    spanId: s.spanId,
    ...(parentOf(s) ? { parentId: parentOf(s)! } : {}),
    status: status(s),
    ...(s.end ? { durationMs: Math.max(0, s.end - s.start) } : {}),
  });
  // Agents that follow one another in a workflow hand over.
  const lastInGroup = new Map<string, string>();
  for (const s of sorted) {
    const role = roleOf(s);
    const a = s.attributes;
    const failed = (s.statusCode === 2 && !cancelled(s)) || a["loom.success"] === "false" || a["loom.success"] === false;
    const error: JsonRecord = failed ? { error: { message: clip(s.statusMessage || a["exception.message"] || a["error.message"] || "it failed", 160) } } : {};
    if (role === "group") continue;
    if (role === "agent") {
      const agentId = agentOf(s, sessions);
      names[agentId] ??= titled(agentId.replace(/[-_]+/g, " "));
      const group = s.parentSpanId && byId.get(s.parentSpanId) && roleOf(byId.get(s.parentSpanId)!) === "group" ? s.parentSpanId : undefined;
      if (group) {
        const before = lastInGroup.get(group);
        if (before && before !== agentId)
          out.push({ ...base(s, -5e-7), id: `${s.spanId}:handoff`, kind: "event", name: "handoff", status: "ok", detail: { from: before, to: agentId, text: clip(a["loom.workflow.input"] ?? `Over to ${names[agentId]}.`, 140) } });
        lastInGroup.set(group, agentId);
      }
      out.push({
        ...base(s),
        kind: "agent",
        name: "turn: text",
        detail: {
          request: { agentId, input: { case: "text", text: clip(a["gen_ai.prompt"] ?? a["loom.prompt"] ?? a["gen_ai.input.messages"], 200) } },
          ...(s.end && status(s) !== "error" ? { text: clip(a["gen_ai.completion"] ?? a["loom.response"] ?? a["gen_ai.output.messages"] ?? "Done.", 200) } : {}),
          ...(modelled.has(s.spanId) ? {} : usage(s)),
          ...error,
          ...(sessionOf(s) ? { sessionId: sessionOf(s) } : {}),
        },
      });
      continue;
    }
    if (role === "handoff") {
      const from = String(a["loom.interrupt.sender"] ?? agentOf(s, sessions));
      const to = String(a["loom.interrupt.target"] ?? "agent");
      names[to] ??= titled(to.replace(/[-_]+/g, " "));
      out.push({ ...base(s), kind: "event", name: "handoff", detail: { from, to, text: clip(a["loom.interrupt.signal"] ?? "A message", 140) } });
      continue;
    }
    if (role === "model") {
      const model = String(a["gen_ai.request.model"] ?? a["gen_ai.response.model"] ?? "");
      out.push({ ...base(s), kind: "service", name: "Model.completion", detail: { request: (model ? { model } : {}) as JsonRecord, response: {}, ...usage(s), ...error } });
      continue;
    }
    // A tool, an MCP call, a query, a guardrail or a judge: a visit. Never its arguments or its result.
    const tool = String(a["gen_ai.tool.name"] ?? a["loom.tool_name"] ?? a["tool.name"] ?? a["mcp.tool.name"] ?? "");
    const place =
      s.name === "mcp.tools.call" && a["mcp.server.name"]
        ? titled(String(a["mcp.server.name"]))
        : s.name === "guardrail.check"
          ? "Guardrail"
          : s.name === "judge.evaluation"
            ? "Judge"
            : s.name === "backend.query"
              ? "Warehouse"
              : tool
                ? placeFor(tool)
                : titled(s.name.split(".")[0] ?? "Service");
    const verdict = a["loom.judge.verdict"];
    out.push({ ...base(s), ...(failed ? { status: "error" as const } : {}), kind: "service", name: `${place}.${tool || s.name.split(".").slice(1).join(".") || "call"}`, detail: { request: {}, response: (verdict !== undefined ? { verdict: clip(verdict, 30) } : {}) as JsonRecord, ...error } });
  }
  return out;
}

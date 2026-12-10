import type { JsonRecord, TraceEvent, TraceStatus } from "@surfaces-ui/trace";
import { characterLike } from "../story/director.js";
import { THEME_INFO } from "../story/presets.js";
import { type Action, type Character, type Effect, type Light, type Prop, type Shot, type Story, StorySchema } from "../story/schema.js";

/**
 * A trace (`@surfaces-ui/trace` events from any recorder, or a file exported from one) read as a story: every agent
 * becomes a character, every service it calls becomes a building in a small town, the person becomes "You", and every
 * interaction becomes one beat, which becomes one shot. Each beat keeps the ids of the events it shows, so a person can
 * open a shot and see exactly what happened.
 *
 * It reads only what a trace already holds: names, statuses, timings, the text of a turn, step and approval titles. A
 * trace never holds row values or credentials, so neither does the story.
 */
export type BeatKind = "ask" | "handoff" | "visit" | "approval" | "answer" | "reply" | "problem";

export interface Actor {
  /** The character's id in the story. */
  id: string;
  name: string;
  kind: "person" | "agent" | "service";
  /** The agent id or service name as the trace has it. */
  source: string;
}

export interface Beat {
  /** The id of the event it starts from; stable while a run grows. */
  id: string;
  kind: BeatKind;
  /** Who acts: a character id. */
  actor: string;
  /** Who or what they act on: a character id, or a service's actor id for a visit. */
  other?: string;
  title: string;
  caption: string;
  status: TraceStatus;
  /** The events a person sees when they open this beat, in order. */
  eventIds: string[];
  /** For an approval: the id to answer it by. */
  approvalId?: string;
  time: number;
  /** Sorts the beats: the order things happened. */
  order: number;
  /** How much the beat matters: 0 routine (kept short), 1 normal, 2 notable, 3 the moment the run turns on. */
  weight: number;
  /** Why it matters, when it does: what the stage makes a scene of. */
  moment?: Moment;
  /** Routine calls in a row to one place are one beat: how many. */
  repeats?: number;
  durationMs?: number;
  /** Tokens and dollars the turn behind it spent, when the trace says. */
  tokens?: number;
  costUsd?: number;
}

export type Moment = "start" | "failure" | "waiting" | "denied" | "allowed" | "slow" | "costly" | "finish" | "first-visit" | "handoff";

export interface WorldTotals {
  agents: number;
  calls: number;
  errors: number;
  tokens: number;
  costUsd: number;
}

export interface TraceWorld {
  actors: Actor[];
  beats: Beat[];
  /** The task the person gave, from the first turn. */
  task: string;
  totals: WorldTotals;
}

const YOU: Actor = { id: "you", name: "You", kind: "person", source: "person" };
const MAX_AGENTS = 5;

const str = (v: unknown): string => (typeof v === "string" ? v : v === undefined || v === null ? "" : String(v));
const rec = (v: unknown): JsonRecord => (v && typeof v === "object" && !Array.isArray(v) ? (v as JsonRecord) : {});
const clip = (text: string, max: number) => {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length <= max ? flat : `${flat.slice(0, max - 1).replace(/\s+\S*$/, "")}…`;
};
const firstSentence = (text: string, max = 150) => clip(text.split(/(?<=[.!?])\s/)[0] ?? text, max);
const num = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? v : typeof v === "string" && v.trim() && Number.isFinite(Number(v)) ? Number(v) : 0);
const titled = (s: string) => (s ? s[0]!.toUpperCase() + s.slice(1) : s);
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 28) || "x";

export interface ReadOptions {
  /** What to call each agent, by the agent id its turns carry; otherwise the id, in words. */
  names?: Record<string, string>;
}

/** Reads a trace into actors and beats. Events may come in any order; `seq` decides. */
export function readTrace(events: readonly TraceEvent[], options: ReadOptions = {}): TraceWorld {
  const sorted = [...events].sort((a, b) => a.seq - b.seq);
  const byId = new Map(sorted.map((e) => [e.id, e]));
  const actors = new Map<string, Actor>([[YOU.id, YOU]]);
  const agentOf = new Map<string, string>(); // a turn's span id → its agent's character id
  const beats: Beat[] = [];
  const add = (beat: Omit<Beat, "weight">): Beat => {
    const b = { weight: 1, ...beat };
    beats.push(b);
    return b;
  };
  const totals: WorldTotals = { agents: 0, calls: 0, errors: 0, tokens: 0, costUsd: 0 };
  const handedTo = new Map<string, Beat>(); // agent character id → the handoff waiting for its next turn
  let task = "";

  const agentActor = (source: string): string => {
    const known = [...actors.values()].find((a) => a.kind === "agent" && a.source === source);
    if (known) return known.id;
    const agents = [...actors.values()].filter((a) => a.kind === "agent");
    if (agents.length >= MAX_AGENTS) return agents[agents.length - 1]!.id; // more than fit on the stage share the last place
    let id = slug(source);
    if (actors.has(id)) id = `${id}-${actors.size}`;
    actors.set(id, { id, name: options.names?.[source] ?? titled(source.replace(/[-_]+/g, " ")), kind: "agent", source });
    return id;
  };
  const serviceActor = (source: string): string => {
    const id = `svc-${slug(source)}`;
    if (!actors.has(id)) actors.set(id, { id, name: source, kind: "service", source });
    return id;
  };
  /** The agent whose turn an event happened inside, by its parents. */
  const insideAgent = (event: TraceEvent): string | undefined => {
    let at: TraceEvent | undefined = event.parentId ? byId.get(event.parentId) : undefined;
    for (let hops = 0; at && hops < 32; hops++) {
      const agent = agentOf.get(at.id);
      if (agent) return agent;
      at = at.parentId ? byId.get(at.parentId) : undefined;
    }
    return undefined;
  };
  /** Everything recorded inside a span, for the drill-in. */
  const descendants = (root: TraceEvent): TraceEvent[] => {
    const inside = new Set([root.id]);
    const out: TraceEvent[] = [];
    for (const e of sorted) {
      if (e.parentId && inside.has(e.parentId)) {
        inside.add(e.id);
        out.push(e);
      }
    }
    return out;
  };

  for (const e of sorted) {
    const detail = rec(e.detail);
    if (e.kind === "agent") {
      const request = rec(detail.request);
      const input = rec(request.input);
      const actor = agentActor(str(request.agentId) || "agent");
      agentOf.set(e.id, actor);
      const name = actors.get(actor)!.name;
      const inside = descendants(e);
      const lastSeq = Math.max(e.seq, ...inside.map((x) => x.seq));
      const waiting = handedTo.get(actor);
      const usage = rec(detail.usage);
      const tokens = num(usage.inputTokens) + num(usage.outputTokens);
      const costUsd = num(usage.costUsd);
      totals.tokens += tokens;
      totals.costUsd += costUsd;
      if (input.case === "approval") {
        const allow = input.allow === true;
        add({
          id: e.id, kind: "answer", actor: YOU.id, other: actor, status: allow ? "ok" : "warning", time: e.time, order: e.seq,
          title: allow ? `You allow ${name}` : `You stop ${name}`,
          caption: allow ? `You say yes. ${name} carries on.` : `You say no${str(input.reason) ? `: ${clip(str(input.reason), 120)}` : ""}. ${name} stops there.`,
          eventIds: [e.id], approvalId: str(input.id),
        });
      } else if (waiting) {
        waiting.eventIds.push(e.id);
        handedTo.delete(actor);
      } else {
        const text = str(input.text);
        if (!task && text) task = text;
        add({
          id: e.id, kind: "ask", actor: YOU.id, other: actor, status: "ok", time: e.time, order: e.seq,
          title: `You ask ${name}`, caption: text ? `You ask ${name}: “${clip(text, 150)}”` : `You start ${name}.`, eventIds: [e.id],
        });
      }
      // A harness that reports tool calls only as steps of the turn (Loom's stream, a hook feed): each tool call is a visit.
      if (!inside.some((x) => x.kind === "service")) {
        const steps = Array.isArray(detail.steps) ? (detail.steps as JsonRecord[]) : [];
        steps.forEach((step, i) => {
          const tool = str(step.tool);
          if (!tool) return;
          const place = placeFor(tool);
          const failed = step.status === 3 || /fail|error/i.test(str(step.status));
          const running = step.status === 1 || /running/i.test(str(step.status));
          const ms = num(step.durationMs);
          totals.calls++;
          if (failed) totals.errors++;
          add({
            id: `${e.id}:step:${str(step.id) || i}`, kind: "visit", actor, other: serviceActor(place), status: failed ? "error" : running ? "running" : "ok", time: e.time, order: e.seq + 0.1 + i * 0.001,
            title: `${name} → ${place}`,
            caption: failed ? `${name} uses ${tool}, but: ${clip(str(step.detail) || "it fails", 120)}` : running ? `${name} is using ${tool}…` : `${name} uses ${tool}${ms ? ` (${Math.round(ms)} ms)` : ""}${str(step.title) && slug(str(step.title)) !== slug(tool) ? `: ${clip(str(step.title), 90)}` : "."}`,
            eventIds: [e.id], ...(ms ? { durationMs: ms } : {}),
          });
        });
      }
      // What the turn ended with comes after everything it did.
      const approvals = Array.isArray(detail.approvals) ? (detail.approvals as JsonRecord[]) : [];
      approvals.forEach((a, i) => {
        const waitingNow = e.status === "running" || detail.waitingForApproval === true;
        add({
          id: `${e.id}:approval:${i}`, kind: "approval", actor, other: YOU.id, status: waitingNow ? "running" : "ok", time: e.time,
          // A question asked partway through a turn (a harness's permission prompt) says when; otherwise it ends the turn.
          order: num(a.seq) || lastSeq + 0.3 + i * 0.01,
          title: `${name} asks you`, caption: `${name} asks you: ${clip(str(a.title) || "may I go ahead?", 140)}${waitingNow ? " Waiting for your answer." : ""}`,
          eventIds: [e.id], approvalId: str(a.id),
        });
      });
      const error = rec(detail.error);
      if (e.status === "error") {
        add({
          id: `${e.id}:error`, kind: "problem", actor, status: "error", time: e.time, order: lastSeq + 0.5,
          title: `${name} gets stuck`, caption: `${name} gets stuck: ${clip(str(error.message) || "the turn failed", 160)}`, eventIds: [e.id, ...inside.filter((x) => x.kind === "problem").map((x) => x.id)],
        });
      } else if (str(detail.text) && approvals.every((a) => num(a.seq) > 0)) {
        add({
          id: `${e.id}:reply`, kind: "reply", actor, other: YOU.id, status: e.status, time: e.time, order: lastSeq + 0.5,
          title: `${name} reports`, caption: `${name}: “${firstSentence(str(detail.text))}”`,
          eventIds: [e.id, ...inside.filter((x) => x.kind === "message" || x.kind === "component" || x.kind === "state").map((x) => x.id)],
          ...(tokens ? { tokens } : {}), ...(costUsd ? { costUsd } : {}),
        });
      }
      continue;
    }
    if (e.kind === "event" && str(detail.from) && str(detail.to)) {
      // A handoff between agents: `{ from, to, text }` as the crew records it.
      const from = agentActor(str(detail.from));
      const to = agentActor(str(detail.to));
      const beat = add({
        id: e.id, kind: "handoff", actor: from, other: to, status: e.status, time: e.time, order: e.seq,
        title: `${actors.get(from)!.name} → ${actors.get(to)!.name}`,
        caption: `${actors.get(from)!.name} hands over to ${actors.get(to)!.name}: “${clip(str(detail.text), 140)}”`, eventIds: [e.id],
      });
      handedTo.set(to, beat);
      continue;
    }
    if (e.kind === "service") {
      const [service = e.name, method = ""] = e.name.split(".");
      if (/^(model|llm)$/i.test(service)) {
        // A call to the model is thinking, not a visit: it shows as the thinking dots of the turn it is in, and as a beat
        // of its own only when it fails or is slow.
        const usage = rec(detail.usage);
        totals.tokens += num(usage.inputTokens) + num(usage.outputTokens);
        totals.costUsd += num(usage.costUsd);
        const slow = (e.durationMs ?? 0) > 15000;
        if (e.status !== "error" && !slow) continue;
        const actor = insideAgent(e) ?? YOU.id;
        const who = actors.get(actor)!.name;
        if (e.status === "error") totals.errors++;
        add({
          id: e.id, kind: e.status === "error" ? "problem" : "visit", actor, status: e.status, time: e.time, order: e.seq,
          title: e.status === "error" ? `${who} cannot think` : `${who} thinks hard`,
          caption: e.status === "error" ? `${who} asks the model, but: ${clip(str(rec(detail.error).message) || "it fails", 140)}` : `${who} thinks for ${Math.round((e.durationMs ?? 0) / 1000)} s.`,
          eventIds: [e.id], ...(e.durationMs !== undefined ? { durationMs: e.durationMs } : {}),
        });
        continue;
      }
      const building = serviceActor(service);
      const actor = insideAgent(e) ?? YOU.id;
      const who = actors.get(actor)!.name;
      const err = rec(detail.error);
      const timing = e.durationMs !== undefined ? `, ${Math.round(e.durationMs)} ms` : "";
      totals.calls++;
      if (e.status === "error") totals.errors++;
      add({
        id: e.id, kind: "visit", actor, other: building, status: e.status, time: e.time, order: e.seq,
        title: `${who} → ${service}`,
        caption:
          e.status === "error"
            ? `${who} goes to ${service} (${method || "a call"}), but: ${clip(str(err.message) || "it fails", 120)}`
            : e.status === "running"
              ? `${who} is at ${service} (${method || "a call"})…`
              : `${who} visits ${service} (${method || "a call"}${timing})${summary(detail)}`,
        eventIds: [e.id, ...descendants(e).map((x) => x.id)], ...(e.durationMs !== undefined ? { durationMs: e.durationMs } : {}),
      });
      continue;
    }
    if (e.kind === "problem") {
      const actor = insideAgent(e) ?? YOU.id;
      add({
        id: e.id, kind: "problem", actor, status: "error", time: e.time, order: e.seq,
        title: `Trouble: ${clip(e.name, 40)}`, caption: `${actors.get(actor)!.name} runs into trouble: ${clip(str(detail.message) || e.name, 160)}`, eventIds: [e.id],
      });
    }
    // Messages, components and state changes are what an agent drew; they are shown inside its reply.
  }
  beats.sort((a, b) => a.order - b.order);
  // An approval that has been answered is no longer waiting.
  const answered = new Set(beats.filter((b) => b.kind === "answer" && b.approvalId).map((b) => b.approvalId));
  for (const b of beats)
    if (b.kind === "approval" && b.status === "running" && b.approvalId && answered.has(b.approvalId)) {
      b.status = "ok";
      b.caption = b.caption.replace(/ Waiting for your answer\.$/, "");
    }
  // A reply that is handed straight on is one beat: the handoff, which says the same thing.
  const merged: Beat[] = [];
  beats.forEach((b, i) => {
    const next = beats[i + 1];
    if (b.kind === "reply" && next?.kind === "handoff" && next.actor === b.actor) next.eventIds.unshift(...b.eventIds);
    else merged.push(b);
  });
  const shown = compress(merged);
  weigh(shown);
  totals.agents = [...actors.values()].filter((a) => a.kind === "agent").length;
  return { actors: [...actors.values()], beats: shown, task, totals };
}

/** Routine calls in a row, by one agent to one place, that went well: one beat, "×N". */
function compress(beats: Beat[]): Beat[] {
  const out: Beat[] = [];
  for (const b of beats) {
    const last = out.at(-1);
    if (last && b.kind === "visit" && last.kind === "visit" && b.actor === last.actor && b.other === last.other && b.status === "ok" && last.status === "ok") {
      const n = (last.repeats ?? 1) + 1;
      last.repeats = n;
      for (const id of b.eventIds) if (!last.eventIds.includes(id)) last.eventIds.push(id);
      last.durationMs = (last.durationMs ?? 0) + (b.durationMs ?? 0);
      last.title = `${last.title.replace(/ ×\d+$/, "")} ×${n}`;
      last.caption = `${last.caption.replace(/ \(×\d+ in a row\)$/, "")} (×${n} in a row)`;
      continue;
    }
    out.push(b);
  }
  return out;
}

/** How much each beat matters, and why: what the stage turns into a scene. */
function weigh(beats: Beat[]): void {
  const seen = new Set<string>();
  const byPlace = new Map<string, number[]>();
  for (const b of beats) if (b.kind === "visit" && b.other && b.durationMs) byPlace.set(b.other, [...(byPlace.get(b.other) ?? []), b.durationMs / (b.repeats ?? 1)]);
  const median = (xs: number[]) => [...xs].sort((a, c) => a - c)[Math.floor(xs.length / 2)] ?? 0;
  const lastReply = beats.findLastIndex((b) => b.kind === "reply" && b.other === "you");
  let asked = false;
  beats.forEach((b, i) => {
    const set = (weight: number, moment?: Moment) => {
      b.weight = weight;
      if (moment) b.moment = moment;
    };
    if (b.status === "error") return set(3, "failure");
    switch (b.kind) {
      case "ask":
        set(asked ? 1 : 2, asked ? undefined : "start");
        asked = true;
        return;
      case "handoff":
        return set(1, "handoff");
      case "approval":
        return b.status === "running" ? set(3, "waiting") : set(2);
      case "answer":
        return b.status === "ok" ? set(2, "allowed") : set(3, "denied");
      case "problem":
        return set(3, "failure");
      case "reply":
        if (i === lastReply && i >= beats.length - 2 && b.status === "ok") return set(3, "finish");
        if ((b.costUsd ?? 0) > 0.25 || (b.tokens ?? 0) > 50000) return set(2, "costly");
        return set(1);
      case "visit": {
        const place = b.other ?? "";
        const typical = median(byPlace.get(place) ?? []);
        const each = (b.durationMs ?? 0) / (b.repeats ?? 1);
        if (b.status === "running") set(1);
        else if (each > 2000 && byPlace.get(place)!.length > 1 && each > typical * 3) set(2, "slow");
        else if (!seen.has(place)) set(1, "first-visit");
        else set(0);
        seen.add(place);
        return;
      }
    }
  });
}

/**
 * Where a tool call happens, as a building: the same few places whatever the harness calls its tools. An MCP tool
 * (`mcp__server__tool`) goes to its server.
 */
export function placeFor(tool: string): string {
  const mcp = /^mcp__([^_]+(?:_[^_]+)*?)__/.exec(tool);
  if (mcp) return titled(mcp[1]!.replace(/[-_]+/g, " "));
  if (/sql|query|database|db_|warehouse|table/i.test(tool)) return "Warehouse";
  if (/^(bash|shell|exec|run|terminal|command)/i.test(tool)) return "Terminal";
  if (/^(read|edit|write|multiedit|notebook|file|ls$|list_?dir)/i.test(tool)) return "Files";
  if (/^(grep|glob|search|find)/i.test(tool)) return "Search";
  if (/^web|fetch|browse|http/i.test(tool)) return "Web";
  if (/todo|plan|^task(create|update)$/i.test(tool)) return "Planning board";
  return titled(tool.replace(/[-_.]+/g, " ")).slice(0, 24);
}

/** A few words on what a service call returned, from the summary the trace keeps (counts, never values). */
function summary(detail: JsonRecord): string {
  const result = rec(detail.result ?? detail.response);
  const parts: string[] = [];
  for (const [k, v] of Object.entries(result).slice(0, 3)) if (typeof v === "number" || (typeof v === "string" && v.length < 30)) parts.push(`${k} ${v}`);
  return parts.length ? `: ${parts.join(", ")}` : ".";
}

// ---------------------------------------------------------------------------------------------------------------

/** Where a beat sits in the story built from it. */
export interface ShotLink {
  beat: Beat;
  shotIndex: number;
}

export interface WorldStoryOptions {
  /** The first beat shown; a story holds at most 24 shots. Default: the latest 24. */
  from?: number;
  title?: string;
}

const SHOT_MAX = 24;

/** The town: agents in a row, buildings behind them, you at the front. */
export function worldStory(world: TraceWorld, options: WorldStoryOptions = {}): { story: Story; links: ShotLink[]; from: number } {
  const from = Math.max(0, Math.min(options.from ?? world.beats.length - SHOT_MAX, world.beats.length - 1));
  const shown = world.beats.slice(from, from + SHOT_MAX);
  const agents = world.actors.filter((a) => a.kind === "agent");
  const services = world.actors.filter((a) => a.kind === "service");

  const characters: Character[] = [];
  const homes = new Map<string, [number, number]>();
  agents.forEach((a, i) => {
    const x = round((i - (agents.length - 1) / 2) * 2.2);
    const home: [number, number] = [x, 0.4];
    homes.set(a.id, home);
    const like = characterLike(`${a.source} ${a.name}`, i);
    const kind = ROLE_LOOKS.find(([re]) => re.test(a.source))?.[1];
    const look = kind ? characterLike(kind) : like;
    characters.push({ id: a.id, name: a.name, role: i === 0 ? "hero" : "friend", personality: look.personality, body: look.body, colors: look.colors, home });
  });
  const you = characterLike("kid");
  homes.set("you", [-4.2, 3.2]);
  characters.push({ id: "you", name: "You", role: "mentor", personality: "the person the crew works for", body: you.body, colors: { ...you.colors, accent: "#ffd166" }, home: [-4.2, 3.2] });

  const props: Prop[] = [];
  const doors = new Map<string, { at: [number, number]; prop: number }>();
  services.slice(0, 8).forEach((s, i) => {
    const n = Math.min(services.length, 8);
    const x = round((i - (n - 1) / 2) * (n > 5 ? 2 : 2.8));
    const z = i % 2 === 0 ? -4 : -4.8;
    doors.set(s.id, { at: [x, round(z + 2)], prop: props.length });
    props.push({ kind: buildingFor(s.source), at: [x, z], scale: 1.2, color: SERVICE_COLORS[i % SERVICE_COLORS.length], label: clip(s.name, 24) });
  });
  // A little town around them.
  for (const [kind, at] of TOWN) if (props.length < 40) props.push({ kind, at, scale: 0.9 });

  const names = new Map(world.actors.map((a) => [a.id, a.name]));
  const shots: Shot[] = shown.map((beat, i) => beatShot(beat, i, homes, doors, names));
  const links = shown.map((beat, shotIndex) => ({ beat, shotIndex }));
  const story = StorySchema.parse({
    title: clip(options.title ?? (world.task ? `The crew: ${world.task}` : "What the agents did"), 80),
    logline: clip(`${agents.map((a) => a.name).join(", ") || "The agents"} at work${services.length ? `, with ${services.map((s) => s.name).join(", ")}` : ""}.`, 280),
    theme: "city",
    style: { look: "toon", outline: true, stepFps: 0, palette: THEME_INFO.city.palette, light: "day", labels: true },
    characters,
    props,
    shots: shots.length ? shots : [{ id: "waiting", title: "Waiting", duration: 3, framing: "wide", move: "static", caption: "Nothing has happened yet.", actions: [] }],
  });
  return { story, links, from };
}

const ROLE_LOOKS: [RegExp, string][] = [
  [/plan|lead|orchestr|manag|coordinat/i, "wizard"],
  [/research|search|scout|find|retriev/i, "fox"],
  [/analy|math|calc|data|sql|quant/i, "robot"],
  [/writ|author|draft|edit|summar/i, "cat"],
  [/review|critic|check|judge|qa|test/i, "bear"],
  [/support|help|assist/i, "bunny"],
];

function buildingFor(service: string): Prop["kind"] {
  if (/ware|data|db|sql|query|table|source|catalog/i.test(service)) return "tower";
  if (/doc|file|drive|page|note|wiki/i.test(service)) return "house";
  if (/search|web|browse|discover/i.test(service)) return "lamp";
  if (/model|forecast|predict|ml|llm|agent/i.test(service)) return "crystal";
  if (/mail|send|notify|slack|message|chat/i.test(service)) return "tent";
  return "crate";
}

const SERVICE_COLORS = ["#118ab2", "#ef476f", "#06d6a0", "#ffd166", "#8e7dbe", "#f78c6b", "#4cc9f0", "#b5838d"];
const TOWN: [Prop["kind"], [number, number]][] = [
  ["tree", [-7, -2]],
  ["tree", [7, -2.5]],
  ["lamp", [-6.2, 1.8]],
  ["lamp", [6.2, 1.8]],
  ["tree", [-7.4, -6.5]],
  ["tree", [7.4, -6.2]],
];

const round = (v: number) => Math.round(v * 100) / 100;
const toward = (from: [number, number], to: [number, number], u: number): [number, number] => [round(from[0] + (to[0] - from[0]) * u), round(from[1] + (to[1] - from[1]) * u)];
const near = (at: [number, number], from: [number, number], gap: number): [number, number] => {
  const dx = from[0] - at[0];
  const dz = from[1] - at[1];
  const d = Math.hypot(dx, dz) || 1;
  return [round(at[0] + (dx / d) * gap), round(at[1] + (dz / d) * gap)];
};

/** Shot timing by how much a beat matters: routine beats pass quickly, the moments that matter hold. */
const PACE: [walk: number, act: number, back: number][] = [
  [0.8, 0.9, 0.7],
  [1.2, 1.6, 1.1],
  [1.3, 2.4, 1.2],
  [1.4, 3.4, 1.3],
];

type Door = { at: [number, number]; prop: number };

/** One beat as one shot: walk over, do the thing, walk back, so every shot starts with everyone at home. */
function beatShot(beat: Beat, index: number, homes: Map<string, [number, number]>, doors: Map<string, Door>, names: Map<string, string>): Shot {
  const home = homes.get(beat.actor) ?? [0, 0];
  const door = beat.other ? doors.get(beat.other) : undefined;
  const target = beat.other ? (homes.get(beat.other) ?? door?.at) : undefined;
  const actions: Action[] = [];
  const weight = Math.max(0, Math.min(3, beat.weight));
  const [walkThere, act, back] = PACE[weight]!;
  let duration = walkThere + act + back;
  const otherIsCharacter = beat.other !== undefined && homes.has(beat.other);
  // To a character: walk up to them. To a building: go part of the way and send the request over, so the beam between
  // them shows.
  const at = target ? (otherIsCharacter ? near(target, home, 1.1) : toward(home, target, 0.4)) : home;
  const failed = beat.status === "error";
  const waiting = beat.kind === "approval" && beat.status === "running";
  const finish = beat.moment === "finish";

  if (target) actions.push({ character: beat.actor, action: weight === 0 ? "run" : "walk", start: 0, duration: walkThere, to: at });
  const doing: Action["action"] = failed
    ? "fall"
    : beat.kind === "problem"
      ? "shiver"
      : beat.kind === "visit"
        ? beat.status === "running"
          ? "look"
          : weight >= 2
            ? "spin"
            : "hop"
        : beat.kind === "answer"
          ? beat.status === "ok"
            ? "cheer"
            : "wave"
          : finish
            ? "dance"
            : "wave";
  const startAct = target ? walkThere : 0;
  actions.push({ character: beat.actor, action: doing, start: startAct, duration: act });
  if (otherIsCharacter) {
    const reaction: Action["action"] = beat.kind === "answer" ? (beat.status === "ok" ? "hop" : "shiver") : finish ? "cheer" : "look";
    actions.push({ character: beat.other!, action: reaction, start: 0.4, duration: walkThere + act - 0.4, ...(reaction === "look" ? { face: beat.actor } : {}) });
  }
  if (finish) for (const id of homes.keys()) if (id !== beat.actor && id !== beat.other) actions.push({ character: id, action: "cheer", start: startAct + 0.3, duration: act - 0.3 });
  if (waiting) {
    // Waiting for you: they stay, and the shot holds on them.
    duration = walkThere + act + 0.8;
  } else if (target) {
    actions.push({ character: beat.actor, action: "walk", start: walkThere + act, duration: back, to: home });
  } else duration = act + 0.3;

  const effects = beatEffects(beat, { startAct, act, duration, prop: door?.prop, place: beat.other ? (names.get(beat.other) ?? "") : "", characters: homes });
  const light: Light | undefined = failed || beat.kind === "problem" ? "dusk" : beat.kind === "approval" ? "golden" : undefined;
  // The camera: a visit is wide, so the town shows who goes where; the moments that matter are close and push in. A
  // failed visit stays wide, so the building that failed is in frame.
  const framing: Shot["framing"] = beat.kind === "visit" ? "wide" : weight >= 3 && beat.kind === "problem" ? "close" : finish ? "two-shot" : "medium";
  // Waiting holds still on the one waiting; a failure and the finish push in.
  const move: Shot["move"] = weight >= 3 && beat.kind !== "approval" ? "push-in" : weight === 2 && beat.kind !== "visit" ? "orbit" : "static";
  return {
    id: `b${index}-${slug(beat.kind)}`,
    title: clip(beat.title, 60),
    duration: round(duration),
    framing,
    subject: beat.actor,
    move,
    ...(light ? { light } : {}),
    caption: clip(beat.caption, 200),
    actions,
    ...(effects.length ? { effects } : {}),
  };
}

/** What a moment looks like: beams to the building used, sparks and an alarm when it fails, a spotlight while you are waited on, confetti at the end. */
function beatEffects(
  beat: Beat,
  at: { startAct: number; act: number; duration: number; prop: number | undefined; place: string; characters: Map<string, [number, number]> },
): Effect[] {
  const { startAct, act, duration, prop, place } = at;
  const out: Effect[] = [];
  const push = (e: Partial<Effect> & { kind: Effect["kind"] }) => out.push({ start: startAct, duration: act, tone: "info", ...e });
  const onProp = prop !== undefined ? { prop } : {};
  const there = prop !== undefined ? onProp : { character: beat.actor };
  const failed = beat.status === "error" || beat.kind === "problem";

  if (beat.kind === "visit") {
    if (beat.status === "running") push({ kind: "thinking", character: beat.actor });
    else push({ kind: "beam", character: beat.actor, ...onProp, tone: failed ? "bad" : "info" });
    if (!failed && prop !== undefined) push({ kind: "glow", ...onProp, start: startAct + act * 0.4, duration: act * 0.6, tone: beat.moment === "slow" ? "alert" : "good" });
    if (beat.moment === "slow") push({ kind: "banner", tone: "alert", text: clip(`Slow: ${place} took ${Math.round((beat.durationMs ?? 0) / 100) / 10} s`, 60) });
  } else if (beat.kind === "ask" || beat.kind === "handoff" || (beat.kind === "reply" && beat.moment !== "finish")) {
    const thinker = beat.other && at.characters.has(beat.other) && beat.kind !== "reply" ? beat.other : beat.actor;
    push({ kind: "thinking", character: thinker, start: startAct + act * 0.5, duration: act * 0.5 + 0.3 });
  }
  if (failed) {
    push({ kind: "sparks", ...there, start: startAct + 0.2, duration: 1.4, tone: "bad" });
    push({ kind: "smoke", ...there, start: startAct + 0.3, duration: act + 0.6, tone: "bad" });
    push({ kind: "alarm", ...there, tone: "bad" });
    push({ kind: "shake", start: startAct + 0.15, duration: 0.6, tone: "bad" });
    push({ kind: "banner", tone: "bad", text: clip(place && beat.kind === "visit" ? `${place} failed` : beat.title, 60) });
  }
  if (beat.kind === "approval") {
    const waiting = beat.status === "running";
    push({ kind: "spotlight", character: beat.actor, start: waiting ? startAct * 0.5 : startAct, duration: waiting ? duration - startAct * 0.5 : act, tone: "alert" });
    if (waiting) push({ kind: "banner", duration: duration - startAct, tone: "alert", text: "Needs you: waiting for your answer" });
  }
  if (beat.moment === "denied") {
    push({ kind: "banner", tone: "alert", text: "You said no" });
    push({ kind: "glow", character: beat.other ?? beat.actor, tone: "bad" });
  }
  if (beat.moment === "allowed") push({ kind: "glow", character: beat.other ?? beat.actor, tone: "good" });
  if (beat.moment === "costly") push({ kind: "banner", tone: "alert", text: clip(`Costly turn: ${beat.costUsd ? `$${beat.costUsd.toFixed(2)}` : `${Math.round((beat.tokens ?? 0) / 1000)}k tokens`}`, 60) });
  if (beat.moment === "finish") {
    push({ kind: "confetti", character: beat.actor, start: startAct + 0.2, duration: act + 0.4, tone: "good" });
    push({ kind: "banner", tone: "good", text: "Done" });
  }
  return out.slice(0, 12).map((e) => ({ ...e, start: round(Math.max(0, e.start)), duration: round(Math.max(0.2, e.duration)) }));
}

/** Reads a trace someone saved: an array of events, or `{ events }` as a recorder's log is. */
export function parseTraceFile(text: string): TraceEvent[] {
  const value = JSON.parse(text) as unknown;
  const list = Array.isArray(value) ? value : Array.isArray((value as { events?: unknown }).events) ? (value as { events: unknown[] }).events : undefined;
  if (!list) throw new Error("This file is not a trace: it has no list of events.");
  return list.filter((e): e is TraceEvent => !!e && typeof e === "object" && typeof (e as TraceEvent).id === "string" && typeof (e as TraceEvent).seq === "number" && typeof (e as TraceEvent).kind === "string");
}

import type { JsonRecord, TraceEvent, TraceStatus } from "@surfaces-ui/trace";
import { characterLike } from "../story/director.js";
import { THEME_INFO } from "../story/presets.js";
import { type Action, type Character, type Light, type Prop, type Shot, type Story, StorySchema } from "../story/schema.js";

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
}

export interface TraceWorld {
  actors: Actor[];
  beats: Beat[];
  /** The task the person gave, from the first turn. */
  task: string;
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
      if (input.case === "approval") {
        const allow = input.allow === true;
        beats.push({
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
        beats.push({
          id: e.id, kind: "ask", actor: YOU.id, other: actor, status: "ok", time: e.time, order: e.seq,
          title: `You ask ${name}`, caption: text ? `You ask ${name}: “${clip(text, 150)}”` : `You start ${name}.`, eventIds: [e.id],
        });
      }
      // What the turn ended with comes after everything it did.
      const approvals = Array.isArray(detail.approvals) ? (detail.approvals as JsonRecord[]) : [];
      approvals.forEach((a, i) => {
        const waitingNow = e.status === "running" || detail.waitingForApproval === true;
        beats.push({
          id: `${e.id}:approval:${i}`, kind: "approval", actor, other: YOU.id, status: waitingNow ? "running" : "ok", time: e.time, order: lastSeq + 0.3 + i * 0.01,
          title: `${name} asks you`, caption: `${name} asks you: ${clip(str(a.title) || "may I go ahead?", 140)}${waitingNow ? " Waiting for your answer." : ""}`,
          eventIds: [e.id], approvalId: str(a.id),
        });
      });
      const error = rec(detail.error);
      if (e.status === "error") {
        beats.push({
          id: `${e.id}:error`, kind: "problem", actor, status: "error", time: e.time, order: lastSeq + 0.5,
          title: `${name} gets stuck`, caption: `${name} gets stuck: ${clip(str(error.message) || "the turn failed", 160)}`, eventIds: [e.id, ...inside.filter((x) => x.kind === "problem").map((x) => x.id)],
        });
      } else if (str(detail.text) && approvals.length === 0) {
        beats.push({
          id: `${e.id}:reply`, kind: "reply", actor, other: YOU.id, status: e.status, time: e.time, order: lastSeq + 0.5,
          title: `${name} reports`, caption: `${name}: “${firstSentence(str(detail.text))}”`,
          eventIds: [e.id, ...inside.filter((x) => x.kind === "message" || x.kind === "component" || x.kind === "state").map((x) => x.id)],
        });
      }
      continue;
    }
    if (e.kind === "event" && str(detail.from) && str(detail.to)) {
      // A handoff between agents: `{ from, to, text }` as the crew records it.
      const from = agentActor(str(detail.from));
      const to = agentActor(str(detail.to));
      const beat: Beat = {
        id: e.id, kind: "handoff", actor: from, other: to, status: e.status, time: e.time, order: e.seq,
        title: `${actors.get(from)!.name} → ${actors.get(to)!.name}`,
        caption: `${actors.get(from)!.name} hands over to ${actors.get(to)!.name}: “${clip(str(detail.text), 140)}”`, eventIds: [e.id],
      };
      beats.push(beat);
      handedTo.set(to, beat);
      continue;
    }
    if (e.kind === "service") {
      const [service = e.name, method = ""] = e.name.split(".");
      const building = serviceActor(service);
      const actor = insideAgent(e) ?? YOU.id;
      const who = actors.get(actor)!.name;
      const err = rec(detail.error);
      const timing = e.durationMs !== undefined ? `, ${Math.round(e.durationMs)} ms` : "";
      beats.push({
        id: e.id, kind: "visit", actor, other: building, status: e.status, time: e.time, order: e.seq,
        title: `${who} → ${service}`,
        caption:
          e.status === "error"
            ? `${who} goes to ${service} (${method || "a call"}), but: ${clip(str(err.message) || "it fails", 120)}`
            : e.status === "running"
              ? `${who} is at ${service} (${method || "a call"})…`
              : `${who} visits ${service} (${method || "a call"}${timing})${summary(detail)}`,
        eventIds: [e.id, ...descendants(e).map((x) => x.id)],
      });
      continue;
    }
    if (e.kind === "problem") {
      const actor = insideAgent(e) ?? YOU.id;
      beats.push({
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
  return { actors: [...actors.values()], beats: merged, task };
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
  const doors = new Map<string, [number, number]>();
  services.slice(0, 8).forEach((s, i) => {
    const n = Math.min(services.length, 8);
    const x = round((i - (n - 1) / 2) * (n > 5 ? 2 : 2.8));
    const z = i % 2 === 0 ? -4 : -4.8;
    props.push({ kind: buildingFor(s.source), at: [x, z], scale: 1.2, color: SERVICE_COLORS[i % SERVICE_COLORS.length] });
    doors.set(s.id, [x, round(z + 2)]);
  });
  // A little town around them.
  for (const [kind, at] of TOWN) if (props.length < 40) props.push({ kind, at, scale: 0.9 });

  const shots: Shot[] = shown.map((beat, i) => beatShot(beat, i, homes, doors));
  const links = shown.map((beat, shotIndex) => ({ beat, shotIndex }));
  const story = StorySchema.parse({
    title: clip(options.title ?? (world.task ? `The crew: ${world.task}` : "What the agents did"), 80),
    logline: clip(`${agents.map((a) => a.name).join(", ") || "The agents"} at work${services.length ? `, with ${services.map((s) => s.name).join(", ")}` : ""}.`, 280),
    theme: "city",
    style: { look: "toon", outline: true, stepFps: 0, palette: THEME_INFO.city.palette, light: "day" },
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
const near = (at: [number, number], from: [number, number], gap: number): [number, number] => {
  const dx = from[0] - at[0];
  const dz = from[1] - at[1];
  const d = Math.hypot(dx, dz) || 1;
  return [round(at[0] + (dx / d) * gap), round(at[1] + (dz / d) * gap)];
};

/** One beat as one shot: walk over, do the thing, walk back, so every shot starts with everyone at home. */
function beatShot(beat: Beat, index: number, homes: Map<string, [number, number]>, doors: Map<string, [number, number]>): Shot {
  const home = homes.get(beat.actor) ?? [0, 0];
  const target = beat.other ? (homes.get(beat.other) ?? doors.get(beat.other)) : undefined;
  const actions: Action[] = [];
  const walkThere = 1.3;
  const act = 1.7;
  const back = 1.2;
  let duration = walkThere + act + back;
  const otherIsCharacter = beat.other !== undefined && homes.has(beat.other);
  const at = target ? (otherIsCharacter ? near(target, home, 1.1) : target) : home;

  if (target) actions.push({ character: beat.actor, action: "walk", start: 0, duration: walkThere, to: at });
  const doing: Action["action"] =
    beat.status === "error" ? "fall" : beat.kind === "problem" ? "shiver" : beat.kind === "visit" ? (beat.status === "running" ? "look" : "hop") : beat.kind === "answer" ? (beat.status === "ok" ? "cheer" : "wave") : beat.kind === "approval" ? "wave" : beat.kind === "reply" ? "wave" : "wave";
  const startAct = target ? walkThere : 0;
  actions.push({ character: beat.actor, action: doing, start: startAct, duration: act, ...(doing === "fall" ? {} : {}) });
  if (otherIsCharacter) {
    const reaction: Action["action"] = beat.kind === "answer" ? (beat.status === "ok" ? "hop" : "shiver") : beat.kind === "approval" && beat.status === "running" ? "look" : "look";
    actions.push({ character: beat.other!, action: reaction, start: 0.4, duration: walkThere + act - 0.4, ...(reaction === "look" ? { face: beat.actor } : {}) });
  }
  if (beat.status === "running" && beat.kind === "approval") {
    // Waiting for you: they stay, and the shot holds on them.
    duration = walkThere + act + 0.8;
  } else if (target) {
    actions.push({ character: beat.actor, action: "walk", start: walkThere + act, duration: back, to: home });
  } else duration = act + 0.3;

  const light: Light | undefined = beat.status === "error" ? "dusk" : beat.kind === "approval" ? "golden" : undefined;
  return {
    id: `b${index}-${slug(beat.kind)}`,
    title: clip(beat.title, 60),
    duration: round(duration),
    // A visit is wide, so the town shows who goes to which building; otherwise medium on the one acting, who walks up
    // to whoever they deal with, so both are in frame.
    framing: beat.kind === "visit" ? "wide" : "medium",
    subject: beat.actor,
    move: "static",
    ...(light ? { light } : {}),
    caption: clip(beat.caption, 200),
    actions,
  };
}

/** Reads a trace someone saved: an array of events, or `{ events }` as a recorder's log is. */
export function parseTraceFile(text: string): TraceEvent[] {
  const value = JSON.parse(text) as unknown;
  const list = Array.isArray(value) ? value : Array.isArray((value as { events?: unknown }).events) ? (value as { events: unknown[] }).events : undefined;
  if (!list) throw new Error("This file is not a trace: it has no list of events.");
  return list.filter((e): e is TraceEvent => !!e && typeof e === "object" && typeof (e as TraceEvent).id === "string" && typeof (e as TraceEvent).seq === "number" && typeof (e as TraceEvent).kind === "string");
}

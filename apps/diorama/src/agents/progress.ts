import { create, fromJsonString, toJsonString } from "@bufbuild/protobuf";
import { AgentProgressSchema, DeviceTallySchema, MemberTallySchema } from "@surfaces-ui/proto";
import type { Beat, TraceWorld } from "./traceStory.js";

/**
 * Points, levels and badges for the crew and for You: the more the agents are used, the further they come. It is
 * built to reward and never to nag. Points only go up: a failure costs nothing, and bouncing back from one earns
 * more. There are no streaks, no daily targets, and no ranking of one person against another.
 *
 * It reads beats, nothing else, so it holds what a beat holds: who, what kind, whether it worked. Each beat counts
 * once (by its id), however often a run is replayed or a live run is read again.
 */

export interface Level {
  name: string;
  points: number;
}

/** The ranks, from the first task on. The index is the rank `worldStory` dresses by (a scarf from Pro). */
export const LEVELS: readonly Level[] = [
  { name: "Newcomer", points: 0 },
  { name: "Helper", points: 50 },
  { name: "Regular", points: 150 },
  { name: "Pro", points: 400 },
  { name: "Expert", points: 1000 },
  { name: "Legend", points: 2500 },
];

export const BADGES = {
  "first-task": { name: "First task", about: "Handled a first task from start to end." },
  "bounced-back": { name: "Bounced back", about: "Got going again after something failed." },
  "team-player": { name: "Team player", about: "Handed work to another agent, or took it on, five times." },
  careful: { name: "Careful", about: "Asked before doing something that needed a yes." },
  "busy-bee": { name: "Busy bee", about: "Used tools and services fifty times." },
  delegator: { name: "Good delegator", about: "Handed ten tasks to the crew." },
  fixer: { name: "Fixer", about: "Got something that was broken working again." },
} as const;

export type BadgeId = keyof typeof BADGES;

/** How many points each thing earns. A failure earns nothing and takes nothing away. */
export const POINTS = {
  task: 10,
  visit: 5,
  handoff: 3,
  careful: 2,
  bouncedBack: 8,
  finish: 20,
  youAsk: 5,
  youAnswer: 3,
  fixed: 8,
} as const;

export interface Member {
  points: number;
  badges: BadgeId[];
  /** Counts the badges are earned by. */
  tasks: number;
  visits: number;
  handoffs: number;
  /** A failure not yet followed by something that worked. */
  stumbled: boolean;
}

/**
 * Progress as the page holds it. It is stored and moved as `AgentProgress` (`proto/surfaces/v1/progress.proto`): each
 * device adds only to its own tallies, so copies from a browser, the desktop app and a phone merge without losing or
 * doubling anything.
 */
export interface Progress {
  /** Totals over every device, by the agent's id as the trace names it (`Actor.source`), and "you": what ranks, badges and the town read. Derived from `devices`. */
  members: Record<string, Member>;
  /** This device's id. */
  device: string;
  /** Each device's own tallies. */
  devices: Record<string, { members: Record<string, Member>; updatedAtMs: number }>;
  /** When `broken` last changed. */
  brokenChangedAtMs?: number;
  /** The beat ids already counted, newest last; capped so it never grows without end. */
  counted: string[];
  /** Places (service names as the trace has them) whose last call failed: the next one that works fixes them. */
  broken?: string[];
}

/** Something to celebrate, shown on the beat it came from. */
export interface Award {
  beatId: string;
  who: string;
  /** A rank reached, or a badge earned. */
  kind: "level" | "badge";
  text: string;
}

const COUNTED_MAX = 5000;

export const emptyProgress = (device = deviceId()): Progress => ({ members: {}, device, devices: {}, counted: [], broken: [] });

const clone = (members: Record<string, Member>): Record<string, Member> => Object.fromEntries(Object.entries(members).map(([k, m]) => [k, { ...m, badges: [...m.badges] }]));

/** Sums every device's tallies: points and counts add up, badges are kept once, a stumble on any device counts. */
export function totalsOf(devices: Progress["devices"]): Record<string, Member> {
  const out: Record<string, Member> = {};
  for (const { members } of Object.values(devices)) {
    for (const [key, m] of Object.entries(members)) {
      const t = (out[key] ??= emptyMember());
      t.points += m.points;
      t.tasks += m.tasks;
      t.visits += m.visits;
      t.handoffs += m.handoffs;
      t.stumbled ||= m.stumbled;
      for (const b of m.badges) if (!t.badges.includes(b)) t.badges.push(b);
    }
  }
  return out;
}

/**
 * Two copies as one: for every device, member and count the larger value (each device only ever adds to its own),
 * the beats counted on either, and the broken places of whichever changed them last. Keeps `mine`'s device id.
 */
export function mergeProgress(mine: Progress, theirs: Progress): Progress {
  const devices: Progress["devices"] = {};
  for (const id of new Set([...Object.keys(mine.devices), ...Object.keys(theirs.devices)])) {
    const a = mine.devices[id];
    const b = theirs.devices[id];
    const members: Record<string, Member> = {};
    for (const key of new Set([...Object.keys(a?.members ?? {}), ...Object.keys(b?.members ?? {})])) {
      const x = a?.members[key] ?? emptyMember();
      const y = b?.members[key] ?? emptyMember();
      const newer = (b?.updatedAtMs ?? 0) > (a?.updatedAtMs ?? 0) ? y : x;
      members[key] = {
        points: Math.max(x.points, y.points),
        tasks: Math.max(x.tasks, y.tasks),
        visits: Math.max(x.visits, y.visits),
        handoffs: Math.max(x.handoffs, y.handoffs),
        badges: [...new Set([...x.badges, ...y.badges])],
        stumbled: newer.stumbled,
      };
    }
    devices[id] = { members, updatedAtMs: Math.max(a?.updatedAtMs ?? 0, b?.updatedAtMs ?? 0) };
  }
  const seen = new Set<string>();
  const counted = [...mine.counted, ...theirs.counted].filter((id) => !seen.has(id) && (seen.add(id), true)).slice(-COUNTED_MAX);
  const theirsNewer = (theirs.brokenChangedAtMs ?? 0) > (mine.brokenChangedAtMs ?? 0);
  const broken = theirsNewer ? (theirs.broken ?? []) : (mine.broken ?? []);
  const changed = Math.max(mine.brokenChangedAtMs ?? 0, theirs.brokenChangedAtMs ?? 0);
  return { device: mine.device, devices, members: totalsOf(devices), counted, broken: [...broken], ...(changed ? { brokenChangedAtMs: changed } : {}) };
}

/** Everything the crew and You have earned together: what the town is built from. */
export const teamPoints = (progress: Progress) => Object.values(progress.members).reduce((n, m) => n + m.points, 0);
const emptyMember = (): Member => ({ points: 0, badges: [], tasks: 0, visits: 0, handoffs: 0, stumbled: false });

export function rankOf(points: number): number {
  let rank = 0;
  LEVELS.forEach((level, i) => {
    if (points >= level.points) rank = i;
  });
  return rank;
}

/** How far through the current rank: 0 to 1, and 1 at the top. */
export function towardNext(points: number): { rank: number; level: Level; next?: Level; share: number } {
  const rank = rankOf(points);
  const level = LEVELS[rank]!;
  const next = LEVELS[rank + 1];
  return { rank, level, next, share: next ? (points - level.points) / (next.points - level.points) : 1 };
}

/**
 * Counts the beats not counted yet. A beat still running is left for later. Returns a new `Progress` and what to
 * celebrate. Keys are the trace's own agent ids, so an agent keeps its points from one run to the next.
 */
export function countBeats(progress: Progress, world: TraceWorld): { progress: Progress; awards: Award[]; gains: Record<string, number> } {
  const gains: Record<string, number> = {};
  const broken = new Set(progress.broken ?? []);
  const seen = new Set(progress.counted);
  // Totals decide ranks and badges; what is earned here is added to this device's own tally too.
  const members = clone(progress.members);
  const own = clone(progress.devices[progress.device]?.members ?? {});
  const counted = [...progress.counted];
  const awards: Award[] = [];
  const keyOf = new Map(world.actors.map((a) => [a.id, a.kind === "person" ? "you" : a.source]));
  const agentIds = new Set(world.actors.filter((a) => a.kind === "agent" || a.kind === "person").map((a) => a.id));

  const give = (beat: Beat, id: string | undefined, points: number, change?: (m: Member) => void) => {
    if (!id || !agentIds.has(id)) return;
    const key = keyOf.get(id) ?? id;
    const m = (members[key] ??= emptyMember());
    const o = (own[key] ??= emptyMember());
    const before = rankOf(m.points);
    m.points += points;
    o.points += points;
    gains[beat.id] = (gains[beat.id] ?? 0) + points;
    change?.(m);
    change?.(o);
    const after = rankOf(m.points);
    if (after > before) awards.push({ beatId: beat.id, who: id, kind: "level", text: `${nameOf(world, id)} is now ${LEVELS[after]!.name}` });
  };
  const badge = (beat: Beat, id: string | undefined, b: BadgeId, earned: (m: Member) => boolean) => {
    if (!id || !agentIds.has(id)) return;
    const m = members[keyOf.get(id) ?? id];
    if (!m || m.badges.includes(b) || !earned(m)) return;
    m.badges.push(b);
    const o = (own[keyOf.get(id) ?? id] ??= emptyMember());
    if (!o.badges.includes(b)) o.badges.push(b);
    awards.push({ beatId: beat.id, who: id, kind: "badge", text: `${nameOf(world, id)} earned ${BADGES[b].name}` });
  };

  for (const beat of world.beats) {
    if (seen.has(beat.id) || beat.status === "running") continue;
    seen.add(beat.id);
    counted.push(beat.id);
    const failed = beat.status === "error" || beat.kind === "problem";
    const place = beat.kind === "visit" && beat.other ? (keyOf.get(beat.other) ?? beat.other) : undefined;
    if (place && failed) broken.add(place);
    if (place && !failed && broken.has(place)) {
      broken.delete(place);
      give(beat, beat.actor, POINTS.fixed);
      badge(beat, beat.actor, "fixer", () => true);
    }
    const member = members[keyOf.get(beat.actor) ?? beat.actor];
    if (failed) {
      // Nothing is taken away; the next thing that works is worth more.
      give(beat, beat.actor, 0, (m) => (m.stumbled = true));
      continue;
    }
    if (member?.stumbled) {
      give(beat, beat.actor, POINTS.bouncedBack, (m) => (m.stumbled = false));
      badge(beat, beat.actor, "bounced-back", () => true);
    }
    switch (beat.kind) {
      case "ask":
        give(beat, beat.actor, POINTS.youAsk, (m) => (m.handoffs += 1));
        badge(beat, beat.actor, "delegator", (m) => m.handoffs >= 10);
        break;
      case "visit":
        give(beat, beat.actor, POINTS.visit * Math.max(1, beat.repeats ?? 1), (m) => (m.visits += Math.max(1, beat.repeats ?? 1)));
        badge(beat, beat.actor, "busy-bee", (m) => m.visits >= 50);
        break;
      case "handoff":
        for (const id of [beat.actor, beat.other]) {
          give(beat, id, POINTS.handoff, (m) => (m.handoffs += 1));
          badge(beat, id, "team-player", (m) => m.handoffs >= 5);
        }
        break;
      case "approval":
        give(beat, beat.actor, POINTS.careful);
        badge(beat, beat.actor, "careful", () => true);
        break;
      case "answer":
        give(beat, beat.actor, POINTS.youAnswer);
        break;
      case "reply":
        give(beat, beat.actor, POINTS.task + (beat.moment === "finish" ? POINTS.finish : 0), (m) => (m.tasks += 1));
        badge(beat, beat.actor, "first-task", (m) => m.tasks >= 1);
        break;
    }
  }
  const now = Date.now();
  const brokenList = [...broken].slice(-50);
  const brokenChanged = brokenList.join("\n") !== (progress.broken ?? []).join("\n");
  const devices = { ...progress.devices, [progress.device]: { members: own, updatedAtMs: now } };
  const brokenChangedAtMs = brokenChanged ? now : progress.brokenChangedAtMs;
  return {
    progress: { members, device: progress.device, devices, counted: counted.slice(-COUNTED_MAX), broken: brokenList, ...(brokenChangedAtMs ? { brokenChangedAtMs } : {}) },
    awards,
    gains,
  };
}

function nameOf(world: TraceWorld, id: string): string {
  return world.actors.find((a) => a.id === id)?.name ?? id;
}

const KEY = "diorama.progress.v2";
const OLD_KEY = "diorama.progress.v1";
const DEVICE_KEY = "diorama.device";

/** This device's id: made once, kept in this browser. */
export function deviceId(): string {
  try {
    const known = localStorage.getItem(DEVICE_KEY);
    if (known) return known;
    const made = `web-${globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}`}`;
    localStorage.setItem(DEVICE_KEY, made);
    return made;
  } catch {
    return "this-device";
  }
}

/** Progress as `AgentProgress` JSON (proto3 JSON): what is kept in the browser, saved to a file and moved between devices. */
export function progressJson(progress: Progress): string {
  const message = create(AgentProgressSchema, {
    devices: Object.fromEntries(
      Object.entries(progress.devices).map(([id, d]) => [
        id,
        create(DeviceTallySchema, {
          updatedAtMs: BigInt(Math.round(d.updatedAtMs)),
          members: Object.fromEntries(Object.entries(d.members).map(([key, m]) => [key, create(MemberTallySchema, { points: m.points, badges: m.badges, tasks: m.tasks, visits: m.visits, handoffs: m.handoffs, stumbled: m.stumbled })])),
        }),
      ]),
    ),
    countedBeats: progress.counted,
    brokenPlaces: progress.broken ?? [],
    brokenChangedAtMs: BigInt(Math.round(progress.brokenChangedAtMs ?? 0)),
  });
  return toJsonString(AgentProgressSchema, message);
}

/** Reads `AgentProgress` JSON as this device's progress. Throws with a reason a person can read. */
export function parseProgress(text: string, device = deviceId()): Progress {
  let message;
  try {
    message = fromJsonString(AgentProgressSchema, text, { ignoreUnknownFields: true });
  } catch (e) {
    throw new Error(`This is not Diorama progress: ${(e as Error).message}`);
  }
  const known = new Set(Object.keys(BADGES));
  const devices: Progress["devices"] = Object.fromEntries(
    Object.entries(message.devices).map(([id, d]) => [
      id,
      {
        updatedAtMs: Number(d.updatedAtMs),
        members: Object.fromEntries(
          Object.entries(d.members).map(([key, m]) => [key, { points: m.points, badges: m.badges.filter((b): b is BadgeId => known.has(b)), tasks: m.tasks, visits: m.visits, handoffs: m.handoffs, stumbled: m.stumbled }]),
        ),
      },
    ]),
  );
  const changed = Number(message.brokenChangedAtMs);
  return { device, devices, members: totalsOf(devices), counted: message.countedBeats.slice(-COUNTED_MAX), broken: message.brokenPlaces, ...(changed ? { brokenChangedAtMs: changed } : {}) };
}

/** Kept in this browser as `AgentProgress` JSON. Progress kept by the first version (totals only) becomes this device's. */
export function loadProgress(): Progress {
  const device = deviceId();
  try {
    const text = localStorage.getItem(KEY);
    if (text) return parseProgress(text, device);
    const old = JSON.parse(localStorage.getItem(OLD_KEY) ?? "null") as { members?: Record<string, Member>; counted?: string[]; broken?: string[] } | null;
    if (old?.members && Array.isArray(old.counted)) {
      const devices = { [device]: { members: clone(old.members), updatedAtMs: Date.now() } };
      return { device, devices, members: totalsOf(devices), counted: old.counted, broken: old.broken ?? [] };
    }
  } catch {
    // A broken value starts afresh.
  }
  return emptyProgress(device);
}

export function saveProgress(progress: Progress): void {
  try {
    localStorage.setItem(KEY, progressJson(progress));
    localStorage.removeItem(OLD_KEY);
  } catch {
    // Storage full or blocked: progress lasts for this visit.
  }
}

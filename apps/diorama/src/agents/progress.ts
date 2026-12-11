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

export interface Progress {
  /** By the agent's id as the trace names it (`Actor.source`), and "you". */
  members: Record<string, Member>;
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

export const emptyProgress = (): Progress => ({ members: {}, counted: [], broken: [] });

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
  const members: Record<string, Member> = Object.fromEntries(Object.entries(progress.members).map(([k, m]) => [k, { ...m, badges: [...m.badges] }]));
  const counted = [...progress.counted];
  const awards: Award[] = [];
  const keyOf = new Map(world.actors.map((a) => [a.id, a.kind === "person" ? "you" : a.source]));
  const agentIds = new Set(world.actors.filter((a) => a.kind === "agent" || a.kind === "person").map((a) => a.id));

  const give = (beat: Beat, id: string | undefined, points: number, change?: (m: Member) => void) => {
    if (!id || !agentIds.has(id)) return;
    const key = keyOf.get(id) ?? id;
    const m = (members[key] ??= emptyMember());
    const before = rankOf(m.points);
    m.points += points;
    gains[beat.id] = (gains[beat.id] ?? 0) + points;
    change?.(m);
    const after = rankOf(m.points);
    if (after > before) awards.push({ beatId: beat.id, who: id, kind: "level", text: `${nameOf(world, id)} is now ${LEVELS[after]!.name}` });
  };
  const badge = (beat: Beat, id: string | undefined, b: BadgeId, earned: (m: Member) => boolean) => {
    if (!id || !agentIds.has(id)) return;
    const m = members[keyOf.get(id) ?? id];
    if (!m || m.badges.includes(b) || !earned(m)) return;
    m.badges.push(b);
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
  return { progress: { members, counted: counted.slice(-COUNTED_MAX), broken: [...broken].slice(-50) }, awards, gains };
}

function nameOf(world: TraceWorld, id: string): string {
  return world.actors.find((a) => a.id === id)?.name ?? id;
}

const KEY = "diorama.progress.v1";

/** Kept in this browser only. Before progress is saved or synced anywhere else, it needs a contract in `proto/`. */
export function loadProgress(): Progress {
  try {
    const value = JSON.parse(localStorage.getItem(KEY) ?? "null") as Progress | null;
    if (value && typeof value === "object" && value.members && Array.isArray(value.counted)) return value;
  } catch {
    // A broken value starts afresh.
  }
  return emptyProgress();
}

export function saveProgress(progress: Progress): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(progress));
  } catch {
    // Storage full or blocked: progress lasts for this visit.
  }
}

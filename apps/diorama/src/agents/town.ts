import type { Prop } from "../story/schema.js";
import type { Beat } from "./traceStory.js";

/**
 * The town the agents live in grows as they are used: every point the crew and You earn goes toward the next
 * building, so a team that leans on its agents builds a town around them. What breaks shows too: a place whose call
 * failed gets roadworks, which stay until an agent uses it again and it works.
 *
 * Pure and deterministic: the same points give the same town, in the same places.
 */

export interface Build {
  kind: Prop["kind"];
  at: [number, number];
  scale: number;
  color?: string;
  /** In words, for "Next: …". */
  name: string;
}

/**
 * In the order they are built. Every spot keeps clear of where the agents stand and walk (a row at z 0.4, places at
 * z -4 to -4.8, lunch at the front right, You at the front left) and of the front, where the camera looks from.
 */
export const BUILDS: readonly Build[] = [
  { kind: "flower", at: [-6.4, 3.9], scale: 1.2, name: "a flower bed" },
  { kind: "house", at: [-4.4, -6.7], scale: 1.1, color: "#ef476f", name: "a cottage" },
  { kind: "pine", at: [7.8, -4.4], scale: 1, name: "a pine tree" },
  { kind: "lamp", at: [-2.1, -6.3], scale: 1, name: "a street lamp" },
  { kind: "house", at: [4.4, -6.9], scale: 1.1, color: "#118ab2", name: "a second cottage" },
  { kind: "fence", at: [-7.6, 0.6], scale: 1, name: "a garden fence" },
  { kind: "fountain", at: [0, -6.6], scale: 1.1, name: "a fountain in the square" },
  { kind: "house", at: [-7.4, -5.6], scale: 1.25, color: "#ffd166", name: "a bakery" },
  { kind: "tree", at: [7.8, 0.2], scale: 1.1, name: "a shady tree" },
  { kind: "tree", at: [2.2, -6.5], scale: 1.1, name: "an orchard tree" },
  { kind: "tent", at: [-7.7, -2.2], scale: 1, name: "a tent for visitors" },
  { kind: "campfire", at: [-7.4, 3.6], scale: 1, name: "a campfire" },
  { kind: "house", at: [-1.9, -7.9], scale: 1.2, color: "#8e7dbe", name: "a townhouse" },
  { kind: "house", at: [1.9, -7.9], scale: 1.2, color: "#f78c6b", name: "another townhouse" },
  { kind: "lamp", at: [7.4, 3.9], scale: 1, name: "a lamp on the corner" },
  { kind: "tower", at: [-5.4, -7.9], scale: 1, color: "#4cc9f0", name: "a library" },
  { kind: "car", at: [7.4, -6.6], scale: 1, color: "#ef476f", name: "a car of their own" },
  { kind: "flower", at: [6.6, 4.9], scale: 1.2, name: "flowers by the picnic table" },
  { kind: "tower", at: [5.4, -7.9], scale: 1, color: "#b5838d", name: "a clock tower" },
  { kind: "pine", at: [-7.9, -7.4], scale: 1.1, name: "a pine grove" },
  { kind: "house", at: [7.8, -2.2], scale: 1.1, color: "#06d6a0", name: "a corner house" },
  { kind: "crystal", at: [0, -7.95], scale: 1.4, name: "a monument to the crew" },
];

/** The points at which the k-th building (from 1) goes up: quick at first, slower as the town grows. */
export const buildCost = (k: number) => Math.round(20 * k ** 1.5);

/** How many buildings the town has at a number of points. */
export function buildsAt(points: number): number {
  let n = 0;
  while (n < BUILDS.length && points >= buildCost(n + 1)) n++;
  return n;
}

export const TOWN_LEVELS: readonly { name: string; builds: number }[] = [
  { name: "A campsite", builds: 0 },
  { name: "A hamlet", builds: 3 },
  { name: "A village", builds: 7 },
  { name: "A town", builds: 12 },
  { name: "A busy town", builds: 17 },
  { name: "A city", builds: BUILDS.length },
];

export interface TownState {
  points: number;
  builds: number;
  level: string;
  /** The next building and the points it goes up at; absent when everything is built. */
  next?: { name: string; points: number };
  /** How far from the last building to the next: 0 to 1. */
  share: number;
}

export function townAt(points: number): TownState {
  const builds = buildsAt(points);
  const level = [...TOWN_LEVELS].reverse().find((l) => builds >= l.builds)!.name;
  const next = BUILDS[builds];
  if (!next) return { points, builds, level, share: 1 };
  const from = builds ? buildCost(builds) : 0;
  const to = buildCost(builds + 1);
  return { points, builds, level, next: { name: next.name, points: to }, share: (points - from) / (to - from) };
}

/** Something broken in town: a place whose call failed, and who got it working again, if anyone has. */
export interface Repair {
  /** The service's actor id. */
  place: string;
  /** Index into the beats given of the failure (-1: broken since an earlier run), and of the fix. */
  brokeAt: number;
  fixedAt?: number;
  brokenBy?: string;
  fixedBy?: string;
  /** What failed, in words. */
  what: string;
}

/**
 * What broke and what was fixed, in order. A failed visit breaks a place; the next visit there that works fixes it,
 * whoever makes it. A place that breaks again after a fix is a new repair.
 */
export function repairsIn(beats: readonly Beat[], carried: readonly string[] = []): Repair[] {
  const out: Repair[] = [];
  const open = new Map<string, Repair>();
  // Places left broken by an earlier run stay broken from the start, unless this run's first call there fails
  // anyway, which is then where it shows as breaking.
  for (const place of carried) {
    const first = beats.find((b) => b.kind === "visit" && b.other === place && (b.status === "ok" || b.status === "error"));
    if (first?.status === "error") continue;
    const repair: Repair = { place, brokeAt: -1, what: "it failed in an earlier run" };
    open.set(place, repair);
    out.push(repair);
  }
  beats.forEach((beat, i) => {
    if (beat.kind !== "visit" || !beat.other) return;
    const broken = open.get(beat.other);
    if (beat.status === "error" && !broken) {
      const repair: Repair = { place: beat.other, brokeAt: i, brokenBy: beat.actor, what: beat.title };
      open.set(beat.other, repair);
      out.push(repair);
    } else if (beat.status === "ok" && broken) {
      broken.fixedAt = i;
      broken.fixedBy = beat.actor;
      open.delete(beat.other);
    }
  });
  return out;
}

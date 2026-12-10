import { type Pose, REST_POSE, standingHeight } from "./figure.js";
import { type Mat4, type Vec3, chain, clamp, hash, identity, lerp, rotateY, smooth, translate } from "./math.js";
import type { Action, Character, Effect, Light, Shot, Story } from "./schema.js";
import { shotStarts, storyDuration } from "./schema.js";

/** Everything drawn at one moment of a story: which shot, each character's pose, the camera, the caption, the light. */
export interface Frame {
  time: number;
  shotIndex: number;
  shot: Shot;
  shotTime: number;
  poses: Map<string, Pose>;
  camera: { position: Vec3; target: Vec3; fov: number };
  caption: string;
  light: Light;
  /** The shot's effects under way at this moment, placed in the scene. */
  effects: ActiveEffect[];
}

/** An effect at one moment: how far through it is, and where it is in the scene. */
export interface ActiveEffect {
  effect: Effect;
  /** 0 at its start, 1 at its end. */
  k: number;
  /** Seconds since it started. */
  age: number;
  /** Where it happens: over a character's head, on a prop, or the middle of the set. */
  at: Vec3;
  /** For a beam: the other end (the prop when there is a character, and the other way round). */
  to?: Vec3;
  /** A number of its own, for its randomness. */
  seed: number;
}

const MOVING = new Set(["walk", "run", "hop", "fall"]);
const TAU = Math.PI * 2;

interface Track {
  /** Absolute start and end on the story clock. */
  from: number;
  to: number;
  action: Action;
  startAt: [number, number];
  endAt: [number, number];
}

/** Every action of every shot on one clock, with where each moving action starts and ends. */
function tracks(story: Story): Map<string, Track[]> {
  const starts = shotStarts(story);
  const out = new Map<string, Track[]>(story.characters.map((c) => [c.id, []]));
  const where = new Map<string, [number, number]>(story.characters.map((c) => [c.id, [...c.home] as [number, number]]));
  const all: { at: number; shotEnd: number; action: Action }[] = [];
  story.shots.forEach((shot, i) => {
    for (const action of shot.actions) all.push({ at: starts[i]! + action.start, shotEnd: starts[i]! + shot.duration, action });
  });
  all.sort((a, b) => a.at - b.at);
  for (const { at, shotEnd, action } of all) {
    const list = out.get(action.character);
    if (!list) continue;
    const startAt = where.get(action.character)!;
    const endAt = MOVING.has(action.action) && action.to ? ([...action.to] as [number, number]) : startAt;
    list.push({ from: at, to: Math.min(at + action.duration, shotEnd), action, startAt, endAt });
    where.set(action.character, endAt);
  }
  return out;
}

/** The pose of one character at a moment. */
function poseAt(character: Character, list: Track[], time: number, everyone: Map<string, [number, number]>): Pose {
  const pose: Pose = structuredClone(REST_POSE);
  // Where they are: the end of the last action that has finished, or part way through the one under way.
  let pos: [number, number] = [...character.home] as [number, number];
  let yaw = 0;
  let active: Track | undefined;
  for (const track of list) {
    if (track.from > time) break;
    if (time >= track.to) {
      pos = track.endAt;
      if (track.endAt !== track.startAt) yaw = Math.atan2(track.endAt[0] - track.startAt[0], track.endAt[1] - track.startAt[1]);
    } else active = track;
  }
  const breathe = Math.sin(time * TAU * 0.5);
  pose.squash = 1 + breathe * 0.015;
  pose.armL.swing = breathe * 0.04;
  pose.armR.swing = -breathe * 0.04;

  if (active) {
    const { action } = active;
    const local = time - active.from;
    const span = Math.max(0.001, active.to - active.from);
    const k = clamp(local / span, 0, 1);
    const moving = active.endAt !== active.startAt;
    const e = action.action === "fall" ? k : smooth(k);
    pos = [lerp(active.startAt[0], active.endAt[0], moving ? (action.action === "walk" || action.action === "run" ? k : e) : 0), lerp(active.startAt[1], active.endAt[1], moving ? (action.action === "walk" || action.action === "run" ? k : e) : 0)];
    if (moving) yaw = Math.atan2(active.endAt[0] - active.startAt[0], active.endAt[1] - active.startAt[1]);
    switch (action.action) {
      case "walk":
      case "run": {
        const fast = action.action === "run";
        const phase = Math.sin(local * TAU * (fast ? 2.6 : 1.7));
        const amp = fast ? 0.8 : 0.5;
        pose.legL = phase * amp;
        pose.legR = -phase * amp;
        pose.armL = { swing: -phase * amp * 0.9, raise: 0.25 };
        pose.armR = { swing: phase * amp * 0.9, raise: 0.25 };
        pose.lift = Math.abs(phase) * (fast ? 0.06 : 0.03);
        pose.lean = fast ? 0.22 : 0.05;
        break;
      }
      case "hop": {
        const hops = Math.max(1, Math.round(span * 1.4));
        const arc = Math.abs(Math.sin(k * Math.PI * hops));
        pose.lift = arc * 0.4;
        pose.squash = arc < 0.15 ? 0.86 : 1 + arc * 0.08;
        pose.armL = { swing: 0, raise: 0.4 + arc * 1.2 };
        pose.armR = { swing: 0, raise: 0.4 + arc * 1.2 };
        break;
      }
      case "wave":
        pose.armR = { swing: 0.2, raise: 2.55 + Math.sin(local * TAU * 2) * 0.35 };
        pose.headTilt = -0.08;
        break;
      case "dance": {
        const beat = Math.sin(local * TAU * 2);
        pose.armL = { swing: 0, raise: 1.6 + beat * 0.9 };
        pose.armR = { swing: 0, raise: 1.6 - beat * 0.9 };
        pose.lift = Math.abs(beat) * 0.07;
        pose.headYaw = beat * 0.3;
        yaw += Math.sin(local * TAU * 0.5) * 0.6;
        pose.legL = beat * 0.25;
        pose.legR = -beat * 0.25;
        break;
      }
      case "cheer": {
        const arc = Math.abs(Math.sin(local * TAU * 1.5));
        pose.armL = { swing: 0, raise: 2.7 };
        pose.armR = { swing: 0, raise: 2.7 };
        pose.lift = arc * 0.18;
        break;
      }
      case "look": {
        const other = action.face ? everyone.get(action.face) : undefined;
        if (other) yaw = Math.atan2(other[0] - pos[0], other[1] - pos[1]);
        pose.headTilt = -0.12 * smooth(k * 3);
        break;
      }
      case "sit":
        pose.sit = smooth(k * 3);
        pose.armL = { swing: 0.6 * pose.sit, raise: 0.2 };
        pose.armR = { swing: 0.6 * pose.sit, raise: 0.2 };
        break;
      case "spin":
        yaw += e * TAU * Math.max(1, Math.round(span / 1.5));
        pose.armL = { swing: 0, raise: 1.3 };
        pose.armR = { swing: 0, raise: 1.3 };
        break;
      case "shiver":
        pos = [pos[0] + Math.sin(local * 90) * 0.015, pos[1]];
        pose.armL = { swing: 0.5, raise: 0.05 };
        pose.armR = { swing: 0.5, raise: 0.05 };
        pose.headTilt = 0.15;
        break;
      case "fall":
        pose.lean = smooth(k) * 1.45;
        pose.armL = { swing: 1.2 * k, raise: 0.6 };
        pose.armR = { swing: 1.2 * k, raise: 0.6 };
        break;
      case "idle":
        break;
    }
  } else {
    // After a fall the character stays down; after a sit they stay seated.
    const last = list.filter((t) => t.to <= time).at(-1);
    if (last?.action.action === "fall") pose.lean = 1.45;
    if (last?.action.action === "sit") pose.sit = 1;
    if (last?.action.action === "look" && last.action.face) {
      const other = everyone.get(last.action.face);
      if (other) yaw = Math.atan2(other[0] - pos[0], other[1] - pos[1]);
    }
  }
  pose.x = pos[0];
  pose.z = pos[1];
  pose.yaw = yaw;
  return pose;
}

/** Where everyone stands at a moment, ignoring poses (for looks and cameras). */
function placesAt(story: Story, all: Map<string, Track[]>, time: number): Map<string, [number, number]> {
  const places = new Map<string, [number, number]>();
  for (const c of story.characters) {
    let pos: [number, number] = [...c.home] as [number, number];
    for (const t of all.get(c.id) ?? []) {
      if (t.from > time) break;
      if (time >= t.to) pos = t.endAt;
      else {
        const k = clamp((time - t.from) / Math.max(0.001, t.to - t.from), 0, 1);
        pos = [lerp(t.startAt[0], t.endAt[0], k), lerp(t.startAt[1], t.endAt[1], k)];
      }
    }
    places.set(c.id, pos);
  }
  return places;
}

/** The camera of a shot at a moment: framing sets distance and height, the move changes them over the shot. */
function cameraFor(story: Story, shot: Shot, k: number, places: Map<string, [number, number]>, facing = 0) {
  const subject = shot.subject ? story.characters.find((c) => c.id === shot.subject) : undefined;
  let target: Vec3 = [0, 0.6, 0];
  let size = 1;
  if (shot.framing === "two-shot" && story.characters.length > 1) {
    const ids = shot.subject ? [shot.subject, ...story.characters.map((c) => c.id).filter((i) => i !== shot.subject)] : story.characters.map((c) => c.id);
    const a = places.get(ids[0]!)!, b = places.get(ids[1]!)!;
    target = [(a[0] + b[0]) / 2, 0.6, (a[1] + b[1]) / 2];
    size = 1 + Math.hypot(a[0] - b[0], a[1] - b[1]) * 0.35;
  } else if (subject) {
    const at = places.get(subject.id)!;
    const h = standingHeight(subject);
    target = [at[0], h * 0.62, at[1]];
    size = h;
  }
  const shape: Record<Shot["framing"], [number, number]> = {
    wide: [7.5, 2.9], medium: [3.6, 1.1], close: [2, 0.6], low: [3.4, -0.35], high: [4.2, 4.2], "two-shot": [4.2, 1.2],
  };
  let [distance, height] = shape[shot.framing];
  if (shot.framing !== "wide") {
    distance *= size;
    height *= size;
  }
  // Close framings look at the subject's face: the camera swings part way round to where they faced as the shot began.
  let azimuth = subject && shot.framing !== "wide" && shot.framing !== "high" && shot.framing !== "two-shot" ? wrap(facing) * 0.7 : 0;
  let offsetX = 0;
  switch (shot.move) {
    case "push-in":
      distance *= lerp(1.25, 0.8, smooth(k));
      break;
    case "pull-out":
      distance *= lerp(0.8, 1.3, smooth(k));
      break;
    case "orbit":
      azimuth += lerp(-0.7, 0.7, smooth(k));
      break;
    case "pan":
      // The camera travels sideways and keeps the subject in frame.
      offsetX = lerp(-1, 1, smooth(k)) * distance * 0.45;
      break;
  }
  const position: Vec3 = [target[0] + Math.sin(azimuth) * distance + offsetX, Math.max(0.15, target[1] + height), target[2] + Math.cos(azimuth) * distance];
  return { position, target, fov: shot.framing === "wide" ? 45 : 38 };
}

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** Which way a character faces at a moment (0 is towards the default camera). */
function facingAt(story: Story, all: Map<string, Track[]>, id: string | undefined, time: number): number {
  const character = id ? story.characters.find((c) => c.id === id) : undefined;
  if (!character) return 0;
  return poseAt(character, all.get(character.id) ?? [], time + 0.05, placesAt(story, all, time)).yaw;
}

/** The whole story at one moment. Pure: the same story and time always give the same frame. */
export function frameAt(story: Story, time: number): Frame {
  const total = storyDuration(story);
  const t = clamp(time, 0, Math.max(0, total - 1e-6));
  const starts = shotStarts(story);
  let shotIndex = 0;
  for (let i = 0; i < starts.length; i++) if (t >= starts[i]!) shotIndex = i;
  const shot = story.shots[shotIndex]!;
  const shotTime = t - starts[shotIndex]!;
  const all = tracks(story);
  const places = placesAt(story, all, t);
  const poses = new Map<string, Pose>();
  for (const c of story.characters) poses.set(c.id, poseAt(c, all.get(c.id) ?? [], t, places));
  const effects: ActiveEffect[] = [];
  (shot.effects ?? []).forEach((effect, i) => {
    const age = shotTime - effect.start;
    if (age < 0 || age > effect.duration) return;
    const character = effect.character ? story.characters.find((c) => c.id === effect.character) : undefined;
    const pose = character ? poses.get(character.id) : undefined;
    const prop = effect.prop !== undefined ? story.props[effect.prop] : undefined;
    const onCharacter: Vec3 | undefined = character && pose ? [pose.x, pose.lift + standingHeight(character) * 1.05, pose.z] : undefined;
    const onProp: Vec3 | undefined = prop ? [prop.at[0], 1.3 * prop.scale, prop.at[1]] : undefined;
    const at = onCharacter ?? onProp ?? [0, 1, 0];
    effects.push({ effect, k: age / effect.duration, age, at, ...(onCharacter && onProp ? { to: onProp } : {}), seed: shotIndex * 31 + i });
  });
  return {
    time: t,
    shotIndex,
    shot,
    shotTime,
    poses,
    camera: cameraFor(story, shot, shot.duration > 0 ? shotTime / shot.duration : 0, places, facingAt(story, all, shot.subject, starts[shotIndex]!)),
    caption: shot.caption,
    light: shot.light ?? story.style.light,
    effects,
  };
}

/** The time a stop-motion look draws at: held for each frame of `fps`, smooth when 0. */
export function steppedTime(time: number, fps: number): number {
  return fps > 0 ? Math.floor(time * fps) / fps : time;
}

/**
 * Stop-motion looks "boil": each held frame nudges every figure a hair, as hands on clay do. `step` is the held
 * frame's number, or -1 for a smooth look.
 */
export function boilAt(characterId: string, step: number): Mat4 {
  if (step < 0) return identity();
  return chain(translate([(hash(characterId, step) - 0.5) * 0.008, 0, (hash(characterId, step + 1) - 0.5) * 0.008]), rotateY((hash(characterId, step + 2) - 0.5) * 0.012));
}

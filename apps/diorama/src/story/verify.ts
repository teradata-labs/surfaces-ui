import { proportions, standingHeight } from "./figure.js";
import type { Story } from "./schema.js";
import { storyDuration } from "./schema.js";

export type CheckLevel = "ok" | "warn" | "error";

export interface Check {
  id: string;
  level: CheckLevel;
  /** What a person reads, in plain words. */
  message: string;
  /** Where in the story it is, as a JSON pointer, when it is about one thing. */
  path?: string;
}

/**
 * Checks a story the way an editor would before showing it: every reference points at something, every action fits
 * its shot, the shots read as a story, and nothing walks off the set. The agent reads the same list (`check_story`).
 */
export function verifyStory(story: Story): Check[] {
  const checks: Check[] = [];
  const ids = new Set(story.characters.map((c) => c.id));
  const add = (level: CheckLevel, id: string, message: string, path?: string) => checks.push({ level, id, message, ...(path ? { path } : {}) });

  const seen = new Set<string>();
  story.characters.forEach((c, i) => {
    if (seen.has(c.id)) add("error", "character-id", `Two characters share the id "${c.id}".`, `/characters/${i}/id`);
    seen.add(c.id);
  });
  const shotIds = new Set<string>();
  story.shots.forEach((s, i) => {
    if (shotIds.has(s.id)) add("error", "shot-id", `Two shots share the id "${s.id}".`, `/shots/${i}/id`);
    shotIds.add(s.id);
  });

  story.shots.forEach((shot, i) => {
    const at = `/shots/${i}`;
    if (shot.subject && !ids.has(shot.subject)) add("error", "subject", `Shot "${shot.title}" frames "${shot.subject}", who is not in the cast.`, `${at}/subject`);
    if (shot.framing === "two-shot" && story.characters.length < 2) add("warn", "two-shot", `Shot "${shot.title}" is a two-shot with only one character.`, `${at}/framing`);
    shot.actions.forEach((action, j) => {
      const path = `${at}/actions/${j}`;
      if (!ids.has(action.character)) add("error", "actor", `Shot "${shot.title}" gives "${action.action}" to "${action.character}", who is not in the cast.`, `${path}/character`);
      if (action.start >= shot.duration) add("error", "late", `"${action.action}" in "${shot.title}" starts at ${action.start}s, after the ${shot.duration}s shot ends.`, `${path}/start`);
      else if (action.start + action.duration > shot.duration + 0.01) add("warn", "cut", `"${action.action}" in "${shot.title}" is cut short by the end of the shot.`, `${path}/duration`);
      if (action.action === "look" && action.face && !ids.has(action.face)) add("error", "face", `"${action.character}" looks at "${action.face}", who is not in the cast.`, `${path}/face`);
      if (action.action === "look" && !action.face) add("warn", "face", `"${action.character}" looks at no one in "${shot.title}".`, path);
      if ((action.action === "walk" || action.action === "run") && !action.to) add("warn", "nowhere", `"${action.character}" ${action.action}s on the spot in "${shot.title}": give it a "to".`, path);
      if (action.to && (Math.abs(action.to[0]) > 7 || Math.abs(action.to[1]) > 7)) add("warn", "edge", `"${action.character}" ends near the edge of the set in "${shot.title}".`, `${path}/to`);
    });
    if (shot.actions.length === 0 && !shot.caption) add("warn", "empty", `Shot "${shot.title}" has no action and no caption.`, at);
  });

  const total = storyDuration(story);
  if (total < 6) add("warn", "short", `The story runs ${total.toFixed(1)}s; most short stories need at least 6s to read.`);
  if (total > 120) add("warn", "long", `The story runs ${Math.round(total)}s; past two minutes it stops feeling short.`);
  if (story.shots.length >= 3 && new Set(story.shots.map((s) => s.framing)).size === 1) add("warn", "framing", "Every shot uses the same framing; vary it so the story has rhythm.");
  const captioned = story.shots.filter((s) => s.caption).length;
  if (captioned === 0) add("warn", "captions", "No shot has a caption; a line or two of narration helps a short story land.");

  const used = new Set(story.shots.flatMap((s) => [s.subject, ...s.actions.map((a) => a.character)]));
  story.characters.forEach((c, i) => {
    if (!used.has(c.id)) add("warn", "unused", `${c.name} is in the cast but never acts or is framed.`, `/characters/${i}`);
    const p = proportions(c);
    if (p.headR > p.torsoH * 1.4 && c.body.limbThickness < 0.8) add("warn", "wobbly", `${c.name}'s big head sits on thin limbs; they may topple as a figurine.`, `/characters/${i}/body`);
    if (standingHeight(c) < 0.5) add("warn", "tiny", `${c.name} is very small next to the set.`, `/characters/${i}/body/height`);
  });

  if (!checks.some((c) => c.level !== "ok")) add("ok", "clean", `${story.shots.length} shots, ${story.characters.length} characters, ${total.toFixed(1)}s: ready to play.`);
  return checks;
}

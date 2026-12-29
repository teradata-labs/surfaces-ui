import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import type { Message } from "./gateway.ts";
import type { Side } from "./prompts.ts";
import { defaultReader } from "./reader.ts";

/**
 * Said once, after the skill, to both sides. A skill written for an interactive session tells the model to ask the client,
 * take screenshots and keep notes; none of that can happen in one call, so the model is told to decide and go on, and to keep
 * its planning out of the reply, which must stay in the format the request asks for.
 */
export const ONE_SHOT_NOTE =
  "This is a single request with no follow-up: nobody can answer questions or confirm anything, and you cannot take screenshots or keep notes. Where the guidance above says to confirm with the client, decide for yourself and go on. Do the design plan and its review in your own reasoning, not in the reply: reply only in the format the request asks for.";

export const SKILL_PLACEMENT = "after the shipped prompt (surfaces) or the custom-pages guide (elements); the whole system message (html)";

/** A skill as a run uses it: the block both sides are given and the sides that get it. */
export interface Skill {
  block: string;
  sides: Side[];
}

/** A skill read from a file: what is needed to record it. */
export interface LoadedSkill extends Skill {
  file: string;
  body: string;
}

const sha256 = (text: string) => createHash("sha256").update(text).digest("hex");

/** The text of a skill file without its leading YAML front matter, trimmed. */
export function skillBody(text: string): string {
  return text.replace(/^\uFEFF?---[ \t]*\r?\n[\s\S]*?\r?\n---[ \t]*(?:\r?\n|$)/, "").trim();
}

/** The skill block: the body, a blank line, and the one-shot note. */
export const skillBlock = (body: string): string => `${body}\n\n${ONE_SHOT_NOTE}`;

/** The sides `--skill-sides` names (default both); live is not one of them. */
export function skillSides(value: string | undefined): Side[] {
  const names = (value ?? "surfaces,html").split(",").map((s) => s.trim()).filter(Boolean);
  const bad = names.filter((n) => n !== "surfaces" && n !== "html" && n !== "elements");
  if (bad.length > 0 || names.length === 0) throw new Error(`--skill-sides ${value}: expected surfaces, html, elements or a list of them, not ${bad.join(", ") || "nothing"}.`);
  return [...new Set(names)] as Side[];
}

// Read once per process, like the shipped prompt: a run must send the same bytes for every call.
const read = new Map<string, string>();

/** Reads a skill file (once per process) into the block a run gives its sides. */
export function loadSkill(file: string, sides: Side[] = ["surfaces", "html"]): LoadedSkill {
  const abs = path.resolve(file);
  if (!read.has(abs)) read.set(abs, readFileSync(abs, "utf8"));
  const body = skillBody(read.get(abs)!);
  if (body === "") throw new Error(`The skill file ${abs} has no text after its front matter.`);
  return { file: abs, sides, body, block: skillBlock(body) };
}

/** What a run records about its skill: `null` when it has none. */
export function skillRecord(skill: LoadedSkill | undefined): Record<string, unknown> | null {
  if (!skill) return null;
  return { file: skill.file, sides: skill.sides, bodyChars: skill.body.length, bodySha256: sha256(skill.body), note: ONE_SHOT_NOTE, blockChars: skill.block.length, blockSha256: sha256(skill.block), placement: SKILL_PLACEMENT };
}

/** The system message a side is given with the skill: the shipped prompt (if it has one) and then the block, or the block alone. */
export function systemWithSkill(side: Side, shipped: string | undefined, skill: Skill | undefined): string | undefined {
  if (!skill || !skill.sides.includes(side)) return shipped;
  return shipped === undefined ? skill.block : `${shipped}\n\n${skill.block}`;
}

/** The messages of a side with the skill added: the shipped prompt stays first and unchanged; with no skill the list is returned as it is. */
export function withSkill(side: Side, messages: Message[], skill: Skill | undefined): Message[] {
  if (!skill || !skill.sides.includes(side)) return messages;
  const [first, ...rest] = messages;
  if (first?.role === "system") return [{ role: "system", content: `${first.content as string}\n\n${skill.block}` }, ...rest];
  return [{ role: "system", content: skill.block }, ...messages];
}

/** The options a run was started with, for `surfaces-ui.json`. */
export function optionsRecord(o: { retry?: boolean; reader?: string; turns?: string; liveTables?: string; models: string[]; sides: string[]; evals: string[]; runs: number[]; maxTokens: number }, route: string, set: string) {
  return { route, set, ...(o.liveTables && o.sides.includes("live") ? { liveTables: o.liveTables } : {}), retry: o.retry === true, reader: o.reader ?? defaultReader(), turns: o.turns ?? "both", models: o.models, sides: o.sides, evals: o.evals, runs: o.runs, maxTokens: o.maxTokens };
}

import type { BadgeTone } from "./format.js";

/** The status tones the catalog names. */
export const TONES: readonly BadgeTone[] = ["neutral", "info", "success", "warning", "danger"];
/** Other words authors write for a tone, and the tone each one means. */
const SYNONYMS: Record<string, BadgeTone> = { negative: "danger", bad: "danger", critical: "danger", error: "danger", alert: "danger", late: "danger", caution: "warning", warn: "warning", "at-risk": "warning", positive: "success", good: "success", ok: "success" };

/** The catalog tone a written one means: its own name, or a synonym (`negative` is `danger`); undefined for any other word. */
export function toneOf(word: unknown): BadgeTone | undefined {
  const name = typeof word === "string" ? word.trim().toLowerCase() : "";
  return (TONES as readonly string[]).includes(name) ? (name as BadgeTone) : Object.prototype.hasOwnProperty.call(SYNONYMS, name) ? SYNONYMS[name] : undefined;
}

import { type ValueHue, VALUE_HUES, isValueHue } from "@surfaces-ui/tokens";
import type { BadgeTone } from "./format.js";
import { TONES, toneOf } from "./tones.js";
import { wordsOf } from "./words.js";

/** How one value of a column is shown, wherever the page shows that column: in words, and in a colour. */
export interface ValueStyle {
  /** The words for the value ("Failed" for FAILED). */
  label?: string;
  /** A status colour, the same one a badge of that tone has: neutral, info, success, warning, danger. For values that are good or bad. */
  tone?: BadgeTone;
  /**
   * For categories that are not good or bad (tiers, regions, product lines): a name whose colour fits the value
   * ("amber" for gold, "gray" for silver, "orange" or "brown" for bronze; see `VALUE_HUES`), or a slot of the theme's
   * categorical colours, from 1.
   */
  color?: number | ValueHue;
}

/** A column's values, each shown by one map: its keys are the values, and their order is the order they are drawn in. */
export type ValueMap = Record<string, ValueStyle>;

export const VALUE_MAP_MAX = 50;
export const VALUE_LABEL_MAX = 60;
/** The most colour slots a theme's categorical colours can have. */
export const VALUE_COLOR_MAX = 12;

/**
 * Reads a value map the page gave, which may be a binding's result and so anything. What is usable is kept, in the
 * order it was written, and what is not is named in `problems`: a bad entry is left out, a bad whole is no map. It
 * never throws, so a malformed map draws the view without it.
 */
export function readValueMap(given: unknown): { map?: ValueMap; problems: string[] } {
  if (given === undefined || given === null) return { problems: [] };
  if (typeof given !== "object" || Array.isArray(given)) return { problems: ["`values` is not a map from a value to how it is shown."] };
  const problems: string[] = [];
  const map: ValueMap = {};
  const entries = Object.entries(given as Record<string, unknown>);
  if (entries.length > VALUE_MAP_MAX) problems.push(`\`values\` has ${entries.length} entries; only the first ${VALUE_MAP_MAX} are used.`);
  for (const [value, style] of entries.slice(0, VALUE_MAP_MAX)) {
    if (style === null || typeof style !== "object" || Array.isArray(style)) {
      problems.push(`\`values\` for "${value}" is not an object like { "label": "Failed", "tone": "danger" }.`);
      continue;
    }
    const { label, tone, color } = style as Record<string, unknown>;
    const kept: ValueStyle = {};
    if (label !== undefined) {
      if (typeof label === "string" && label.length <= VALUE_LABEL_MAX) kept.label = label;
      else problems.push(`The label for "${value}" must be text of at most ${VALUE_LABEL_MAX} characters.`);
    }
    if (tone !== undefined) {
      const known = toneOf(tone);
      if (known) {
        kept.tone = known;
        if (known !== tone) problems.push(`The tone "${String(tone)}" for "${value}" is read as ${known}; write ${known}.`);
      } else problems.push(`The tone for "${value}" must be one of ${TONES.join(", ")}.`);
    }
    if (color !== undefined) {
      if (isValueHue(color) || (typeof color === "number" && Number.isInteger(color) && color >= 1 && color <= VALUE_COLOR_MAX)) {
        if (kept.tone) problems.push(`"${value}" has a tone and a color; the tone is used.`);
        else kept.color = color as number | ValueHue;
      } else problems.push(`The color for "${value}" must be one of ${VALUE_HUES.map((name) => `"${name}"`).join(", ")}, or a whole number from 1 to ${VALUE_COLOR_MAX}.`);
    }
    map[value] = kept;
  }
  return { ...(Object.keys(map).length > 0 ? { map } : {}), problems };
}

/** A value map in the terms a chart draws: the order, the words and the colour of each value, with colours already resolved from the theme. */
export interface ChartValues {
  /** The listed values, in the order the map gave them. */
  order: string[];
  labels: Record<string, string>;
  /** A colour for each listed value that has one. */
  colors: Record<string, string>;
  /** True when codes the map does not word are shown as words (`codeWords`): `IN_PROGRESS` as "In progress". A listed label always wins. */
  words?: boolean;
}

/** The words a chart shows for a value: its map label, else the code as words when `words` is on, else nothing (it is shown as it is). */
export function chartWords(values: ChartValues, value: string): string | undefined {
  return Object.prototype.hasOwnProperty.call(values.labels, value) ? values.labels[value] : values.words ? wordsOf(value) : undefined;
}

/**
 * A map as a chart draws it. A tone is the theme colour a badge of that tone uses and a `color` is a slot of the
 * theme's categorical colours, so a badge, a bar and a band of one value match; a named hue is the theme's colour for it
 * (`hues`), the one a badge's mark takes. With `words`, codes the map does not word read as words. A slot the theme does not have is
 * left without a colour: the value then takes one of those left over, like a value the map does not list.
 */
export function chartValues(map: ValueMap, palette: readonly string[], tones: Record<BadgeTone, string>, hues: Partial<Record<ValueHue, string>> = {}, words = false): ChartValues {
  const labels: Record<string, string> = {};
  const colors: Record<string, string> = {};
  for (const [value, style] of Object.entries(map)) {
    if (style.label !== undefined) labels[value] = style.label;
    const color = style.tone ? tones[style.tone] : typeof style.color === "string" ? hues[style.color] : style.color !== undefined ? palette[style.color - 1] : undefined;
    if (color) colors[value] = color;
  }
  return { order: Object.keys(map), labels, colors, ...(words ? { words } : {}) };
}

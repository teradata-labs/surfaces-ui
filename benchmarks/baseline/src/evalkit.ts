import type { Fixtures } from "./fixtures.ts";
import type { Probe } from "./probe.ts";

/** A required element: what the page must show, as a yes or no from what was measured. */
export interface Check {
  id: string;
  label: string;
  test(probe: Probe, ctx: CheckContext): boolean;
  /** Compares with the page before (more charts than before). Such a check says nothing about a later page, so it is never re-run for regressions. */
  relative?: boolean;
}

/** One of the four later edits of a chain (edits 2 to 5): the same words go to both sides. */
export interface LaterEdit {
  text(fixtures: Fixtures): string;
  checks: Check[];
  /** Earlier checks, as `turn.id`, that this edit legitimately changes or removes (it asked for the thing to go), so they are not counted as regressions from here on. */
  retires?: string[];
}
export interface CheckContext {
  fixtures: Fixtures;
  /** The probe of the page before the edit, for checks that compare. */
  before?: Probe;
  /** The name of every component on the surface, one entry per component placed. Undefined for a page written as HTML, and when no surface could be built. */
  components?: string[];
}

/** What a choice brief is after: the components any one of which answers it, and those that answer a different need. */
export interface Choice {
  /** Any one of these on the page passes. */
  want: string[];
  /** None of these may be on the page: each answers the neighbouring need, not this one. */
  not?: string[];
  /** The guidance under test, in the catalog's own terms. Never sent to a model. */
  tests: string;
  /** Words the brief must not use, so it describes the need and never names the answer. */
  avoid: RegExp;
}

/** The two checks every choice brief carries, read from the surface's components and not from the drawn page. */
export const choiceChecks = (choice: Choice): Check[] => [
  check("chose", `Uses ${choice.want.join(" or ")}`, (_p, c) => !!c.components && choice.want.some((name) => c.components!.includes(name))),
  ...(choice.not?.length ? [check("not-neighbour", `Does not use ${choice.not.join(" or ")}`, (_p, c) => !!c.components && !choice.not!.some((name) => c.components!.includes(name)))] : []),
];

export interface EvalDef {
  id: string;
  title: string;
  /** Which DuckDB source the Surfaces side queries, and the tables of it the prompt shows. */
  source: "loyalty" | "telco" | "bank" | "parts";
  /** Which set the eval belongs to: the original six (`main`, the default), the holdout set, the second holdout set, or the third (k1 to k3). */
  set?: "main" | "holdout" | "holdout2" | "holdout3" | "choice";
  tables: string[];
  /**
   * `analytics` is docs/catalog/agent-prompt.md; `site` is docs/catalog/site/agent-prompt.md; `app` is
   * docs/catalog/app/agent-prompt.md; `forms` is the forms catalog's prompt, written as its guide says to
   * (`catalogPrompt(formsCatalog, { functions: FORM_FUNCTIONS })`: it has no generated file).
   */
  catalog: "analytics" | "site" | "app" | "forms";
  /** For the choice set: which component the brief calls for, which it does not, and the sentence of guidance it tests. Its checks are `choiceChecks`. */
  choice?: Choice;
  /** True when the eval has a live-query track (Surfaces only). */
  live: boolean;
  build: string;
  /** The edit request. It may use the data (a date), so it is built from the fixtures. */
  edit(fixtures: Fixtures): string;
  buildChecks: Check[];
  editChecks: Check[];
  /** Edits 2 to 5 of the chain, in order: one that adds, one that changes a definition, one that removes or merges, one that restructures. */
  later: LaterEdit[];
  /** What the judge is told this page was asked to do, beyond the brief. */
  notes?: string;
}

/** Everything a page says, including what the later steps of a multi-step form showed. */
export const allSaid = (p: Probe) => [p.text, ...p.optionTexts, ...p.buttonTexts, ...(p.steps ?? []).flatMap((s) => [s.text, ...s.optionTexts, ...s.buttonTexts]), p.revealed ?? "", ...(p.filledSteps ?? []), p.chartText ?? "", p.textExpanded ?? ""].join("\n");
/** How many distinct fields a form has over all its steps (each step shows only its own). */
/** The most fields a person is asked for at once: what the page shows as it opens, or on any step once the step before is done (a list of parts appears only after a supplier is chosen). Text inputs, selects, radio groups and lists to choose from, checkboxes. */
export const fieldsShown = (p: Probe) => Math.max(p.textInputs + p.selects + p.radios + p.checkboxes, p.mostFieldsOnAStep ?? 0);
export const fieldCount = (p: Probe) => new Set([...(p.fieldLabels ?? []), ...(p.steps ?? []).flatMap((s) => s.fieldLabels ?? [])]).size;
export const allButtons = (p: Probe) => [...p.buttonTexts, ...(p.steps ?? []).flatMap((s) => s.buttonTexts)];
export const mentions = (p: Probe, re: RegExp) => re.test(allSaid(p));
export const money = (n: number) => new RegExp(`${n.toLocaleString("en-US")}|\\b${n}\\b`);
export const check = (id: string, label: string, test: Check["test"]): Check => ({ id, label, test });
export const more = (id: string, label: string, pick: (p: Probe) => number, by = 1): Check => ({ ...check(id, label, (p, c) => !!c.before && pick(p) >= pick(c.before) + by), relative: true });
export const fewer = (id: string, label: string, pick: (p: Probe) => number): Check => ({ ...check(id, label, (p, c) => !!c.before && pick(p) <= pick(c.before) - 1), relative: true });
export const said = (p: Probe, re: RegExp) => re.test(`${p.text}\n${p.optionTexts.join("\n")}\n${p.buttonTexts.join("\n")}\n${p.tabTexts.join("\n")}`);
export const count = (p: Probe, re: RegExp) => (`${p.text}\n${p.buttonTexts.join("\n")}`.match(new RegExp(re.source, "gi")) ?? []).length;
export const words = (t: string) => t.trim().split(/\s+/).filter(Boolean).length;
/** A line that reads as a sentence: at least eight words, ending as a sentence ends. Table rows, labels and figures are not. */
export const isProse = (line: string) => words(line) >= 8 && /[.!?]["')\]]*$/.test(line.trim());
/**
 * The page's written commentary: runs of consecutive prose lines, so four short paragraphs count as one block as one
 * long paragraph does. Each block is its first line's index among the page's non-empty lines and its length in characters.
 */
export function proseBlocks(text: string): { start: number; chars: number; lines: number }[] {
  const lines = text.split("\n").filter((l) => l.trim());
  const blocks: { start: number; chars: number; lines: number }[] = [];
  lines.forEach((line, i) => {
    if (!isProse(line)) return;
    const last = blocks.at(-1);
    if (last && last.start + last.lines === i) {
      last.chars += line.trim().length;
      last.lines++;
    } else blocks.push({ start: i, chars: line.trim().length, lines: 1 });
  });
  return blocks;
}
/** Commentary of at least `min` characters, in one paragraph or in several in a row. */
export const hasCommentary = (text: string, min = 200) => proseBlocks(text).some((b) => b.chars >= min);
/** Where the first commentary of at least 200 characters starts, as a share of the way down the page (0 to 1); 1 when there is none. */
export const commentaryAt = (p: Probe) => {
  const total = p.text.split("\n").filter((l) => l.trim()).length;
  const block = proseBlocks(p.text).find((b) => b.chars >= 200);
  return block ? block.start / Math.max(1, total) : 1;
};
export const rowsOf = (c: CheckContext, name: string) => c.fixtures[name]?.rows ?? [];
export const latestMonth = (c: CheckContext) => rowsOf(c, "purchases_monthly").map((r) => String(r.month)).sort().at(-1) ?? "";
export const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
/** "2026-04" as the ways a page might write it. */
export const monthWords = (ym: string) => {
  const [y, m] = ym.split("-");
  const name = MONTH_NAMES[Number(m) - 1] ?? "";
  return new RegExp(`${ym}|${name}\\s+${y}|${name.slice(0, 3)}\\w*\\.?\\s+${y}|${name.slice(0, 3)}\\w*\\.?\\s+'?${String(y).slice(2)}`, "i");
};


/**
 * A figure with its unit: "35 days" written together, or a number on a line of its own whose label states the unit
 * ("Average lead time (days)", "Lead time, days", "Lead time in days", "Rate (%)" above or beside it: a stat label over its value,
 * a key and its value, a table header and the cell below it). The number must stand alone on its line within six lines after the
 * label (or on the line just before it); a number inside a sentence near the word does not count, and neither does a label that
 * does not state the unit. `number` and `unit` are regular-expression sources.
 */
export function figureWithUnit(number: string, unit: string): { test(text: string): boolean } {
  const together = new RegExp(`(?<![\\d.,])(?:${number})\\s?(?:-\\s?)?(?:${unit})(?![\\w])`, "i");
  const labelUnit = new RegExp(`\\(\\s*(?:in\\s+)?(?:${unit})\\s*\\)|\\[\\s*(?:${unit})\\s*\\]|,\\s*(?:in\\s+)?(?:${unit})(?![\\w])|\\bin\\s+(?:${unit})(?![\\w])|\\s(?:${unit})\\s*\\)?\\s*$`, "i");
  const alone = new RegExp(`^\\s*(?:${number})\\s*$`);
  return {
    test(text: string) {
      if (together.test(text)) return true;
      const lines = text.split("\n");
      for (let i = 0; i < lines.length; i++) {
        if (lines[i]!.length > 80 || !labelUnit.test(lines[i]!)) continue;
        for (let j = Math.max(0, i - 1); j <= Math.min(lines.length - 1, i + 6); j++) if (j !== i && alone.test(lines[j]!)) return true;
      }
      return false;
    },
  };
}

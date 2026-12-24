import { DataType } from "apache-arrow";
import { numericValue } from "../data/format.js";
import { label } from "../locale/locale.js";

/** How a rule marks what it matches. Each tone has a shape of its own as well as a colour. */
export type GridTone = "info" | "success" | "warning" | "danger";

/**
 * One rule of conditional formatting: where a column's value passes the test, the cell (or with `row` the whole
 * row) is marked with a tone. Plain data, so a saved page or an agent can set it. A number is compared as a
 * number, anything else as text; `between` includes both ends; `empty` matches null and the empty string.
 */
export interface GridRule {
  column: string;
  op: "gt" | "gte" | "lt" | "lte" | "eq" | "neq" | "between" | "contains" | "empty" | "notEmpty";
  /** What the value is compared with. Not needed for `empty` and `notEmpty`. */
  value?: number | string | boolean;
  /** The upper end, for `between`. */
  to?: number | string;
  tone: GridTone;
  /** Mark the whole row, not only the cell. */
  row?: boolean;
  /** What the mark means, read out with the cell and shown as its tooltip: "Over budget". Defaults to the tone's name. */
  label?: string;
}

/** A bar drawn behind a number, as long as the value is large between `min` and `max`: a column that reads as a bar chart. */
export interface GridBar {
  column: string;
  /** The value drawn as no bar. Defaults to 0, so bars start at zero. */
  min?: number;
  /** The value drawn as a full bar. */
  max: number;
}

const comparable = (value: unknown, type: DataType | undefined): number | string | boolean | null => {
  if (value == null) return null;
  if (typeof value === "boolean") return value;
  if (type && (DataType.isInt(type) || DataType.isFloat(type) || DataType.isDecimal(type))) return numericValue(value, type);
  if (typeof value === "number") return value;
  if (typeof value === "bigint") return Number(value);
  // Times compare as ISO text, which sorts as time does.
  if (type && (DataType.isTimestamp(type) || DataType.isDate(type))) return new Date(Number(value)).toISOString();
  return String(value);
};

/** Whether one rule's test holds for a value of its column. */
export function ruleMatches(rule: GridRule, raw: unknown, type?: DataType): boolean {
  const value = comparable(raw, type);
  if (rule.op === "empty") return value === null || value === "";
  if (rule.op === "notEmpty") return value !== null && value !== "";
  if (value === null || rule.value === undefined) return false;
  if (rule.op === "contains") return String(value).toLocaleLowerCase().includes(String(rule.value).toLocaleLowerCase());
  // A number is compared with a number; a rule written with "100" still means 100.
  const numeric = typeof value === "number";
  const against = numeric ? Number(rule.value) : typeof value === "boolean" ? rule.value === true || rule.value === "true" : String(rule.value);
  if (numeric && !Number.isFinite(against as number)) return false;
  switch (rule.op) {
    case "eq":
      return value === against;
    case "neq":
      return value !== against;
    case "gt":
      return value > against;
    case "gte":
      return value >= against;
    case "lt":
      return value < against;
    case "lte":
      return value <= against;
    case "between": {
      if (rule.to === undefined) return false;
      const to = numeric ? Number(rule.to) : String(rule.to);
      return value >= against && value <= to;
    }
  }
}

/** What a rule tests, in words and lower case, for a mark whose author gave no `label`: "above 0.6", "is empty". */
export function ruleWords(rule: GridRule): string {
  const vars = { value: rule.value === undefined ? "" : String(rule.value), to: rule.to === undefined ? "" : String(rule.to) };
  return label(`grid.rule.${rule.op}`, vars);
}

/** What a mark means as the cell says it: the rule's `label`, or what it tests in words ("Above 0.6"). */
export function ruleMeaning(rule: GridRule): string {
  if (rule.label) return rule.label;
  const words = ruleWords(rule);
  return words.charAt(0).toLocaleUpperCase() + words.slice(1);
}

/** The first rule that marks this cell: one on its own column, or a `row` rule on any column of the row. Earlier rules win. */
export function cellRule(rules: GridRule[] | undefined, column: string, valueOf: (column: string) => { value: unknown; type?: DataType } | undefined): GridRule | undefined {
  if (!rules) return undefined;
  for (const rule of rules) {
    if (rule.column !== column && !rule.row) continue;
    const cell = valueOf(rule.column);
    if (cell && ruleMatches(rule, cell.value, cell.type)) return rule;
  }
  return undefined;
}

/** How much of a cell a bar fills, from 0 to 1; undefined for a value that is not a number. */
export function barShare(bar: GridBar, raw: unknown, type?: DataType): number | undefined {
  const value = comparable(raw, type);
  if (typeof value !== "number") return undefined;
  const min = bar.min ?? 0;
  if (!(bar.max > min)) return undefined;
  return Math.max(0, Math.min(1, (value - min) / (bar.max - min)));
}

/**
 * Whether a rule on a text column says what the cell's own words are ("Over target" on a column of statuses): such a
 * cell is drawn as a badge of the rule's tone, the way a `values` map draws it, rather than filled across the cell.
 * A tint across the whole cell stays for numbers and for rules that compare, since there it marks a threshold.
 */
export function badgeRule(rule: GridRule, type: DataType | undefined): boolean {
  return !rule.row && (rule.op === "eq" || rule.op === "contains") && type !== undefined && DataType.isUtf8(type);
}

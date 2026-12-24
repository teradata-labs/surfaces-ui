import { dateFormat } from "../locale/locale.js";
import { periodParts } from "./timeAxis.js";

/**
 * A text or number category that is really a place in the calendar, so its bars keep calendar order whatever their size
 * and read as the words of the calendar: `order` is a number to sort the values by, `name` the words an axis, a tooltip
 * and the text reading write (absent where the value already reads as it should).
 */
export interface CalendarCategory {
  order: (value: string | number) => number;
  name?: (value: string | number) => string;
}

/** The column names that say a number from 1 to 12 is a month of the year: `month`, `month_of_year`, `ship_month`, `mnth`, `mth`. */
const MONTH_COLUMN = /month|mnth|(^|[^a-z])mth([^a-z]|$)/i;

const monthWord = (month: number) => dateFormat({ month: "short", timeZone: "UTC" }).format(Date.UTC(2001, month - 1, 1));
const monthLong = (month: number) => dateFormat({ month: "long", timeZone: "UTC" }).format(Date.UTC(2001, month - 1, 1));

/** The place of an English month's name ("Mar", "march", "SEP") in the year, 1 to 12. */
function monthNamed(value: string): number | undefined {
  const word = value.trim().toLowerCase().replace(/\.$/, "");
  if (word.length < 3) return undefined;
  for (let month = 1; month <= 12; month += 1) {
    const full = monthLong(month).toLowerCase();
    if (word === full || word === full.slice(0, 3) || (month === 9 && word === "sept")) return month;
  }
  return undefined;
}

/**
 * Whether the values of a category column are months of the calendar, and how to order and write them. Three kinds,
 * each only when every value is one (never a guess from some):
 *
 * - a month of the year as a number or as text ("1" to "12", "01" to "12") in a column whose name says month: ordered
 *   as the calendar, written "Jan" to "Dec". A bare number in a column with another name stays a number;
 * - a month's name ("Mar", "March") in any column: ordered as the calendar, written as it came; with the month's number before it
 *   to force an order ("1 Jan", "01 Jan", "2025-01 Jan"), written as the name alone;
 * - a month or a quarter with its year ("2025-03", "2025-Q1"): ordered as the calendar, written as it came (the axis
 *   writes "Mar 2025" itself, `layoutPeriods`).
 *
 * Undefined for anything else, and for fewer than two distinct values (nothing to order).
 */
export function calendarCategory(values: readonly (string | number | null)[], column: string): CalendarCategory | undefined {
  const present = [...new Set(values.filter((value): value is string | number => value !== null && value !== undefined && value !== ""))];
  if (present.length < 2) return undefined;
  const number = (value: string | number): number | undefined => {
    const n = typeof value === "number" ? value : /^\d{1,2}$/.test(value.trim()) ? Number(value) : NaN;
    return Number.isInteger(n) && n >= 1 && n <= 12 ? n : undefined;
  };
  if (MONTH_COLUMN.test(column) && present.every((value) => number(value) !== undefined)) {
    return { order: (value) => number(value) ?? 99, name: (value) => (number(value) ? monthWord(number(value)!) : String(value)) };
  }
  // A month's name with the number its author put before it to keep the order ("1 Jan", "01 Jan", "2025-01 Jan"): the name alone, in that order.
  const numbered = (value: string | number): { month: number; word: string } | undefined => {
    const found = typeof value === "string" ? /^\s*(?:\d{4}[-/ ]?)?0*(\d{1,2})[\s.\-_:)]+([A-Za-z]{3,9})\.?\s*$/.exec(value) : null;
    return found && monthNamed(found[2]!) === Number(found[1]) ? { month: Number(found[1]), word: found[2]! } : undefined;
  };
  if (present.every((value) => numbered(value) !== undefined)) return { order: (value) => numbered(value)?.month ?? 99, name: (value) => (numbered(value) ? numbered(value)!.word[0]!.toUpperCase() + numbered(value)!.word.slice(1) : String(value)) };
  if (present.every((value) => typeof value === "string" && monthNamed(value) !== undefined)) return { order: (value) => monthNamed(String(value)) ?? 99 };
  if (present.every((value) => typeof value === "string" && periodParts(value) !== undefined)) {
    const key = (value: string) => {
      const month = /^(\d{4})-(\d{2})$/.exec(value);
      if (month) return Number(month[1]) * 12 + Number(month[2]) - 1;
      const quarter = /^(\d{4})-Q([1-4])$/.exec(value);
      // A quarter sorts by its first month, so months and quarters in one column keep a single order. Text that is neither (a missing value's "null") goes last.
      return quarter ? Number(quarter[1]) * 12 + (Number(quarter[2]) - 1) * 3 : Number.MAX_SAFE_INTEGER;
    };
    return { order: (value) => key(String(value)) };
  }
  return undefined;
}

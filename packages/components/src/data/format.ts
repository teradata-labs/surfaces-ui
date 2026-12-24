import { DataType } from "apache-arrow";
import { dateFormat, label, numberFormat } from "../locale/locale.js";
import type { ValueMap } from "./values.js";
import { wordsOf } from "./words.js";

export interface FormattedCell {
  text: string;
  /** Numbers align right so digits line up. */
  numeric: boolean;
  isNull: boolean;
  /** Set when the format is "badge": the cell draws its text as a badge of this tone. */
  badge?: BadgeTone;
  /** For a badge whose `values` entry names a colour (a value that is a category, not good or bad): a slot of the theme's categorical colours, from 1, or the name of a hue (`VALUE_HUES`). */
  slot?: number | string;
  /** The value as it is, when `labels` wrote it as other words. Shown with the words ("Failed (FAILED)") where the cell cuts or the viewer opens. */
  raw?: string;
}

/** The tones a badge in a cell can take: the ones `StatusBadge` draws. */
export type BadgeTone = "neutral" | "info" | "success" | "warning" | "danger";

const pad = (n: number, width = 2) => String(n).padStart(width, "0");

function decimal(unscaled: string, scale: number): string {
  if (scale <= 0) return unscaled;
  const negative = unscaled.startsWith("-");
  const digits = (negative ? unscaled.slice(1) : unscaled).padStart(scale + 1, "0");
  return `${negative ? "-" : ""}${digits.slice(0, -scale)}.${digits.slice(-scale)}`;
}

function timestamp(ms: number): string {
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) return String(ms);
  const date = `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
  const time = `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}`;
  const millis = d.getUTCMilliseconds();
  return `${date} ${time}${millis ? `.${pad(millis, 3)}` : ""}`;
}

/** Milliseconds since midnight for a time-of-day value (its unit is the type's: seconds up to nanoseconds); null when it is not one. */
function timeOfDay(value: unknown, type: DataType): number | null {
  if (!DataType.isTime(type)) return null;
  const per = [1000, 1, 1e-3, 1e-6][type.unit] ?? 1;
  const ms = Number(value) * per;
  return Number.isFinite(ms) ? ms : null;
}

/** "09:12:00", or with a fraction "09:12:00.250": the time of day as the database writes it, kept for export and the viewer. */
function clock(ms: number): string {
  const d = new Date(ms);
  const millis = d.getUTCMilliseconds();
  return `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}${millis ? `.${pad(millis, 3)}` : ""}`;
}

/** "9:12 AM" in the components' locale (with seconds when there are some); a time of day, so no zone. */
function clockWords(ms: number): string {
  return dateFormat({ hour: "numeric", minute: "2-digit", ...(Math.floor(ms / 1000) % 60 ? { second: "2-digit" } : {}), timeZone: "UTC" }).format(ms);
}

const TIME_TEXT = /^([01]?\d|2[0-3]):([0-5]\d)(?::([0-5]\d)(?:\.\d+)?)?$/;

function json(value: unknown): string {
  return JSON.stringify(value, (_, v) => (typeof v === "bigint" ? v.toString() : v));
}

/** True for types whose values should be right-aligned. */
export function isNumeric(type: DataType): boolean {
  return DataType.isInt(type) || DataType.isFloat(type) || DataType.isDecimal(type);
}

/** Turns one Arrow value into display text, by its column type. */
export function formatCell(value: unknown, type: DataType): FormattedCell {
  if (value == null) return { text: "null", numeric: false, isNull: true };
  if (DataType.isDecimal(type)) return { text: decimal(String(value), type.scale), numeric: true, isNull: false };
  if (DataType.isTimestamp(type)) return { text: timestamp(Number(value)), numeric: false, isNull: false };
  if (DataType.isDate(type)) return { text: timestamp(Number(value)).slice(0, 10), numeric: false, isNull: false };
  if (DataType.isTime(type)) {
    const ms = timeOfDay(value, type);
    return { text: ms === null ? String(value) : clock(ms), numeric: false, isNull: false };
  }
  if (DataType.isInt(type)) return { text: String(value), numeric: true, isNull: false };
  if (DataType.isFloat(type)) return { text: numberFormat({ maximumFractionDigits: 4 }).format(Number(value)), numeric: true, isNull: false };
  if (DataType.isBool(type)) return { text: value ? "true" : "false", numeric: false, isNull: false };
  if (typeof value === "object") {
    const plain = typeof (value as { toJSON?: unknown }).toJSON === "function" ? (value as { toJSON(): unknown }).toJSON() : value;
    return { text: json(plain), numeric: false, isNull: false };
  }
  return { text: String(value), numeric: typeof value === "number" || typeof value === "bigint", isNull: false };
}

const ISO_TEXT = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2})(\.\d+)?)?\s*(Z|[+-]\d{2}(?::?\d{2})?)?)?$/;

/** The instant an ISO date or date-time text names, in ms (no zone means UTC), and whether it had a time; null when it is not one. */
function isoText(value: string): { ms: number; hasTime: boolean } | null {
  const m = ISO_TEXT.exec(value.trim());
  if (!m) return null;
  const [, y, mo, d, h, mi, s, frac, zone] = m;
  const hasTime = h !== undefined;
  const offset = zone === undefined || zone === "Z" ? "Z" : zone.length === 3 ? `${zone}:00` : zone.length === 5 ? `${zone.slice(0, 3)}:${zone.slice(3)}` : zone;
  // Date.parse rolls 30 February over into March; a day that does not exist is no date.
  const day = new Date(Date.UTC(Number(y), Number(mo) - 1, Number(d)));
  if (day.getUTCMonth() !== Number(mo) - 1 || day.getUTCDate() !== Number(d)) return null;
  const ms = Date.parse(`${y}-${mo}-${d}T${hasTime ? `${h}:${mi}:${s ?? "00"}${frac ?? ""}` : "00:00:00"}${offset}`);
  return Number.isNaN(ms) ? null : { ms, hasTime };
}

/** "Mar 5, 2026", or with the time "Mar 5, 2026, 2:30 PM", or as a month "Mar 2026": in UTC, so a day never shifts with the viewer's zone, in the components' locale. */
function readable(ms: number, withTime: boolean, monthOnly = false): string {
  if (monthOnly) return dateFormat({ year: "numeric", month: "short", timeZone: "UTC" }).format(ms);
  const day = { year: "numeric", month: "short", day: "numeric", timeZone: "UTC" } as const;
  return dateFormat(withTime ? { ...day, hour: "numeric", minute: "2-digit" } : day).format(ms);
}

/** The first instant of a month that "2026-04" names, in ms; null for any other text. */
function monthText(value: string): number | null {
  const m = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(value.trim());
  return m ? Date.UTC(Number(m[1]), Number(m[2]) - 1, 1) : null;
}

const own = (record: Record<string, string> | undefined, key: string): string | undefined => (record && Object.prototype.hasOwnProperty.call(record, key) ? record[key] : undefined);

/** How a column's values are written, when the default for its type is not what a reader needs. */
export interface ColumnFormat {
  /**
   * "number" groups digits; "compact" writes 1.2M; "currency" adds a symbol;
   * "percent" treats 0.12 as 12%; "date" writes a day ("Mar 5, 2026"), "month" the month alone ("Mar 2026"; for monthly rows) and
   * "datetime" adds the time ("Mar 5, 2026, 2:30 PM"), in UTC, for a date or time column and for text that is an ISO date
   * (a month also reads "2026-03"); "iso-date" (2026-03-05) and "iso-datetime"
   * (2026-03-05 14:30:00) keep the ISO form; "text" shows the raw value; "badge" draws it as a small badge.
   */
  kind: "number" | "compact" | "currency" | "percent" | "date" | "month" | "datetime" | "iso-date" | "iso-datetime" | "text" | "badge";
  /** For "text" and "badge": words to show in place of a value, by value (`{ FAILED: "Failed" }`). A value not listed shows as it is. Other kinds ignore it. */
  labels?: Record<string, string>;
  /** For "badge": the tone of each value (`{ FAILED: "danger" }`). A value not listed is neutral. */
  tones?: Record<string, BadgeTone>;
  /** For "text" and "badge", in place of `labels` and `tones`: how each value is shown, the same map a chart's `values` takes, so a badge and a bar of one value match. */
  values?: ValueMap;
  /** For "text" and "badge": a code the other fields do not word is shown as words (`IN_PROGRESS` as "In progress"; `codeWords`). Display only: the value, sorting, filtering and export keep the code. */
  words?: boolean;
  /** Digits after the decimal point. */
  decimals?: number;
  /** ISO 4217 code for "currency". Defaults to USD. */
  currency?: string;
}

/** Turns one Arrow value into display text, using a column format when one is given. */
export function formatCellAs(value: unknown, type: DataType, format: ColumnFormat | undefined): FormattedCell {
  const plain = formatCell(value, type);
  if (plain.isNull) return plain;
  const ms = timeOfDay(value, type);
  // A time of day is written as a time ("9:12 AM"), not as the microseconds a database counts it in; the ISO forms and text keep it as stored.
  if (ms !== null) return format?.kind === "text" || format?.kind === "iso-date" || format?.kind === "iso-datetime" ? plain : { ...plain, text: clockWords(ms) };
  if (typeof value === "string" && DataType.isUtf8(type) && (!format || format.kind === "date" || format.kind === "datetime")) {
    const m = TIME_TEXT.exec(value.trim());
    if (m) return { ...plain, text: clockWords((Number(m[1]) * 60 + Number(m[2])) * 60_000 + Number(m[3] ?? 0) * 1000) };
  }
  if (!format) return plain;
  if (format.kind === "text" || format.kind === "badge") {
    const style = format.values && Object.prototype.hasOwnProperty.call(format.values, plain.text) ? format.values[plain.text] : undefined;
    const words = (style ? style.label : own(format.labels, plain.text)) ?? (format.words ? wordsOf(plain.text) : undefined);
    const shown = { ...plain, numeric: false, ...(words !== undefined && words !== plain.text ? { text: words, raw: plain.text } : {}) };
    if (format.kind !== "badge") return shown;
    if (style) return { ...shown, badge: style.tone ?? "neutral", ...(style.tone === undefined && style.color !== undefined ? { slot: style.color } : {}) };
    return { ...shown, badge: own(format.tones, plain.text) as BadgeTone | undefined ?? "neutral" };
  }
  if (format.kind === "iso-date" || format.kind === "iso-datetime") {
    if (!DataType.isTimestamp(type) && !DataType.isDate(type)) return plain;
    return { ...plain, text: format.kind === "iso-date" ? plain.text.slice(0, 10) : plain.text.slice(0, 19) };
  }
  if (format.kind === "date" || format.kind === "datetime" || format.kind === "month") {
    const withTime = format.kind === "datetime";
    const monthOnly = format.kind === "month";
    if (DataType.isTimestamp(type) || DataType.isDate(type)) {
      const ms = Number(value);
      return Number.isNaN(new Date(ms).getTime()) ? plain : { ...plain, text: readable(ms, withTime, monthOnly) };
    }
    // SQL often hands a date back as text: an ISO one is written as a date, anything else is left as it is.
    const iso = typeof value === "string" ? isoText(value) : null;
    if (iso) return { ...plain, text: readable(iso.ms, withTime && iso.hasTime, monthOnly), numeric: false };
    const month = monthOnly && typeof value === "string" ? monthText(value) : null;
    return month === null ? plain : { ...plain, text: readable(month, false, true), numeric: false };
  }
  const number = DataType.isDecimal(type) ? Number(plain.text) : Number(value);
  if (!Number.isFinite(number)) return plain;
  const digits = format.decimals === undefined ? {} : { minimumFractionDigits: format.decimals, maximumFractionDigits: format.decimals };
  const options: Intl.NumberFormatOptions =
    format.kind === "currency"
      ? { style: "currency", currency: format.currency ?? "USD", ...digits }
      : format.kind === "percent"
        ? { style: "percent", maximumFractionDigits: 1, ...digits }
        : format.kind === "compact"
          ? { notation: "compact", maximumFractionDigits: 1, ...digits }
          : { maximumFractionDigits: 4, ...digits };
  return { text: numberFormat(options).format(number), numeric: true, isNull: false };
}

/** Money and numbers from this size up are written in whole units: "$1,109,337", not "$1,109,336.64". */
const WHOLE_FROM = 1000;

/**
 * The format for a column whose largest value (in magnitude) is `largest`, when the author gave no `decimals`: money
 * and numbers that reach 1,000 are written in whole units, every value of the column alike; small money keeps its
 * cents. Only `currency` and `number` formats are changed: a format with `decimals`, every other kind, and a column
 * with no format at all come back as they were.
 */
export function sizedFormat(format: ColumnFormat | undefined, largest: number): ColumnFormat | undefined {
  return largest >= WHOLE_FROM && format?.decimals === undefined && (format?.kind === "currency" || format?.kind === "number") ? { ...format, decimals: 0 } : format;
}

/**
 * Display text for a cell on screen: like `formatCellAs`, with null, true and
 * false in the page's words (`cell.null`, `cell.true`, `cell.false`).
 * Exports keep the raw text from `formatCell`.
 */
export function displayCell(value: unknown, type: DataType, format: ColumnFormat | undefined): FormattedCell {
  const cell = formatCellAs(value, type, format);
  if (cell.isNull) return { ...cell, text: label("cell.null") };
  if (DataType.isBool(type) && format?.kind !== "text" && format?.kind !== "badge") return { ...cell, text: label(value ? "cell.true" : "cell.false") };
  return cell;
}

/**
 * A number from an Arrow value of any numeric type. DECIMAL arrives as its
 * unscaled integer (790558312 for 7905583.12), so it must be read with its scale;
 * `Number(raw)` alone is off by a power of ten.
 */
export function numericValue(value: unknown, type: DataType): number | null {
  if (value == null) return null;
  const number = DataType.isDecimal(type) ? Number(decimal(String(value), type.scale)) : Number(value);
  return Number.isFinite(number) ? number : null;
}

/** A value suitable for a chart axis or series: numbers stay numbers, times become ISO strings. */
export function chartValue(value: unknown, type: DataType): string | number | null {
  if (value == null) return null;
  if (DataType.isDecimal(type)) return Number(decimal(String(value), type.scale));
  if (DataType.isTimestamp(type)) return new Date(Number(value)).toISOString();
  if (DataType.isDate(type)) return new Date(Number(value)).toISOString().slice(0, 10);
  if (DataType.isTime(type)) {
    const ms = timeOfDay(value, type);
    return ms === null ? String(value) : clock(ms);
  }
  if (typeof value === "bigint") return Number(value);
  if (typeof value === "number") return value;
  if (typeof value === "boolean") return value ? "true" : "false";
  return String(value);
}

/**
 * A value as plain data, for anything that reads a row by column name: numbers stay numbers (a decimal with its
 * point, a whole number past what a number holds as its digits), times become ISO strings, true and false stay.
 */
export function plainValue(value: unknown, type: DataType): string | number | boolean | null {
  if (typeof value === "boolean") return value;
  if (typeof value === "bigint" && !DataType.isDecimal(type) && !DataType.isTimestamp(type) && !DataType.isDate(type) && !Number.isSafeInteger(Number(value))) return String(value);
  return chartValue(value, type);
}

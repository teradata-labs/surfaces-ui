import { getLocale } from "../locale/locale.js";

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
/** Whether text is a time of day as this library keeps one: `HH:MM` on a 24-hour clock. */
export const isTime = (time: string | undefined): time is string => !!time && HHMM.test(time);

const two = (n: number) => String(n).padStart(2, "0");

/**
 * A time of day as a person types it, as `HH:MM` on a 24-hour clock, or undefined when it is not one yet: `14:30`,
 * `1430`, `9`, `2:30 pm`, `2pm`, `12 a.m.`. Either clock is read whichever is shown, so nobody has to know which the
 * box expects.
 */
export function parseTime(typed: string): string | undefined {
  // The spaces are taken off and a long text refused before the pattern runs, and the pattern has no two runs of
  // spaces side by side, so no text a person pastes can make it slow.
  const text = typed.trim();
  if (text.length > 16) return undefined;
  const match = /^(\d{1,2})(?:[:.]?(\d{2}))?(?: ?([ap])\.?(?: ?m\.?)?)?$/i.exec(text);
  if (!match) return undefined;
  const hour = Number(match[1]);
  const minute = Number(match[2] ?? 0);
  const half = match[3]?.toLowerCase();
  if (minute > 59) return undefined;
  if (half) return hour >= 1 && hour <= 12 ? `${two((hour % 12) + (half === "p" ? 12 : 0))}:${two(minute)}` : undefined;
  return hour <= 23 ? `${two(hour)}:${two(minute)}` : undefined;
}

/** A kept time as it is shown: `14:30` on a 24-hour clock, `2:30 PM` on a 12-hour one. */
export function formatTime(time: string, cycle: 12 | 24, words: { am: string; pm: string } = { am: "AM", pm: "PM" }): string {
  if (!isTime(time) || cycle === 24) return time;
  const hour = Number(time.slice(0, 2));
  return `${hour % 12 || 12}:${time.slice(3)} ${hour < 12 ? words.am : words.pm}`;
}

/** The clock the reader's locale tells time on: 12 or 24 hours. */
export function hourCycleOf(locale: string = getLocale()): 12 | 24 {
  try {
    const cycle = new Intl.DateTimeFormat(locale, { hour: "numeric" }).resolvedOptions().hourCycle;
    return cycle === "h23" || cycle === "h24" ? 24 : 12;
  } catch {
    return 24;
  }
}

/** The reader's own time zone as the browser names it (`America/Los_Angeles`), or UTC where it cannot say. */
export function localZone(): string {
  try {
    return new Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    return "UTC";
  }
}

/** Every time zone the browser knows by name, or none where it cannot list them. */
export function zoneList(): string[] {
  try {
    return (Intl as typeof Intl & { supportedValuesOf?(key: string): string[] }).supportedValuesOf?.("timeZone") ?? [];
  } catch {
    return [];
  }
}

const zoneFormats = new Map<string, Intl.DateTimeFormat>();
/** How far a zone's clock is ahead of UTC at a moment, in minutes (behind is negative). Throws for a zone that does not exist. */
export function zoneOffset(zone: string, at: Date): number {
  let format = zoneFormats.get(zone);
  if (!format) {
    format = new Intl.DateTimeFormat("en-US", { timeZone: zone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" });
    zoneFormats.set(zone, format);
  }
  const parts = format.formatToParts(at);
  const part = (type: Intl.DateTimeFormatPartTypes) => Number(parts.find((p) => p.type === type)?.value);
  const wall = Date.UTC(part("year"), part("month") - 1, part("day"), part("hour"), part("minute"), part("second"));
  return Math.round((wall - Math.floor(at.getTime() / 1000) * 1000) / 60000);
}

/**
 * The moment a day and a time on a zone's clock name. A time the clock skips (the hour lost in spring) is read as the
 * time it becomes; one it shows twice (the hour repeated in autumn) as the first of the two.
 */
export function zonedMoment(day: string, time: string, zone: string): Date | undefined {
  const wall = Date.parse(`${day}T${time}:00Z`);
  if (Number.isNaN(wall)) return undefined;
  // The offset at the wall time read as UTC is right except within a few hours of a change of clocks; a second pass,
  // from the moment the first names, settles those.
  const first = wall - zoneOffset(zone, new Date(wall)) * 60000;
  return new Date(wall - zoneOffset(zone, new Date(first)) * 60000);
}

/** A moment as a zone's clock shows it: the day and the time of day. */
export function zonedParts(moment: Date, zone: string): { day: string; time: string } {
  const shifted = new Date(moment.getTime() + zoneOffset(zone, moment) * 60000).toISOString();
  return { day: shifted.slice(0, 10), time: shifted.slice(11, 16) };
}

/** An offset in words: `UTC`, `UTC+05:30`, `UTC−08:00`. */
export function offsetText(minutes: number): string {
  if (minutes === 0) return "UTC";
  const size = Math.abs(minutes);
  return `UTC${minutes < 0 ? "−" : "+"}${two(Math.floor(size / 60))}:${two(size % 60)}`;
}

/** A zone as a person reads it, with how far it is from UTC at a moment: `America/Los Angeles (UTC−08:00)`. */
export function zoneText(zone: string, at: Date = new Date()): string {
  const name = zone.replace(/_/g, " ");
  try {
    return zone === "UTC" ? "UTC" : `${name} (${offsetText(zoneOffset(zone, at))})`;
  } catch {
    return name;
  }
}

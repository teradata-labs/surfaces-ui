import { type KeyboardEvent, useEffect, useRef, useState } from "react";
import { dateFormat, getLocale, label as text } from "../locale/locale.js";
import { Icon, calendarIcon } from "@surfaces-ui/icons";
import { ControlIcon } from "./ItemControls.js";
import { Popover } from "./Popover.js";

/** Days as ISO dates (`2026-11-03`), either end of which may be missing. */
export interface CalendarRange {
  from?: string;
  to?: string;
}

const utc = (day: string) => new Date(`${day}T00:00:00Z`);
const iso = (date: Date) => date.toISOString().slice(0, 10);
const VALID = /^\d{4}-\d{2}-\d{2}$/;
/** Whether text is a day that exists: `2026-02-30` is not. */
export const isDay = (day: string | undefined): day is string => !!day && VALID.test(day) && !Number.isNaN(utc(day).getTime()) && iso(utc(day)) === day;

/** A day some days away. */
export function addDays(day: string, days: number): string {
  const date = utc(day);
  date.setUTCDate(date.getUTCDate() + days);
  return iso(date);
}

/** The same day some months away, or that month's last day when it has no such day (31 January, a month on, is 28 February). */
export function addMonths(day: string, months: number): string {
  const date = utc(day);
  const target = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + months, 1));
  const last = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(date.getUTCDate(), last));
  return iso(target);
}

/** Today where the reader is, as an ISO date. */
export function today(now: Date = new Date()): string {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

/** The weekday a week starts on where the reader is: 0 for Sunday to 6 for Saturday. */
export function weekStart(locale: string = getLocale()): number {
  try {
    const info = new Intl.Locale(locale) as Intl.Locale & { getWeekInfo?(): { firstDay: number }; weekInfo?: { firstDay: number } };
    const first = (info.getWeekInfo?.() ?? info.weekInfo)?.firstDay;
    if (typeof first === "number") return first % 7;
  } catch {
    // An unknown locale: the fallback below.
  }
  return /-(US|CA|MX|JP|BR|IN|IL|PH|AU)\b/i.test(locale) || /^en$/i.test(locale) ? 0 : 1;
}

/** A month as weeks of seven, each a day or nothing where the week runs into another month. */
export function monthWeeks(month: string, firstDay = 0): (string | undefined)[][] {
  const first = utc(`${month.slice(0, 7)}-01`);
  const days = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  const lead = (first.getUTCDay() - firstDay + 7) % 7;
  const cells: (string | undefined)[] = [...Array.from({ length: lead }, () => undefined), ...Array.from({ length: days }, (_, i) => addDays(iso(first), i))];
  while (cells.length % 7 !== 0) cells.push(undefined);
  return Array.from({ length: cells.length / 7 }, (_, week) => cells.slice(week * 7, week * 7 + 7));
}

/**
 * What a press on a day makes of a range. With nothing chosen, or a whole range, the day starts a new one; with one
 * end chosen it is the other end, whichever way round.
 */
export function pickDay(range: CalendarRange, day: string): CalendarRange {
  if (range.from && !range.to) return day < range.from ? { from: day, to: range.from } : { from: range.from, to: day };
  if (range.to && !range.from) return day > range.to ? { from: range.to, to: day } : { from: day, to: range.to };
  return { from: day };
}

export interface CalendarProps {
  /** What the days are of, for assistive technology: "Order date". */
  label: string;
  /** The days chosen. For one day, `from` and `to` are the same. */
  value: CalendarRange;
  onChange(value: CalendarRange): void;
  /** Choose one day, not a range: every press calls `onChange` with that day as both ends. */
  single?: boolean;
  /** The earliest and latest days that can be chosen, as ISO dates. */
  min?: string;
  max?: string;
  className?: string;
}

/**
 * A month of days to choose from, drawn with the theme: one day, or a range by pressing its first day and then its
 * last. Arrow keys move by a day or a week, Home and End to the ends of the week, Page Up and Page Down by a month
 * (with Shift, a year), and above the days are a button for the month either side and a list each for the month and
 * the year, so a day years away is a few presses. One day is in the tab order. Every day says its whole date, and
 * whether it starts, ends or is inside the range.
 */
export function Calendar({ label, value, onChange, single, min, max, className }: CalendarProps) {
  const from = isDay(value.from) ? value.from : undefined;
  const to = isDay(value.to) ? value.to : undefined;
  const now = today();
  // The day the keyboard is on, which also says which month is shown.
  const [cursor, setCursor] = useState(() => from ?? to ?? (max && now > max ? max : min && now < min ? min : now));
  // Days chosen somewhere else (typed in a box beside it) bring their month into view.
  const given = `${from ?? ""}/${to ?? ""}`;
  const [seen, setSeen] = useState(given);
  if (seen !== given) {
    setSeen(given);
    const shown = from ?? to;
    if (shown && shown.slice(0, 7) !== cursor.slice(0, 7)) setCursor(shown);
  }
  const [hover, setHover] = useState<string | undefined>();
  const grid = useRef<HTMLTableElement>(null);
  // Focus follows the keyboard's day once that day is drawn, which for another month is after the next render.
  const follow = useRef(false);
  useEffect(() => {
    if (!follow.current) return;
    follow.current = false;
    grid.current?.querySelector<HTMLElement>(`[data-day="${cursor}"]`)?.focus();
  }, [cursor]);
  const firstDay = weekStart();
  const weeks = monthWeeks(cursor, firstDay);
  const allowed = (day: string) => (!min || day >= min) && (!max || day <= max);
  const move = (day: string, focus = true) => {
    const next = min && day < min ? min : max && day > max ? max : day;
    follow.current = focus && next !== cursor;
    setCursor(next);
  };
  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>, day: string) => {
    const weekday = (utc(day).getUTCDay() - firstDay + 7) % 7;
    const next =
      event.key === "ArrowLeft" ? addDays(day, -1)
      : event.key === "ArrowRight" ? addDays(day, 1)
      : event.key === "ArrowUp" ? addDays(day, -7)
      : event.key === "ArrowDown" ? addDays(day, 7)
      : event.key === "Home" ? addDays(day, -weekday)
      : event.key === "End" ? addDays(day, 6 - weekday)
      : event.key === "PageUp" ? addMonths(day, event.shiftKey ? -12 : -1)
      : event.key === "PageDown" ? addMonths(day, event.shiftKey ? 12 : 1)
      : undefined;
    if (next === undefined) return;
    event.preventDefault();
    move(next);
  };
  const choose = (day: string) => {
    setCursor(day);
    onChange(single ? { from: day, to: day } : pickDay({ from, to }, day));
  };
  // With one end chosen, the days a pointer would add are shown before it presses.
  const pending = !single && ((from && !to) || (to && !from)) ? (from ?? to) : undefined;
  const span = pending && hover ? (hover < pending ? [hover, pending] : [pending, hover]) : from && to ? [from, to] : undefined;
  const title = dateFormat({ month: "long", year: "numeric", timeZone: "UTC" }).format(utc(cursor));
  const weekdays = Array.from({ length: 7 }, (_, i) => new Date(Date.UTC(2023, 0, 1 + firstDay + i)));
  const monthOf = (day: string) => day.slice(0, 7);
  const canGo = (months: number) => {
    const edge = months < 0 ? addDays(`${monthOf(cursor)}-01`, -1) : addMonths(`${monthOf(cursor)}-01`, 1);
    return allowed(edge);
  };
  const shownYear = utc(cursor).getUTCFullYear();
  const shownMonth = utc(cursor).getUTCMonth();
  const thisYear = Number(now.slice(0, 4));
  // The years offered: those the limits allow, or a century back and twenty on (a birthday, a contract's end).
  const firstYear = min ? Number(min.slice(0, 4)) : Math.min(shownYear, thisYear - 100);
  const lastYear = max ? Number(max.slice(0, 4)) : Math.max(shownYear, thisYear + 20);
  const years = Array.from({ length: Math.max(1, lastYear - firstYear + 1) }, (_, i) => firstYear + i);
  const monthNames = Array.from({ length: 12 }, (_, i) => dateFormat({ month: "long", timeZone: "UTC" }).format(new Date(Date.UTC(2023, i, 1))));
  const monthAllowed = (year: number, month: number) => {
    const first = iso(new Date(Date.UTC(year, month, 1)));
    return (!max || first <= max) && (!min || addDays(addMonths(first, 1), -1) >= min);
  };
  // The same day of the month chosen, or its last day (31 January to February is the 28th), kept inside the limits.
  const jump = (year: number, month: number) => move(addMonths(cursor, (year - shownYear) * 12 + (month - shownMonth)), false);
  return (
    <div className={["sf-calendar", className].filter(Boolean).join(" ")}>
      <div className="sf-calendar-head">
        <button type="button" className="sf-calendar-step" aria-label={text("calendar.previous")} disabled={!canGo(-1)} onClick={() => move(addMonths(cursor, -1), false)}>
          <ControlIcon icon="earlier" />
        </button>
        {/* A month or a year far away is one choice, not a press for every month between. */}
        <span className="sf-calendar-jump">
          <select className="sf-input sf-calendar-month" aria-label={text("calendar.month")} value={shownMonth} onChange={(event) => jump(shownYear, Number(event.target.value))}>
            {monthNames.map((name, index) => (
              <option key={name} value={index} disabled={!monthAllowed(shownYear, index)}>
                {name}
              </option>
            ))}
          </select>
          <select className="sf-input sf-calendar-year" aria-label={text("calendar.year")} value={shownYear} onChange={(event) => jump(Number(event.target.value), shownMonth)}>
            {years.map((year) => (
              <option key={year} value={year}>
                {year}
              </option>
            ))}
          </select>
        </span>
        {/* The month in words, said when it changes however it was changed. */}
        <p className="sf-calendar-title sf-visually-hidden" aria-live="polite">
          {title}
        </p>
        <button type="button" className="sf-calendar-step" aria-label={text("calendar.next")} disabled={!canGo(1)} onClick={() => move(addMonths(cursor, 1), false)}>
          <ControlIcon icon="later" />
        </button>
      </div>
      <table ref={grid} className="sf-calendar-grid" aria-label={`${label}, ${title}`} onPointerLeave={() => setHover(undefined)}>
        <thead>
          <tr>
            {weekdays.map((day) => (
              <th key={day.getUTCDay()} scope="col" abbr={dateFormat({ weekday: "long", timeZone: "UTC" }).format(day)}>
                {dateFormat({ weekday: "narrow", timeZone: "UTC" }).format(day)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {weeks.map((week, w) => (
            <tr key={week.find(Boolean) ?? w}>
              {week.map((day, d) => {
                if (!day) return <td key={`blank-${d}`} />;
                const start = day === (span?.[0] ?? from);
                const end = day === (span?.[1] ?? to);
                const inside = span !== undefined && day > span[0]! && day < span[1]!;
                const chosen = day === from || day === to;
                const state = chosen && from === to ? "" : day === from ? text("calendar.start") : day === to ? text("calendar.end") : from && to && day > from && day < to ? text("calendar.inside") : "";
                return (
                  <td key={day} data-in-range={inside || undefined} data-range-start={(span && start) || undefined} data-range-end={(span && end) || undefined}>
                    <button
                      type="button"
                      className="sf-calendar-day"
                      data-day={day}
                      tabIndex={day === cursor ? 0 : -1}
                      aria-pressed={chosen}
                      aria-current={day === now ? "date" : undefined}
                      aria-label={`${dateFormat({ dateStyle: "full", timeZone: "UTC" }).format(utc(day))}${state ? `, ${state}` : ""}`}
                      disabled={!allowed(day)}
                      onClick={() => choose(day)}
                      onKeyDown={(event) => onKeyDown(event, day)}
                      onPointerEnter={() => setHover(day)}
                      onFocus={() => setHover(day)}
                    >
                      {utc(day).getUTCDate()}
                    </button>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export interface DateFieldProps {
  /** What the day is, for assistive technology: "Value". */
  label: string;
  /** The day as an ISO date, or whatever has been typed so far. */
  value: string;
  onChange(value: string): void;
  min?: string;
  max?: string;
  invalid?: boolean;
  describedBy?: string;
  /** The box's id, for a `<label htmlFor>` of the host's own. */
  id?: string;
  /** The id of what names the box on the page (a form's own label), used in place of `label` for the box. */
  labelledBy?: string;
  name?: string;
  required?: boolean;
  disabled?: boolean;
  className?: string;
}

/**
 * One day, typed as `YYYY-MM-DD` or pressed on a calendar that opens from the button beside the box. The calendar
 * is this library's, so it follows the theme where the browser's own date box does not.
 */
export function DateField({ label, value, onChange, min, max, invalid, describedBy, id, labelledBy, name, required, disabled, className }: DateFieldProps) {
  const [open, setOpen] = useState(false);
  return (
    <span className={["sf-date-field", className].filter(Boolean).join(" ")}>
      <input className="sf-input" type="text" inputMode="numeric" autoComplete="off" id={id} name={name} required={required} disabled={disabled} aria-label={labelledBy ? undefined : label} aria-labelledby={labelledBy} aria-invalid={invalid ? true : undefined} aria-describedby={describedBy} placeholder={text("dates.format")} value={value} onChange={(event) => onChange(event.target.value)} />
      <Popover label={text("dates.pick")} icon={<Icon icon={calendarIcon} />} iconOnly align="end" open={open} onOpenChange={setOpen} disabled={disabled}>
        <Calendar
          label={label}
          single
          value={isDay(value) ? { from: value, to: value } : {}}
          min={min}
          max={max}
          onChange={(range) => {
            onChange(range.from ?? "");
            setOpen(false);
          }}
        />
      </Popover>
    </span>
  );
}

import type { FilterSpec } from "@surfaces-ui/data";
import { useId, useState } from "react";
import { dateFormat, label as text } from "../locale/locale.js";
import { Popover } from "./Popover.js";

/** A relative range, kept relative: "the last 30 days" means the last 30 days whenever the page is opened. */
export type DateRangePreset = "7d" | "30d" | "90d" | "12m" | "month" | "quarter" | "year";

/**
 * A span of days. Either a `preset`, which stays relative, or fixed days as ISO dates (`2026-11-01`), either end
 * of which may be left open. Neither means all time.
 */
export interface DateRange {
  preset?: DateRangePreset;
  from?: string;
  to?: string;
}

export const DATE_RANGE_PRESETS: readonly DateRangePreset[] = ["7d", "30d", "90d", "12m", "month", "quarter", "year"];

const PRESET_LABEL = {
  "7d": "filter.range7d",
  "30d": "filter.range30d",
  "90d": "filter.range90d",
  "12m": "filter.range12m",
  month: "filter.rangeMonth",
  quarter: "dates.quarter",
  year: "filter.rangeYear",
} as const;

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

/** The day after an ISO date, as an ISO date. */
function nextDay(day: string): string {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + 1);
  return date.toISOString().slice(0, 10);
}

/** What is wrong with a range a person typed, as a label key; undefined when it can be used. */
export function dateRangeProblem(range: DateRange): "dates.badDate" | "dates.backwards" | undefined {
  if (range.preset) return undefined;
  if ((range.from && !ISO_DAY.test(range.from)) || (range.to && !ISO_DAY.test(range.to))) return "dates.badDate";
  if (range.from && range.to && range.from > range.to) return "dates.backwards";
  return undefined;
}

/**
 * The filters that hold a column to a range, in the plain form every data component takes. A preset becomes
 * `since`, which the query works out when it is sent; fixed days become "on or after" the first and "before the day
 * after" the last, so the whole last day is included whether the column is a date or a time.
 */
export function dateRangeFilters(column: string, range: DateRange | undefined): FilterSpec[] {
  if (!range || dateRangeProblem(range)) return [];
  if (range.preset) return [{ column, op: "since", values: [range.preset] }];
  return [...(range.from ? [{ column, op: "gte" as const, values: [range.from] }] : []), ...(range.to ? [{ column, op: "lt" as const, values: [nextDay(range.to)] }] : [])];
}

/** A range in words: "Last 30 days", "Nov 1 – Nov 30, 2026", "From Nov 1, 2026", "All time". */
export function dateRangeText(range: DateRange | undefined): string {
  if (!range || dateRangeProblem(range)) return text("dates.all");
  if (range.preset) return text(PRESET_LABEL[range.preset]);
  const day = (value: string) => dateFormat({ dateStyle: "medium", timeZone: "UTC" }).format(new Date(`${value}T00:00:00Z`));
  if (range.from && range.to) return range.from === range.to ? day(range.from) : `${day(range.from)} – ${day(range.to)}`;
  if (range.from) return text("dates.fromDay", { day: day(range.from) });
  if (range.to) return text("dates.untilDay", { day: day(range.to) });
  return text("dates.all");
}

export interface DateRangePickerProps {
  /** What the range is of, on the button and as the panel's name: "Order date". */
  label: string;
  value: DateRange | undefined;
  /** The range chosen: a preset, fixed days, or undefined for all time. Never called with a range that cannot be used. */
  onChange(value: DateRange | undefined): void;
  /** The presets offered, in this order. Defaults to all of them. */
  presets?: readonly DateRangePreset[];
  /** The earliest and latest days that may be picked, as ISO dates. */
  min?: string;
  max?: string;
  /** Leave out "All time", for a view that must always have a range. */
  required?: boolean;
  align?: "start" | "end";
  disabled?: boolean;
  className?: string;
}

/**
 * A button that says the range in force and opens the ways to change it: the usual relative ranges as one list,
 * and two date boxes for fixed days. A relative range stays relative in a saved page. The date boxes are the
 * browser's own, so they bring its calendar, its keyboard and the reader's date order.
 */
export function DateRangePicker({ label, value, onChange, presets = DATE_RANGE_PRESETS, min, max, required, align, disabled, className }: DateRangePickerProps) {
  const id = useId();
  const [open, setOpen] = useState(false);
  // What is typed in the boxes, which may not be a usable range yet.
  const [draft, setDraft] = useState<{ from: string; to: string }>({ from: value?.from ?? "", to: value?.to ?? "" });
  const [shown, setShown] = useState(value);
  if (shown !== value) {
    setShown(value);
    setDraft({ from: value?.from ?? "", to: value?.to ?? "" });
  }
  const problem = dateRangeProblem({ from: draft.from || undefined, to: draft.to || undefined });
  const setDay = (end: "from" | "to", day: string) => {
    const next = { ...draft, [end]: day };
    setDraft(next);
    const range = { from: next.from || undefined, to: next.to || undefined };
    if (!dateRangeProblem(range)) onChange(range.from || range.to ? range : required ? value : undefined);
  };
  const choose = (next: DateRange | undefined) => {
    onChange(next);
    setOpen(false);
  };
  const fixed = !value?.preset && Boolean(value?.from || value?.to);
  return (
    <Popover label={label} summary={dateRangeText(value)} open={open} onOpenChange={setOpen} align={align} disabled={disabled} className={["sf-dates", className].filter(Boolean).join(" ")}>
      <div className="sf-dates-panel">
        <div className="sf-dates-presets" role="radiogroup" aria-label={text("dates.quick")}>
          {presets.map((preset) => (
            <label key={preset} className="sf-dates-preset">
              <input type="radio" name={`${id}-preset`} checked={value?.preset === preset} onChange={() => choose({ preset })} />
              <span>{text(PRESET_LABEL[preset])}</span>
            </label>
          ))}
          {!required && (
            <label className="sf-dates-preset">
              <input type="radio" name={`${id}-preset`} checked={!value?.preset && !fixed} onChange={() => choose(undefined)} />
              <span>{text("dates.all")}</span>
            </label>
          )}
        </div>
        <fieldset className="sf-dates-fixed" data-on={fixed || undefined}>
          <legend>{text("dates.fixed")}</legend>
          <label htmlFor={`${id}-from`}>{text("dates.from")}</label>
          <input id={`${id}-from`} className="sf-input" type="date" value={draft.from} min={min} max={draft.to || max} aria-invalid={problem ? true : undefined} aria-describedby={problem ? `${id}-problem` : undefined} onChange={(event) => setDay("from", event.target.value)} />
          <label htmlFor={`${id}-to`}>{text("dates.to")}</label>
          <input id={`${id}-to`} className="sf-input" type="date" value={draft.to} min={draft.from || min} max={max} aria-invalid={problem ? true : undefined} aria-describedby={problem ? `${id}-problem` : undefined} onChange={(event) => setDay("to", event.target.value)} />
          {problem && (
            <p id={`${id}-problem`} className="sf-dates-problem" role="alert">
              {text(problem)}
            </p>
          )}
        </fieldset>
      </div>
    </Popover>
  );
}

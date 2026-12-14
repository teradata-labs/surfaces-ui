import { Icon, timeIcon } from "@surfaces-ui/icons";
import { useState } from "react";
import { label as text } from "../locale/locale.js";
import { Switch } from "./Fields.js";
import { Popover } from "./Popover.js";
import { SegmentedControl } from "./SegmentedControl.js";
import { formatTime, hourCycleOf, isTime, parseTime } from "./time.js";

export interface TimeFieldProps {
  /** What the time is of, for assistive technology: "Starts at". */
  label: string;
  /** The time as `HH:MM` on a 24-hour clock, or whatever has been typed so far. */
  value: string;
  /** Told `HH:MM` on a 24-hour clock once what is typed or pressed is a time, and the text as typed until then. */
  onChange(value: string): void;
  /** The clock the time is shown and chosen on. Left out, the reader's locale decides and a switch beside the hours changes it. */
  hourCycle?: 12 | 24;
  onHourCycleChange?(cycle: 12 | 24): void;
  /** The minutes offered to press, this many apart. Any minute can still be typed. Defaults to 5. */
  minuteStep?: number;
  /** The box's id, for a `<label htmlFor>` of the host's own. */
  id?: string;
  /** The id of what names the box on the page, used in place of `label` for the box. */
  labelledBy?: string;
  name?: string;
  required?: boolean;
  disabled?: boolean;
  invalid?: boolean;
  describedBy?: string;
  className?: string;
}

const two = (n: number) => String(n).padStart(2, "0");

/**
 * A time of day, typed or pressed. The box reads either clock (`14:30`, `2:30 pm`, `1430`); the button beside it
 * opens the hours and the minutes as buttons, one press each, on a 12-hour or a 24-hour clock. The value is always
 * `HH:MM` on a 24-hour clock, whichever is shown. It knows nothing of days or time zones: a field that keeps a
 * moment puts this beside a `DateField` and says which zone the time is in.
 */
export function TimeField(props: TimeFieldProps) {
  const { label, value, onChange, minuteStep = 5, id, labelledBy, name, required, disabled, invalid, describedBy, className } = props;
  const [own, setOwn] = useState<12 | 24>(() => hourCycleOf());
  const cycle = props.hourCycle ?? own;
  const words = { am: text("time.am"), pm: text("time.pm") };
  const shown = (time: string) => (isTime(time) ? formatTime(time, cycle, words) : time);
  const [typed, setTyped] = useState(() => shown(value));
  // What is typed is the box's own while it reads as the value given ("2pm" for 14:00); a value from outside, or the
  // other clock, writes it again.
  const given = `${value}|${cycle}`;
  const [seen, setSeen] = useState(given);
  if (seen !== given) {
    const clockChanged = seen.slice(seen.lastIndexOf("|") + 1) !== String(cycle);
    setSeen(given);
    if (clockChanged || (parseTime(typed) ?? typed) !== value) setTyped(shown(value));
  }
  const [open, setOpen] = useState(false);
  const current = parseTime(typed);
  const hour = current === undefined ? undefined : Number(current.slice(0, 2));
  const minute = current === undefined ? undefined : Number(current.slice(3));
  // Before an hour is chosen on a 12-hour clock, which half of the day the hours are of.
  const [half, setHalf] = useState<"am" | "pm">("am");
  const afternoon = hour === undefined ? half === "pm" : hour >= 12;
  const pick = (nextHour: number, nextMinute: number) => {
    const time = `${two(nextHour)}:${two(nextMinute)}`;
    setTyped(formatTime(time, cycle, words));
    if (time !== value) onChange(time);
  };
  const hours = cycle === 24 ? Array.from({ length: 24 }, (_, i) => i) : [12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
  const asHour = (shownHour: number) => (cycle === 24 ? shownHour : (shownHour % 12) + (afternoon ? 12 : 0));
  const step = Math.min(30, Math.max(1, Math.round(minuteStep)));
  const minutes = Array.from({ length: Math.ceil(60 / step) }, (_, i) => i * step);
  const changeClock = (next: 12 | 24) => {
    if (props.hourCycle === undefined) setOwn(next);
    props.onHourCycleChange?.(next);
  };
  return (
    <span className={["sf-time-field", className].filter(Boolean).join(" ")}>
      <input
        className="sf-input"
        type="text"
        autoComplete="off"
        id={id}
        name={name}
        required={required}
        disabled={disabled}
        aria-label={labelledBy ? undefined : label}
        aria-labelledby={labelledBy}
        aria-invalid={invalid ? true : undefined}
        aria-describedby={describedBy}
        placeholder={text(cycle === 24 ? "time.format24" : "time.format12")}
        value={typed}
        onChange={(event) => {
          setTyped(event.target.value);
          const next = parseTime(event.target.value) ?? event.target.value;
          if (next !== value) onChange(next);
        }}
        // Left as "2pm", it is written the way every other time here is.
        onBlur={() => current !== undefined && setTyped(formatTime(current, cycle, words))}
      />
      <Popover label={text("time.pick")} icon={<Icon icon={timeIcon} />} iconOnly align="end" open={open} onOpenChange={setOpen} disabled={disabled} panelClassName="sf-time-panel">
        <div className="sf-time-part">
          <span className="sf-time-part-name">{text("time.hour")}</span>
          {cycle === 12 && (
            <SegmentedControl
              label={text("time.half")}
              options={[
                { value: "am", label: words.am },
                { value: "pm", label: words.pm },
              ]}
              value={afternoon ? "pm" : "am"}
              onChange={(next) => {
                setHalf(next);
                if (hour !== undefined) pick((hour % 12) + (next === "pm" ? 12 : 0), minute ?? 0);
              }}
            />
          )}
        </div>
        <div className="sf-time-options" role="group" aria-label={text("time.hour")} data-clock={cycle}>
          {hours.map((option) => (
            <button key={option} type="button" className="sf-time-option" aria-pressed={hour !== undefined && asHour(option) === hour} onClick={() => pick(asHour(option), minute ?? 0)}>
              {cycle === 24 ? two(option) : option}
            </button>
          ))}
        </div>
        <span className="sf-time-part-name">{text("time.minute")}</span>
        <div className="sf-time-options" role="group" aria-label={text("time.minute")}>
          {minutes.map((option) => (
            <button
              key={option}
              type="button"
              className="sf-time-option"
              aria-pressed={minute === option}
              onClick={() => {
                // The minute is the last thing chosen, so the time is whole and the panel has done its work.
                pick(hour ?? 0, option);
                setOpen(false);
              }}
            >
              {two(option)}
            </button>
          ))}
        </div>
        <Switch layout="inline" label={text("time.clock24")} checked={cycle === 24} onChange={(checked) => changeClock(checked ? 24 : 12)} />
      </Popover>
    </span>
  );
}

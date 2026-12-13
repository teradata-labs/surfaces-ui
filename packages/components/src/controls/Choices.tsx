import { type ReactNode, useId } from "react";

export interface ChoiceOption {
  value: string;
  /** The choice in a few words. */
  label: ReactNode;
  /** A line under it: what choosing it means. */
  description?: ReactNode;
  /** A picture above the words: a preview of a look, a logo, an icon. Never read aloud. */
  media?: ReactNode;
  disabled?: boolean;
}

export interface ChoiceCardsProps {
  /** What is being chosen, for assistive technology and as the heading over the cards unless `hideLabel`. */
  label: string;
  hideLabel?: boolean;
  options: ChoiceOption[];
  /** The chosen option's value; an empty string while nothing is chosen. */
  value: string;
  onChange(value: string): void;
  /** How many cards a row, on a container wide enough: one column on a phone whatever this says. Defaults to as many as fit. */
  columns?: 1 | 2 | 3 | 4;
  /** The radio group's form name. */
  name?: string;
  className?: string;
}

/**
 * A choice of one from a few, each drawn as a card with room for a line of explanation or a picture: which look,
 * which plan, which kind of thing to make. A radio group of real radio buttons, so it is one tab stop, the arrow
 * keys move the choice, and it sends its value with a form. For short labels with nothing to explain use
 * `SegmentedControl`; for many, `Select`.
 */
export function ChoiceCards({ label, hideLabel, options, value, onChange, columns, name, className }: ChoiceCardsProps) {
  const id = useId();
  return (
    <fieldset className={["sf-choices", className].filter(Boolean).join(" ")} data-columns={columns}>
      <legend className={hideLabel ? "sf-visually-hidden" : "sf-choices-label"}>{label}</legend>
      <div className="sf-choices-list">
        {options.map((option, index) => (
          <label key={option.value} className="sf-choice" data-checked={option.value === value || undefined} data-disabled={option.disabled || undefined}>
            <input type="radio" className="sf-choice-input" name={name ?? id} value={option.value} checked={option.value === value} disabled={option.disabled} aria-labelledby={`${id}-${index}-label`} aria-describedby={option.description ? `${id}-${index}` : undefined} onChange={() => onChange(option.value)} />
            {option.media && (
              <span className="sf-choice-media" aria-hidden="true">
                {option.media}
              </span>
            )}
            <span className="sf-choice-words">
              <span id={`${id}-${index}-label`} className="sf-choice-label">
                {option.label}
              </span>
              {option.description && (
                <span id={`${id}-${index}`} className="sf-choice-description">
                  {option.description}
                </span>
              )}
            </span>
            <span className="sf-choice-mark" aria-hidden="true" />
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export interface ChipOption {
  value: string;
  label: ReactNode;
  disabled?: boolean;
}

interface ChipShared {
  /** What the chips choose, for assistive technology: "Time range", "Categories". */
  label: string;
  options: ChipOption[];
  /** Keep the chips on one line that scrolls sideways (a phone's filter row), instead of wrapping onto more lines. */
  scroll?: boolean;
  name?: string;
  className?: string;
}

export type ChipGroupProps = ChipShared &
  (
    | {
        /** Any number of chips may be on. */
        multiple: true;
        value: string[];
        onChange(value: string[]): void;
      }
    | {
        multiple?: false;
        /** The chosen chip; an empty string for none. */
        value: string;
        onChange(value: string): void;
      }
  );

/**
 * A row of pills to filter or pick with one press: a time range, categories, people. One of them (radio buttons:
 * one tab stop, arrows move the choice) or, with `multiple`, any number (check boxes, each its own tab stop). A
 * chosen chip is filled and carries a check mark, so it reads without colour. It filters nothing itself: the host
 * holds `value`.
 */
export function ChipGroup(props: ChipGroupProps) {
  const { label, options, scroll, name, className } = props;
  const id = useId();
  const on = (value: string) => (props.multiple ? props.value.includes(value) : props.value === value);
  const toggle = (value: string) => {
    if (props.multiple) props.onChange(props.value.includes(value) ? props.value.filter((v) => v !== value) : [...props.value, value]);
    else props.onChange(value);
  };
  return (
    <fieldset className={["sf-chips", className].filter(Boolean).join(" ")} data-scroll={scroll || undefined}>
      <legend className="sf-visually-hidden">{label}</legend>
      {options.map((option) => (
        <label key={option.value} className="sf-chip" data-checked={on(option.value) || undefined} data-disabled={option.disabled || undefined}>
          <input type={props.multiple ? "checkbox" : "radio"} className="sf-chip-input" name={name ?? id} value={option.value} checked={on(option.value)} disabled={option.disabled} onChange={() => toggle(option.value)} />
          <span className="sf-chip-mark" aria-hidden="true" />
          <span className="sf-chip-label">{option.label}</span>
        </label>
      ))}
    </fieldset>
  );
}

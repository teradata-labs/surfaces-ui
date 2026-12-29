import { type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes, forwardRef, useId } from "react";
import { statesRequired } from "../form/required.js";

interface FieldShared {
  /** What the field is for, above it. Always given: a placeholder is not a label. */
  label: string;
  /** Keep the label for assistive technology only, where the place it sits already says what it is (a search box in a toolbar). */
  hideLabel?: boolean;
  /** A line of help under the field: what to write, or what happens to it. */
  help?: ReactNode;
  /** What is wrong with what was entered, and how to put it right. The field is marked invalid and the words are announced. */
  error?: ReactNode;
  className?: string;
}

/** The label, help and error around one control, tied to it by id. */
function useField(id: string | undefined, help: ReactNode, error: ReactNode) {
  const own = useId();
  const fieldId = id ?? own;
  const helpId = `${fieldId}-help`;
  const errorId = `${fieldId}-error`;
  const describedBy = [error ? errorId : "", help ? helpId : ""].filter(Boolean).join(" ") || undefined;
  return { fieldId, helpId, errorId, describedBy };
}

function FieldFrame({ kind, label, hideLabel, help, error, className, ids, required, children }: FieldShared & { kind: string; ids: ReturnType<typeof useField>; required?: boolean; children: ReactNode }) {
  return (
    <div className={["sf-fieldbox", className].filter(Boolean).join(" ")} data-kind={kind} data-invalid={error ? true : undefined}>
      <label className={hideLabel ? "sf-visually-hidden" : "sf-fieldbox-label"} htmlFor={ids.fieldId}>
        {label}
        {required && !statesRequired(label) && (
          <span className="sf-fieldbox-required" aria-hidden="true">
            {" "}
            *
          </span>
        )}
      </label>
      {children}
      {help && (
        <p id={ids.helpId} className="sf-fieldbox-help">
          {help}
        </p>
      )}
      {error && (
        <p id={ids.errorId} className="sf-fieldbox-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

export interface TextFieldProps extends FieldShared, Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange" | "className" | "size"> {
  value: string;
  /** Given the new text on every keystroke. */
  onChange(value: string): void;
  /** Several lines: a `<textarea>` of this many rows that a person can make taller. */
  rows?: number;
}

/**
 * One line of text with its label (or several lines with `rows`): a name, an address, a search. The label is always
 * there; help and an error are tied to the box so they are read with it. For a box that suggests as a person types
 * use `Combobox`.
 */
export const TextField = forwardRef<HTMLInputElement | HTMLTextAreaElement, TextFieldProps>(function TextField(props, ref) {
  const { label, hideLabel, help, error, className, value, onChange, rows, id, required, ...rest } = props;
  const ids = useField(id, help, error);
  const shared = { id: ids.fieldId, className: "sf-input", value, required, "aria-invalid": error ? true : undefined, "aria-describedby": ids.describedBy } as const;
  return (
    <FieldFrame kind="text" label={label} hideLabel={hideLabel} help={help} error={error} className={className} ids={ids} required={required}>
      {rows !== undefined ? (
        <textarea ref={ref as React.Ref<HTMLTextAreaElement>} {...(rest as unknown as TextareaHTMLAttributes<HTMLTextAreaElement>)} {...shared} rows={rows} onChange={(event) => onChange(event.target.value)} />
      ) : (
        <input ref={ref as React.Ref<HTMLInputElement>} type="text" {...rest} {...shared} onChange={(event) => onChange(event.target.value)} />
      )}
    </FieldFrame>
  );
});

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

export interface SelectProps extends FieldShared, Omit<SelectHTMLAttributes<HTMLSelectElement>, "value" | "onChange" | "className" | "multiple" | "size"> {
  value: string;
  onChange(value: string): void;
  options: SelectOption[];
  /** Words for "nothing chosen yet", as a first entry that cannot be picked again: "Choose a folder". */
  placeholder?: string;
}

/**
 * A choice of one from a list, as the platform's own select: it opens as a wheel on a phone and a list on a
 * computer, and is typed into to find an entry. For two to eight choices that should all be in view use
 * `SegmentedControl`, `ChipGroup` or `ChoiceCards`.
 */
export const Select = forwardRef<HTMLSelectElement, SelectProps>(function Select(props, ref) {
  const { label, hideLabel, help, error, className, value, onChange, options, placeholder, id, required, ...rest } = props;
  const ids = useField(id, help, error);
  return (
    <FieldFrame kind="select" label={label} hideLabel={hideLabel} help={help} error={error} className={className} ids={ids} required={required}>
      <select ref={ref} {...rest} id={ids.fieldId} className="sf-input sf-select" value={value} required={required} aria-invalid={error ? true : undefined} aria-describedby={ids.describedBy} onChange={(event) => onChange(event.target.value)}>
        {placeholder !== undefined && (
          <option value="" disabled>
            {placeholder}
          </option>
        )}
        {options.map((option) => (
          <option key={option.value} value={option.value} disabled={option.disabled}>
            {option.label}
          </option>
        ))}
      </select>
    </FieldFrame>
  );
});

interface ToggleShared {
  /** What is switched on or agreed to: "Keep the computer awake". */
  label: ReactNode;
  /** A line under the label saying what it does, in plain words. Read after the label. */
  description?: ReactNode;
  checked: boolean;
  onChange(checked: boolean): void;
  className?: string;
}

export interface CheckboxProps extends ToggleShared, Omit<InputHTMLAttributes<HTMLInputElement>, "checked" | "onChange" | "className" | "type"> {
  /** Some but not all of what it stands for is chosen (a "select all" over a part-chosen list). */
  indeterminate?: boolean;
}

/**
 * A check box with its label and an optional line of explanation: something agreed to or included, which takes
 * effect when the form around it is saved. For a setting that takes effect at once use `Switch`.
 */
export const Checkbox = forwardRef<HTMLInputElement, CheckboxProps>(function Checkbox(props, ref) {
  const { label, description, checked, onChange, className, indeterminate, id, ...rest } = props;
  const own = useId();
  const fieldId = id ?? own;
  return (
    <div className={["sf-toggle", className].filter(Boolean).join(" ")} data-kind="checkbox" data-disabled={rest.disabled || undefined}>
      <input
        ref={(element) => {
          if (element) element.indeterminate = !!indeterminate;
          if (typeof ref === "function") ref(element);
          else if (ref) ref.current = element;
        }}
        {...rest}
        id={fieldId}
        type="checkbox"
        className="sf-toggle-input"
        checked={checked}
        aria-describedby={description ? `${fieldId}-description` : undefined}
        onChange={(event) => onChange(event.target.checked)}
      />
      <label className="sf-toggle-label" htmlFor={fieldId}>
        {label}
      </label>
      {description && (
        <p id={`${fieldId}-description`} className="sf-toggle-description">
          {description}
        </p>
      )}
    </div>
  );
});

export interface SwitchProps extends ToggleShared, Omit<InputHTMLAttributes<HTMLInputElement>, "checked" | "onChange" | "className" | "type" | "role"> {
  /**
   * "row" (the default) puts the words at the start and the switch at the end of a full-width row, as a settings
   * list does. "inline" puts the switch first with the words after it.
   */
  layout?: "row" | "inline";
}

/**
 * A switch with its label and an optional line of explanation: a setting that is on or off and takes effect at once.
 * The whole row is its label, so a press anywhere on the words switches it. For something that waits for a Save
 * button use `Checkbox`.
 */
export const Switch = forwardRef<HTMLInputElement, SwitchProps>(function Switch(props, ref) {
  const { label, description, checked, onChange, className, layout = "row", id, ...rest } = props;
  const own = useId();
  const fieldId = id ?? own;
  return (
    <div className={["sf-toggle", className].filter(Boolean).join(" ")} data-kind="switch" data-layout={layout} data-disabled={rest.disabled || undefined}>
      {/* biome-ignore lint/a11y/useAriaPropsForRole: a check box says whether it is on through `checked`. */}
      <input ref={ref} {...rest} id={fieldId} type="checkbox" role="switch" className="sf-toggle-input" checked={checked} aria-describedby={description ? `${fieldId}-description` : undefined} onChange={(event) => onChange(event.target.checked)} />
      <label className="sf-toggle-label" htmlFor={fieldId}>
        {label}
      </label>
      {description && (
        <p id={`${fieldId}-description`} className="sf-toggle-description">
          {description}
        </p>
      )}
    </div>
  );
});

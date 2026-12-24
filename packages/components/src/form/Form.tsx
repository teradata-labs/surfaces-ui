import { create, type JsonObject, type JsonValue } from "@bufbuild/protobuf";
import { type FieldConditionSpec, type Forms, checkSubmission, fieldAsked, fieldCondition } from "@surfaces-ui/data";
import { FieldType, FormDefinitionSchema } from "@surfaces-ui/proto";
import { type FormEvent, type ReactNode, createContext, useContext, useId, useRef, useState } from "react";
import { DateField, isDay } from "../controls/Calendar.js";
import { TimeField } from "../controls/TimeField.js";
import { isTime, localZone, zoneList, zoneText, zonedMoment, zonedParts } from "../controls/time.js";
import { label as text } from "../locale/locale.js";
import { statesRequired } from "./required.js";

const FormsContext = createContext<Forms | undefined>(undefined);

/** Supplies where forms send their submissions. Without it a form only reports what was entered. */
export function FormsProvider({ forms, children }: { forms: Forms; children: ReactNode }) {
  return <FormsContext.Provider value={forms}>{children}</FormsContext.Provider>;
}

export function useOptionalForms(override?: Forms): Forms | undefined {
  const context = useContext(FormsContext);
  return override ?? context;
}

export type FormFieldKind = "text" | "longtext" | "number" | "integer" | "boolean" | "date" | "datetime" | "choice";

/** One field of a form: what it holds and the rules it must meet. The same rules are checked again by the backend. */
export interface FormFieldSpec {
  /** The key the value is sent and stored under. */
  name: string;
  label: string;
  type: FormFieldKind;
  required?: boolean;
  /** For "choice": the values that can be chosen. */
  options?: string[];
  /** For "choice": what is shown for an option's value, where it differs from the value. Never sent or checked. */
  labels?: Record<string, string>;
  min?: number;
  max?: number;
  step?: number;
  maxLength?: number;
  /** A regular expression the whole text must match. */
  pattern?: string;
  /** A sentence under the field, outside the label. */
  help?: string;
  placeholder?: string;
  /**
   * A fact that follows from other answers (a supplier's risk tier), not something to fill in: drawn as its label over
   * its value as text, with no control. Empty, it says quietly that it waits (`placeholder`, else "Shown once it is known").
   */
  readOnly?: boolean;
  /** Asked for only while another field of the form holds this: `{ field: "kind", equals: "Table" }`. Not drawn, not required and sent as null otherwise. */
  visibleWhen?: FieldConditionSpec;
}

const KIND_TYPE: Record<FormFieldKind, FieldType> = {
  text: FieldType.TEXT,
  longtext: FieldType.TEXT,
  number: FieldType.NUMBER,
  integer: FieldType.INTEGER,
  boolean: FieldType.BOOLEAN,
  date: FieldType.DATE,
  datetime: FieldType.DATETIME,
  choice: FieldType.CHOICE,
};

/** The fields as the backend's form definition, so the browser checks exactly what the server will. */
export function formDefinition(formId: string, fields: FormFieldSpec[]) {
  return create(FormDefinitionSchema, {
    id: formId,
    fields: fields.map((f) => ({ name: f.name, label: f.label, type: KIND_TYPE[f.type], required: f.required ?? false, options: f.options ?? [], min: f.min, max: f.max, maxLength: f.maxLength, pattern: f.pattern ?? "", help: f.help ?? "", visibleWhen: fieldCondition(f.visibleWhen) })),
  });
}

/**
 * A stored moment as a date and time box shows it: `YYYY-MM-DDTHH:mm` on the reader's own clock. The value a
 * date and time field keeps is the moment in UTC (`2026-12-12T22:30:00.000Z`), and the box works in local time, so
 * the UTC digits must not be shown as they are: away from UTC the time would jump by the reader's offset as soon
 * as it was chosen. Empty for no value or one that is not a moment.
 */
function localDateTime(value: string): string {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const two = (n: number) => String(n).padStart(2, "0");
  return `${String(date.getFullYear()).padStart(4, "0")}-${two(date.getMonth() + 1)}-${two(date.getDate())}T${two(date.getHours())}:${two(date.getMinutes())}`;
}

/** A moment as the day and time a clock shows: the reader's own clock for no zone, a named zone's otherwise. */
function dateTimeParts(value: string, zone: string): { day: string; time: string } {
  const none = { day: "", time: "" };
  if (!value) return none;
  if (!zone) {
    const local = localDateTime(value);
    return { day: local.slice(0, 10), time: local.slice(11) };
  }
  const moment = new Date(value);
  return Number.isNaN(moment.getTime()) ? none : zonedParts(moment, zone);
}

/** The moment in UTC that a day and a time on a clock name, or empty while either is unfinished. */
function dateTimeMoment(parts: { day: string; time: string }, zone: string): string {
  if (!isDay(parts.day) || !isTime(parts.time)) return "";
  const moment = zone ? zonedMoment(parts.day, parts.time, zone) : new Date(`${parts.day}T${parts.time}`);
  return moment && !Number.isNaN(moment.getTime()) ? moment.toISOString() : "";
}

interface DateTimeFieldProps {
  id: string;
  label: string;
  /** The moment in UTC, or empty. */
  value: string;
  onChange(value: string): void;
  disabled?: boolean;
  required?: boolean;
  invalid?: boolean;
  describedBy?: string;
}

/**
 * A day and a time of day on a clock the reader chooses, kept as one moment in UTC. The day is a `DateField` (typed,
 * or pressed on this library's calendar), the time a `TimeField` (typed, or pressed, on a 12-hour or 24-hour clock),
 * and beside them is the zone the two are read in: the reader's own to begin with, UTC, or any other. Beneath, the
 * moment is written in UTC, which is what is kept. The browser's own date and time box is not used, since it follows
 * no theme and names no zone. A day chosen with no time yet is given midnight, shown in the box to be changed, so a
 * day pressed on the calendar is a whole value. While either part is unfinished the value is empty.
 */
function DateTimeField({ id, label, value, onChange, disabled, required, invalid, describedBy }: DateTimeFieldProps) {
  // Empty for the reader's own clock, which the browser reads without being told its name.
  const [zone, setZone] = useState("");
  const [parts, setParts] = useState(() => dateTimeParts(value, zone));
  // What this field last said. A value that is not that came from outside (a record read again, an agent's change)
  // and replaces what is typed; the field's own value coming back does not, so half a time stays as typed.
  const sent = useRef(value);
  const seen = useRef(value);
  if (value !== seen.current) {
    seen.current = value;
    if (value !== sent.current) {
      sent.current = value;
      setParts(dateTimeParts(value, zone));
    }
  }
  const set = (typed: { day: string; time: string }) => {
    const next = isDay(typed.day) && typed.time === "" && !isDay(parts.day) ? { ...typed, time: "00:00" } : typed;
    setParts(next);
    const out = dateTimeMoment(next, zone);
    if (out === sent.current) return;
    sent.current = out;
    onChange(out);
  };
  // Another zone shows the same moment on its clock: the value does not change, so looking at a saved record in UTC
  // edits nothing. To enter a time in another zone, choose the zone and then the time.
  const changeZone = (next: string) => {
    const moment = dateTimeMoment(parts, zone);
    setZone(next);
    if (moment) setParts(dateTimeParts(moment, next));
  };
  const moment = dateTimeMoment(parts, zone);
  const own = localZone();
  const at = moment ? new Date(moment) : new Date();
  const others = zoneList().filter((name) => name !== own && name !== "UTC");
  const momentId = `${id}-moment`;
  const described = [describedBy, moment ? momentId : ""].filter(Boolean).join(" ") || undefined;
  return (
    <span className="sf-form-datetime">
      <DateField id={id} label={label} labelledBy={`${id}-label`} value={parts.day} required={required} disabled={disabled} invalid={invalid} describedBy={described} onChange={(day) => set({ ...parts, day })} />
      <TimeField label={text("form.time", { label })} value={parts.time} disabled={disabled} invalid={invalid} describedBy={described} onChange={(time) => set({ ...parts, time })} />
      <select className="sf-input sf-form-zone" aria-label={text("form.zone", { label })} value={zone} disabled={disabled} onChange={(event) => changeZone(event.target.value)}>
        <option value="">{text("form.ownZone", { zone: zoneText(own, at) })}</option>
        <option value="UTC">UTC</option>
        {/* Named only: working out four hundred offsets on every draw is not worth it, and the one chosen says its own. */}
        {others.map((name) => (
          <option key={name} value={name}>
            {name === zone ? zoneText(name, at) : name.replace(/_/g, " ")}
          </option>
        ))}
      </select>
      {moment && (
        <span id={momentId} className="sf-form-help sf-form-moment">
          {text("form.moment", { moment: `${moment.slice(0, 10)} ${moment.slice(11, 16)}` })}
        </span>
      )}
    </span>
  );
}

export interface FieldInputProps {
  field: FormFieldSpec;
  value: unknown;
  onChange(value: JsonValue): void;
  error?: string;
  disabled?: boolean;
}

/** One labelled input of the right kind, with its help and its error tied to it for assistive technology. */
export function FieldInput({ field, value, onChange, error, disabled }: FieldInputProps) {
  const id = useId();
  if (field.readOnly) {
    const shown = value == null || value === "" ? undefined : field.labels?.[String(value)] ?? String(value);
    return (
      <div className="sf-form-field sf-form-fact" role="group" aria-labelledby={`${id}-label`} data-waiting={shown === undefined ? "" : undefined}>
        <span id={`${id}-label`} className="sf-form-label">
          {field.label}
        </span>
        <p className="sf-form-fact-value">
          {shown ?? field.placeholder ?? text("form.factWaiting")}
        </p>
        {field.help && <p className="sf-form-help">{field.help}</p>}
      </div>
    );
  }
  const describedBy = [field.help ? `${id}-help` : "", error ? `${id}-error` : ""].filter(Boolean).join(" ") || undefined;
  const common = { id, name: field.name, disabled, "aria-invalid": error ? true : undefined, "aria-describedby": describedBy, required: field.required };
  const str = value == null ? "" : String(value);
  let input: ReactNode;
  switch (field.type) {
    case "longtext":
      input = <textarea {...common} className="sf-input sf-form-textarea" value={str} maxLength={field.maxLength} placeholder={field.placeholder} onChange={(e) => onChange(e.target.value)} />;
      break;
    case "number":
    case "integer":
      input = (
        <input
          {...common}
          className="sf-input"
          type="number"
          inputMode={field.type === "integer" ? "numeric" : "decimal"}
          value={str}
          min={field.min}
          max={field.max}
          step={field.step ?? (field.type === "integer" ? 1 : "any")}
          placeholder={field.placeholder}
          onChange={(e) => onChange(e.target.value === "" ? "" : Number(e.target.value))}
        />
      );
      break;
    case "boolean":
      return (
        <div className="sf-form-field sf-form-check">
          <input {...common} required={undefined} type="checkbox" checked={value === true} onChange={(e) => onChange(e.target.checked)} />
          <label htmlFor={id}>
            {field.label}
            {field.required && !statesRequired(field.label) && <span className="sf-form-required"> {text("form.required")}</span>}
          </label>
          {field.help && <p id={`${id}-help`} className="sf-form-help">{field.help}</p>}
          {error && <p id={`${id}-error`} className="sf-form-error" role="alert">{error}</p>}
        </div>
      );
    case "date":
      // A day typed or pressed on this library's calendar, never the browser's own date box.
      input = <DateField id={id} name={field.name} label={field.label} labelledBy={`${id}-label`} value={str} required={field.required} disabled={disabled} invalid={!!error} describedBy={describedBy} onChange={onChange} />;
      break;
    case "datetime":
      // The boxes read and write the reader's own clock; the value is the same moment in UTC.
      input = <DateTimeField id={id} label={field.label} value={str} required={field.required} disabled={disabled} invalid={!!error} describedBy={describedBy} onChange={onChange} />;
      break;
    case "choice":
      input =
        (field.options?.length ?? 0) <= 4 ? (
          <div role="radiogroup" aria-labelledby={`${id}-label`} aria-describedby={describedBy} className="sf-form-choices">
            {(field.options ?? []).map((option) => (
              <label key={option} className="sf-form-choice">
                <input type="radio" name={`${id}-${field.name}`} value={option} checked={str === option} disabled={disabled} onChange={() => onChange(option)} />
                {field.labels?.[option] ?? option}
              </label>
            ))}
          </div>
        ) : (
          <select {...common} className="sf-input" value={str} onChange={(e) => onChange(e.target.value)}>
            <option value="">{text("form.choose")}</option>
            {(field.options ?? []).map((option) => (
              <option key={option} value={option}>
                {field.labels?.[option] ?? option}
              </option>
            ))}
          </select>
        );
      break;
    default:
      input = <input {...common} className="sf-input" type="text" value={str} maxLength={field.maxLength} placeholder={field.placeholder} onChange={(e) => onChange(e.target.value)} />;
  }
  return (
    <div className="sf-form-field">
      <label id={`${id}-label`} htmlFor={field.type === "choice" && (field.options?.length ?? 0) <= 4 ? undefined : id} className="sf-form-label">
        {field.label}
        {field.required && !statesRequired(field.label) && <span className="sf-form-required"> {text("form.required")}</span>}
      </label>
      {input}
      {field.help && (
        <p id={`${id}-help`} className="sf-form-help">
          {field.help}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} className="sf-form-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

export interface FormResult {
  /** Stored by the backend, with its id. */
  submissionId?: string;
  /** What was sent, after checking: numbers as numbers, times in UTC. */
  values: JsonObject;
}

export interface FormProps {
  /** The form as the backend knows it. With a `Forms` backend, submissions go there under this id. */
  formId: string;
  fields: FormFieldSpec[];
  title?: string;
  description?: string;
  submitLabel?: string;
  /** The values; leave out to let the form keep its own. */
  values?: JsonObject;
  onValuesChange?(values: JsonObject): void;
  /** Called after the values pass every check (and, with a backend, after it stored them). */
  onSubmit?(result: FormResult): void;
  /** Where to send submissions. Defaults to `FormsProvider`; without either, the form only calls `onSubmit`. */
  forms?: Forms;
  /** Lay the fields out yourself; the form still checks and submits them. */
  children?: ReactNode;
  /** Clear the form after a successful submission. Default true. */
  resetOnSubmit?: boolean;
  className?: string;
}

type Status = { kind: "idle" } | { kind: "sending" } | { kind: "saved"; text: string } | { kind: "rejected"; text: string };

/**
 * A form that checks what a person entered against its fields and submits
 * it. The same rules run again in the backend, which decides where the
 * values are stored; this component never names a table or writes SQL.
 * Errors are shown beside each field and announced; nothing is sent while
 * any field is wrong.
 */
export function Form(props: FormProps) {
  const { formId, fields, title, description, submitLabel = text("form.submit"), onSubmit, children } = props;
  const forms = useOptionalForms(props.forms);
  const [own, setOwn] = useState<JsonObject>({});
  const values = props.values ?? own;
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [status, setStatus] = useState<Status>({ kind: "idle" });
  const key = useRef(0);
  const headingId = useId();

  const setValues = (next: JsonObject) => {
    if (props.values === undefined) setOwn(next);
    props.onValuesChange?.(next);
  };
  const change = (name: string, value: JsonValue) => {
    setValues({ ...values, [name]: value });
    if (errors[name]) setErrors(({ [name]: _gone, ...rest }) => rest);
  };

  const definition = formDefinition(formId, fields);
  // Fields that wait on another are drawn only while it holds what they wait for.
  const asked = fields.filter((_, index) => fieldAsked(definition, definition.fields[index]!, values));

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (status.kind === "sending") return;
    const checked = checkSubmission(definition, values);
    if (checked.errors.length > 0) {
      setErrors(Object.fromEntries(checked.errors.map((e) => [e.field, e.message])));
      setStatus({ kind: "rejected", text: checked.errors.length === 1 ? text("form.needsAttentionOne") : text("form.needsAttention", { count: checked.errors.length }) });
      return;
    }
    setErrors({});
    if (!forms) {
      onSubmit?.({ values: checked.values });
      setStatus({ kind: "saved", text: text("form.sent") });
      if (props.resetOnSubmit !== false) setValues({});
      return;
    }
    setStatus({ kind: "sending" });
    try {
      const response = await forms.submit({ formId, values: checked.values, idempotencyKey: `${formId}-${Date.now()}-${key.current++}` });
      if (!response.submission) {
        setErrors(Object.fromEntries(response.fieldErrors.map((e) => [e.field, e.message])));
        setStatus({ kind: "rejected", text: response.message || text("form.notSaved") });
        return;
      }
      setStatus({ kind: "saved", text: response.message || text("form.saved") });
      onSubmit?.({ submissionId: response.submission.id, values: (response.submission.values ?? checked.values) as JsonObject });
      if (props.resetOnSubmit !== false) setValues({});
    } catch (error) {
      setStatus({ kind: "rejected", text: text("form.couldNotSend", { error: error instanceof Error ? error.message : String(error) }) });
    }
  };

  return (
    <form className={["sf-form", props.className].filter(Boolean).join(" ")} onSubmit={submit} noValidate aria-labelledby={title ? headingId : undefined}>
      {title && (
        <p id={headingId} className="sf-form-title">
          {title}
        </p>
      )}
      {description && <p className="sf-form-help">{description}</p>}
      {children ?? asked.map((field) => <FieldInput key={field.name} field={field} value={values[field.name]} error={errors[field.name]} disabled={status.kind === "sending"} onChange={(v) => change(field.name, v)} />)}
      {children && Object.keys(errors).length > 0 && (
        <ul className="sf-form-error" role="alert">
          {Object.entries(errors).map(([name, message]) => (
            <li key={name}>
              {fields.find((f) => f.name === name)?.label ?? name}: {message}
            </li>
          ))}
        </ul>
      )}
      <div className="sf-form-actions">
        <button type="submit" className="sf-button" data-variant="primary" disabled={status.kind === "sending"} aria-busy={status.kind === "sending" || undefined}>
          {status.kind === "sending" ? text("form.sending") : submitLabel}
        </button>
        <p className={status.kind === "rejected" ? "sf-form-error" : "sf-form-status"} role="status" aria-live="polite">
          {status.kind === "saved" || status.kind === "rejected" ? status.text : ""}
        </p>
      </div>
      <p className="sf-form-help">{forms ? text("form.connected") : text("form.notConnected")}</p>
    </form>
  );
}

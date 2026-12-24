import type { JsonValue } from "@bufbuild/protobuf";
import { FieldInput, Form, type FormFieldSpec, type FormProps, formDefinition, statesRequired } from "@surfaces-ui/components";
import { checkSubmission } from "@surfaces-ui/data";
import { useEffect, useId, useRef, useState } from "react";
import { useRunFieldError } from "@surfaces-ui/runtime";
import { type ComponentRenderer, type RenderProps, useInputCheck, useNamedRequired } from "./Surface.js";
import { label as words } from "@surfaces-ui/components";

type FormValues = NonNullable<FormProps["values"]>;

const text = (value: unknown): string => (value == null || typeof value === "object" ? "" : String(value));
const num = (value: unknown): number | undefined => (typeof value === "number" ? value : undefined);

/** A field directly under a heading that says what the field's label says shows the label once: the heading's, and the field keeps its own name for a screen reader. */
function shareHeading(node: HTMLElement | null) {
  const above = node?.previousElementSibling;
  const name = node?.querySelector(".sf-form-label, .sf-fieldbox-label")?.firstChild?.textContent?.trim().toLowerCase();
  if (name && above?.matches('.sf-a2-text[data-variant^="h"]') && above.textContent?.toLowerCase().includes(name)) node!.setAttribute("data-heading-shared", "");
}

/** A choice directly under a heading that already says it is required needs no mark of its own beside it. */
function requiredAbove(node: HTMLElement | null) {
  const above = node?.previousElementSibling;
  if (above?.matches(".sf-a2-text") && statesRequired(above.textContent ?? "")) node!.setAttribute("data-required-above", "");
}

/**
 * One input bound to the data model at `value.path`. It checks itself by the rules a `Form` uses (required, a
 * range, a pattern) and says what is wrong beside the field, once the person has left it: nobody is told a field
 * is missing while they are still on their way to it. A Button that names it in `requires` waits for it, and a
 * press on that Button has it say what is wrong at once.
 */
function LooseInput({ type, extra, props, component, setData }: RenderProps & { type: FormFieldSpec["type"]; extra?: (props: Record<string, unknown>) => Partial<FormFieldSpec> }) {
  const [left, setLeft] = useState(false);
  // A Button that waits for this input makes it required, so the page never lists as needed what it did not mark.
  const named = useNamedRequired(component.id);
  const field: FormFieldSpec = {
    name: component.id,
    label: text(props.label),
    type,
    help: text(props.help) || undefined,
    placeholder: text(props.placeholder) || undefined,
    required: (props.required === true || named) && props.readOnly !== true ? true : undefined,
    ...extra?.(props),
    ...(props.readOnly === true ? { readOnly: true } : {}),
  };
  // A required yes-or-no box is one that must be ticked.
  const missing = field.type === "boolean" && field.required && props.value !== true;
  const problem = field.readOnly ? undefined : missing ? `${field.label} is required.` : checkSubmission(formDefinition("field", [{ ...field, name: "value" }]), { value: (props.value ?? null) as JsonValue }).errors[0]?.message;
  const check = useInputCheck(component.id, field.label, problem);
  // A value the person did not type (a `setValue` that cleared the box after a run) starts the field again: an
  // empty box the app emptied is not one the person left empty.
  const typed = useRef<string>(JSON.stringify(props.value ?? null));
  useEffect(() => {
    const now = JSON.stringify(props.value ?? null);
    if (now === typed.current) return;
    typed.current = now;
    setLeft(false);
    check.restart();
  }, [props.value]); // eslint-disable-line react-hooks/exhaustive-deps
  // What the server said about this value when an operation was given it (`run`): shown here, beside the field, until
  // the person changes the value. Focus goes to the first field the server named.
  const bound = (component.value as { "@path"?: unknown } | undefined)?.["@path"];
  const refused = useRunFieldError(typeof bound === "string" && bound.startsWith("/") ? bound : undefined);
  const box = useRef<HTMLDivElement | null>(null);
  const [told, setTold] = useState<{ at: string; value: unknown }>();
  useEffect(() => {
    if (!refused.at) return;
    setTold({ at: refused.at, value: props.value });
    if (refused.first) box.current?.querySelector<HTMLElement>("input, select, textarea")?.focus();
  }, [refused.at]); // eslint-disable-line react-hooks/exhaustive-deps
  const server = refused.message && told?.at === refused.at && told?.value === props.value ? refused.message : undefined;
  const error = server ?? (left || check.shown ? problem : undefined);
  return (
    <div
      className="sf-a2-field"
      data-optional={field.required || field.readOnly ? undefined : ""}
      ref={(node) => {
        box.current = node;
        check.ref(node);
        shareHeading(node);
      }}
      onBlur={() => setLeft(true)}
    >
      <FieldInput
        field={field}
        value={props.value}
        error={error}
        onChange={(value) => {
          typed.current = JSON.stringify(value ?? null);
          setData(component.value, value);
        }}
      />
    </div>
  );
}

/**
 * A component that writes a choice (a RowList or DataGrid `select`, a FilterSelect `value`, Chips `selected`) can be
 * waited for like an input: a Button that names its id in `requires` stays unavailable while the path holds nothing, and
 * a press says what is missing here, beside the thing to choose, and moves focus to its first control. The component
 * is drawn as it was, in a box that takes no room (`display: contents`); one with no such path is not waited for.
 */
function Choice({ render, binding, args }: { render: ComponentRenderer; binding: "select" | "value" | "selected"; args: RenderProps }) {
  const { component, props } = args;
  const held = props[binding];
  const empty = held == null || held === "" || held === false || (Array.isArray(held) && held.length === 0);
  const label = text(props.label);
  const problem = (component as Record<string, unknown>)[binding] != null && empty ? (label ? `${label}: choose one to continue.` : "Choose one of the options to continue.") : undefined;
  // An id such as `part-grid` is the last thing to name it by, and is said as words.
  const check = useInputCheck(component.id, label || component.id.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/[-_]+/g, " ").replace(/^./, (c) => c.toUpperCase()), problem);
  const bound = (component as Record<string, unknown>)[binding] != null;
  const named = useNamedRequired(component.id);
  const needed = (props.required === true || named) && bound;
  const own = component.component === "FilterSelect";
  return (
    <div
      className="sf-a2-choice"
      data-choice=""
      data-bound={bound ? "" : undefined}
      data-optional={bound && !needed ? "" : undefined}
      ref={(node) => {
        check.ref(node);
        requiredAbove(node);
      }}
    >
      {needed && !own && !statesRequired(label) && <span className="sf-form-required sf-a2-choice-mark">{words("form.required")}</span>}
      {render(own && needed ? { ...args, props: { ...props, required: true } } : args)}
      {check.shown && problem && (
        <p className="sf-form-error" role="alert">
          {problem}
        </p>
      )}
    </div>
  );
}

/** A renderer of a component that writes a choice at `binding`, which a Button's `requires` may wait for. */
export function waitable(render: ComponentRenderer, binding: "select" | "value" | "selected"): ComponentRenderer {
  return (args: RenderProps) => <Choice render={render} binding={binding} args={args} />;
}

function input(type: FormFieldSpec["type"], extra?: (props: Record<string, unknown>) => Partial<FormFieldSpec>): ComponentRenderer {
  return (args: RenderProps) => <LooseInput {...args} type={type} extra={extra} />;
}

function SliderView({ props, component, setData }: RenderProps) {
  const id = useId();
  const min = num(props.min) ?? 0;
  const max = num(props.max) ?? 100;
  const value = num(props.value) ?? min;
  return (
    <div className="sf-form-field">
      <label className="sf-form-label" htmlFor={id}>
        {text(props.label)}: <output htmlFor={id}>{value}</output>
      </label>
      <input
        id={id}
        className="sf-form-slider"
        type="range"
        min={min}
        max={max}
        step={num(props.step) ?? 1}
        value={value}
        aria-describedby={props.help ? `${id}-help` : undefined}
        onChange={(event) => setData(component.value, Number(event.target.value))}
      />
      {props.help != null && (
        <p id={`${id}-help`} className="sf-form-help">
          {text(props.help)}
        </p>
      )}
    </div>
  );
}

function FormView({ props, component, dispatch, setData }: RenderProps) {
  const bound = component.values != null;
  const formId = text(props.formId);
  return (
    <Form
      formId={formId}
      title={text(props.title) || undefined}
      description={text(props.description) || undefined}
      fields={(props.fields as FormFieldSpec[]) ?? []}
      submitLabel={text(props.submitLabel) || undefined}
      values={bound ? ((props.values && typeof props.values === "object" ? props.values : {}) as FormValues) : undefined}
      onValuesChange={bound ? (values) => setData(component.values, values) : undefined}
      onSubmit={(result) => dispatch(component.action, { formId, values: result.values, submissionId: result.submissionId ?? "" })}
    />
  );
}

export const formRenderers: Record<string, ComponentRenderer> = {
  TextField: input("text", (p) => ({ type: p.multiline === true ? "longtext" : "text", maxLength: num(p.maxLength), pattern: text(p.pattern) || undefined })),
  NumberField: input("number", (p) => ({ min: num(p.min), max: num(p.max), step: num(p.step) })),
  ChoicePicker: input("choice", (p) => {
    // An option is its text, or `{ label, value }`: the value is what is written and checked, the label what is shown.
    const options = (Array.isArray(p.options) ? (p.options as unknown[]) : []).map((option) => (option !== null && typeof option === "object" ? { label: text((option as Record<string, unknown>).label), value: text((option as Record<string, unknown>).value) } : { label: text(option), value: text(option) }));
    const labels = Object.fromEntries(options.filter((option) => option.label !== option.value).map((option) => [option.value, option.label]));
    return { options: options.map((option) => option.value), ...(Object.keys(labels).length > 0 ? { labels } : {}) };
  }),
  CheckBox: input("boolean"),
  DateTimeInput: input("date", (p) => ({ type: p.mode === "datetime" ? "datetime" : "date" })),
  Slider: SliderView,
  Form: FormView,
};

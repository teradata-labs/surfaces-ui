import { create, type JsonObject, type JsonValue } from "@bufbuild/protobuf";
import { type DataSource, type Operations, fieldAsked, queryErrorInfo } from "@surfaces-ui/data";
import { FieldType, FormDefinitionSchema } from "@surfaces-ui/proto";
import { type FormEvent, type MouseEvent, type ReactNode, useEffect, useId, useMemo, useRef, useState } from "react";
import type { OnContext } from "../controls/context.js";
import { useOptionalDataSource } from "../data/DataSourceProvider.js";
import { FieldInput } from "../form/Form.js";
import { label as text } from "../locale/locale.js";
import { type RecordOperation, type RecordRow, draftWith, fieldSpec, recordPlan, recordReader, recordSave } from "./record.js";

/**
 * How the last save stands, as whoever ran the operation reports it. It is the shape of an app shell's run state
 * (`/@run/<id>`), so a renderer passes that straight in.
 */
export interface RecordSaveState {
  status: "running" | "approving" | "done" | "partial" | "invalid" | "refused" | "stale" | "failed";
  /** The server's sentence for the person. */
  message?: string;
  /** For `invalid`: what the server would not take, by argument. */
  errors?: Record<string, string>;
  /** When this was reported: a new answer is a new time. */
  at: string;
}

export interface RecordFormProps {
  /** What the record is, for assistive technology: "Ticket". */
  label: string;
  /**
   * The operation that saves, as the backend defines it: its `args` are the fields (label, type, required, options,
   * limits, what waits on what). `null` when the backend has no such operation. Left out, it is asked for from
   * `operations`, and while there is neither the form waits.
   */
  definition?: RecordOperation | null;
  /** The operation's id, to ask `operations` for its definition when `definition` is not given. */
  operationId?: string;
  /** Where to ask for the definition. The form never runs an operation itself: saving calls `onSave`. */
  operations?: Pick<Operations, "getOperation">;
  /** Where the record is read from. With no `recordKey` the form is for a new record and reads nothing. */
  sourceId?: string;
  /** One read-only SELECT. The key is added as a filter, bound as a parameter. */
  sql?: string;
  /** The column that tells records apart, and the key of the one to show. No value (yet) is "not found". */
  recordKey?: { column: string; value: string | number | boolean | null | undefined };
  /** A record the host already read, shown at once (a server render); it is read again when `notBefore` changes. */
  record?: RecordRow;
  /** Which fields to show, in order: arguments of the operation to edit, other columns of the record to read. Left out: every argument. */
  fields?: readonly string[];
  /** The column that changes whenever the record does. Sent with a save, so the server can refuse a stale one. */
  version?: string;
  /** `read` shows the record with an Edit button; `edit` (the default) opens on the fields. */
  mode?: "read" | "edit";
  /** What the person changed and has not saved, by field: only the fields that differ from the record. Leave out to let the form keep its own. */
  draft?: JsonObject;
  onDraftChange?(draft: JsonObject): void;
  /** Saves: run the operation with these arguments, and report how it went through `save`. */
  onSave(args: JsonObject): void;
  /** How the last save stands. */
  save?: RecordSaveState;
  /** For a save that ended `stale`: have views of the same source read again, and clear the state. The form reads its own record again. */
  onReread?(): void;
  /** Told the record each time it is read, and `undefined` when there is none. */
  onRecord?(record: RecordRow | undefined): void;
  /** ISO 8601 time of the last change to the source: the record is read again when it changes. */
  notBefore?: string;
  /** Where "not found" links back to. */
  back?: { href: string; label?: string; onClick?(event: MouseEvent<HTMLAnchorElement>): void };
  saveLabel?: string;
  /** In place of the engine's text when the record cannot be read. */
  errorMessage?: string;
  /** Something above says each finished save in a live region of its own, so the form does not say "Saved" twice. */
  announced?: boolean;
  /** Told what the person did: which fields a save changed, never their values. */
  onContext?: OnContext;
  dataSource?: DataSource;
  className?: string;
}

type Reading = { status: "new" } | { status: "loading" | "missing" | "many" } | { status: "failed"; error: string } | { status: "ready" };

const shownValue = (value: unknown, type?: FieldType): string => (value === null || value === undefined || value === "" ? "–" : type === FieldType.BOOLEAN || typeof value === "boolean" ? text(value === true ? "record.yes" : "record.no") : String(value));

/**
 * One record, shown and changed. The fields come from the operation that saves it, so a field is described once
 * and what the form checks is what the server checks. The record is read once through the `DataSource`; what a
 * person changes is a draft holding only the changed fields; saving hands the arguments to `onSave`, which runs the
 * operation (an app shell's `run`, with its approvals and receipts), and the answer comes back through `save`: a
 * refused value is shown beside its field, a stale save keeps the draft and offers to read again.
 */
export function RecordForm(props: RecordFormProps) {
  const { label, fields, version, recordKey, sourceId, sql, save, notBefore } = props;
  const formId = useId();
  const source = useOptionalDataSource(props.dataSource);
  const isNew = recordKey === undefined;

  // The operation's definition: given, or asked for once.
  const [asked, setAsked] = useState<{ id: string; definition: RecordOperation | null }>();
  const { operations, operationId } = props;
  useEffect(() => {
    if (props.definition !== undefined || !operations || !operationId) return;
    let alive = true;
    operations.getOperation({ id: operationId }).then(
      (reply) => alive && setAsked({ id: operationId, definition: reply.operation ?? null }),
      () => alive && setAsked({ id: operationId, definition: null }),
    );
    return () => {
      alive = false;
    };
  }, [props.definition, operations, operationId]);
  const definition = props.definition !== undefined ? props.definition : asked && asked.id === operationId ? asked.definition : undefined;

  // The record: read once, and again when the source changed or the person asks.
  const [reloads, setReloads] = useState(0);
  const keyValue = recordKey?.value;
  const wanted = JSON.stringify([sourceId, sql, recordKey?.column, keyValue]);
  const [read, setRead] = useState<{ wanted: string; reading: Reading; row?: RecordRow }>(() => ({ wanted, reading: isNew ? { status: "new" } : props.record ? { status: "ready" } : { status: "loading" }, row: props.record }));
  const first = useRef(props.record !== undefined);
  useEffect(() => {
    if (isNew) return setRead({ wanted, reading: { status: "new" } });
    // A record the host handed over is what is shown until something says it changed.
    if (first.current) {
      first.current = false;
      return;
    }
    if (keyValue === null || keyValue === undefined || keyValue === "") return setRead({ wanted, reading: { status: "missing" } });
    if (!source || !sourceId || !sql) return setRead({ wanted, reading: { status: "failed", error: "No DataSource, source or SQL to read the record with." } });
    const controller = new AbortController();
    // Reading the same record again keeps what is shown until the new row arrives.
    setRead((current) => (current.wanted === wanted && current.row ? current : { wanted, reading: { status: "loading" } }));
    recordReader(source)({ sourceId, sql, key: { column: recordKey!.column, value: keyValue }, notBefore, signal: controller.signal }).then(
      (rows) => {
        if (controller.signal.aborted) return;
        setRead(rows.length === 1 ? { wanted, reading: { status: "ready" }, row: rows[0] } : { wanted, reading: { status: rows.length === 0 ? "missing" : "many" } });
      },
      (error: unknown) => {
        if (!controller.signal.aborted) setRead({ wanted, reading: { status: "failed", error: queryErrorInfo(error).message } });
      },
    );
    return () => controller.abort();
  }, [source, wanted, notBefore, reloads]); // eslint-disable-line react-hooks/exhaustive-deps
  const reading: Reading = read.wanted === wanted ? read.reading : isNew ? { status: "new" } : { status: "loading" };
  const record = read.wanted === wanted && !isNew ? read.row : undefined;
  const onRecord = useRef(props.onRecord);
  onRecord.current = props.onRecord;
  useEffect(() => onRecord.current?.(record), [record]);

  // The draft: only what differs from the record.
  const [own, setOwn] = useState<JsonObject>({});
  const draft = props.draft ?? own;
  const setDraft = (next: JsonObject) => {
    if (props.draft === undefined) setOwn(next);
    props.onDraftChange?.(next);
  };
  const changes = Object.keys(draft).length;

  const [mode, setMode] = useState(props.mode ?? "edit");
  const [errors, setErrors] = useState<{ at: number; by: Record<string, string> }>({ at: 0, by: {} });
  const [note, setNote] = useState<{ kind: "saved" | "attention" | "unchanged"; text: string }>();
  const [compare, setCompare] = useState(false);
  const box = useRef<HTMLFormElement>(null);
  const summary = useRef<HTMLDivElement>(null);
  const editButton = useRef<HTMLButtonElement>(null);
  const moveTo = useRef<"edit" | "first" | undefined>(undefined);

  const plan = useMemo(() => (definition ? recordPlan(definition, { fields, key: recordKey?.column, version, record }) : undefined), [definition, fields, recordKey?.column, version, record]);
  const form = useMemo(() => create(FormDefinitionSchema, { fields: definition?.args ?? [] }), [definition]);
  const current: JsonObject = { ...Object.fromEntries(Object.entries(record ?? {}).filter(([name]) => plan?.editable.some((field) => field.name === name))), ...draft };
  const visible = (plan?.shown ?? []).filter((entry) => entry.kind === "column" || fieldAsked(form, entry.field, current));
  const fieldNames = new Set(visible.flatMap((entry) => (entry.kind === "field" ? [entry.field.name] : [])));
  const labelOf = (name: string) => definition?.args.find((field) => field.name === name)?.label || name;

  const inputOf = (name: string) => [...(box.current?.querySelectorAll<HTMLElement>("[data-field]") ?? [])].find((element) => element.dataset.field === name)?.querySelector<HTMLElement>("input, select, textarea");
  // One thing wrong: focus goes to it. Several: to the list of them, which links to each.
  useEffect(() => {
    if (errors.at === 0) return;
    const names = Object.keys(errors.by);
    if (names.length === 1 && fieldNames.has(names[0]!)) inputOf(names[0]!)?.focus();
    else summary.current?.focus();
  }, [errors.at]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const to = moveTo.current;
    moveTo.current = undefined;
    if (to === "edit") editButton.current?.focus();
    else if (to === "first") box.current?.querySelector<HTMLElement>("[data-field] input, [data-field] select, [data-field] textarea")?.focus();
  }, [mode]);

  // The answer to a save, once: what the server refused, or that it is done.
  const answered = useRef<string | undefined>(undefined);
  const sent = useRef<string[]>([]);
  useEffect(() => {
    if (!save || save.at === answered.current || save.status === "running" || save.status === "approving") return;
    answered.current = save.at;
    if (save.status === "invalid") {
      const by = save.errors ?? {};
      const count = Object.keys(by).length;
      setErrors({ at: Date.now(), by });
      setNote({ kind: "attention", text: count === 1 ? text("record.notSavedOne") : text("record.notSaved", { count }) });
    } else if (save.status === "done" || save.status === "partial") {
      setErrors({ at: 0, by: {} });
      setDraft({});
      setCompare(false);
      setNote({ kind: "saved", text: save.message || text("record.saved") });
      setReloads((count) => count + 1);
      props.onContext?.({ kind: isNew ? "record.created" : "record.saved", summary: isNew ? `Created a ${label} record.` : `Saved changes to ${label}: ${sent.current.map(labelOf).join(", ") || "no fields"}.`, subject: { record: label, fields: sent.current } });
      if (props.mode === "read") {
        moveTo.current = "edit";
        setMode("read");
      }
    } else {
      // Refused, stale or failed: said beside the button, and whatever an earlier answer said about a field no longer stands.
      setErrors({ at: 0, by: {} });
      setNote(undefined);
    }
  }, [save?.at, save?.status]); // eslint-disable-line react-hooks/exhaustive-deps

  const busy = save?.status === "running" || save?.status === "approving";
  const change = (name: string, value: JsonValue) => {
    const field = definition?.args.find((candidate) => candidate.name === name);
    if (!field) return;
    setDraft(draftWith(draft, record, field, value));
    if (errors.by[name]) setErrors(({ at, by: { [name]: _gone, ...rest } }) => ({ at: Object.keys(rest).length ? at : 0, by: rest }));
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (busy || !definition) return;
    if (!isNew && changes === 0) return setNote({ kind: "unchanged", text: text("record.unchanged") });
    const plan = recordSave(definition, { record, draft, key: recordKey && keyValue !== null && keyValue !== undefined ? { column: recordKey.column, value: keyValue } : undefined, version });
    const count = Object.keys(plan.errors).length;
    if (!plan.args) {
      setErrors({ at: Date.now(), by: plan.errors });
      setNote({ kind: "attention", text: count === 1 ? text("record.notSavedOne") : text("record.notSaved", { count }) });
      return;
    }
    setErrors({ at: 0, by: {} });
    setNote(undefined);
    sent.current = plan.changed;
    props.onSave(plan.args);
  };
  const reread = () => {
    setCompare(true);
    setReloads((count) => count + 1);
    props.onReread?.();
  };

  const className = ["sf-form", "sf-record", props.className].filter(Boolean).join(" ");
  if (reading.status === "missing" || reading.status === "many" || reading.status === "failed") {
    return (
      <div className={className} data-record={reading.status}>
        <div className="sf-record-missing" role="alert" data-error={reading.status === "failed" ? reading.error : undefined}>
          <p>{reading.status === "missing" ? text("record.notFound", { label }) : reading.status === "many" ? text("record.many") : (props.errorMessage ?? text("record.unread"))}</p>
          {props.back && (
            <p>
              <a className="sf-a2-link" href={props.back.href} onClick={props.back.onClick}>
                {props.back.label ?? text("record.back")}
              </a>
            </p>
          )}
        </div>
      </div>
    );
  }
  if (definition === null) {
    return (
      <div className={className} data-record="undefined">
        <p className="sf-record-missing" role="alert">
          {text("record.noOperation")}
        </p>
      </div>
    );
  }
  if (!definition || (reading.status === "loading" && !record)) {
    return (
      <div className={className} data-record="loading" aria-busy="true">
        <p className="sf-form-status" role="status">
          {text("record.reading")}
        </p>
      </div>
    );
  }

  const alert = save && save.at === answered.current && (save.status === "refused" || save.status === "stale" || save.status === "failed") ? save : undefined;
  const alertBox: ReactNode = alert && (
    <div className="sf-run-alert" role="alert" data-status={alert.status}>
      <p>{alert.message}</p>
      {alert.status === "stale" && (
        <button type="button" className="sf-button" onClick={reread}>
          {text("run.reread")}
        </button>
      )}
    </div>
  );

  if (mode === "read") {
    return (
      <div className={className} data-record="read" role="group" aria-label={label}>
        <dl className="sf-record-facts">
          {visible.map((entry) => {
            const name = entry.kind === "field" ? entry.field.name : entry.name;
            return (
              <div key={name}>
                <dt>{entry.kind === "field" ? entry.field.label || name : entry.label}</dt>
                <dd>{shownValue(record?.[name], entry.kind === "field" ? entry.field.type : undefined)}</dd>
              </div>
            );
          })}
        </dl>
        <div className="sf-form-actions">
          <button
            ref={editButton}
            type="button"
            className="sf-button"
            onClick={() => {
              moveTo.current = "first";
              setMode("edit");
            }}
          >
            {text("record.edit")}
          </button>
          <p className="sf-form-status" role="status" aria-live="polite">
            {note?.kind === "saved" && !props.announced ? note.text : ""}
          </p>
          {note?.kind === "saved" && props.announced && <p className="sf-form-status">{note.text}</p>}
        </div>
      </div>
    );
  }

  const problems = Object.entries(errors.by);
  const listed = problems.length > 1 || problems.some(([name]) => !fieldNames.has(name));
  const quiet = note?.kind === "saved" && props.announced;
  return (
    <form ref={box} className={className} data-record="edit" onSubmit={submit} noValidate aria-label={label}>
      {listed && (
        <div ref={summary} className="sf-record-summary" role="group" aria-labelledby={`${formId}-problems`} tabIndex={-1}>
          <p id={`${formId}-problems`} className="sf-record-summary-title">
            {problems.length === 1 ? text("record.problemsOne") : text("record.problems", { count: problems.length })}
          </p>
          <ul>
            {problems.map(([name, message]) => (
              <li key={name}>
                {fieldNames.has(name) ? (
                  <a
                    href={`#${formId}-${name}`}
                    onClick={(event) => {
                      event.preventDefault();
                      inputOf(name)?.focus();
                    }}
                  >
                    {`${labelOf(name)}: ${message}`}
                  </a>
                ) : (
                  `${labelOf(name)}: ${message}`
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
      {visible.map((entry) => {
        if (entry.kind === "column") {
          return (
            <dl key={entry.name} className="sf-record-facts">
              <div>
                <dt>{entry.label}</dt>
                <dd>{shownValue(record?.[entry.name])}</dd>
              </div>
            </dl>
          );
        }
        const spec = fieldSpec(entry.field);
        const name = spec.name;
        // After a stale save was read again, a changed field says what is saved now, so the person can compare.
        const was = compare && record && Object.hasOwn(draft, name) ? text("record.savedValue", { value: shownValue(record[name], entry.field.type) }) : "";
        return (
          <div key={name} id={`${formId}-${name}`} className="sf-record-field" data-field={name} data-changed={Object.hasOwn(draft, name) || undefined}>
            <FieldInput field={{ ...spec, help: [spec.help, was].filter(Boolean).join(" ") || undefined }} value={current[name]} error={errors.by[name]} onChange={(value) => change(name, value)} />
          </div>
        );
      })}
      {alertBox}
      <div className="sf-form-actions">
        <button type="submit" className="sf-button" data-variant="primary" aria-disabled={busy || undefined}>
          {busy ? text("record.saving") : (props.saveLabel ?? text("record.save"))}
        </button>
        {props.mode === "read" && (
          <button
            type="button"
            className="sf-button"
            onClick={() => {
              setDraft({});
              setErrors({ at: 0, by: {} });
              setNote(undefined);
              moveTo.current = "edit";
              setMode("read");
            }}
          >
            {text("record.cancel")}
          </button>
        )}
        <p className={note?.kind === "attention" ? "sf-form-error" : "sf-form-status"} role="status" aria-live="polite">
          {note && !quiet ? note.text : ""}
        </p>
        {quiet && <p className="sf-form-status">{note.text}</p>}
      </div>
    </form>
  );
}

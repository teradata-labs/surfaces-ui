import type { JsonObject, JsonValue } from "@bufbuild/protobuf";
import { type DataSource, checkOperationArgs, collect, filtersFromSpec } from "@surfaces-ui/data";
import { FieldType, type FormField, type OperationDefinition } from "@surfaces-ui/proto";
import { plainValue } from "../data/format.js";
import type { FormFieldSpec } from "../form/Form.js";

/** One record as plain values by column: numbers as numbers, dates and times as ISO text, a missing value as null. */
export type RecordRow = Record<string, string | number | boolean | null>;

/** What a record form reads of the operation that saves it: its arguments are the form's fields. */
export type RecordOperation = Pick<OperationDefinition, "args"> & Partial<Pick<OperationDefinition, "id" | "title">>;

/** One record to read: a read-only query and the key that picks the row. */
export interface RecordRequest {
  sourceId: string;
  sql: string;
  key: { column: string; value: string | number | boolean };
  notBefore?: string;
  signal?: AbortSignal;
}

/**
 * Reads the rows a key picks, over any `DataSource`: the base SQL with the key as a filter the engine binds as a
 * parameter, never spliced into the text, and two rows at most (one is the record, two means the key is not one).
 * It is what `RecordForm` reads with, and what an app shell is given to read a page's `record`.
 */
export function recordReader(dataSource: DataSource): (request: RecordRequest) => Promise<RecordRow[]> {
  return async ({ sourceId, sql, key, notBefore, signal }) => {
    const result = await collect(dataSource.execute({ sourceId, notBefore, query: { baseSql: sql, filters: filtersFromSpec([{ column: key.column, op: "eq", values: [key.value] }]), page: { limit: 2 } } }, { signal }));
    const fields = result.table.schema.fields;
    const columns = fields.map((_, index) => result.table.getChildAt(index)!);
    return Array.from({ length: result.table.numRows }, (_, row) => Object.fromEntries(fields.map((field, column) => [field.name, plainValue(columns[column]!.get(row), field.type)])) as RecordRow);
  };
}

const KINDS: Partial<Record<FieldType, FormFieldSpec["type"]>> = {
  [FieldType.TEXT]: "text",
  [FieldType.NUMBER]: "number",
  [FieldType.INTEGER]: "integer",
  [FieldType.BOOLEAN]: "boolean",
  [FieldType.DATE]: "date",
  [FieldType.DATETIME]: "datetime",
  [FieldType.CHOICE]: "choice",
};

/** Text longer than this is given a box of several lines: the contract has one text type and says only how long. */
export const LONG_TEXT = 120;

/** A field as the backend defines it (`FormField`), as the spec `FieldInput` draws. */
export function fieldSpec(field: FormField): FormFieldSpec {
  const kind = KINDS[field.type] ?? "text";
  return {
    name: field.name,
    label: field.label || field.name,
    type: kind === "text" && (field.maxLength ?? 0) > LONG_TEXT ? "longtext" : kind,
    ...(field.required ? { required: true } : {}),
    ...(field.options.length ? { options: [...field.options] } : {}),
    ...(field.min !== undefined ? { min: field.min } : {}),
    ...(field.max !== undefined ? { max: field.max } : {}),
    ...(field.maxLength !== undefined ? { maxLength: field.maxLength } : {}),
    ...(field.pattern ? { pattern: field.pattern } : {}),
    ...(field.help ? { help: field.help } : {}),
  };
}

const empty = (value: unknown) => value === null || value === undefined || value === "";

/** Whether what a person entered is what the record already holds, so a field set back is no longer a change. */
export function sameValue(entered: unknown, held: unknown, type: FieldType): boolean {
  if (type === FieldType.BOOLEAN) return (entered === true) === (held === true);
  if (empty(entered) || empty(held)) return empty(entered) && empty(held);
  if (type === FieldType.NUMBER || type === FieldType.INTEGER) return Number(entered) === Number(held);
  if (type === FieldType.DATETIME) {
    const [a, b] = [Date.parse(String(entered)), Date.parse(String(held))];
    return Number.isNaN(a) || Number.isNaN(b) ? String(entered) === String(held) : a === b;
  }
  if (type === FieldType.DATE) return String(entered).slice(0, 10) === String(held).slice(0, 10);
  return String(entered) === String(held);
}

/** The draft with one field changed: a value the record already holds is taken out, so the draft is only what changed. */
export function draftWith(draft: JsonObject, record: RecordRow | undefined, field: Pick<FormField, "name" | "type">, value: JsonValue): JsonObject {
  const { [field.name]: _gone, ...rest } = draft;
  return sameValue(value, record?.[field.name], field.type) ? rest : { ...rest, [field.name]: value };
}

/** A column's name as a label, for a column the operation does not describe: "opened_at" is "Opened at". */
const columnLabel = (name: string) => {
  const words = name.replace(/_+/g, " ").trim();
  return words ? words[0]!.toUpperCase() + words.slice(1) : name;
};

export interface RecordPlan {
  /** The operation's arguments a person may change here: every one but the key and the version. */
  editable: FormField[];
  /** What the form shows, in order: an argument to edit, or a column of the record to read. */
  shown: ({ kind: "field"; field: FormField } | { kind: "column"; name: string; label: string })[];
}

/**
 * Which fields a record form shows. `fields` chooses and orders them; left out, it is every argument a person may
 * change. A name the operation takes is a field to edit; one it does not take (and the key and the version, which
 * a person never edits) is a column of the record, shown to read. A new record has no columns to show.
 */
export function recordPlan(definition: RecordOperation, options: { fields?: readonly string[]; key?: string; version?: string; record?: RecordRow }): RecordPlan {
  const fixed = new Set([options.key, options.version].filter((name): name is string => typeof name === "string"));
  const editable = definition.args.filter((field) => !fixed.has(field.name));
  const names = options.fields ?? editable.map((field) => field.name);
  const shown: RecordPlan["shown"] = [];
  for (const name of new Set(names)) {
    const field = editable.find((candidate) => candidate.name === name);
    if (field) shown.push({ kind: "field", field });
    else if (options.record && Object.hasOwn(options.record, name)) shown.push({ kind: "column", name, label: definition.args.find((candidate) => candidate.name === name)?.label || columnLabel(name) });
  }
  return { editable, shown };
}

export interface RecordSave {
  /** What to run the operation with. Nothing when there is something to correct first. */
  args?: JsonObject;
  /** What is wrong, by argument: the check every backend runs (`checkOperationArgs`), run here first. */
  errors: Record<string, string>;
  /** The fields a person changed, by name. */
  changed: string[];
}

/**
 * What saving sends: the record whole, as the operation takes it. Every argument goes, with what the person changed
 * laid over what the record held, the key, and the version (so the server can refuse a stale edit). It is the whole
 * record and not only the changes because every backend checks a call whole and hands the operation `null` for an
 * argument that was not sent (`checkSubmission`), so an operation cannot tell "not sent" from "emptied". For the same
 * reason an argument the record's query did not read is refused here: saving would empty it. The values are checked
 * first, as the server will check them (`checkOperationArgs`). A new record sends everything entered.
 */
export function recordSave(definition: RecordOperation, options: { record?: RecordRow; draft: JsonObject; key?: { column: string; value: string | number | boolean }; version?: string }): RecordSave {
  const { record, draft, key, version } = options;
  const takes = new Map(definition.args.map((field) => [field.name, field]));
  const changed = Object.keys(draft).filter((name) => takes.has(name) && name !== key?.column && name !== version);
  const whole: JsonObject = {};
  const unread: string[] = [];
  for (const field of definition.args) {
    if (record && !Object.hasOwn(record, field.name) && field.name !== key?.column) unread.push(field.name);
    const held = record?.[field.name];
    if (held !== undefined && held !== null) whole[field.name] = held;
  }
  for (const name of changed) whole[name] = draft[name]!;
  if (key && takes.has(key.column)) whole[key.column] = key.value;
  const checked = checkOperationArgs(definition, whole);
  const errors = Object.fromEntries(checked.errors.map((error) => [error.field, error.message]));
  for (const name of unread) errors[name] = "The record's query does not read this, and the operation that saves it takes it, so saving would empty it. Nothing was sent.";
  if (key && !takes.has(key.column)) errors[key.column] = "The operation that saves this takes no such argument, so it cannot be told which record to change.";
  if (version && record && !takes.has(version)) errors[version] = "The operation that saves this takes no such argument, so it cannot be told which version was read.";
  return Object.keys(errors).length > 0 ? { errors, changed } : { args: checked.values, errors, changed };
}

import type { Catalog, ValidationIssue } from "./catalog.js";
import { isBinding, isCall } from "./dynamic.js";
import type { SurfaceComponent } from "./surface.js";
import { splitPlace, templateParts } from "./template.js";

/**
 * One record a page reads once, for every component on it: a row of a read-only query, picked by a key. The shell
 * reads it and lays it at `/@record/page`, where any component binds to it (`{ "@path": "/@record/page/subject" }`).
 * It is never part of the page's data: not kept, not reported, not sent to an agent.
 */
export interface PageRecord {
  sourceId: string;
  /** One read-only `SELECT` (or `WITH`), written out. The key is added as a filter, bound as a parameter. */
  sql: string;
  key: {
    /** The column that tells one record from another. */
    column: string;
    /** The key of the record to read: a value, or a binding (`{ "@path": "/@route/id" }`). */
    value: unknown;
  };
}

/** Where records are laid in the data a page's components read. */
export const RECORD_PATH = "/@record";
/** The name a page's own record is laid under: `/@record/page`. */
export const PAGE_RECORD = "page";

const isObject = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === "object" && !Array.isArray(value);
const READS = /^\s*(select|with)\b/i;

/** What is wrong with a `{ sourceId, sql, key }` that names one record, by place under `at`. */
export function recordShapeIssues(record: unknown, at: string): ValidationIssue[] {
  if (!isObject(record)) return [{ path: at, message: "`record` is `{ sourceId, sql, key: { column, value } }`: the one row this page reads." }];
  const issues: ValidationIssue[] = [];
  for (const name of Object.keys(record)) if (!["sourceId", "sql", "key"].includes(name)) issues.push({ path: `${at}/${name}`, message: `A record takes no \`${name}\`: it is \`sourceId\`, \`sql\` and \`key\`.` });
  if (typeof record.sourceId !== "string" || record.sourceId === "") issues.push({ path: `${at}/sourceId`, message: "`sourceId` is the id of the source to read from, written out." });
  if (typeof record.sql !== "string") issues.push({ path: `${at}/sql`, message: "`sql` is one read-only SELECT, written out. The record's key goes in `key`, never in the SQL." });
  else if (!READS.test(record.sql)) issues.push({ path: `${at}/sql`, message: "`sql` is one read-only SELECT (or WITH). A record is changed by running an operation, never by SQL." });
  const key = record.key;
  if (!isObject(key)) issues.push({ path: `${at}/key`, message: '`key` is `{ column, value }`: the column that tells records apart, and the key to read (`{ "@path": "/@route/id" }`).' });
  else {
    for (const name of Object.keys(key)) if (!["column", "value"].includes(name)) issues.push({ path: `${at}/key/${name}`, message: `A key takes no \`${name}\`: it is \`column\` and \`value\`.` });
    if (typeof key.column !== "string" || key.column === "") issues.push({ path: `${at}/key/column`, message: "`column` is the name of the column that tells records apart." });
    const value = key.value;
    if (!(isBinding(value) || typeof value === "string" || (typeof value === "number" && Number.isFinite(value)))) issues.push({ path: `${at}/key/value`, message: '`value` is the key to read: text, a number, or a binding (`{ "@path": "/@route/id" }`).' });
  }
  return issues;
}

function walk(value: unknown, at: string, found: (kind: "path" | "write", path: string, at: string) => void, depth = 0) {
  if (value === null || typeof value !== "object" || depth > 40) return;
  if (Array.isArray(value)) return value.forEach((item, index) => walk(item, `${at}/${index}`, found, depth + 1));
  const object = value as Record<string, unknown>;
  if (typeof object["@path"] === "string") found("path", object["@path"], at);
  // A template reads paths too: "${/@record/page/subject}".
  const template = object["@call"] === "formatString" && isObject(object.args) ? object.args.value : undefined;
  if (typeof template === "string") for (const part of templateParts(template)) if ("inner" in part) found("path", splitPlace(part.inner).path.trim(), at);
  if (object["@call"] === "setValue" && isObject(object.args) && typeof object.args.path === "string") found("write", object.args.path, at);
  for (const [key, inner] of Object.entries(object)) walk(inner, `${at}/${key}`, found, depth + 1);
}

/**
 * What a page gets wrong about records: the shape of its `record`, a `data` that holds `@record`, a write to
 * `/@record`, and a binding to a record nothing on the page reads (`/@record/page` with no `record`, or
 * `/@record/<id>` where `<id>` is no component of the page).
 */
export function recordIssues(page: { record?: unknown; data?: unknown; components: SurfaceComponent[] }): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  if (page.record !== undefined) issues.push(...recordShapeIssues(page.record, "/record"));
  if (isObject(page.data) && "@record" in page.data) issues.push({ path: "/data", message: "A page's data cannot hold `@record`: the shell lays the record there when it has read it, and it is never kept." });
  const ids = new Set(page.components.map((component) => component.id));
  for (const component of page.components) {
    walk(component, `/${component.id}`, (kind, path, at) => {
      if (path !== RECORD_PATH && !path.startsWith(`${RECORD_PATH}/`)) return;
      if (kind === "write") return void issues.push({ path: at, message: "`/@record` is read-only: it is the record as it was read. What a person changes is a draft, and saving runs an operation." });
      const name = path.split("/")[2];
      if (name === PAGE_RECORD && page.record === undefined && !ids.has(PAGE_RECORD)) issues.push({ path: at, message: 'This page reads no record: give the page `record: { sourceId, sql, key }` to have one at `/@record/page`.' });
      else if (name !== undefined && name !== PAGE_RECORD && !ids.has(name)) issues.push({ path: at, message: `\`${RECORD_PATH}/${name}\` is no record of this page. A page's own is \`/@record/page\`; a component that reads one lays it at \`/@record/<its id>\`.` });
    });
  }
  return issues;
}

/** An operation a component runs itself, as written on it: a record form's `save`. */
export interface ComponentRun {
  /** The operation's id as written; anything but text is a mistake `validateApp` reports. */
  operation: unknown;
  /** What follows it, as written. */
  then: unknown;
  /** Where it is, under the page. */
  at: string;
}

/**
 * Every operation the page's components run themselves: for each component whose catalog entry lists `runs`, what
 * each of those props holds. `validateApp` checks them as it checks a `run` action.
 */
export function componentRuns(page: { components: SurfaceComponent[] }, catalog: Pick<Catalog, "components">): ComponentRun[] {
  const out: ComponentRun[] = [];
  for (const component of page.components) {
    const definition = Object.hasOwn(catalog.components, component.component) ? catalog.components[component.component] : undefined;
    for (const prop of definition?.runs ?? []) {
      const held = (component as Record<string, unknown>)[prop];
      if (held === undefined) continue;
      const written = isObject(held) && !isBinding(held) && !isCall(held) ? held : {};
      out.push({ operation: written.operation, then: written.then, at: `/${component.id}/${prop}` });
    }
  }
  return out;
}

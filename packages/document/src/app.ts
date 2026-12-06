import type { ThemeRequest } from "@surfaces-ui/tokens";
import { z } from "zod";
import type { Catalog, ValidationIssue } from "./catalog.js";
import { A2UI_VERSION, isBinding, isCall } from "./dynamic.js";
import { RUN_THEN } from "./functions.js";
import { type PageDocument, upgradePage, validatePage } from "./page.js";
import { stringsAt } from "./places.js";
import { componentRuns } from "./record.js";
import { findRoute, parseRoute, pathSegments, routeProblems, routeValueNames } from "./routes.js";

/**
 * A whole app as one document: its pages on routes, the values its pages share, and its navigation. Plain JSON, so
 * an agent can write it, a person can change it, and it can be stored, versioned and reviewed like a page. A shell
 * runs it (`AppView` in `@surfaces-ui/spec/react`, `mountApp` in `@surfaces-ui/page`); the document holds no code.
 *
 * Every page's data model holds, besides its own values, `/app/…` (the declared values, shared by every page) and
 * `/@route/…` (the values in the address: "/orders/[id]" gives `/@route/id`, read-only).
 */
export interface AppDocument {
  id: string;
  title: string;
  description?: string;
  /** The catalog every page's components come from. */
  catalogId: string;
  /** The A2UI version its pages are written in. */
  a2ui?: string;
  /** How every page looks, unless a page asks for its own. */
  theme?: ThemeRequest;
  /** Values every page shares, under `/app` in each page's data model. */
  state?: Record<string, AppStateValue>;
  /** The app's navigation, drawn by the shell beside every page. Each item goes to a route without values. */
  nav?: AppNavItem[];
  /**
   * The ids of the operations the app runs (`run`): changes the server defines. A page may run only these, so what
   * an app can change is read from one list. What each does, and who may run it, is the server's.
   */
  operations?: string[];
  /** The pages, each on its route. "/" is where the app opens. */
  pages: AppPage[];
}

/**
 * What `validateApp` reads of an operation the server defines. An `OperationDefinition` (`@surfaces-ui/proto`, as
 * `Operations.listOperations` answers) fits as it is; this package imports no other, so it names only what it reads.
 */
/**
 * One argument of an operation, as `FormField` has it. `type` is the field's type as the server sent it: the number of
 * `FieldType` in process, or its name (`FIELD_TYPE_CHOICE`, or plain `choice`) when it came as JSON.
 */
export interface AppOperationArg {
  name: string;
  label?: string;
  required?: boolean;
  help?: string;
  type?: number | string;
  /** For a choice: the only values the server takes. */
  options?: readonly string[];
  min?: number;
  max?: number;
  maxLength?: number;
}

export interface AppOperation {
  id: string;
  title?: string;
  /** What it does, for an agent choosing an operation. */
  description?: string;
  args?: readonly AppOperationArg[];
  /** May be given `matching`. */
  takesMatching?: boolean;
}

export interface ValidateAppOptions {
  /**
   * The operations the server has, when the caller knows them (`Operations.listOperations`). With them, a `run` of
   * an operation the server does not have, an argument it does not take and a required one left out are reported.
   */
  operations?: readonly AppOperation[];
  /**
   * Checks the arguments a `run` writes out (not its bindings, which are checked when it runs) against the
   * operation's fields: `checkOperationArgs` from `@surfaces-ui/data`, handed in because this package imports no
   * other. `appOperationChecks` in `@surfaces-ui/spec` gives both options from the server's definitions.
   */
  checkArgs?(operation: AppOperation, literals: Record<string, unknown>): { field: string; message: string }[];
}

/** A page of the app: a document on a route, or a slot the host fills with its own component. */
export type AppPage = AppDocumentPage | AppSlotPage;

export interface AppDocumentPage {
  /** A path: "/", "/orders", "/orders/[id]". A segment in brackets takes a value from the address. */
  route: string;
  page: PageDocument;
}

/**
 * A route the host draws with a component of its own, by name (`slots` on `AppView`): what a document cannot hold,
 * such as a chat connected to an agent. The document still owns the route, its place in the navigation and its title.
 */
export interface AppSlotPage {
  route: string;
  slot: string;
  title: string;
}

/** Whether a page is drawn by the host. */
export function isSlotPage(entry: AppPage): entry is AppSlotPage {
  return typeof (entry as AppSlotPage).slot === "string";
}

export interface AppNavItem {
  label: string;
  /** A route of this app that takes no values. */
  to: string;
}

export interface AppStateValue {
  type: "string" | "number" | "boolean" | "object" | "array";
  default?: unknown;
  /**
   * Where the value is kept between visits: `none` (the default) only while the app is open; `url` in the address,
   * so a reload and a shared link keep it (strings, numbers and booleans only); `session` in this tab's storage.
   */
  keep?: "none" | "url" | "session";
  /** For `url`: the query parameter's name. Defaults to the value's own. */
  param?: string;
}

const NAME = /^[A-Za-z][A-Za-z0-9_]*$/;
/** An operation's id, as a server may define one. */
const OPERATION_ID = /^[a-z0-9][a-z0-9-]{0,80}$/;
const stateValue = z.strictObject({
  type: z.enum(["string", "number", "boolean", "object", "array"]),
  default: z.unknown().optional(),
  keep: z.enum(["none", "url", "session"]).optional(),
  param: z.string().regex(NAME).optional(),
});
const appSchema = z.strictObject({
  id: z.string().min(1),
  title: z.string(),
  description: z.string().optional(),
  catalogId: z.string().min(1),
  a2ui: z.string().optional(),
  theme: z.record(z.string(), z.unknown()).optional(),
  state: z.record(z.string().regex(NAME, "A state value's name is letters, digits and _."), stateValue).optional(),
  nav: z.array(z.strictObject({ label: z.string().min(1), to: z.string() })).max(30).optional(),
  operations: z.array(z.string().regex(OPERATION_ID, "An operation's id is lower case letters, digits and dashes.")).max(200).optional(),
  pages: z
    .array(
      z.union([
        z.strictObject({
          route: z.string(),
          page: z.looseObject({ id: z.string(), title: z.string(), catalogId: z.string(), components: z.array(z.looseObject({ id: z.string(), component: z.string() })) }),
        }),
        z.strictObject({ route: z.string(), slot: z.string().regex(NAME, "A slot's name is letters, digits and _."), title: z.string() }),
      ]),
    )
    .min(1)
    .max(200),
});

/** Reads an app document from outside (a file, storage, an agent): the document, or every problem with its shape. */
export function parseApp(input: unknown): { app: AppDocument } | { problems: ValidationIssue[] } {
  const parsed = appSchema.safeParse(input);
  if (!parsed.success) return { problems: parsed.error.issues.map((issue) => ({ path: `/${issue.path.join("/")}`, message: issue.message })) };
  return { app: upgradeApp(parsed.data as unknown as AppDocument) };
}

/** Moves an app's pages to the current A2UI version. */
export function upgradeApp(app: AppDocument): AppDocument {
  return { ...app, a2ui: A2UI_VERSION, pages: app.pages.map((entry) => (isSlotPage(entry) ? entry : { ...entry, page: upgradePage(entry.page) })) };
}

/** Whether a value fits a declared state type. */
export function fitsStateType(value: unknown, type: AppStateValue["type"]): boolean {
  switch (type) {
    case "string":
      return typeof value === "string";
    case "number":
      return typeof value === "number" && Number.isFinite(value);
    case "boolean":
      return typeof value === "boolean";
    case "array":
      return Array.isArray(value);
    case "object":
      return value !== null && typeof value === "object" && !Array.isArray(value);
  }
}

/** Every `{ "@path" }` and every action call in a value, with where it is. */
function walk(value: unknown, at: string, found: { paths: { path: string; at: string }[]; calls: { name: string; args: Record<string, unknown>; at: string }[] }, depth = 0) {
  if (value === null || typeof value !== "object" || depth > 40) return;
  if (Array.isArray(value)) {
    value.forEach((item, i) => walk(item, `${at}/${i}`, found, depth + 1));
    return;
  }
  const record = value as Record<string, unknown>;
  if (typeof record["@path"] === "string") found.paths.push({ path: record["@path"], at });
  if (typeof record["@call"] === "string") found.calls.push({ name: record["@call"], args: (record.args ?? {}) as Record<string, unknown>, at });
  for (const [key, inner] of Object.entries(record)) walk(inner, `${at}/${key}`, found, depth + 1);
}

/**
 * Every problem in an app: its routes, each page as `validatePage` sees it, the navigation, and what the pages
 * refer to. A `navigate` to a route the app does not have, a value it does not give, a value it carries that is
 * neither in the route nor kept in the address, a binding to an `/app` value
 * that is not declared or a route value the page's route does not take, and a write to `/@route` are all reported,
 * so an app that passes has no broken link or binding.
 *
 * Every `run` is checked too: its operation is written out and is one the app lists, what follows it (`then`) is a
 * `navigate` or a `setValue`, and `matching` names a data component of its page. Given the server's definitions
 * (`options.operations`), its arguments are checked against the operation as well.
 */
export function validateApp(given: AppDocument, catalog: Catalog, options: ValidateAppOptions = {}): ValidationIssue[] {
  const shape = appSchema.safeParse(given);
  if (!shape.success) return shape.error.issues.map((issue) => ({ path: `/${issue.path.join("/")}`, message: issue.message }));
  const app = upgradeApp(given);
  const issues: ValidationIssue[] = [];
  if (app.catalogId !== catalog.id) issues.push({ path: "/catalogId", message: `The app is for catalog "${app.catalogId}", not "${catalog.id}".` });
  for (const problem of routeProblems(app.pages)) issues.push({ path: `/pages/${app.pages.findIndex((p) => p.route === problem.route)}/route`, message: problem.message });
  if (!app.pages.some((p) => p.route === "/")) issues.push({ path: "/pages", message: 'An app opens on "/": give one page that route.' });

  const state = app.state ?? {};
  for (const [name, declared] of Object.entries(state)) {
    if (declared.default !== undefined && !fitsStateType(declared.default, declared.type)) issues.push({ path: `/state/${name}/default`, message: `The default is not a ${declared.type}.` });
    if (declared.keep === "url" && (declared.type === "object" || declared.type === "array")) issues.push({ path: `/state/${name}/keep`, message: 'Only a string, number or boolean can be kept in the address. Keep a list with `"session"`, or declare one string value for each choice a link should carry.' });
  }

  const listed = app.operations ?? [];
  const served = options.operations ? new Map(options.operations.map((operation) => [operation.id, operation])) : undefined;
  const ran = new Set<string>();
  for (const [index, id] of listed.entries()) {
    if (listed.indexOf(id) !== index) issues.push({ path: `/operations/${index}`, message: `"${id}" is listed twice.` });
    else if (served && !served.has(id)) issues.push({ path: `/operations/${index}`, message: `The server has no operation "${id}". It has: ${[...served.keys()].join(", ") || "none"}.` });
  }

  const routes = app.pages.map((p) => p.route);
  /** A target of a link or navigate: a route of this app (filled in by `values`), or an address one answers. */
  const checkTarget = (to: unknown, values: unknown, at: string) => {
    if (typeof to !== "string") return; // A bound target is checked when it is followed.
    if (routes.includes(to)) {
      const needed = routeValueNames(to);
      const given = values && typeof values === "object" && !Array.isArray(values) ? Object.keys(values) : [];
      const missing = needed.filter((n) => !given.includes(n));
      // A value the route has no bracket for travels in the address, as a declared value that is kept there.
      const extra = given.filter((n) => !needed.includes(n) && !(Object.hasOwn(state, n) && state[n]!.keep === "url"));
      if (missing.length) issues.push({ path: at, message: `"${to}" needs ${missing.map((n) => `values.${n}`).join(" and ")}.` });
      if (extra.length) issues.push({ path: at, message: `"${to}" takes no ${extra.join(" or ")}. A value with no bracket in the route is carried only when the app's state declares it with \`keep: "url"\`.` });
      return;
    }
    const parts = to.startsWith("/") && !to.startsWith("//") ? pathSegments(to) : undefined;
    if (!parts || !findRoute(app.pages, parts)) issues.push({ path: at, message: `"${to}" is not a route of this app. Routes: ${routes.join(", ")}.` });
  };

  for (const [index, item] of (app.nav ?? []).entries()) {
    const parsed = parseRoute(item.to);
    if ("problem" in parsed || !routes.includes(item.to)) issues.push({ path: `/nav/${index}/to`, message: `"${item.to}" is not a route of this app. Routes: ${routes.join(", ")}.` });
    else if (routeValueNames(item.to).length) issues.push({ path: `/nav/${index}/to`, message: `"${item.to}" takes values, so it cannot be in the navigation.` });
  }

  for (const [index, entry] of app.pages.entries()) {
    if (isSlotPage(entry)) continue;
    const { route, page } = entry;
    const at = `/pages/${index}`;
    if (page.catalogId !== app.catalogId) issues.push({ path: `${at}/page/catalogId`, message: `Every page uses the app's catalog, "${app.catalogId}".` });
    for (const issue of validatePage(page, catalog)) issues.push({ path: `${at}/page${issue.path}`, message: issue.message });
    if (page.data && typeof page.data === "object" && ("app" in page.data || "@route" in page.data)) {
      issues.push({ path: `${at}/page/data`, message: "A page's data cannot hold `app` or `@route`: the shell fills them in." });
    }
    if (page.data && typeof page.data === "object" && "@run" in page.data) {
      issues.push({ path: `${at}/page/data`, message: "A page's data cannot hold `@run`: the shell fills it in with how each operation went." });
    }
    const takes = routeValueNames(route);
    const found = { paths: [] as { path: string; at: string }[], calls: [] as { name: string; args: Record<string, unknown>; at: string }[] };
    for (const component of page.components) walk(component, `${at}/page/${component.id}`, found);
    // The record's key is read from the address like any binding, so it is checked like one.
    if (page.record !== undefined && page.record !== null && typeof page.record === "object") walk(page.record, `${at}/page/record`, found);
    for (const { path, at: where } of found.paths) {
      const [first, second] = path.split("/").slice(1);
      if (first === "app" && second !== undefined && !Object.hasOwn(state, second)) issues.push({ path: where, message: `/app/${second} is not declared in the app's state.` });
      if (first === "@route" && second !== undefined && !takes.includes(second)) issues.push({ path: where, message: `"${route}" takes no value "${second}"${takes.length ? `; it takes ${takes.join(", ")}` : ""}.` });
    }
    for (const call of found.calls) {
      if (call.name === "navigate") checkTarget(call.args.to, call.args.values, call.at);
      if (call.name === "setValue" && typeof call.args.path === "string") {
        const [first, second] = call.args.path.split("/").slice(1);
        if (first === "@route") issues.push({ path: call.at, message: "The route's values are read-only: navigate to change them." });
        if (first === "@run") issues.push({ path: call.at, message: "`/@run` is read-only: it says how an operation went, and only running one changes it." });
        if (first === "app" && second !== undefined && !Object.hasOwn(state, second)) issues.push({ path: call.at, message: `/app/${second} is not declared in the app's state.` });
      }
    }
    for (const call of found.calls) {
      if (call.name !== "run") continue;
      const { operation, args, matching, then } = call.args;
      if (typeof operation !== "string") {
        issues.push({ path: `${call.at}/args/operation`, message: "`operation` is the operation's id written out, never a binding, so it can be checked before the page is drawn." });
      } else if (!listed.includes(operation)) {
        issues.push({ path: `${call.at}/args/operation`, message: `"${operation}" is not in the app's \`operations\`${listed.length ? ` (${listed.join(", ")})` : ""}. Use one that is listed; never invent an operation.` });
      } else {
        ran.add(operation);
        const definition = served?.get(operation);
        const written = args !== null && typeof args === "object" && !Array.isArray(args) && !isBinding(args) && !isCall(args) ? (args as Record<string, unknown>) : {};
        if (args !== undefined && written !== args) issues.push({ path: `${call.at}/args/args`, message: "`args` is an object of the operation's arguments by name, each a value or a binding." });
        if (definition) {
          const takes = (definition.args ?? []).map((field) => field.name);
          for (const field of definition.args ?? []) {
            if (field.required && !Object.hasOwn(written, field.name)) issues.push({ path: `${call.at}/args/args`, message: `"${operation}" needs \`${field.name}\`${field.label ? ` (${field.label})` : ""}.` });
          }
          for (const name of Object.keys(written)) {
            if (!takes.includes(name)) issues.push({ path: `${call.at}/args/args/${name}`, message: `"${operation}" takes no \`${name}\`${takes.length ? `; it takes ${takes.join(", ")}` : ""}.` });
          }
          // What is written out is checked now; a binding is checked by the server when it runs.
          const literals = Object.fromEntries(Object.entries(written).filter(([name, value]) => takes.includes(name) && !isBinding(value) && !isCall(value)));
          for (const error of options.checkArgs?.(definition, literals) ?? []) {
            if (Object.hasOwn(literals, error.field)) issues.push({ path: `${call.at}/args/args/${error.field}`, message: error.message });
          }
          if (matching !== undefined && !definition.takesMatching) issues.push({ path: `${call.at}/args/matching`, message: `"${operation}" does not take matching rows: give it the record's key as an argument.` });
        }
      }
      if (matching !== undefined) {
        const target = typeof matching === "string" ? page.components.find((component) => component.id === matching) : undefined;
        if (!target || target.sql === undefined) issues.push({ path: `${call.at}/args/matching`, message: "`matching` is the id of a data component on this page (one with `sql`): the operation applies to the rows its query matches." });
      }
      if (then !== undefined && !(isCall(then) && RUN_THEN.includes(then["@call"]))) {
        issues.push({ path: `${call.at}/args/then`, message: "`then` is one `navigate` or `setValue` call, run once the operation is done." });
      }
    }
    // An operation a component runs itself (a record form's `save`) is held to what a `run` is.
    for (const held of componentRuns(page, catalog)) {
      const where = `${at}/page${held.at}`;
      if (typeof held.operation !== "string") issues.push({ path: `${where}/operation`, message: "`operation` is the operation's id written out, never a binding, so it can be checked before the page is drawn." });
      else if (!listed.includes(held.operation)) issues.push({ path: `${where}/operation`, message: `"${held.operation}" is not in the app's \`operations\`${listed.length ? ` (${listed.join(", ")})` : ""}. Use one that is listed; never invent an operation.` });
      else ran.add(held.operation);
      if (held.then !== undefined && !(isCall(held.then) && RUN_THEN.includes(held.then["@call"]))) issues.push({ path: `${where}/then`, message: "`then` is one `navigate` or `setValue` call, run once the operation is done." });
    }
    // A Link's url may be a route of this app, and so may any address the catalog says a component holds (`links`).
    for (const component of page.components) {
      const definition = Object.hasOwn(catalog.components, component.component) ? catalog.components[component.component] : undefined;
      const places = new Set([...(component.component === "Link" ? ["url"] : []), ...(definition?.links ?? [])]);
      for (const place of places) {
        for (const held of stringsAt(component, place.split("/"), `${at}/page/${component.id}`)) {
          if (held.name.startsWith("/") && !held.name.startsWith("//")) checkTarget(held.name, undefined, held.at);
        }
      }
    }
  }
  for (const [index, id] of listed.entries()) {
    if (listed.indexOf(id) === index && !ran.has(id)) issues.push({ path: `/operations/${index}`, message: `No page runs "${id}". Remove it from \`operations\`.` });
  }
  return issues;
}

/** The starting values of an app's declared state. */
export function appStateDefaults(app: Pick<AppDocument, "state">): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [name, declared] of Object.entries(app.state ?? {})) if (declared.default !== undefined) out[name] = structuredClone(declared.default);
  return out;
}

/**
 * The app's state with a page's changes taken in: only declared values, and only those of their declared type. The
 * rest are left as they were, so a page cannot put a row or a wrong type into what every page shares.
 */
export function mergeAppState(app: Pick<AppDocument, "state">, current: Record<string, unknown>, written: unknown): Record<string, unknown> {
  if (!written || typeof written !== "object" || Array.isArray(written)) return current;
  const next = { ...current };
  for (const [name, declared] of Object.entries(app.state ?? {})) {
    if (!Object.hasOwn(written, name)) continue;
    const value = (written as Record<string, unknown>)[name];
    if (value === undefined || value === null) delete next[name];
    else if (fitsStateType(value, declared.type)) next[name] = value;
    // A text box writes text. Into a number, text that is a number is that number and an emptied box clears it;
    // anything else is refused, as any value that does not fit is.
    else if (declared.type === "number" && typeof value === "string") {
      if (value.trim() === "") delete next[name];
      else if (/^\s*-?\d+(\.\d+)?\s*$/.test(value)) next[name] = Number(value);
    }
  }
  return next;
}

import type { z } from "zod";

/**
 * What a problem says when zod's own sentence would not tell a model how to correct it ("Invalid input", "Invalid
 * option: expected one of …", "Too small: expected number to be >=5"). The schema at the problem's path is read for what
 * is allowed, so no prop needs a message of its own; a message someone wrote on a schema is left as it is.
 */

type Schema = z.core.$ZodType;
type Issue = z.core.$ZodIssue;
interface Def {
  type?: string;
  entries?: Record<string, unknown>;
  values?: unknown[];
  options?: Schema[];
  innerType?: Schema;
  element?: Schema;
  shape?: Record<string, Schema>;
  valueType?: Schema;
  in?: Schema;
  getter?: () => Schema;
  left?: Schema;
  right?: Schema;
  checks?: { _zod: { def: { check?: string; value?: number; inclusive?: boolean; minimum?: number; maximum?: number; format?: string } } }[];
}
const def = (schema: Schema): Def => (schema as unknown as { _zod: { def: Def } })._zod.def;
/** The limits a schema's checks put on a number or a text, read from the checks themselves. */
function bag(schema: Schema): { minimum?: number; maximum?: number; minLength?: number; maxLength?: number; format?: string } {
  const out: { minimum?: number; maximum?: number; minLength?: number; maxLength?: number; format?: string } = {};
  for (const check of def(schema).checks ?? []) {
    const one = check._zod.def;
    if (one.check === "number_format") out.format = one.format;
    else if (one.check === "greater_than" && one.inclusive !== false) out.minimum = one.value;
    else if (one.check === "less_than" && one.inclusive !== false) out.maximum = one.value;
    else if (one.check === "min_length") out.minLength = one.minimum;
    else if (one.check === "max_length") out.maxLength = one.maximum;
  }
  return out;
}

/** The longest list of allowed values written out before "… (N more)". */
const MOST = 12;

const list = (items: string[]): string => (items.length <= MOST ? items.join(", ") : `${items.slice(0, MOST).join(", ")}, … (${items.length - MOST} more)`);

/** Looks through the wrappers that only say a value may be left out, has a default, or is checked after. */
function inner(schema: Schema): Schema {
  const found = def(schema);
  if (found.innerType && ["optional", "nullable", "default", "prefault", "nonoptional", "readonly", "catch"].includes(found.type ?? "")) return inner(found.innerType);
  if (found.type === "pipe" && found.in) return inner(found.in);
  if (found.type === "lazy" && found.getter) return inner(found.getter());
  return schema;
}

/** The forms of a value a schema allows, one phrase each: literals as written, other kinds in words. */
function forms(schema: Schema, depth = 0): string[] {
  const one = inner(schema);
  const found = def(one);
  const range = bag(one);
  switch (found.type) {
    case "literal":
      return (found.values ?? []).map((value) => JSON.stringify(value));
    case "enum":
      return Object.values(found.entries ?? {}).map((value) => JSON.stringify(value));
    case "union":
      return depth > 4 ? [] : [...new Set((found.options ?? []).flatMap((option) => forms(option, depth + 1)))];
    case "intersection":
      return found.left ? forms(found.left, depth + 1) : [];
    case "string":
      return [range.minLength !== undefined && range.minLength > 1 ? `text of at least ${range.minLength} characters` : "text"];
    case "boolean":
      return ["true or false"];
    case "number":
    case "int":
    case "bigint": {
      const whole = range.format === "safeint" || range.format === "int32" || found.type === "int";
      const kind = whole ? "an integer" : "a number";
      const { minimum: low, maximum: high } = range;
      const bounded = low !== undefined && high !== undefined && Number.isFinite(low) && Number.isFinite(high);
      return [bounded ? `${kind} from ${low} to ${high}` : low !== undefined && Number.isFinite(low) ? `${kind} of at least ${low}` : high !== undefined && Number.isFinite(high) ? `${kind} of at most ${high}` : kind];
    }
    case "array":
      return ["a list"];
    case "tuple":
      return ["a list"];
    case "record":
      return ["an object"];
    case "object": {
      const keys = Object.keys(found.shape ?? {});
      if (keys.includes("@path")) return ['a binding ({ "@path": "/a" })'];
      if (keys.includes("@call")) return ['a function call ({ "@call": "name", "args": { … } })'];
      if (keys.length === 0 || keys.length > 6 || depth > 1) return ["an object"];
      const entries = keys.map((key) => `${key}${def(found.shape![key]!).type === "optional" ? "?" : ""}: ${forms(found.shape![key]!, depth + 2)[0] ?? "a value"}`);
      return [`{ ${entries.join(", ")} }`];
    }
    case "null":
      return ["null"];
    default:
      return [];
  }
}

/** The schemas a path leads to (more than one where a union's forms differ). */
function at(schema: Schema, path: readonly PropertyKey[], depth = 0): Schema[] {
  if (path.length === 0) return [schema];
  if (depth > 12) return [];
  const one = inner(schema);
  const found = def(one);
  const [key, ...rest] = path;
  const next: Schema[] =
    found.type === "object" ? (found.shape && typeof key === "string" && Object.hasOwn(found.shape, key) ? [found.shape[key]!] : [])
    : found.type === "array" || found.type === "tuple" ? (found.element ? [found.element] : [])
    : found.type === "record" ? (found.valueType ? [found.valueType] : [])
    : found.type === "union" ? (found.options ?? []).flatMap((option) => at(option, path, depth + 1))
    : found.type === "intersection" ? [found.left, found.right].flatMap((side) => (side ? at(side, path, depth + 1) : []))
    : [];
  if (found.type === "union" || found.type === "intersection") return next;
  return next.flatMap((child) => at(child, rest, depth + 1));
}

/** A path as a person reads a prop: `gap`, `y[0].aggregate`, `columns.pinned`. */
export function propLabel(path: readonly PropertyKey[]): string {
  return path.reduce<string>((text, key) => (typeof key === "number" ? `${text}[${key}]` : text === "" ? String(key) : `${text}.${String(key)}`), "") || "value";
}

/** Schemas that the problem's path leads to, as the allowed forms in words. */
const allowed = (root: Schema | undefined, path: readonly PropertyKey[]): string[] => (root ? [...new Set(at(root, path).flatMap((schema) => forms(schema)))] : []);

const DEFAULT = /^(Invalid input|Invalid option|Too small|Too big|Unrecognized key)/;

/** The forms a union's own branches say they expected, when the schema is not at hand. */
function fromBranches(issue: Issue): string[] {
  if (issue.code !== "invalid_union") return [];
  return [
    ...new Set(
      (issue.errors ?? []).flatMap((branch) =>
        branch.length === 1 && branch[0]!.path.length === 0
          ? branch[0]!.code === "invalid_value"
            ? branch[0]!.values.map((value) => JSON.stringify(value))
            : branch[0]!.code === "invalid_type"
              ? [{ string: "text", number: "a number", boolean: "true or false", array: "a list", object: "an object" }[branch[0]!.expected as string] ?? String(branch[0]!.expected)]
              : []
          : [],
      ),
    ),
  ];
}

const must = (label: string, forms: string[]): string => (forms.length === 1 ? `${label} must be ${forms[0]}.` : `${label} must be one of ${list(forms)}.`);

/**
 * A sentence for an issue that carries only zod's default words, naming what is allowed; the issue as it was when it
 * already says how to correct it (a message written on a schema, or a `refine`).
 */
export function explain(issue: Issue, root?: Schema): string {
  if (issue.code === "custom" || !DEFAULT.test(issue.message)) return issue.message;
  const label = propLabel(issue.path);
  switch (issue.code) {
    case "invalid_value": {
      const forms = allowed(root, issue.path);
      return must(label, forms.length > 0 ? forms : issue.values.map((value) => JSON.stringify(value)));
    }
    case "invalid_union": {
      const forms = allowed(root, issue.path);
      const found = forms.length > 0 ? forms : fromBranches(issue);
      return found.length > 0 ? must(label, found) : `${label} does not fit any of the forms it takes. Check its description.`;
    }
    case "invalid_type": {
      const forms = allowed(root, issue.path);
      const missing = / received undefined$/.test(issue.message);
      const what = forms.length > 0 ? forms : [String(issue.expected)];
      if (missing) return `${label} is required: give ${what.length === 1 ? what[0] : `one of ${list(what)}`}.`;
      return must(label, what);
    }
    case "too_small":
    case "too_big": {
      const forms = allowed(root, issue.path);
      if (forms.length === 1 && issue.origin === "number") return must(label, forms);
      const small = issue.code === "too_small";
      const bound = String(small ? (issue as { minimum: unknown }).minimum : (issue as { maximum: unknown }).maximum);
      const unit = issue.origin === "string" ? " characters" : issue.origin === "array" || issue.origin === "set" ? " items" : "";
      return unit ? `${label} must have ${small ? "at least" : "at most"} ${bound}${unit}.` : `${label} must be ${small ? "at least" : "at most"} ${bound}.`;
    }
    case "unrecognized_keys": {
      const keys = issue.keys.map((key) => JSON.stringify(key)).join(", ");
      const known = root
        ? [...new Set(at(root, issue.path).flatMap((schema) => Object.keys(def(inner(schema)).shape ?? {})))].filter((key) => !key.startsWith("@") && key !== "id" && key !== "component")
        : [];
      // A key a letter or two away from one that is taken is most likely that key: say so.
      const near = issue.keys.flatMap((key) => {
        const best = known.map((one) => ({ one, far: editDistance(key.toLowerCase(), one.toLowerCase()) })).sort((a, b) => a.far - b.far)[0];
        return best && best.far <= Math.min(2, Math.floor(key.length / 3)) ? [`${JSON.stringify(key)} is probably ${JSON.stringify(best.one)}`] : [];
      });
      return `Unrecognized key${issue.keys.length === 1 ? "" : "s"}: ${keys}.${known.length > 0 ? ` ${issue.path.length === 0 ? "This component takes" : "It takes"}: ${list(known)}.` : ""}${near.length > 0 ? ` Did you mean: ${near.join("; ")}?` : ""}`;
    }
    default:
      return issue.message;
  }
}

/** How many single-letter changes turn one word into the other. */
function editDistance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j]! + 1, next[j - 1]! + 1, row[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length]!;
}

/**
 * JSON Schema for an editor: where the cursor is in a JSON text that is still being written, what may go there, and
 * what is wrong with a text that parses. No CodeMirror here, so it is tested on its own and could serve another editor.
 *
 * It reads the parts of JSON Schema (2020-12) a catalog publishes: `type`, `properties`, `required`,
 * `additionalProperties`, `items`, `prefixItems`, `enum`, `const`, `anyOf`, `oneOf`, `allOf`, `$ref` (within the
 * document), `minLength`, `maxLength`, `minimum`, `maximum`, `minItems` and `maxItems`. Anything else is not checked, so
 * nothing is marked wrong that the schema allows.
 */

export type JsonSchema = boolean | { readonly [key: string]: unknown };
type Shape = { readonly [key: string]: unknown };

const isShape = (value: unknown): value is Shape => value !== null && typeof value === "object" && !Array.isArray(value);

/** `#/a/b` in the schema itself; anything else (another document) is read as allowing anything. */
function deref(schema: JsonSchema, root: JsonSchema, seen = 0): JsonSchema {
  if (!isShape(schema) || typeof schema.$ref !== "string" || seen > 32) return schema;
  const ref = schema.$ref;
  if (!ref.startsWith("#")) return true;
  let at: unknown = root;
  for (const part of ref.slice(1).split("/").filter(Boolean)) {
    const key = decodeURIComponent(part).replace(/~1/g, "/").replace(/~0/g, "~");
    at = isShape(at) ? at[key] : Array.isArray(at) ? at[Number(key)] : undefined;
  }
  if (at === undefined) return true;
  const { $ref: _ref, ...rest } = schema;
  const target = deref(at as JsonSchema, root, seen + 1);
  // Words beside a $ref (a description, most often) stay with it.
  return Object.keys(rest).length && isShape(target) ? { ...target, ...rest } : target;
}

/**
 * The plain schemas a value may follow, with `anyOf` and `oneOf` opened into their alternatives and `allOf` merged.
 * `known` is what the object already says (its string values by key): an alternative whose `const` disagrees with it
 * is dropped, so `"component": "Chart"` leaves only Chart.
 */
export function alternatives(schema: JsonSchema, root: JsonSchema, known: Record<string, unknown> = {}, depth = 0): Shape[] {
  const s = deref(schema, root);
  if (s === false || depth > 16) return [];
  if (s === true) return [{}];
  let out: Shape[] = [s];
  if (Array.isArray(s.allOf)) {
    const parts = s.allOf.flatMap((part) => alternatives(part as JsonSchema, root, known, depth + 1));
    out = [parts.reduce<Shape>((merged, part) => merge(merged, part), stripped(s))];
  }
  for (const key of ["anyOf", "oneOf"] as const) {
    const list = s[key];
    if (!Array.isArray(list)) continue;
    const base = stripped(s);
    out = out.flatMap(() => list.flatMap((alt) => alternatives(alt as JsonSchema, root, known, depth + 1)).map((alt) => merge(base, alt)));
  }
  const fitting = out.filter((alt) => agrees(alt, root, known));
  return fitting.length ? fitting : out;
}

function stripped(s: Shape): Shape {
  const { anyOf: _a, oneOf: _o, allOf: _l, ...rest } = s;
  return rest;
}

function merge(a: Shape, b: Shape): Shape {
  const out: Record<string, unknown> = { ...a, ...b };
  if (isShape(a.properties) && isShape(b.properties)) out.properties = { ...a.properties, ...b.properties };
  if (Array.isArray(a.required) || Array.isArray(b.required)) out.required = [...new Set([...((a.required as string[]) ?? []), ...((b.required as string[]) ?? [])])];
  // A description of the alternative itself is the one to show.
  if (b.description === undefined && a.description !== undefined) out.description = a.description;
  return out;
}

function agrees(alt: Shape, root: JsonSchema, known: Record<string, unknown>): boolean {
  if (!isShape(alt.properties)) return Object.keys(known).length === 0 || alt.type === undefined || alt.type === "object";
  for (const [key, value] of Object.entries(known)) {
    const prop = alt.properties[key];
    if (prop === undefined) continue;
    const p = deref(prop as JsonSchema, root);
    if (isShape(p) && p.const !== undefined && !same(p.const, value)) return false;
  }
  return true;
}

function same(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/** The schema for one property of an object, or one item of a list. */
function child(parent: Shape, step: string | number): JsonSchema | undefined {
  if (typeof step === "number") {
    const prefix = parent.prefixItems;
    if (Array.isArray(prefix) && step < prefix.length) return prefix[step] as JsonSchema;
    return parent.items === undefined ? (parent.type === "array" ? true : undefined) : (parent.items as JsonSchema);
  }
  if (isShape(parent.properties) && parent.properties[step] !== undefined) return parent.properties[step] as JsonSchema;
  if (parent.additionalProperties !== undefined && parent.additionalProperties !== false) return parent.additionalProperties as JsonSchema;
  return parent.additionalProperties === false ? undefined : true;
}

// ---------------------------------------------------------------------------------------------------------------
// Where the cursor is, in a text that may not parse yet.

/** One open object or list around the cursor. */
interface Frame {
  kind: "object" | "array" | "top";
  /** In an object: waiting for a key, a colon, a value, or after a value. */
  state: "key" | "colon" | "value" | "after";
  key?: string;
  index: number;
  keys: string[];
  /** The plain values the object holds so far, by key: what decides among alternatives. */
  known: Record<string, unknown>;
}

export interface JsonCursor {
  /** Writing a key (`key`) or a value (`value`). */
  kind: "key" | "value";
  /** The keys and indices from the top down to the object or list the cursor is in. */
  path: (string | number)[];
  /** What each object on the way already says, by level: `known[i]` is the object at `path.slice(0, i)`. */
  known: Record<string, unknown>[];
  /** The keys the innermost object already has. */
  keys: string[];
  /** The key whose value is being written, in an object. */
  key?: string;
  /** The item being written, in a list. */
  index?: number;
  /** Writing the top value of the document. */
  top?: boolean;
  /** Where what is being written started, when the cursor is inside a word or a string. */
  from: number;
  /** The text of it so far. */
  typed: string;
  /** Whether that is a string with its opening quote. */
  quoted: boolean;
}

const LITERAL = /[^\s{}[\],:"]/;

/** Where the cursor is: in which object, writing a key or a value. Undefined where nothing can be offered. */
export function jsonCursor(text: string, pos: number): JsonCursor | undefined {
  const frames: Frame[] = [{ kind: "top", state: "value", index: 0, keys: [], known: {} }];
  let i = 0;
  const top = () => frames[frames.length - 1]!;
  const valueDone = (value: unknown) => {
    const f = top();
    if (f.kind === "object" && f.key !== undefined && value !== undefined) f.known[f.key] = value;
    f.state = "after";
  };
  while (i < pos) {
    const c = text[i]!;
    if (/\s/.test(c)) {
      i++;
      continue;
    }
    const f = top();
    if (c === '"') {
      let j = i + 1;
      while (j < text.length && text[j] !== '"' && j < pos) j += text[j] === "\\" ? 2 : 1;
      if (j >= pos) {
        // The cursor is inside this string.
        return at(frames, f.kind === "object" && f.state === "key" ? "key" : f.state === "value" ? "value" : undefined, i, text.slice(i + 1, pos), true);
      }
      let value: string;
      try {
        value = JSON.parse(text.slice(i, j + 1)) as string;
      } catch {
        value = text.slice(i + 1, j);
      }
      if (f.kind === "object" && f.state === "key") {
        f.key = value;
        f.keys.push(value);
        f.state = "colon";
      } else valueDone(value);
      i = j + 1;
      continue;
    }
    if (c === "{" || c === "[") {
      frames.push(c === "{" ? { kind: "object", state: "key", index: 0, keys: [], known: {} } : { kind: "array", state: "value", index: 0, keys: [], known: {} });
      i++;
      continue;
    }
    if (c === "}" || c === "]") {
      if (frames.length > 1) frames.pop();
      valueDone(undefined);
      i++;
      continue;
    }
    if (c === ":") {
      if (f.kind === "object") f.state = "value";
      i++;
      continue;
    }
    if (c === ",") {
      if (f.kind === "object") {
        f.state = "key";
        f.key = undefined;
      } else if (f.kind === "array") {
        f.index++;
        f.state = "value";
      }
      i++;
      continue;
    }
    let j = i;
    while (j < text.length && LITERAL.test(text[j]!)) j++;
    if (j >= pos) return at(frames, f.state === "value" ? "value" : f.kind === "object" && f.state === "key" ? "key" : undefined, i, text.slice(i, pos), false);
    const word = text.slice(i, j);
    valueDone(word === "true" ? true : word === "false" ? false : word === "null" ? null : Number.isFinite(Number(word)) ? Number(word) : undefined);
    i = j;
  }
  const f = top();
  if (f.kind === "object" && f.state === "key") return at(frames, "key", pos, "", false);
  if (f.state === "value") return at(frames, "value", pos, "", false);
  return undefined;
}

function at(frames: Frame[], kind: "key" | "value" | undefined, from: number, typed: string, quoted: boolean): JsonCursor | undefined {
  if (!kind) return undefined;
  const last = frames[frames.length - 1]!;
  const base = { from, typed, quoted, keys: last.keys };
  // Writing the document itself: its top value.
  if (last.kind === "top") return kind === "value" ? { ...base, kind, path: [], known: [], top: true } : undefined;
  // frames[1] is the document's own object or list; each one after it is reached by its parent's key or index.
  const containers = frames.slice(1);
  const path = containers.slice(0, -1).map((f) => (f.kind === "array" ? f.index : f.key ?? ""));
  const known = containers.map((f) => f.known);
  if (kind === "key") return { ...base, kind, path, known };
  return { ...base, kind, path, known, ...(last.kind === "array" ? { index: last.index } : { key: last.key }) };
}

/** The plain schemas of the object or list at `path`, with what each object on the way says deciding among alternatives. */
export function schemasAt(schema: JsonSchema, path: readonly (string | number)[], known: readonly Record<string, unknown>[] = []): Shape[] {
  let current: Shape[] = alternatives(schema, schema, known[0] ?? {});
  path.forEach((step, i) => {
    const next = current.flatMap((parent) => {
      const c = child(parent, step);
      return c === undefined ? [] : alternatives(c, schema, known[i + 1] ?? {});
    });
    current = next;
  });
  return current;
}

// ---------------------------------------------------------------------------------------------------------------
// What may go at the cursor.

export interface JsonOption {
  /** The text as it reads in the list: a key's name, a value as JSON. */
  label: string;
  /** What goes in the text. */
  insert: string;
  kind: "property" | "value";
  /** The type, briefly. */
  detail?: string;
  /** What it is, from the schema's description. */
  info?: string;
  /** A required key, listed first. */
  required?: boolean;
}

const TYPE_WORDS = 44;

/** A schema's type in a few words: `string`, `"a" | "b"`, `number or a binding`. */
export function typeText(schema: JsonSchema, root: JsonSchema): string {
  const alts = alternatives(schema, root);
  const words = new Set<string>();
  for (const alt of alts) {
    if (alt.const !== undefined) words.add(JSON.stringify(alt.const));
    else if (Array.isArray(alt.enum)) words.add(alt.enum.slice(0, 4).map((v) => JSON.stringify(v)).join(" | ") + (alt.enum.length > 4 ? " | …" : ""));
    else if (isShape(alt.properties) && alt.properties["@path"] !== undefined) words.add("a binding");
    else if (isShape(alt.properties) && alt.properties["@call"] !== undefined) words.add("a call");
    else if (Array.isArray(alt.type)) alt.type.forEach((t) => words.add(String(t)));
    else if (typeof alt.type === "string") words.add(alt.type === "array" && alt.items !== undefined ? `${typeText(alt.items as JsonSchema, root)} list` : alt.type);
  }
  const text = [...words].join(" or ") || "any";
  // A list row has room for a few words: the description beside it says the rest.
  return text.length > TYPE_WORDS ? `${text.slice(0, TYPE_WORDS - 1).trimEnd()}…` : text;
}

/** What may be written at the cursor: the keys an object may still have, or the values a key or list takes. */
export function jsonOptions(schema: JsonSchema, cursor: JsonCursor): JsonOption[] {
  const containers = cursor.top ? alternatives(schema, schema) : schemasAt(schema, cursor.path, cursor.known);
  if (cursor.kind === "key") {
    const have = new Set(cursor.keys);
    // Before the object says which alternative it is (a component that has no "component" yet), only the keys every
    // alternative has are offered: those that decide it come first, not the props of all seventy.
    const objects = containers.filter((c) => isShape(c.properties));
    if (!objects.length) return [];
    const names = objects.length === 1 ? Object.keys(objects[0]!.properties as Shape) : Object.keys(objects[0]!.properties as Shape).filter((name) => objects.every((o) => (o.properties as Shape)[name] !== undefined));
    return names
      .filter((name) => !have.has(name))
      .map((name) => {
        const prop = objects[0]!.properties as Shape;
        const s = deref(prop[name] as JsonSchema, schema);
        const required = objects.every((o) => Array.isArray(o.required) && (o.required as string[]).includes(name));
        return { label: name, insert: `${JSON.stringify(name)}: `, kind: "property" as const, detail: typeText(prop[name] as JsonSchema, schema), ...(isShape(s) && typeof s.description === "string" ? { info: s.description } : {}), ...(required ? { required } : {}) };
      })
      .sort((a, b) => Number(!!b.required) - Number(!!a.required));
  }
  const options = new Map<string, JsonOption>();
  const add = (value: unknown, info?: string) => {
    const insert = JSON.stringify(value);
    if (!options.has(insert)) options.set(insert, { label: insert, insert, kind: "value", ...(info ? { info } : {}) });
  };
  for (const container of containers) {
    const target = cursor.top ? container : child(container, cursor.key ?? cursor.index ?? 0);
    if (target === undefined) continue;
    for (const alt of alternatives(target, schema)) {
      // The description of a value that picks an alternative ("component": "Chart") is the alternative's.
      if (alt.const !== undefined) add(alt.const, typeof alt.description === "string" ? alt.description : typeof container.description === "string" ? container.description : undefined);
      else if (Array.isArray(alt.enum)) alt.enum.forEach((v) => add(v, typeof alt.description === "string" ? alt.description : undefined));
      else if (alt.type === "boolean") [true, false].forEach((v) => add(v));
    }
  }
  return [...options.values()];
}

/** What the schema says about the key at the cursor, when the cursor is on one: for a hover. */
export function keyInfo(schema: JsonSchema, text: string, pos: number): { from: number; to: number; name: string; type: string; description?: string } | undefined {
  // Find the string around pos, then ask what the cursor would be at its start.
  let start = pos;
  while (start > 0 && text[start] !== '"') start--;
  if (text[start] !== '"') return undefined;
  let end = start + 1;
  while (end < text.length && text[end] !== '"') end += text[end] === "\\" ? 2 : 1;
  if (end >= text.length || pos > end) return undefined;
  if (!/^\s*:/.test(text.slice(end + 1, end + 40))) return undefined;
  const cursor = jsonCursor(text, start + 1);
  if (!cursor || cursor.kind !== "key") return undefined;
  let name: string;
  try {
    name = JSON.parse(text.slice(start, end + 1)) as string;
  } catch {
    return undefined;
  }
  for (const container of schemasAt(schema, cursor.path, cursor.known)) {
    const prop = isShape(container.properties) ? container.properties[name] : undefined;
    if (prop === undefined) continue;
    const s = deref(prop as JsonSchema, schema);
    return { from: start, to: end + 1, name, type: typeText(prop as JsonSchema, schema), ...(isShape(s) && typeof s.description === "string" ? { description: s.description } : {}) };
  }
  return undefined;
}

// ---------------------------------------------------------------------------------------------------------------
// What is wrong with a text that parses.

/** A value with where it is in the text. */
interface Located {
  value: unknown;
  from: number;
  to: number;
  props?: { name: string; from: number; to: number; node: Located }[];
  items?: Located[];
}

/** JSON with where each value and key is. Undefined when it does not parse: the JSON linter says why. */
export function locate(text: string): Located | undefined {
  let i = 0;
  const space = () => {
    while (i < text.length && /\s/.test(text[i]!)) i++;
  };
  const fail = (): never => {
    throw new SyntaxError("not JSON");
  };
  const str = (): { value: string; from: number; to: number } => {
    const from = i;
    if (text[i] !== '"') fail();
    i++;
    while (i < text.length && text[i] !== '"') i += text[i] === "\\" ? 2 : 1;
    if (i >= text.length) fail();
    i++;
    return { value: JSON.parse(text.slice(from, i)) as string, from, to: i };
  };
  const value = (): Located => {
    space();
    const from = i;
    const c = text[i];
    if (c === "{") {
      i++;
      const props: NonNullable<Located["props"]> = [];
      const out: Record<string, unknown> = {};
      space();
      if (text[i] === "}") i++;
      else
        for (;;) {
          space();
          const key = str();
          space();
          if (text[i] !== ":") fail();
          i++;
          const node = value();
          props.push({ name: key.value, from: key.from, to: key.to, node });
          out[key.value] = node.value;
          space();
          if (text[i] === ",") {
            i++;
            continue;
          }
          if (text[i] === "}") {
            i++;
            break;
          }
          fail();
        }
      return { value: out, from, to: i, props };
    }
    if (c === "[") {
      i++;
      const items: Located[] = [];
      space();
      if (text[i] === "]") i++;
      else
        for (;;) {
          items.push(value());
          space();
          if (text[i] === ",") {
            i++;
            continue;
          }
          if (text[i] === "]") {
            i++;
            break;
          }
          fail();
        }
      return { value: items.map((item) => item.value), from, to: i, items };
    }
    if (c === '"') {
      const s = str();
      return { value: s.value, from: s.from, to: s.to };
    }
    while (i < text.length && LITERAL.test(text[i]!)) i++;
    const word = text.slice(from, i);
    if (!word) fail();
    return { value: JSON.parse(word) as unknown, from, to: i };
  };
  try {
    const node = value();
    space();
    return i === text.length ? node : undefined;
  } catch {
    return undefined;
  }
}

export interface JsonSchemaProblem {
  from: number;
  to: number;
  message: string;
}

const kindOf = (value: unknown): string => (value === null ? "null" : Array.isArray(value) ? "array" : typeof value === "number" ? (Number.isInteger(value) ? "integer" : "number") : typeof value);
const fitsType = (value: unknown, type: unknown): boolean => {
  const kind = kindOf(value);
  const one = (t: unknown) => t === kind || (t === "number" && kind === "integer");
  return Array.isArray(type) ? type.some(one) : one(type);
};
const typeWords = (type: unknown): string => (Array.isArray(type) ? type.join(" or ") : String(type));

/** The name closest to `name`, for "Did you mean…": a slip of a letter or two, a swap counted as one. */
function closest(name: string, among: readonly string[]): string | undefined {
  let best: string | undefined;
  let score = Math.max(1, Math.floor(name.length / 3)) + 1;
  for (const other of among) {
    const d = distance(name.toLowerCase(), other.toLowerCase());
    if (d < score) [best, score] = [other, d];
  }
  return best;
}

function distance(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => Array.from({ length: b.length + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)));
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++) {
      d[i]![j] = Math.min(d[i - 1]![j]! + 1, d[i]![j - 1]! + 1, d[i - 1]![j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i]![j] = Math.min(d[i]![j]!, d[i - 2]![j - 2]! + 1);
    }
  return d[a.length]![b.length]!;
}

const listed = (values: readonly unknown[]) => {
  const words = values.slice(0, 8).map((v) => JSON.stringify(v));
  return values.length > 8 ? `${words.join(", ")} and ${values.length - 8} more` : words.join(", ");
};

/** A value that is not one of the allowed ones: the one probably meant first, and the list only when none is close. */
const notAmong = (values: readonly unknown[], near: string | undefined) => (near ? `Did you mean ${JSON.stringify(near)}? This is not one of the ${values.length} values allowed here.` : `Expected one of ${listed(values)}.`);

/** What is wrong with a text against a schema, each where it is. Nothing when the text does not parse. */
export function jsonSchemaProblems(schema: JsonSchema, text: string): JsonSchemaProblem[] {
  const node = locate(text);
  return node ? check(node, schema, schema, 0) : [];
}

function check(node: Located, schema: JsonSchema, root: JsonSchema, depth: number): JsonSchemaProblem[] {
  const s = deref(schema, root);
  if (s === true || depth > 64) return [];
  const here = (message: string): JsonSchemaProblem => ({ from: node.from, to: node.props || node.items ? node.from + 1 : node.to, message });
  if (s === false) return [here("Nothing is allowed here.")];
  const out: JsonSchemaProblem[] = [];
  if (Array.isArray(s.allOf)) for (const part of s.allOf) out.push(...check(node, part as JsonSchema, root, depth + 1));
  for (const key of ["anyOf", "oneOf"] as const) {
    const list = s[key];
    if (!Array.isArray(list)) continue;
    const results = list.map((alt) => check(node, alt as JsonSchema, root, depth + 1));
    if (!results.some((r) => r.length === 0)) out.push(...whichAlternative(node, list as JsonSchema[], results, root));
  }
  if (s.const !== undefined && !same(node.value, s.const)) return [...out, here(`Expected ${JSON.stringify(s.const)}.`)];
  if (Array.isArray(s.enum) && !s.enum.some((v) => same(v, node.value))) {
    const near = typeof node.value === "string" ? closest(node.value, s.enum.filter((v): v is string => typeof v === "string")) : undefined;
    return [...out, here(notAmong(s.enum, near))];
  }
  if (s.type !== undefined && !fitsType(node.value, s.type)) return [...out, here(`Expected ${typeWords(s.type)}, not ${kindOf(node.value) === "integer" ? "number" : kindOf(node.value)}.`)];
  const value = node.value;
  if (typeof value === "string") {
    if (typeof s.minLength === "number" && value.length < s.minLength) out.push(here(s.minLength === 1 ? "It cannot be empty." : `At least ${s.minLength} characters.`));
    if (typeof s.maxLength === "number" && value.length > s.maxLength) out.push(here(`At most ${s.maxLength} characters.`));
  }
  if (typeof value === "number") {
    if (typeof s.minimum === "number" && value < s.minimum) out.push(here(`At least ${s.minimum}.`));
    if (typeof s.maximum === "number" && value > s.maximum) out.push(here(`At most ${s.maximum}.`));
    if (typeof s.exclusiveMinimum === "number" && value <= s.exclusiveMinimum) out.push(here(`More than ${s.exclusiveMinimum}.`));
    if (typeof s.exclusiveMaximum === "number" && value >= s.exclusiveMaximum) out.push(here(`Less than ${s.exclusiveMaximum}.`));
  }
  if (node.items) {
    if (typeof s.minItems === "number" && node.items.length < s.minItems) out.push(here(`At least ${s.minItems} ${s.minItems === 1 ? "item" : "items"}.`));
    if (typeof s.maxItems === "number" && node.items.length > s.maxItems) out.push(here(`At most ${s.maxItems} items.`));
    node.items.forEach((item, index) => {
      const c = child(s, index);
      if (c !== undefined) out.push(...check(item, c, root, depth + 1));
    });
  }
  if (node.props) {
    const names = node.props.map((p) => p.name);
    const properties = isShape(s.properties) ? s.properties : {};
    if (Array.isArray(s.required)) {
      const missing = (s.required as string[]).filter((name) => !names.includes(name));
      if (missing.length) out.push(here(missing.length === 1 ? `Missing ${JSON.stringify(missing[0])}.` : `Missing ${listed(missing)}.`));
    }
    for (const prop of node.props) {
      const c = child(s, prop.name);
      if (c === undefined) {
        const near = closest(prop.name, Object.keys(properties).filter((name) => !names.includes(name)));
        out.push({ from: prop.from, to: prop.to, message: `${JSON.stringify(prop.name)} is not a property here.${near ? ` Did you mean ${JSON.stringify(near)}?` : ""}` });
      } else out.push(...check(prop.node, c, root, depth + 1));
    }
  }
  return out;
}

/**
 * None of the alternatives fits: say what is wrong with the one meant. An object that names its alternative (its
 * `"component"`) is checked as that one; a value of a type only one alternative takes, as that one; otherwise, which
 * types it may be.
 */
function whichAlternative(node: Located, list: JsonSchema[], results: JsonSchemaProblem[][], root: JsonSchema): JsonSchemaProblem[] {
  const alts = list.map((alt) => deref(alt, root));
  const here = (message: string): JsonSchemaProblem[] => [{ from: node.from, to: node.props || node.items ? node.from + 1 : node.to, message }];
  if (node.props) {
    // A key every alternative fixes to a value of its own decides which one is meant.
    const consts = (alt: JsonSchema, key: string) => {
      if (!isShape(alt) || !isShape(alt.properties) || alt.properties[key] === undefined) return undefined;
      const p = deref(alt.properties[key] as JsonSchema, root);
      return isShape(p) ? p.const : undefined;
    };
    const keys = new Set(alts.flatMap((alt) => (isShape(alt) && isShape(alt.properties) ? Object.keys(alt.properties) : [])));
    for (const key of keys) {
      const values = alts.map((alt) => consts(alt, key));
      if (values.some((v) => v === undefined)) continue;
      const prop = node.props.find((p) => p.name === key);
      if (!prop) return here(`Missing ${JSON.stringify(key)}: one of ${listed(values)}.`);
      const index = values.findIndex((v) => same(v, prop.node.value));
      if (index >= 0) return results[index]!;
      const near = typeof prop.node.value === "string" ? closest(prop.node.value, values.filter((v): v is string => typeof v === "string")) : undefined;
      return [{ from: prop.node.from, to: prop.node.to, message: notAmong(values, near) }];
    }
  }
  const typed = alts.map((alt, i) => ({ alt, i })).filter(({ alt }) => alt === true || (isShape(alt) && (alt.type === undefined || fitsType(node.value, alt.type))));
  if (typed.length === 1) return results[typed[0]!.i]!;
  if (typed.length > 1) {
    // Several of its type: the one with the fewest problems, when one has fewer than the rest.
    const sorted = [...typed].sort((a, b) => results[a.i]!.length - results[b.i]!.length);
    if (results[sorted[0]!.i]!.length < results[sorted[1]!.i]!.length) return results[sorted[0]!.i]!;
  }
  return here(`Expected ${typeText({ anyOf: list }, root)}.`);
}

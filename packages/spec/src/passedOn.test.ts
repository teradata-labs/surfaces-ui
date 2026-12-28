import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { NOT_FROM_DOCUMENT } from "./notFromDocument.js";
import { NOT_FROM_RUNTIME } from "./react/notFromRuntime.js";

// `@surfaces-ui/spec` passes on `@surfaces-ui/document`, and `@surfaces-ui/spec/react` passes on
// `@surfaces-ui/runtime`, by a list of names and never by `export *`. These tests hold each list, with the names
// beside it that are left out on purpose, to what the other package exports today: a new export there fails here
// until someone has put it in one list or the other. They read the built packages, as a consumer gets them.

const here = import.meta.dirname;
const require = createRequire(import.meta.url);

/**
 * Every name a built declaration file exports, types included (a type is not there at run time, so the module's keys
 * are not enough). It follows `export *` into the package's own files and refuses one into another package.
 */
function declaredExports(file: string, seen = new Set<string>(), names = new Set<string>()): Set<string> {
  if (seen.has(file)) return names;
  seen.add(file);
  const text = fs
    .readFileSync(file, "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/^\s*\/\/.*$/gm, "");
  for (const match of text.matchAll(/^export\s+\*\s+from\s+["']([^"']+)["']/gm)) {
    const from = match[1] ?? "";
    if (!from.startsWith(".")) throw new Error(`${file} has export * from "${from}", which this test cannot follow`);
    declaredExports(path.resolve(path.dirname(file), from.replace(/\.js$/, ".d.ts")), seen, names);
  }
  for (const match of text.matchAll(/^export\s+(?:declare\s+)?(?:abstract\s+)?(?:function|const|let|var|class|enum|namespace|interface|type)\s+([A-Za-z_$][\w$]*)/gm)) names.add(match[1] ?? "");
  for (const match of text.matchAll(/^export\s+(?:type\s+)?\{([^}]*)\}/gm)) for (const name of listed(match[1] ?? "").keys()) names.add(name);
  return names;
}

/** The names between the braces of an export list, as others import them, and whether each is written `type`. */
function listed(inside: string): Map<string, { type: boolean }> {
  const names = new Map<string, { type: boolean }>();
  for (const part of inside.split(",")) {
    const words = part.trim().split(/\s+/).filter(Boolean);
    if (words.length === 0) continue;
    const type = words[0] === "type" && words.length > 1;
    names.set(words[words.length - 1] ?? "", { type });
  }
  return names;
}

/** The one `export { … } from "<from>"` of a source file. */
function passedOn(file: string, from: string): Map<string, { type: boolean }> {
  const text = fs.readFileSync(path.join(here, file), "utf8");
  const lists = [...text.matchAll(/^export\s*\{([^}]*)\}\s*from\s*"([^"]+)";/gm)];
  expect(lists.map((list) => list[2]), file).toEqual([from]);
  return listed(lists[0]?.[1] ?? "");
}

const sources = (dir: string): string[] =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => (entry.isDirectory() ? sources(path.join(dir, entry.name)) : /\.tsx?$/.test(entry.name) ? [path.join(dir, entry.name)] : []));

const CASES = [
  { ours: "@surfaces-ui/spec", from: "@surfaces-ui/document", list: "fromDocument.ts", not: "notFromDocument.ts", leftOut: NOT_FROM_DOCUMENT },
  { ours: "@surfaces-ui/spec/react", from: "@surfaces-ui/runtime", list: "react/fromRuntime.ts", not: "react/notFromRuntime.ts", leftOut: NOT_FROM_RUNTIME },
];

describe.each(CASES)("what $ours passes on from $from", ({ ours, from, list, not, leftOut }) => {
  const main = require.resolve(from);
  const theirs = declaredExports(main.replace(/\.js$/, ".d.ts"));
  const passed = passedOn(list, from);

  it("reads every export of the other package, values and types", async () => {
    // The check on the reader: every value the module has at run time is a name it found, and there are types besides.
    const values = Object.keys((await import(from)) as object);
    expect(values.filter((name) => !theirs.has(name))).toEqual([]);
    expect(theirs.size).toBeGreaterThan(values.length);
  });

  it("has decided about every export: each is passed on by name or left out with a reason", () => {
    const undecided = [...theirs].filter((name) => !passed.has(name) && !(name in leftOut)).sort();
    expect(undecided, `${from} exports these and ${ours} has not decided about them. Add each to src/${list} to pass it on (it is then public in ${ours}), or to src/${not} with why not`).toEqual([]);
  });

  it("lists nothing twice and nothing the other package does not export", () => {
    expect(Object.keys(leftOut).filter((name) => passed.has(name)), `in both src/${list} and src/${not}`).toEqual([]);
    expect(Object.keys(leftOut).filter((name) => !theirs.has(name)), `in src/${not}, and ${from} no longer exports it`).toEqual([]);
    expect([...passed.keys()].filter((name) => !theirs.has(name)), `in src/${list}, and ${from} does not export it`).toEqual([]);
    for (const [name, why] of Object.entries(leftOut)) expect(why.trim().length, `src/${not} says why ${name} is left out`).toBeGreaterThan(10);
  });

  it("writes `type` before a type and never before a value, which would pass on its type alone", async () => {
    const values = new Set(Object.keys((await import(from)) as object));
    expect([...passed].filter(([name, { type }]) => type === values.has(name)).map(([name]) => name)).toEqual([]);
  });

  it("keeps the list in order, values then types, so a name is found and a change reads as one line", () => {
    const order = (names: string[]) => [...names].sort((a, b) => a.localeCompare(b));
    const values = [...passed].filter(([, { type }]) => !type).map(([name]) => name);
    const types = [...passed].filter(([, { type }]) => type).map(([name]) => name);
    expect([...passed.keys()]).toEqual([...order(values), ...order(types)]);
  });
});

describe("the entry points of @surfaces-ui/spec", () => {
  it("never pass on all of another package", () => {
    const stars = sources(here).flatMap((file) => [...fs.readFileSync(file, "utf8").matchAll(/^export\s+\*\s+(?:as\s+\w+\s+)?from\s+["']([^."'][^"']*)["']/gm)].map((match) => `${path.relative(here, file)}: ${match[1] ?? ""}`));
    expect(stars, "export * from a package makes every later export of it public here; list the names instead").toEqual([]);
  });
});

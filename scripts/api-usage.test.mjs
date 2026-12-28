// node --test scripts/api-usage.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";
import { areaOf, classOfUse, codeBlocks, codeWords, collectUses, constantType, exportKind, inlineImports, liftBySignature, looksLikeHelper, moduleGraph, parseModule, reasonsToKeep, ruleCounts, signatureRefs } from "./api-usage.mjs";

const named = (module) => module.imports.map((item) => `${item.name}>${item.local}@${item.spec}`);
const used = (module) => module.uses.map((item) => `${item.name}@${item.spec}`).sort();

test("an import is read with its original name, whatever it is called locally", () => {
  const module = parseModule(`import React, { a as b, type C, d } from "x";\nimport type { E } from "./y.js";\nimport * as ns from "z";\nimport "side-effect";`);
  assert.deepEqual(named(module), ["default>React@x", "a>b@x", "C>C@x", "d>d@x", "E>E@./y.js", "*>ns@z"]);
});

test("a namespace import is used by the names read off it, in values, types and JSX", () => {
  const module = parseModule(`import * as ns from "x";\nconst a = ns.one();\nlet b: ns.Two;\nconst c = <ns.Three />;\nconst d = ns["four"];`);
  assert.deepEqual(used(module), ["Three@x", "Two@x", "four@x", "one@x"]);
  assert.deepEqual(module.whole, []);
});

test("a namespace handed on as a value is a use of the whole module", () => {
  assert.deepEqual(parseModule(`import * as ns from "x";\nconsole.log(Object.keys(ns));`).whole, ["x"]);
});

test("a dynamic import is used by what is taken from it", () => {
  const module = parseModule(
    [
      `const { a, b: renamed } = await import("x");`,
      `const c = (await import("y")).c;`,
      `import("z").then(({ d }) => d);`,
      `import("w").then((m) => m.e);`,
      `const all = await import("v");\nall.f();`,
      `let g: import("u").G;`,
      `const { h } = (await load()) as typeof import("t");`,
    ].join("\n"),
    "module.ts",
  );
  assert.deepEqual(used(module), ["G@u", "a@x", "b@x", "c@y", "d@z", "e@w", "f@v", "h@t"]);
  assert.deepEqual(module.whole, []);
});

test("a lazy import that names nothing is a use of the whole module", () => {
  assert.deepEqual(parseModule(`const Page = lazy(() => import("./Page.js"));`).whole, ["./Page.js"]);
});

test("exports are read with what is behind them", () => {
  const module = parseModule(
    [`/** Says hello. */`, `export function hello() {}`, `export const one = 1, two = 2;`, `const hidden = 3;`, `export { hidden as shown };`, `export { a as b } from "./a.js";`, `export * from "./all.js";`, `export * as group from "./group.js";`, `export interface Shape {}`, `export type Kind = "a";`].join("\n"),
  );
  assert.deepEqual([...module.exports], [["hello", "hello"], ["one", "one"], ["two", "two"], ["shown", "hidden"], ["Shape", "Shape"], ["Kind", "Kind"]]);
  assert.deepEqual(module.reexports, [{ spec: "./a.js", name: "a", as: "b" }, { spec: "./all.js", name: "*" }, { spec: "./group.js", name: "*", as: "group" }]);
  assert.equal(module.decls.get("hello").doc, true);
  assert.equal(module.decls.get("one").doc, false);
  assert.equal(module.decls.get("Shape").kind, "interface");
});

test("words in a comment or a string are not imports", () => {
  const module = parseModule(`// import { a } from "x";\nconst text = 'import { b } from "y"';`);
  assert.deepEqual(module.imports, []);
});

// A small repository: a package with an index that passes names on, a second package, an app and a guide.
function repository() {
  const sources = {
    "packages/one/src/index.ts": `export * from "./a.js";\nexport { deep as shallow } from "./b.js";\nexport { passed } from "./passing.js";`,
    "packages/one/src/a.ts": `export function used() {}\nexport function inside() {}\nexport function alone() {}\nexport function tested() {}\nexport function guided() {}\nconst here = alone;`,
    "packages/one/src/b.ts": `import { inside } from "./a.js";\nexport const deep = inside();`,
    "packages/one/src/passing.ts": `import { passed } from "./c.js";\nexport { passed };`,
    "packages/one/src/c.ts": `export const passed = 1;`,
    "packages/two/src/index.ts": `import { used, shallow } from "@x/one";\nexport { passed } from "@x/one";\nused(shallow);`,
    "packages/two/src/two.test.ts": `import { tested } from "@x/one";\ntested();`,
    "apps/site/main.ts": `import * as one from "@x/one";\none.tested();`,
    "docs/guide.md#1": `import { guided } from "@x/one";\nguided();`,
  };
  const files = new Map(Object.entries(sources).map(([file, text]) => [file, parseModule(text, file.replace(/#\d+$/, ".ts"))]));
  const resolveSpec = (from, spec) => {
    if (spec === "@x/one") return "packages/one/src/index.ts";
    if (!spec.startsWith(".") || from.includes("#")) return undefined;
    return `${from.slice(0, from.lastIndexOf("/"))}/${spec.slice(2).replace(/\.js$/, ".ts")}`;
  };
  const graph = moduleGraph(files, resolveSpec);
  return { files, resolveSpec, graph, ...collectUses(files, resolveSpec, graph) };
}

test("a name is followed through the files that pass it on to the one that declares it", () => {
  const { graph } = repository();
  assert.deepEqual(graph.declaredAt("packages/one/src/index.ts", "used"), { file: "packages/one/src/a.ts", name: "used" });
  assert.deepEqual(graph.declaredAt("packages/one/src/index.ts", "shallow"), { file: "packages/one/src/b.ts", name: "deep" });
  assert.deepEqual(graph.declaredAt("packages/one/src/index.ts", "passed"), { file: "packages/one/src/c.ts", name: "passed" });
  assert.deepEqual(graph.declaredAt("packages/two/src/index.ts", "passed"), { file: "packages/one/src/c.ts", name: "passed" });
  assert.equal(graph.declaredAt("packages/one/src/index.ts", "missing"), undefined);
});

test("each use is recorded against the declaration, and passing a name on is not a use", () => {
  const { uses } = repository();
  const users = (key) => (uses.get(key) ?? []).map((use) => use.file);
  assert.deepEqual(users("packages/one/src/a.ts#used"), ["packages/two/src/index.ts"]);
  assert.deepEqual(users("packages/one/src/b.ts#deep"), ["packages/two/src/index.ts"]);
  assert.deepEqual(users("packages/one/src/a.ts#inside"), ["packages/one/src/b.ts"]);
  assert.deepEqual(users("packages/one/src/a.ts#tested"), ["apps/site/main.ts", "packages/two/src/two.test.ts"]);
  assert.deepEqual(users("packages/one/src/a.ts#guided"), ["docs/guide.md#1"]);
  // Used by its own file only, and passed on twice without being read.
  assert.deepEqual(users("packages/one/src/a.ts#alone"), []);
  assert.deepEqual(users("packages/one/src/c.ts#passed"), []);
});

test("a package that passes a name on by name uses it, where that is asked for", () => {
  const { files, resolveSpec, graph } = repository();
  const { uses } = collectUses(files, resolveSpec, graph, (file, target) => file.startsWith("packages/two/") && target.startsWith("packages/one/"));
  assert.deepEqual(uses.get("packages/one/src/c.ts#passed").map((use) => use.file), ["packages/two/src/index.ts"]);
});

test("who is asking decides the class", () => {
  assert.equal(classOfUse("one", "docs/guide.md"), "A");
  assert.equal(classOfUse("one", "docs/recipes/own-datasource.md"), "A");
  assert.equal(classOfUse("one", "llms.txt"), "A");
  assert.equal(classOfUse("one", "packages/create-surfaces/template/src/main.tsx"), "A");
  assert.equal(classOfUse("one", "plugins/surfaces-analytics/skills/chart-standards/SKILL.md"), "A");
  assert.equal(classOfUse("one", "packages/two/README.md"), "A");
  assert.equal(classOfUse("one", "packages/two/src/index.ts"), "B");
  assert.equal(classOfUse("one", "packages/two/src/two.test.ts"), "C");
  assert.equal(classOfUse("one", "apps/playground/src/App.tsx"), "C");
  assert.equal(classOfUse("one", "scripts/generate-docs.mjs"), "C");
  assert.equal(classOfUse("one", "packages/one/src/b.ts"), "D");
  assert.equal(classOfUse("one", "packages/one/src/a.test.ts"), "D");
  assert.equal(classOfUse("one", "docs/components/Button.md"), "A");
  // Proposals and notes are not counted.
  for (const file of ["docs/plans/sites.md", "docs/plans/evidence/S1/page/main.ts", "packages/two/AGENTS.md", "packages/two/CHANGELOG.md"]) assert.equal(classOfUse("one", file), undefined);
  assert.deepEqual(areaOf("packages/data/src/conformance/index.ts"), { area: "package", pkg: "data", test: false });
});

test("only the TypeScript and JavaScript blocks of a page are code, and words are read from code alone", () => {
  const page = ["Read `filtersToSpec` first, not this prose import.", "", "```tsx", 'import { Chart } from "@x/one";', "```", "", "```json", '{ "component": "Card" }', "```", "", "~~~ts", "const a = 1;", "~~~"].join("\n");
  assert.deepEqual(codeBlocks(page).map((block) => block.lang), ["tsx", "json", "ts"]);
  const words = codeWords(page);
  assert.ok(words.has("filtersToSpec") && words.has("Chart") && words.has("Card"));
  assert.ok(!words.has("prose"));
});

test("an import written in a sentence is read, and a generated page's fixed wording where asked", () => {
  const page = ['`import { Button } from "@x/one";`', "", "As JSX, with `siteMarkup` from `@x/one/react`:", "", "```tsx", '`import { Skipped } from "@x/one";`', "```"].join("\n");
  assert.deepEqual(inlineImports(page), ['import { Button } from "@x/one";']);
  assert.deepEqual(inlineImports(page, true), ['import { Button } from "@x/one";', 'import { siteMarkup } from "@x/one/react";']);
});

test("a signature names the types it uses", () => {
  const refs = signatureRefs(`export interface ChartProps extends BaseProps {\n    tone?: Tone;\n    sizes: Array<Size>;\n    label: string;\n    names: (typeof NAMES)[number];\n    onPick(point: ns.Point): void;\n}`);
  assert.deepEqual(refs.types, ["Array", "BaseProps", "Size", "Tone", "ns"]);
  assert.deepEqual(refs.values, ["NAMES"]);
});

test("a type takes the class of the highest name whose signature needs it", () => {
  const records = new Map(
    Object.entries({
      Chart: { class: "A", kind: "component" },
      ChartProps: { class: "E", kind: "interface" },
      Tone: { class: "D", kind: "type" },
      TONES: { class: "E", kind: "const" },
      helper: { class: "E", kind: "function" },
      inner: { class: "D", kind: "function" },
      InnerOptions: { class: "E", kind: "interface" },
      Lone: { class: "E", kind: "interface" },
    }),
  );
  const edges = new Map(
    Object.entries({
      Chart: [{ to: "ChartProps" }, { to: "helper" }],
      ChartProps: [{ to: "~Hidden" }],
      "~Hidden": [{ to: "Tone" }],
      Tone: [{ to: "TONES", value: true }],
      inner: [{ to: "InnerOptions" }],
    }),
  );
  liftBySignature(records, edges);
  assert.deepEqual([...records].map(([name, record]) => `${name}:${record.class}${record.bySignature ? "*" : ""}`), ["Chart:A", "ChartProps:A*", "Tone:A*", "TONES:A*", "helper:E", "inner:D", "InnerOptions:D*", "Lone:E"]);
  assert.equal(records.get("Tone").neededBy, "ChartProps");
});

test("a kind is what the export is to the person who imports it", () => {
  const kind = (name, text) => exportKind(name, { kind: /^export (?:declare )?(\w+)/.exec(text)[1], text });
  assert.equal(kind("Chart", "export function Chart(input: ChartProps): JSX.Element;"), "component");
  assert.equal(kind("Field", "export function Field(input: FieldProps): JSX.Element | null;"), "component");
  assert.equal(kind("Button", "export const Button: ForwardRefExoticComponent<ButtonProps>;"), "component");
  assert.equal(kind("useChat", "export function useChat(options: ChatOptions): ChatState;"), "hook");
  assert.equal(kind("barShare", "export function barShare(value: number): number;"), "function");
  assert.equal(kind("formatJson", "export const formatJson: (text: string) => string;"), "function");
  assert.equal(kind("ZOOM_MAX", "export const ZOOM_MAX = 2.5;"), "const");
  assert.equal(kind("QueryError", "export class QueryError extends Error {\n}"), "class");
  assert.ok(looksLikeHelper("barShare", "function") && !looksLikeHelper("useChat", "hook") && !looksLikeHelper("Chart", "component"));
});

test("a constant's value is in its type when the type is written out of literals", () => {
  assert.equal(constantType("export const ZOOM_MAX = 2.5;").literal, true);
  assert.equal(constantType('export const SIZES: readonly ["sm", "md"];').literal, true);
  assert.equal(constantType('export const LIMITS: {\n    readonly rows: 500;\n    readonly name: "x";\n};').literal, true);
  assert.equal(constantType("export const LABELS: Record<string, string>;").literal, false);
  assert.equal(constantType("export const buttonDoc: AppComponentDoc;").literal, false);
});

test("the three rules count what they would remove", () => {
  assert.deepEqual(ruleCounts(["A", "A", "B", "C", "D", "D", "E"]), { total: 7, strict: { removed: 4, kept: 3 }, middle: { removed: 3, kept: 4 }, lenient: { removed: 1, kept: 6 } });
});

test("a name with no use says what suggests it is public", () => {
  const reasons = reasonsToKeep({ kind: "hook", entry: "@surfaces-ui/data/conformance", doc: true, mentioned: ["docs/adapters.md"], beside: { A: 2, B: 1 }, whole: [] });
  assert.deepEqual(reasons, ["a hook: what it is for is the people who install the package", "written in docs/adapters.md", "has a doc comment", "its file also exports 3 names of class A or B", "`@surfaces-ui/data/conformance` is its only home"]);
  assert.deepEqual(reasonsToKeep({ kind: "function", entry: "@surfaces-ui/data", doc: false, mentioned: [], whole: [] }), []);
});

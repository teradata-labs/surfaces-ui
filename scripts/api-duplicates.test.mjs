// node --test scripts/api-duplicates.test.mjs (run by `pnpm check:api`), from the root of the repository.
import assert from "node:assert/strict";
import { test } from "node:test";
import { duplicateNames, duplicatesFile, formatDuplicates, formatNewDuplicates, kindOf, recordedNames, shapeOf, withContract } from "./api-duplicates.mjs";
import { parseReport } from "./api-report.mjs";

const report = (body) => `## API Report File for "@surfaces-ui/x"\n\n\`\`\`ts\n\n${body}\n\n\`\`\`\n`;
const read = (dir, label, body) => ({ dir, label, names: parseReport(report(body)) });

const COMPONENTS = read(
  "components",
  "@surfaces-ui/components",
  `import { Notice as Notice_2 } from '@surfaces-ui/proto';
import { sinceLabel } from '@surfaces-ui/data';

// @public
export function MenuButton(input: MenuButtonProps): JSX.Element;

// @public
export interface MenuButtonProps {
    label: string;
    quiet?: boolean;
}

// @public
export interface MenuItem {
    id: string;
}

// @public
export function Notice(input: { notices: Notice_2[] }): JSX.Element;

// @public
export type ImageResolver = (src: string) => string | undefined;

// @public
export function onlyHere(): void;

export { sinceLabel }`,
);

const CHAT = read(
  "chat",
  "@surfaces-ui/chat",
  `// @public
export function MenuButton(input: MenuButtonProps): JSX.Element;

// @public
export interface MenuButtonProps {
    label: string;
    text?: string;
}

// @public
export function MenuItem(input: { onSelect(): void }): JSX.Element;`,
);

const DATA = read(
  "data",
  "@surfaces-ui/data",
  `// @public
export function sinceLabel(at: Date): string;`,
);

const PROTO = read(
  "proto",
  "@surfaces-ui/proto",
  `// @public
export type Notice = Message<"surfaces.v1.Notice"> & {
    code: string;
};`,
);

const RUNTIME = read(
  "runtime",
  "@surfaces-ui/runtime",
  `// @public
export type ImageResolver = (src: string) => string | undefined;

// @public
export function SurfaceView(input: SurfaceViewProps): JSX.Element;`,
);

const SPEC_REACT = read(
  "spec",
  "@surfaces-ui/spec/react",
  `// @public
export function SurfaceView(input: SurfaceViewProps_2): JSX.Element;

export * from "@surfaces-ui/runtime";`,
);

const ALL = [COMPONENTS, CHAT, DATA, PROTO, RUNTIME, SPEC_REACT];
const byName = (name) => duplicateNames(ALL).find((item) => item.name === name);

test("a name is listed when two packages declare it, with what it is in each", () => {
  assert.deepEqual(
    duplicateNames(ALL).map((item) => item.name),
    ["ImageResolver", "MenuButton", "MenuButtonProps", "MenuItem", "Notice", "SurfaceView"],
  );
  assert.deepEqual(byName("MenuItem").places, [
    { dir: "components", labels: ["@surfaces-ui/components"], kind: "interface" },
    { dir: "chat", labels: ["@surfaces-ui/chat"], kind: "component" },
  ]);
});

test("a name one package passes on from another is not a duplicate", () => {
  assert.equal(byName("sinceLabel"), undefined);
  assert.equal(byName("onlyHere"), undefined);
});

test("shapes are compared without API Extractor's _2 and without spacing", () => {
  assert.equal(byName("ImageResolver").sameShape, true);
  assert.equal(byName("MenuButton").sameShape, true);
  assert.equal(byName("MenuButtonProps").sameShape, false);
  assert.equal(byName("MenuItem").sameShape, false);
  assert.equal(shapeOf("export declare function a(x: Notice_2):  void;"), "function a(x: Notice): void;");
});

test("a name of the generated contracts is marked", () => {
  assert.equal(withContract(byName("Notice")), true);
  assert.equal(withContract(byName("MenuItem")), false);
  assert.deepEqual(
    byName("Notice").places.map((place) => place.kind),
    ["component", "type"],
  );
});

test("an entry point that passes on everything from another is named beside a duplicate it passes on", () => {
  assert.deepEqual(byName("ImageResolver").passedOn, ["@surfaces-ui/spec/react"]);
  // It declares SurfaceView itself, so it does not pass that one on.
  assert.deepEqual(byName("SurfaceView").passedOn, []);
  assert.equal(byName("SurfaceView").sameShape, true);
});

test("two entry points of one package are one place", () => {
  const server = read("data", "@surfaces-ui/data/server", "// @public\nexport function sinceLabel(at: Date): string;");
  assert.equal(duplicateNames([DATA, server]).length, 0);
  const other = read("sql", "@surfaces-ui/sql", "// @public\nexport function sinceLabel(at: Date): string;");
  assert.deepEqual(duplicateNames([DATA, server, other])[0].places[0], { dir: "data", labels: ["@surfaces-ui/data", "@surfaces-ui/data/server"], kind: "function" });
});

test("a pattern report's names are read by the name a person imports", () => {
  const each = { dir: "icons", label: "@surfaces-ui/icons/icons/*", names: parseReport(report("// entry: @surfaces-ui/icons/icons/add\nexport const Add: IconDrawing;")) };
  const other = read("components", "@surfaces-ui/components", "// @public\nexport const Add: string;");
  const [found] = duplicateNames([each, other]);
  assert.equal(found.name, "Add");
  assert.deepEqual(found.places[0], { dir: "icons", labels: ["@surfaces-ui/icons/icons/add"], kind: "const" });
});

test("a component is a function or constant that draws", () => {
  assert.equal(kindOf("Chart", { kind: "function", text: "export function Chart(input: ChartProps): JSX.Element;" }), "component");
  assert.equal(kindOf("Maybe", { kind: "function", text: "export function Maybe(input: P): JSX.Element | null;" }), "component");
  assert.equal(kindOf("Field", { kind: "const", text: "export const Field: ForwardRefExoticComponent<P>;" }), "component");
  assert.equal(kindOf("chartOption", { kind: "function", text: "export function chartOption(input: P): JSX.Element;" }), "function");
  assert.equal(kindOf("Engine", { kind: "interface", text: "export interface Engine {\n}" }), "interface");
});

test("the list is written as text and as the kept file, and read back", () => {
  const found = duplicateNames(ALL);
  const text = formatDuplicates(found);
  assert.match(text, /^Same name in two packages: 6 \(1 with a contract of @surfaces-ui\/proto, 3 with the same shape\)\./);
  assert.match(text, /MenuItem: interface in @surfaces-ui\/components; component in @surfaces-ui\/chat; different shapes/);
  assert.match(text, /ImageResolver: .*same shape; passed on by @surfaces-ui\/spec\/react/);
  assert.equal(formatDuplicates([]), "Same name in two packages: none.");
  const file = duplicatesFile(found);
  assert.deepEqual([...recordedNames(file)], found.map((item) => item.name));
});

test("the check says which names are new and which are gone", () => {
  const found = duplicateNames(ALL);
  const kept = recordedNames(duplicatesFile(found));
  assert.equal(formatNewDuplicates(found, kept), "Same name in two packages: 6, 0 new (the list is api/duplicate-names.md).");
  kept.delete("MenuItem");
  kept.add("Older");
  const text = formatNewDuplicates(found, kept);
  assert.match(text, /^Same name in two packages: 6, 1 new, 1 no longer/);
  assert.match(text, /NEW {8}MenuItem: interface in @surfaces-ui\/components; component in @surfaces-ui\/chat; different shapes/);
  assert.match(text, /GONE {7}Older/);
});

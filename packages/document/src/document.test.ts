import { describe, expect, it } from "vitest";
import { z } from "zod";
import { type AppDocument, appAgentPrompt, mergeAppState, parseApp, validateApp } from "./index.js";
import { catalogJson, catalogPrompt, defineCatalog, extendCatalog } from "./index.js";
import { A2UI_VERSION, action, childList, dataBinding, dynamicString } from "./index.js";
import { type PageDocument, editPage, pageMessages, pageSurface, validatePage } from "./index.js";
import { applyMessage, isThemeIssue } from "./index.js";

// A catalog with nothing of Surfaces UI's own in it: what a team with its own component library defines.
const catalog = defineCatalog({
  id: "urn:test:own:v1",
  title: "Own",
  description: "A made-up catalog.",
  components: {
    Stack: { description: "A column.", props: { children: childList }, example: { id: "root", component: "Stack", children: ["a"] } },
    Words: { description: "Text.", props: { text: dynamicString }, example: { id: "a", component: "Words", text: "Hello" } },
    Entry: { description: "A text box.", props: { label: z.string(), value: dataBinding }, example: { id: "e", component: "Entry", label: "Name", value: { "@path": "/name" } } },
    Press: { description: "A button.", props: { label: z.string(), action }, events: { press: { description: "When pressed." } }, example: { id: "p", component: "Press", label: "Go", action: { event: { name: "go" } } } },
  },
});

const page: PageDocument = {
  id: "home",
  title: "Home",
  catalogId: catalog.id,
  a2ui: A2UI_VERSION,
  components: [
    { id: "root", component: "Stack", children: ["hello", "name"] },
    { id: "hello", component: "Words", text: { "@path": "/app/greeting" } },
    { id: "name", component: "Entry", label: "Name", value: { "@path": "/name" } },
  ],
};

describe("a catalog of a team's own", () => {
  it("checks messages against its components and says what is wrong", () => {
    const good = { version: A2UI_VERSION, createSurface: { surfaceId: "s", catalogId: catalog.id, components: page.components } };
    expect(catalog.validateMessage(good)).toEqual([]);
    const bad = { version: A2UI_VERSION, createSurface: { surfaceId: "s", catalogId: catalog.id, components: [{ id: "root", component: "Chart", sql: "SELECT 1" }] } };
    expect(catalog.validateMessage(bad).map((issue) => issue.message).join(" ")).toMatch(/Chart/);
    const surfaces = applyMessage({}, good);
    expect(Object.keys(surfaces.s!.components)).toEqual(["root", "hello", "name"]);
  });

  it("is extended with more components under a new id", () => {
    const more = extendCatalog(catalog, { id: "urn:test:more:v1", title: "More", description: "More.", components: { Rule: { description: "A line.", props: {}, example: { id: "r", component: "Rule" } } } });
    expect(Object.keys(more.components)).toEqual(["Stack", "Words", "Entry", "Press", "Rule"]);
  });

  it("writes its JSON Schema and a prompt that names only what it has", () => {
    expect(Object.keys(catalogJson(catalog).components as object)).toEqual(["Stack", "Words", "Entry", "Press"]);
    const prompt = catalogPrompt(catalog);
    expect(prompt).toContain("# Building UI with the Own catalog");
    expect(prompt).toContain("### Entry");
    // Rules about a Form, a Button, charts and SQL are for catalogs that have them.
    expect(prompt).not.toMatch(/`Form`|Buttons send|charts|SQL/);
    // The closing example is drawn from this catalog, and is valid against it.
    const lines = /## A complete example\n\n```json\n([\s\S]+?)\n```/.exec(prompt)![1]!.split("\n").map((line) => JSON.parse(line));
    expect(lines[0].createSurface.components[0].component).toBe("Stack");
    expect(catalog.validateMessage(lines[0])).toEqual([]);
  });
});

describe("page documents", () => {
  it("validate, draw and go out as one createSurface", () => {
    expect(validatePage(page, catalog)).toEqual([]);
    expect(pageSurface(page).components.root).toMatchObject({ component: "Stack" });
    const messages = pageMessages(page);
    expect(messages).toHaveLength(1);
    expect(catalog.validateMessage(messages[0])).toEqual([]);
  });

  it("take edits the catalog allows, and leave out the parts of a theme that cannot be drawn (the check is @surfaces-ui/tokens')", () => {
    const edited = editPage(page, [{ op: "update", id: "name", props: { label: "Your name" } }], catalog);
    expect(edited.rejected).toEqual([]);
    expect(edited.page.components.find((c) => c.id === "name")).toMatchObject({ label: "Your name" });
    const faint = editPage(page, [{ op: "theme", theme: { accent: "not a colour" } }], catalog);
    expect(faint.leftOut.map((r) => r.reason).join(" ")).toMatch(/hex colour/);
    expect(faint.page.theme).toBeUndefined();
    expect(editPage(page, [{ op: "set", component: { id: "x", component: "Chart" } }], catalog).rejected).toHaveLength(1);
  });
});

describe("app state written by a text box", () => {
  const app = { state: { orderId: { type: "number" as const, keep: "url" as const }, name: { type: "string" as const } } };
  it("reads a number from text into a number, clears it when the box is emptied, and still refuses what is not a number", () => {
    expect(mergeAppState(app, {}, { orderId: "1042" })).toEqual({ orderId: 1042 });
    expect(mergeAppState(app, {}, { orderId: " 12.5 " })).toEqual({ orderId: 12.5 });
    expect(mergeAppState(app, { orderId: 1042 }, { orderId: "" })).toEqual({});
    expect(mergeAppState(app, { orderId: 1042 }, { orderId: "12ab" })).toEqual({ orderId: 1042 });
    // A string state keeps text as it is, digits and all.
    expect(mergeAppState(app, {}, { name: "007" })).toEqual({ name: "007" });
  });
});

describe("app documents", () => {
  const app: AppDocument = {
    id: "app",
    title: "App",
    catalogId: catalog.id,
    a2ui: A2UI_VERSION,
    state: { greeting: { type: "string", default: "Hello" } },
    nav: [{ label: "Home", to: "/" }],
    pages: [
      { route: "/", page },
      {
        route: "/items/[id]",
        page: { id: "item", title: "Item", catalogId: catalog.id, a2ui: A2UI_VERSION, components: [{ id: "root", component: "Press", label: "Home", action: { functionCall: { "@call": "navigate", args: { to: "/" } } } }] },
      },
    ],
  };

  it("validate routes, navigation, state and every page against the team's catalog", () => {
    expect(validateApp(app, catalog)).toEqual([]);
    const parsed = parseApp(JSON.parse(JSON.stringify(app)));
    expect("app" in parsed).toBe(true);
    const broken = structuredClone(app);
    (broken.pages[1] as { page: PageDocument }).page.components[0] = { id: "root", component: "Press", label: "Away", action: { functionCall: { "@call": "navigate", args: { to: "/nowhere" } } } };
    (broken.pages[0] as { page: PageDocument }).page.components[1] = { id: "hello", component: "Words", text: { "@path": "/app/undeclared" } };
    const problems = validateApp(broken, catalog).map((issue) => issue.message).join("\n");
    expect(problems).toMatch(/\/nowhere/);
    expect(problems).toMatch(/undeclared/);
  });

  it("have an agent prompt with the team's own example and none of the rules for components it lacks", () => {
    const prompt = appAgentPrompt(catalog, { example: app });
    expect(prompt).toContain("`write_app`");
    expect(prompt).toContain('"route":"/items/[id]"');
    expect(prompt).not.toMatch(/DataGrid|FilterBar|## Data on a page/);
    // With no example given, the built-in one is left out: it uses components this catalog does not have.
    expect(appAgentPrompt(catalog)).not.toContain("## Example");
  });
});

describe("a theme request", () => {
  it("is applied field by field on a page, and what cannot be applied is reported with the rest drawn", () => {
    const result = editPage(page, [{ op: "theme", theme: { preset: "Berry", typeface: "Papyrus", scale: "bold", layout: "editorial" } as never }], catalog);
    expect(result.rejected).toEqual([]);
    expect(result.page.theme).toEqual({ preset: "Berry", scale: "bold", layout: "editorial" });
    expect(result.leftOut).toHaveLength(1);
    expect(result.leftOut[0]!.reason).toMatch(/typeface/);
  });

  it("is told to the agent, as a problem that leaves the surface drawn, when a createSurface carries a wrong value", () => {
    const create = (theme: unknown) => ({ version: A2UI_VERSION, createSurface: { surfaceId: "s", components: [{ id: "root", component: "Words", text: "Hi" }], metadata: { extensions: { surfaces_theme: theme } } } });
    expect(catalog.validateMessage(create({ preset: "Ink", scale: "bold" }))).toEqual([]);
    const issues = catalog.validateMessage(create({ preset: "Ink", layout: "wide", scale: "bold" }));
    expect(issues).toHaveLength(1);
    expect(issues[0]).toMatchObject({ path: "/createSurface/metadata/extensions/surfaces_theme", dropped: true, instead: { preset: "Ink", scale: "bold" } });
    expect(isThemeIssue(issues[0]!)).toBe(true);
    expect(isThemeIssue({ path: "/createSurface/components/0/text" })).toBe(false);
    expect(catalog.validateMessage(create("dark"))[0]).toMatchObject({ dropped: true, instead: {} });
  });
});

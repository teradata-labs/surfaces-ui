import { jsonSchemaProblems } from "@surfaces-ui/components";
import { catalogEditorSchema } from "@surfaces-ui/document";
import { describe, expect, it, vi } from "vitest";
import { analyticsCatalog } from "./analytics.js";
import { patterns } from "./patterns.js";

// A JSON editor that marks what the renderer would draw is worse than none: every surface the library ships must
// come through its checks clean, and a slip must be named.
// These tests draw a whole editor, or check every catalog example; on a busy runner (the release run, which builds and
// tests every package at once) they have gone past the default 5 seconds.
vi.setConfig({ testTimeout: 30_000 });

describe("the catalog's schema in a JSON editor", () => {
  const components = catalogEditorSchema(analyticsCatalog, "components");
  const page = catalogEditorSchema(analyticsCatalog, "page");
  const marked = (schema: Record<string, unknown>, value: unknown) => jsonSchemaProblems(schema, JSON.stringify(value, null, 2)).map((p) => p.message);

  it("marks nothing in a pattern, nor in a page made of one", () => {
    for (const pattern of patterns) {
      expect(marked(components, pattern.components), pattern.id).toEqual([]);
      expect(marked(page, { id: pattern.id, title: pattern.title, catalogId: analyticsCatalog.id, a2ui: "1.0", components: pattern.components }), pattern.id).toEqual([]);
    }
  });

  it("marks nothing in any component's own example", () => {
    const one = catalogEditorSchema(analyticsCatalog, "component");
    for (const [name, definition] of Object.entries(analyticsCatalog.components)) {
      const example = (definition as { example?: Record<string, unknown> }).example;
      if (example) expect(marked(one, { id: "x", component: name, ...example }), name).toEqual([]);
    }
  });

  it("names a slip in a component's name, a prop's name and a page's catalog", () => {
    expect(marked(components, [{ id: "root", component: "Metrc", sql: "select 1" }])[0]).toMatch(/Did you mean "Metric"\?/);
    expect(marked(components, [{ id: "root", component: "Text", txt: "Hi" }])).toContain('"txt" is not a property here. Did you mean "text"?');
    expect(marked(page, { id: "p", title: "P", catalogId: "other", components: [] })).toEqual([`Expected ${JSON.stringify(analyticsCatalog.id)}.`]);
  });
});

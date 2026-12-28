import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { CATALOG_MODULES, withoutDescriptions } from "./no-descriptions.js";

describe("withoutDescriptions", () => {
  it("drops a schema's description and keeps everything else about it", () => {
    const out = withoutDescriptions('const a = z.number().int().min(1, "At least 1.").optional().describe("How many." + ` Up to ${MOST}.`);');
    expect(out).toBe('const a = z.number().int().min(1, "At least 1.").optional();');
  });

  it("drops a description inside a described schema", () => {
    const out = withoutDescriptions('z.strictObject({ id: z.string().describe("Its id.") }).describe("One row.")');
    expect(out).toBe("z.strictObject({ id: z.string() })");
  });

  it("empties the description of a component, an event, a function and a catalog", () => {
    const out = withoutDescriptions(
      'const c = { id: "x", title: "X", description: "A catalog.", components: { Text: { description: "Words." + " More.", props: {}, example: {}, events: { press: { description: `Pressed.` }, pick: { description: "Picked.", context: {} } } } } };' +
        'const f = { description: "Adds.", args: {}, returnType: "number", implementation() {} };',
    );
    expect(out).not.toMatch(/A catalog|Words|More|Pressed|Picked|Adds/);
    expect(out.match(/description: ""/g)).toHaveLength(5);
  });

  it("keeps a description that is content: one in an example, a prop called description, and one that is not written out", () => {
    const code =
      'const d = { description: "Pick one.", props: { description: z.string().optional() }, example: { id: "pick", component: "Decision", options: [{ id: "a", label: "A", description: "The first." }], note: { description: "Kept." } } };' +
      'const o = { id: "a", label: "A", description: "An option." }; const e = { description: input.description, components: {}, id: "x", title: "X" };';
    const out = withoutDescriptions(code);
    expect(out).toBe(code.replace('"Pick one."', '""'));
  });

  it("leaves the catalog modules with no description, and their examples as they were", () => {
    const dist = (name: string) => path.resolve(import.meta.dirname, "../..", name);
    const modules = ["spec/dist/analytics.js", "spec/dist/basics.js", "spec/dist/records.js", "document/dist/functions.js", "document/dist/dynamic.js", "document/dist/catalog.js"].map(dist);
    let dropped = 0;
    for (const file of modules) {
      expect(CATALOG_MODULES.test(file)).toBe(true);
      const code = fs.readFileSync(file, "utf8");
      const out = withoutDescriptions(code);
      expect(out).not.toContain(".describe(");
      // What a refusal says is a schema's message, never its description, and stays.
      for (const message of code.match(/A height is in pixels, from 160 to 1200[^"]*/g) ?? []) expect(out).toContain(message);
      dropped += code.length - out.length;
    }
    // About 75 KB of prose when written; a catalog that lost most of it would mean the modules moved.
    expect(dropped).toBeGreaterThan(50_000);
    const analytics = withoutDescriptions(fs.readFileSync(dist("spec/dist/analytics.js"), "utf8"));
    expect(analytics).toMatch(/example: \{/);
    expect(analytics).not.toMatch(/description: "[^"]+",\s*props:/);
  });
});

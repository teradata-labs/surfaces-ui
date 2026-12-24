import { describe, expect, it } from "vitest";
import { analyticsCatalog, appCatalog, catalogDocs, catalogPrompt, commonAnalyticsComponents, componentDocs, pageAnalyticsComponents, siteCatalog } from "./index.js";
import type { Catalog } from "./index.js";

const shapes: [string, Catalog][] = [["analytics", analyticsCatalog], ["site", siteCatalog], ["app", appCatalog]];
const pagePrompt = catalogPrompt(analyticsCatalog, { components: pageAnalyticsComponents });

/** What a component section of the prompt holds, by name. */
const sectionOf = (prompt: string, name: string) => {
  const start = prompt.indexOf(`\n### ${name}\n`);
  const end = prompt.indexOf("\n### ", start + 1);
  const stop = prompt.indexOf("\n## ", start + 1);
  return prompt.slice(start, [end, stop].filter((n) => n > -1).sort((a, b) => a - b)[0] ?? undefined);
};
const propNames = (catalog: Catalog, name: string) => Object.keys(catalog.components[name]!.props).filter((p) => p !== "visibleWhen");

describe("the shared props of a prompt", () => {
  for (const [label, catalog] of shapes) {
    it(`leaves no prop of any ${label} component unwritten`, () => {
      const prompt = catalogPrompt(catalog);
      const shared = prompt.includes("## Shared props") ? prompt.slice(prompt.indexOf("## Shared props"), prompt.indexOf("\n## Components")) : "";
      for (const name of Object.keys(catalog.components)) {
        const text = sectionOf(prompt, name);
        const also = [...text.matchAll(/^(?:Needs|Also takes): (.*) \(shared props\)\.$/gm)].flatMap((m) => m[1]!.split(", ").map((n) => n.replaceAll("`", "")));
        for (const prop of propNames(catalog, name)) {
          if (prop === "id") continue;
          const inline = text.includes(`\n- \`${prop}\`${""}`);
          const said = also.includes(prop) && shared.includes(`\n- \`${prop}\``);
          expect(inline || said, `${name}.${prop}`).toBe(true);
        }
      }
    });

    it(`is written the same every time, and writes every prop in full for one ${label} component`, () => {
      expect(catalogPrompt(catalog)).toBe(catalogPrompt(catalog));
      const [name] = Object.keys(catalog.components);
      expect(componentDocs(catalog, [name!])).not.toContain("Also takes");
      expect(catalogDocs(catalog)[name!]).not.toContain("Also takes");
    });
  }

  it("names a required shared prop on a Needs line and an optional one on Also takes, and hoists only long lines", () => {
    const text = catalogPrompt(analyticsCatalog);
    const shared = text.slice(text.indexOf("## Shared props"), text.indexOf("\n## Components"));
    const lines = shared.split("\n").filter((line) => line.startsWith("- `"));
    expect(lines.length).toBeGreaterThan(3);
    for (const line of lines) expect(line.length, line).toBeGreaterThanOrEqual(60);
    for (const line of lines) {
      const prop = /^- `(\w+)`/.exec(line)![1]!;
      const optional = line.startsWith(`- \`${prop}\` (optional)`);
      // Every component's Needs line names only required shared props, and its Also takes line only optional ones.
      for (const [, kind, names] of [...text.matchAll(/^(Needs|Also takes): (.*) \(shared props\)\.$/gm)].map((m) => [m[0], m[1]!, m[2]!] as const)) {
        if (names.split(", ").includes(`\`${prop}\``)) expect(kind, prop).toBe(optional ? "Also takes" : "Needs");
      }
    }
    expect(text).toMatch(/^Needs: .*\(shared props\)\.$/m);
    expect(text).toMatch(/^Also takes: .*\(shared props\)\.$/m);
  });

  it("writes the analytics catalog's repeated lines once", () => {
    const text = catalogPrompt(analyticsCatalog);
    expect(text).toContain("## Shared props");
    expect(text.split("- `minHeight` (optional)").length - 1).toBeLessThanOrEqual(1);
    expect(text).toContain("(shared props).");
  });
});

describe("the page prompt", () => {
  const names = Object.keys(analyticsCatalog.components);

  it("names only components of the catalog, and every common one", () => {
    expect(pageAnalyticsComponents.every((name) => names.includes(name))).toBe(true);
    expect(new Set(pageAnalyticsComponents).size).toBe(pageAnalyticsComponents.length);
    for (const name of commonAnalyticsComponents) expect(pageAnalyticsComponents).toContain(name);
  });

  it("writes each component in full or lists it, and loses none", () => {
    const more = pagePrompt.slice(pagePrompt.indexOf("## More components"), pagePrompt.indexOf("## A complete example"));
    for (const name of names) {
      const written = pagePrompt.includes(`\n### ${name}\n`);
      const listed = more.includes(`\n- \`${name}\`: `);
      expect(written !== listed, name).toBe(true);
      expect(written, name).toBe((pageAnalyticsComponents as readonly string[]).includes(name));
    }
  });

  it("has no rule about a component it does not write out", () => {
    const rules = pagePrompt.slice(pagePrompt.indexOf("## Rules"), pagePrompt.indexOf("## Getting the reply you need"));
    const named = [...rules.matchAll(/`([A-Z][A-Za-z]+)`|\b(?:a|an|the|or|and|with) ([A-Z][A-Za-z]+)\b|\b([A-Z][a-z]+(?:[A-Z][a-z]+)+)\b/g)]
      .flatMap((m) => [m[1], m[2], m[3]])
      .filter((n): n is string => !!n && names.includes(n));
    expect(named.length).toBeGreaterThan(5);
    for (const name of new Set(named)) expect(pagePrompt.includes(`\n### ${name}\n`), name).toBe(true);
  });

  it("stays under its size, and the whole catalog is smaller than it was", () => {
    // 78,052 characters when written; the budget leaves room for a little and no more.
    expect(pagePrompt.length).toBeLessThan(86_000);
    // The full prompt was 162,208 characters before a repeated line was said once.
    expect(catalogPrompt(analyticsCatalog).length).toBeLessThan(144_000);
    expect(pagePrompt.length).toBeLessThan(catalogPrompt(analyticsCatalog).length * 0.65);
  });

  it("has nothing in it that changes from one call to the next", () => {
    expect(catalogPrompt(analyticsCatalog, { components: pageAnalyticsComponents })).toBe(pagePrompt);
    expect(pagePrompt).not.toMatch(/\b20\d\d-\d\d-\d\d\b|[0-9a-f]{8}-[0-9a-f]{4}-/);
  });
});

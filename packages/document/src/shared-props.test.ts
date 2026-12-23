import { describe, expect, it } from "vitest";
import { z } from "zod";
import { action, childList, componentDocs, defineCatalog, dynamicString } from "./index.js";
import { catalogPrompt } from "./index.js";

const note = z.string().describe("A note.");
const own = (props: Record<string, z.ZodType>, name: string) => ({ description: `The ${name}.`, props, example: { id: "x", component: name } });

// Four components share `note` and `action`; `size` is the same on two and different on a third, so is not said once for all.
const catalog = defineCatalog({
  id: "urn:test:shared:v1",
  title: "Shared",
  description: "A made-up catalog.",
  components: {
    A: own({ title: dynamicString, note: note.optional(), action: action.optional(), children: childList }, "A"),
    B: own({ title: dynamicString, note: note.optional(), action: action.optional(), size: z.number().min(1).max(5).optional().describe("Small.") }, "B"),
    C: own({ title: dynamicString, note: note.optional(), action: action.optional(), size: z.number().min(1).max(5).optional().describe("Small.") }, "C"),
    D: own({ note: note.optional(), action: action.optional(), size: z.number().min(1).max(9).optional().describe("Large.") }, "D"),
    E: own({ other: dynamicString }, "E"),
  },
});

const section = (prompt: string, name: string) => {
  const start = prompt.indexOf(`### ${name}\n`);
  const end = prompt.indexOf("\n### ", start + 1);
  return prompt.slice(start, end === -1 ? undefined : end);
};

describe("shared props in catalogPrompt", () => {
  const prompt = catalogPrompt(catalog);

  it("writes a prop that three or more components share once, and names it on each component's Also takes line", () => {
    expect(prompt).toContain("## Shared props");
    expect(prompt.split("- `note` (optional): string — A note.").length - 1).toBe(1);
    for (const name of ["A", "B", "C", "D"]) {
      expect(section(prompt, name)).not.toContain("- `note`");
      expect(section(prompt, name)).toMatch(/Also takes: [^\n]*`note`[^\n]*\(shared props\)\./);
    }
    expect(section(prompt, "E")).not.toContain("Also takes");
    expect(prompt.indexOf("## Shared props")).toBeLessThan(prompt.indexOf("## Components"));
  });

  it("says one line of a prop whose line differs, and leaves the others inline", () => {
    // `size` has the same line in two components and another in a third: with a minimum of three, neither is shared.
    expect(prompt).not.toMatch(/## Shared props[\s\S]*`size`[\s\S]*## Components/);
    expect(section(prompt, "B")).toContain("- `size` (optional): number, 1 to 5");
    expect(section(prompt, "D")).toContain("Large.");
    const more = defineCatalog({
      id: "urn:test:shared:v2",
      title: "More",
      description: "A made-up catalog.",
      components: {
        P: own({ size: z.number().optional().describe("Small.") }, "P"),
        Q: own({ size: z.number().optional().describe("Small.") }, "Q"),
        R: own({ size: z.number().optional().describe("Small.") }, "R"),
        S: own({ size: z.number().optional().describe("Large.") }, "S"),
        T: own({ size: z.number().optional().describe("Large.") }, "T"),
      },
    });
    const text = catalogPrompt(more);
    const shared = text.slice(text.indexOf("## Shared props"), text.indexOf("## Components"));
    expect(shared).toContain("Small.");
    expect(shared).not.toContain("Large.");
    expect(section(text, "S")).toContain("Large.");
    expect(section(text, "P")).toContain("Also takes: `size`");
    expect(section(text, "S")).not.toContain("Also takes");
  });

  it("counts only the components written in full", () => {
    const some = catalogPrompt(catalog, { components: ["A", "B"] });
    expect(some).not.toContain("## Shared props");
    expect(section(some, "A")).toContain("- `note`");
  });

  it("is the same every time it is made, and can be turned off", () => {
    expect(catalogPrompt(catalog)).toBe(prompt);
    const plain = catalogPrompt(catalog, { sharedProps: false });
    expect(plain).not.toContain("## Shared props");
    expect(plain).not.toContain("Also takes");
    expect(section(plain, "D")).toContain("- `note`");
  });

  it("has no section when nothing is shared", () => {
    const small = defineCatalog({ id: "urn:test:small:v1", title: "Small", description: "A made-up catalog.", components: { A: catalog.components.A!, E: catalog.components.E! } });
    expect(catalogPrompt(small)).not.toContain("## Shared props");
    expect(catalogPrompt(small)).not.toContain("Also takes");
  });

  it("still writes every prop of a component in full for componentDocs", () => {
    const docs = componentDocs(catalog, ["A", "D"]);
    expect(docs).not.toContain("Also takes");
    expect(docs).toContain("- `note` (optional): string — A note.");
    expect(docs).toContain("- `action` (optional)");
    expect(docs.match(/- `note`/g)).toHaveLength(2);
  });

  it("points a listed component to the docs only where there is a way to read them", () => {
    const text = catalogPrompt(catalog, { components: ["A"] });
    expect(text).toContain("## More components");
    expect(text).toContain("component_docs");
    expect(text).toContain("When you have none, build with the components written out above");
    expect(text).toContain("Never guess");
  });
});

import { describe, expect, it } from "vitest";
import { z } from "zod";
import { action, childList, componentDocs, defineCatalog, dynamicString } from "./index.js";
import { catalogPrompt } from "./index.js";

const note = z.string().describe("A note that says what the thing is for and where it is shown.");
const own = (props: Record<string, z.ZodType>, name: string) => ({ description: `The ${name}.`, props, example: { id: "x", component: name } });

// Four components share `note` and `action`; `size` is the same on two and different on a third, so is not said once for all.
const catalog = defineCatalog({
  id: "urn:test:shared:v1",
  title: "Shared",
  description: "A made-up catalog.",
  components: {
    A: own({ title: z.string().describe("The words at the top, which every one of these shows first."), note: note.optional(), action: action.optional(), children: childList }, "A"),
    B: own({ title: z.string().describe("The words at the top, which every one of these shows first."), note: note.optional(), action: action.optional(), size: z.number().min(1).max(5).optional().describe("A small one, as many as the space will hold.") }, "B"),
    C: own({ title: z.string().describe("The words at the top, which every one of these shows first."), note: note.optional(), action: action.optional(), size: z.number().min(1).max(5).optional().describe("A small one, as many as the space will hold.") }, "C"),
    D: own({ note: note.optional(), action: action.optional(), size: z.number().min(1).max(9).optional().describe("A large one, as few as the space will hold.") }, "D"),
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
    expect(prompt.split("- `note` (optional): string — A note that says what the thing is for and where it is shown.").length - 1).toBe(1);
    for (const name of ["A", "B", "C", "D"]) {
      expect(section(prompt, name)).not.toContain("- `note`");
      expect(section(prompt, name)).toMatch(/Also takes: [^\n]*`note`[^\n]*\(shared props\)\./);
    }
    expect(section(prompt, "E")).not.toContain("Also takes");
    expect(prompt.indexOf("## Shared props")).toBeLessThan(prompt.indexOf("## Components"));
  });

  it("names a required shared prop on a Needs line and an optional one on Also takes", () => {
    expect(section(prompt, "B")).toMatch(/\nNeeds: `title` \(shared props\)\.\nAlso takes: `note`, `action` \(shared props\)\./);
    expect(section(prompt, "D")).not.toContain("Needs:");
    expect(prompt).toContain("`Needs:` line");
  });

  it("leaves a short line in each component", () => {
    // `other` and `size` lines are under 60 characters: never said once, however many components have them.
    const short = defineCatalog({ id: "urn:test:short:v1", title: "Short", description: "A made-up catalog.", components: Object.fromEntries(["P", "Q", "R", "S"].map((n) => [n, own({ tag: z.string().optional().describe("A tag.") }, n)])) });
    const text = catalogPrompt(short);
    expect(text).not.toContain("## Shared props");
    expect(section(text, "P")).toContain("- `tag` (optional): string — A tag.");
  });

  it("says one line of a prop whose line differs, and leaves the others inline", () => {
    // `size` has the same line in two components and another in a third: with a minimum of three, neither is shared.
    expect(prompt).not.toMatch(/## Shared props[\s\S]*`size`[\s\S]*## Components/);
    expect(section(prompt, "B")).toContain("- `size` (optional): number, 1 to 5");
    expect(section(prompt, "D")).toContain("A large one, as few as the space will hold.");
    const more = defineCatalog({
      id: "urn:test:shared:v2",
      title: "More",
      description: "A made-up catalog.",
      components: {
        P: own({ size: z.number().optional().describe("A small one, as many as the space will hold.") }, "P"),
        Q: own({ size: z.number().optional().describe("A small one, as many as the space will hold.") }, "Q"),
        R: own({ size: z.number().optional().describe("A small one, as many as the space will hold.") }, "R"),
        S: own({ size: z.number().optional().describe("A large one, as few as the space will hold.") }, "S"),
        T: own({ size: z.number().optional().describe("A large one, as few as the space will hold.") }, "T"),
      },
    });
    const text = catalogPrompt(more);
    const shared = text.slice(text.indexOf("## Shared props"), text.indexOf("## Components"));
    expect(shared).toContain("A small one, as many as the space will hold.");
    expect(shared).not.toContain("A large one, as few as the space will hold.");
    expect(section(text, "S")).toContain("A large one, as few as the space will hold.");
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
    expect(docs).toContain("- `note` (optional): string — A note that says what the thing is for and where it is shown.");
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

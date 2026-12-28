import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
// @ts-expect-error: a plain build script, with no types of its own.
import { LAYER, layered, minified } from "../scripts/styles.mjs";

const css = readFileSync(fileURLToPath(new URL("./styles.css", import.meta.url)), "utf8");

describe("the layered stylesheet", () => {
  it("holds every rule of styles.css inside one named layer", () => {
    const out: string = layered(css);
    expect(LAYER).toBe("surfaces");
    expect(out).toContain("@layer surfaces {");
    expect(out).toContain(css);
    expect(out.trimEnd().endsWith("}")).toBe(true);
  });

  it("refuses a rule a layer block cannot hold, rather than writing a broken file", () => {
    expect(() => layered('@import "other.css";\n.sf-x { color: red; }')).toThrow(/@import/);
    expect(() => layered('/* @import "in a comment" */\n.sf-x { color: red; }')).not.toThrow();
  });
});

describe("the stylesheets as published", () => {
  const out: string = minified(css);
  const count = (text: string, pattern: RegExp) => text.match(pattern)?.length ?? 0;

  it("are minified: no comments, and well under the size of the source", () => {
    expect(out).not.toContain("/*");
    expect(out.length).toBeLessThan(css.length * 0.8);
  });

  it("keep every container query, media query, animation and the prefixes Safari needs", () => {
    const bare = css.replace(/\/\*[\s\S]*?\*\//g, "");
    for (const pattern of [/@container/g, /@media/g, /@keyframes/g, /!important/g, /-webkit-backdrop-filter/g]) {
      expect(count(out, pattern), String(pattern)).toBe(count(bare, pattern));
    }
  });

  it("keep the layer around the layered stylesheet", () => {
    expect(minified(layered(css)).startsWith("@layer surfaces{")).toBe(true);
  });

  it("refuse CSS that does not parse", () => {
    expect(() => minified(".sf-x { color: red; ")).not.toThrow();
    expect(() => minified(".sf-x { color: red; } }")).toThrow();
  });
});

describe("a form given more height than it needs", () => {
  const rule = (selector: string) => css.match(new RegExp(`\\n${selector.replace(/[\\.-]/g, "\\$&")} \\{([^}]*)\\}`))?.[1] ?? "";

  it("keeps its fields, and each field's label and control, together at the top (#183)", () => {
    expect(rule(".sf-form")).toContain("align-content: start");
    expect(rule(".sf-form-field")).toContain("align-content: start");
  });
});

describe("a markdown table in a narrow place, such as a chat", () => {
  // The declarations of the rule that opens a line with this selector, found as plain text.
  const rule = (selector: string) => {
    const at = css.indexOf(`\n${selector} {`);
    return at < 0 ? "" : css.slice(at, css.indexOf("}", at));
  };

  it("keeps its cells' words whole, where the text around it breaks them anywhere, and scrolls instead", () => {
    expect(rule(".sf-markdown")).toContain("overflow-wrap: anywhere");
    expect(rule(".sf-markdown-table td")).toContain("overflow-wrap: normal");
    expect(rule(".sf-markdown-table")).toContain("overflow-x: auto");
  });
});

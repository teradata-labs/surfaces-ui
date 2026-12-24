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
  const rule = (selector: string) => css.match(new RegExp(`\\n${selector.replace(/[.-]/g, "\\$&")} \\{([^}]*)\\}`))?.[1] ?? "";

  it("keeps its fields, and each field's label and control, together at the top (#183)", () => {
    expect(rule(".sf-form")).toContain("align-content: start");
    expect(rule(".sf-form-field")).toContain("align-content: start");
  });
});

describe("site pages", () => {
  const rule = (selector: string) => css.slice(css.indexOf(selector), css.indexOf("}", css.indexOf(selector)));

  it("lets the items of a shorter last row of cards grow to fill it, and centres a short row of figure tiles at their own width", () => {
    const cards = rule(".sf-site-features,\n.sf-site-posts {");
    expect(cards).toContain("flex-wrap: wrap");
    expect(cards).not.toContain("justify-content");
    expect(rule("\n.sf-site-figures-list {")).toContain("justify-content: center");
    expect(rule("\n.sf-site-figure {")).toContain("flex: 0 0 calc(");
    expect(rule(":is(.sf-site-features, .sf-site-posts) > li {")).toContain("flex: 1 0 calc(");
  });

  it("balances cards for their count: four stay two by two until four fit, five and six stay three across", () => {
    expect(css).toMatch(/\[data-count="2"\], \[data-count="4"\]\) > li \{ --sf-cards: 2; \}/);
    expect(css).toMatch(/\[data-count="3"\], \[data-count="5"\], \[data-count="6"\][^)]*\) > li \{ --sf-cards: 3; \}/);
  });

  it("reads a list of cards in a section as a quiet list in a reading measure, from the start", () => {
    expect(rule(".sf-site-section > .sf-a2-column:has(> .sf-a2-card) {")).toContain("max-width: 46rem");
    expect(rule(".sf-site-section > .sf-a2-column > .sf-a2-card:is(*, :first-child) {")).toContain("background: transparent");
    expect(rule(".sf-site-section[data-align=\"center\"] > :is(.sf-a2-column, .sf-a2-card, .sf-a2-row, .sf-a2-grid) {")).toContain("text-align: start");
  });

  it("keeps a read-out's bold lead-in line with the list it introduces when the read-out flows in columns", () => {
    expect(css).toMatch(/\.sf-markdown\[data-parts\] > :is\(h1, h2, h3, h4, h5, h6, p:has\(> strong:only-child, > b:only-child\)\) \{\s*break-after: avoid;/);
  });

  it("gives an untoned hero a wash of the accent from tokens", () => {
    expect(rule(".sf-site-hero:not([data-band])::before {")).toContain("var(--sf-color-accent-soft)");
  });

  it("sets a hero's title by its container and by its length, so a long one is smaller", () => {
    for (const selector of [".sf-site-hero-title {", '.sf-site-hero[data-aside] .sf-site-hero-title {', '[data-layout="landing"] .sf-site-hero-title {', '[data-layout="landing"] .sf-site-hero[data-aside] .sf-site-hero-title {']) {
      const title = rule(selector);
      expect(title, selector).toMatch(/clamp\(.*min\(\d+cqi, calc\(100cqi \* [\d.]+ \/ var\(--sf-chars, \d+\)\)\)/s);
    }
  });

  it("sizes a hero's actions for a page's main ask, the first in the accent and the others outlined", () => {
    expect(rule(".sf-site-actions .sf-button {")).toMatch(/\* 1\.[6-9]\)/);
    expect(rule(".sf-site-actions .sf-button {")).toContain("font-size: var(--sf-font-size-lg)");
    expect(rule(".sf-site-actions > .sf-button:first-child:not([data-variant]) {")).toContain("var(--sf-color-accent)");
    expect(rule(".sf-site-actions > .sf-button:not(:first-child):not([data-variant=\"primary\"]) {")).toContain("background: transparent");
  });

  it("makes a hero's aside as tall as the words and buttons beside it, two fifths of the hero, with its figures sharing the height", () => {
    expect(css).toMatch(/grid-area: 1 \/ 2 \/ span 2;\s*align-self: stretch;/);
    expect(css).toContain("grid-template-columns: minmax(0, 3fr) minmax(0, 2fr);");
    expect(rule(".sf-site-hero-aside .sf-site-figures > .sf-site-figures-list {")).toContain("grid-auto-rows: minmax(0, 1fr)");
    expect(rule(".sf-site-hero-aside {")).not.toContain("max-inline-size");
  });
});

describe("headline figures with an earlier figure, in an editorial page", () => {
  const block = (selector: string) => {
    const at = css.indexOf(selector);
    return at < 0 ? "" : css.slice(at, css.indexOf("}", at));
  };

  it("set the name, number, move and earlier figure together at the start of the line, never at its far end", () => {
    const periods = block('[data-layout="editorial"] .sf-a2-stat[data-beside] .sf-metric-periods {');
    expect(periods).toContain("grid-template-columns");
    expect(periods).not.toContain("justify-content: end");
    expect(periods).not.toContain("justify-items: end");
    // The name takes a fixed share and does not grow to push the figures across the page.
    expect(block('[data-layout="editorial"] .sf-a2-stat[data-beside] > .sf-a2-stat-label {')).toMatch(/flex: 0 1 \d+rem/);
    expect(block('[data-layout="editorial"] .sf-a2-stat[data-beside] > .sf-metric-beside {')).toMatch(/flex: 0 1 \d+rem/);
  });

  it("use one set of columns whether the line stands alone or is one of several, so figures line up from line to line", () => {
    expect(css).not.toMatch(/\.sf-a2-stat\[data-beside\] \.sf-metric-periods \{\s*grid-template-columns: 10rem 6rem 10rem/);
  });
});

describe("the dashboard layout", () => {
  const start = css.indexOf("Dashboard is the default shape");
  const block = css.slice(start);

  it("is the last block, so it follows the figure rules it replaces for a band", () => {
    expect(start).toBeGreaterThan(css.indexOf("Landing is a pitch"));
    expect(block).toContain('[data-layout="dashboard"]');
  });

  it("draws the title block, the band of figures with a leading first figure, the order of size among charts and section headings", () => {
    expect(block).toMatch(/\.sf-a2-text:is\(\[data-variant="h1"\][^{]*:first-child \+ \.sf-a2-text/);
    expect(block).toMatch(/:has\(> \.sf-a2-stat ~ \.sf-a2-stat\)[^{]*> \.sf-a2-stat:first-child \.sf-a2-stat-value/);
    expect(block).toMatch(/\[data-columns="2"\][^{]*:nth-child\(3\):last-child\) > :first-child/);
    expect(block).toMatch(/:nth-child\(3n \+ 1\):last-child/);
    expect(block).toMatch(/border-block-start: 1px solid var\(--sf-color-divider\)/);
  });

  it("uses theme variables for every colour and size, and sets no hex value", () => {
    expect(block).not.toMatch(/#[0-9a-f]{3,8}\b/i);
    expect(block).not.toMatch(/\b(rgb|hsl|oklch)a?\(/);
    for (const line of block.split("\n").filter((l) => /^\s+(padding|margin|gap|font-size|border-radius)[a-z-]*:/.test(l))) expect(line, line).not.toMatch(/[0-9]px/);
  });
});

import { describe, expect, it } from "vitest";
import { themeVars } from "./css.js";
import { DESIGN_FILE_VARIABLES, designFile } from "./designFile.js";
import { builtInThemes, defaultTheme } from "./presets.js";
import { checkTokenUse } from "./tokenUse.js";

describe("designFile", () => {
  it("names only variables every built-in theme writes, in both modes", () => {
    for (const theme of builtInThemes) {
      for (const mode of ["light", "dark"] as const) {
        const vars = themeVars(theme, mode);
        for (const name of DESIGN_FILE_VARIABLES) expect(vars, `${theme.name} ${mode}`).toHaveProperty(name);
      }
    }
  });

  it("is a DESIGN.md: tokens in front, then its sections in the format's order", () => {
    const file = designFile(defaultTheme);
    expect(file.startsWith("---\nversion: alpha\n")).toBe(true);
    const headings = [...file.matchAll(/^## (.+)$/gm)].map((match) => match[1]);
    expect(headings).toEqual(["Overview", "Colors", "Typography", "Layout", "Shapes", "Do's and Don'ts"]);
  });

  it("stays short enough to send with every small request", () => {
    expect(designFile(defaultTheme).length).toBeLessThan(6000);
  });

  it("carries the theme's own values, so another theme gives another file", () => {
    const [first, second] = builtInThemes;
    expect(designFile(first!)).not.toBe(designFile(second!));
  });

  it("passes its own check outside the token values it lists to be read", () => {
    const prose = designFile(defaultTheme).split("\n---\n")[1]!;
    expect(checkTokenUse(prose)).toEqual([]);
  });
});

describe("checkTokenUse", () => {
  const ok = `<section class="note"><h2>Orders</h2><p>Up on last month.</p></section>
<style>
.note { display: grid; gap: var(--sf-space-4); padding: var(--sf-space-6); background: var(--sf-color-surface); color: var(--sf-color-text); border: 1px solid var(--sf-color-border); border-radius: var(--sf-radius); margin: 0 auto; }
.note h2 { font-family: var(--sf-font-display); font-size: var(--sf-font-size-title-2); }
@container (min-width: 600px) { .note { grid-template-columns: 1fr 1fr; } }
</style>`;

  it("passes markup that takes everything from the theme", () => {
    expect(checkTokenUse(ok)).toEqual([]);
  });

  it("finds a colour written out, in any form", () => {
    const kinds = (css: string) => checkTokenUse(`<style>.a { ${css} }</style>`).map((problem) => problem.kind);
    expect(kinds("color: #10153a")).toEqual(["colour"]);
    expect(kinds("background: rgb(16 21 58 / 0.5)")).toEqual(["colour"]);
    expect(kinds("border: 1px solid oklch(0.5 0.1 250)")).toEqual(["colour"]);
    expect(kinds("color: white")).toEqual(["colour"]);
    expect(kinds("color: inherit; background: transparent; border-color: currentColor")).toEqual([]);
  });

  it("finds a colour in a style attribute", () => {
    expect(checkTokenUse('<p style="color: #333">x</p>')[0]?.found).toBe("color: #333");
  });

  it("finds a gap, a corner and a text size in px, and says which variable to use", () => {
    const problems = checkTokenUse("<style>.a { padding: 12px 16px; border-radius: 16px; font-size: 1.25rem; gap: 0; border: 1px solid var(--sf-color-border); }</style>");
    expect(problems.map((problem) => problem.found)).toEqual(["padding: 12px", "padding: 16px", "border-radius: 16px", "font-size: 1.25rem"]);
    expect(problems[2]?.message).toContain("var(--sf-radius)");
    expect(problems[3]?.message).toContain("--sf-font-size-lg");
  });

  it("leaves a width and a breakpoint alone", () => {
    expect(checkTokenUse("<style>.a { max-width: 640px; min-height: 44px; } @media (min-width: 720px) { .a { display: grid; } }</style>")).toEqual([]);
  });

  it("finds a variable the theme does not have", () => {
    const [problem] = checkTokenUse("<style>.a { color: var(--sf-color-danger-text); border-radius: var(--sf-radius-md); }</style>");
    expect(problem?.kind).toBe("variable");
    expect(checkTokenUse("<style>.a { color: var(--sf-color-danger-text); border-radius: var(--sf-radius-md); }</style>")).toHaveLength(2);
    expect(checkTokenUse("<style>.a { font-size: var(--sf-figure-size); }</style>")).toEqual([]);
    expect(checkTokenUse("<style>.a { gap: var(--sf-mine); }</style>", { allow: ["--sf-mine"] })).toEqual([]);
  });

  it("finds a library class styled or used", () => {
    expect(checkTokenUse("<style>.sf-button { margin: 0; }</style>").map((problem) => problem.kind)).toEqual(["class"]);
    expect(checkTokenUse('<div class="card sf-card">x</div>').map((problem) => problem.kind)).toEqual(["class"]);
  });

  it("finds a font named outright", () => {
    expect(checkTokenUse("<style>.a { font-family: Georgia, serif; }</style>").map((problem) => problem.kind)).toEqual(["font"]);
  });

  it("leaves scripts and comments out, closed or not", () => {
    expect(checkTokenUse('<SCRIPT>const c = "color: #333";</Script><!-- color: #333 --><style>/* color: #333 */ .a { margin: 0; }</style>')).toEqual([]);
    expect(checkTokenUse("<style>.a { margin: 0; } /* color: #333")).toEqual([]);
    expect(checkTokenUse("<style>/* a */ .a { color: #333; } /* b */</style>").map((problem) => problem.kind)).toEqual(["colour"]);
  });

  it("reports the same thing once", () => {
    expect(checkTokenUse("<style>.a { color: #333; } .b { color: #333; }</style>")).toHaveLength(1);
  });
});

import { describe, expect, it } from "vitest";
import { checkTheme } from "./check.js";
import { runCli } from "./cli.js";
import { fontFaceCss, themeCss, themeVars } from "./css.js";
import { FONT_STACKS, MONO_STACK } from "./derive.js";
import { designTokens, tailwindCss } from "./files.js";
import { defaultTheme } from "./presets.js";
import { type Theme, parseFontFamily, parseTheme } from "./theme.js";

const acme: Theme = {
  ...defaultTheme,
  name: "Acme",
  typeface: {
    body: '"Acme Sans"',
    heading: '"Acme Display"',
    code: '"Acme Mono"',
    faces: [
      { family: "Acme Sans", src: "/fonts/acme-sans.woff2", weight: "100 900" },
      { family: "Acme Display", src: "https://fonts.example.com/display.woff", style: "italic" },
    ],
  },
};

describe("typeface", () => {
  it("puts the theme's fonts first, with the font style's stack after them", () => {
    const vars = themeVars(acme, "light");
    expect(vars["--sf-font"]).toBe(`"Acme Sans", ${FONT_STACKS.system}`);
    expect(vars["--sf-font-heading"]).toBe(`"Acme Display", ${FONT_STACKS.system}`);
    expect(vars["--sf-font-mono"]).toBe(`"Acme Mono", ${MONO_STACK}`);
  });

  it("leaves a theme without one as it was, headings in the body font", () => {
    const vars = themeVars(defaultTheme, "light");
    expect(vars["--sf-font"]).toBe(FONT_STACKS.system);
    expect(vars["--sf-font-heading"]).toBe(FONT_STACKS.system);
    expect(vars["--sf-font-mono"]).toBe(MONO_STACK);
  });

  it("writes font files as @font-face, never hiding text while they load, and only those allowed", () => {
    const css = fontFaceCss(acme);
    expect(css).toContain('font-family: "Acme Sans";\n  src: url("/fonts/acme-sans.woff2") format("woff2");\n  font-weight: 100 900;');
    expect(css).toContain('format("woff");\n  font-style: italic;');
    expect(css.match(/font-display: swap;/g)).toHaveLength(2);
    expect(themeCss(acme).startsWith("@font-face")).toBe(true);
    expect(themeCss(acme, { fontFaces: false })).not.toContain("@font-face");
    const sameSite = themeCss(acme, { fontFaces: (src) => src.startsWith("/") });
    expect(sameSite).toContain("acme-sans.woff2");
    expect(sameSite).not.toContain("fonts.example.com");
  });

  it("round-trips through parseTheme, and keeps the fallback's typeface when the input has none", () => {
    expect(parseTheme(JSON.parse(JSON.stringify(acme)), defaultTheme)).toEqual(acme);
    expect(parseTheme({ name: "Acme 2" }, acme).typeface).toEqual(acme.typeface);
    expect(parseTheme({ name: "Plain" }, defaultTheme).typeface).toBeUndefined();
  });

  it("refuses font lists and files that could do more than name a font", () => {
    for (const bad of ['Acme; color: red', "Acme} body {", 'url("x")', "var(--x)", "Acme /* */", "@import", ""]) {
      expect(() => parseFontFamily(bad), bad).toThrow(/font-family list/);
    }
    expect(parseFontFamily('  "Noto Sans JP",   sans-serif ')).toBe('"Noto Sans JP", sans-serif');
    const face = (f: object) => parseTheme({ typeface: { faces: [{ family: "A", src: "/a.woff2", ...f }] } }, defaultTheme);
    for (const src of ["http://x.com/a.woff2", "javascript:alert(1)", "data:font/woff2;base64,AA", "//evil.com/a.woff2", '/a.woff2") ; x', "/a b.woff2"]) {
      expect(() => face({ src }), src).toThrow(/src/);
    }
    expect(() => face({ family: 'A"; x' })).toThrow(/family/);
    expect(() => face({ weight: "bold" })).toThrow(/weight/);
    expect(() => face({ style: "oblique" })).toThrow(/style/);
    expect(face({ src: "./fonts/a.woff2" }).typeface?.faces?.[0]?.src).toBe("./fonts/a.woff2");
    expect(() => parseTheme({ typeface: { faces: Array.from({ length: 13 }, () => ({ family: "A", src: "/a.woff2" })) } }, defaultTheme)).toThrow(/at most 12/);
  });

  it("warns about a font file no list names", () => {
    const stray: Theme = { ...defaultTheme, typeface: { body: "Inter", faces: [{ family: "Intr", src: "/i.woff2" }] } };
    expect(checkTheme(stray)).toContainEqual({ severity: "warning", message: 'The font file for "Intr" is loaded, but no font list in the typeface names it.' });
    expect(checkTheme(acme).filter((i) => !i.mode)).toEqual([]);
  });

  it("reaches Tailwind, the design tokens and the command line", () => {
    expect(tailwindCss()).toContain("--font-sf-heading: var(--sf-font-heading);");
    expect((designTokens(acme) as any).font["font-heading"].$value[0]).toBe("Acme Display");
    const r = runCli(["css", "--font-family", '"Acme Sans"', "--heading-family", "Georgia"]);
    expect(r.code).toBe(0);
    expect(r.stdout).toContain('--sf-font: "Acme Sans", system-ui');
    expect(r.stdout).toContain("--sf-font-heading: Georgia, system-ui");
    expect(runCli(["css", "--font-family", "x; y"]).code).toBe(2);
  });
});

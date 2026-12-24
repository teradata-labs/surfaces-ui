import { describe, expect, it } from "vitest";
import { themeCss, themeVars } from "./css.js";
import { fontFaceCss, fontFiles, fontUrl, parseTypefaces, themeFontCss, TYPEFACES, typefaceNamed, typefaceStack } from "./fonts.js";
import { defaultTheme } from "./presets.js";
import { applyThemeRequest, checkThemeRequest, THEME_REQUEST_FIELDS } from "./request.js";
import { parseTheme } from "./theme.js";

describe("typefaces", () => {
  it("lists fourteen and takes a name in any case, one name for both parts or one for each", () => {
    expect(TYPEFACES).toHaveLength(14);
    expect(typefaceNamed("ibm plex sans")).toBe("IBM Plex Sans");
    expect(parseTypefaces("Fraunces").typeface).toEqual({ display: "Fraunces", body: "Fraunces" });
    expect(parseTypefaces({ display: "Barlow Condensed", body: "Inter" }).typeface).toEqual({ display: "Barlow Condensed", body: "Inter" });
  });

  it("applies the good part of a request and reports the bad", () => {
    const { theme, problems } = applyThemeRequest({ typeface: { display: "Comic Sans", body: "Newsreader" } as never, layout: "wide" as never }, defaultTheme);
    expect(theme.typeface).toEqual({ body: "Newsreader" });
    expect(problems).toHaveLength(2);
    expect(problems.join(" ")).not.toMatch(/undefined|\[object/);
  });

  it("wins over the font choice, and is carried as variables with a matched fallback", () => {
    const { theme } = applyThemeRequest({ font: "mono", typeface: { display: "Fraunces", body: "Inter" }, scale: "bold" }, defaultTheme);
    const vars = themeVars(theme, "light");
    expect(vars["--sf-font"]).toBe(typefaceStack("Inter"));
    expect(vars["--sf-font-display"]).toBe(typefaceStack("Fraunces"));
    expect(vars["--sf-font-display"]).toMatch(/"Fraunces", .*serif$/);
    expect(vars["--sf-font-weight-display"]).toBe("700");
    expect(vars["--sf-letter-spacing-display"]).toBe("-0.025em");
  });

  it("gives a condensed face a size factor and tracking for small headings, and every other face none", () => {
    const condensed = themeVars(applyThemeRequest({ typeface: { display: "Barlow Condensed" } }, defaultTheme).theme, "light");
    expect(Number(condensed["--sf-heading-size"])).toBeGreaterThan(1);
    expect(condensed["--sf-heading-tracking"]).toMatch(/^0\.\d+em$/);
    const plain = themeVars(applyThemeRequest({ typeface: { display: "Fraunces" } }, defaultTheme).theme, "light");
    expect(plain["--sf-heading-size"]).toBe("initial");
    expect(plain["--sf-heading-tracking"]).toBe("initial");
  });

  it("leaves the display face unset, and the sizes as they were, where nothing is asked", () => {
    const vars = themeVars(defaultTheme, "light");
    // Unset, so a title takes the body's face at the element it is drawn on.
    expect(vars["--sf-font-display"]).toBe("initial");
    expect(vars["--sf-font-weight-display"]).toBe("initial");
    expect(vars["--sf-font-size-title-1"]).toBe("27px");
    expect(vars["--sf-font-size-title-2"]).toBe("23px");
    expect(vars["--sf-font-size-title-3"]).toBe("20px");
    expect(vars["--sf-font-size-large-title"]).toBe("34px");
    expect(vars["--sf-font-size-figure"]).toBe("28px");
  });

  it("makes bold sizes stand above the text, keeps the body's own, and never goes under the smallest", () => {
    const bold = themeVars(applyThemeRequest({ scale: "bold" }, defaultTheme).theme, "light");
    const compact = themeVars(applyThemeRequest({ scale: "compact", density: "compact" }, defaultTheme).theme, "light");
    expect(bold["--sf-font-size"]).toBe("17px");
    expect(bold["--sf-font-size-lead"]).toBe("21px");
    expect(Number.parseFloat(bold["--sf-font-size-xs"]!)).toBeGreaterThanOrEqual(14);
    expect(Number.parseFloat(bold["--sf-font-size-title-1"]!)).toBeGreaterThanOrEqual(34);
    expect(Number.parseFloat(bold["--sf-font-size-title-2"]!)).toBeGreaterThanOrEqual(24);
    expect(bold["--sf-font-size-page-title"]).toMatch(/^clamp\(34px,/);
    for (const vars of [bold, compact]) expect(Number.parseFloat(vars["--sf-font-size-xs"]!)).toBeGreaterThanOrEqual(12);
    expect(Number.parseFloat(compact["--sf-font-size-title-1"]!)).toBeLessThan(27);
    expect(compact["--sf-font-size"]).toBe("14px");
    expect(compact["--sf-font-size-sm"]).toBe("12px");
  });
});

describe("loading font files", () => {
  const pinned = /^https:\/\/cdn\.jsdelivr\.net\/npm\/@fontsource(-variable)?\/[a-z0-9-]+@\d+\.\d+\.\d+\/files\/[a-z0-9-]+-latin-(wght|\d{3})-normal\.woff2$/;

  it("has a pinned jsDelivr address for every file of every typeface", () => {
    for (const face of TYPEFACES) {
      const files = fontFiles(face);
      expect(files.length, face).toBeGreaterThan(0);
      for (const { url } of files) expect(url, `${face} ${url}`).toMatch(pinned);
    }
    expect(fontUrl("Inter", "inter-latin-wght-normal.woff2", "cdn")).toBe("https://cdn.jsdelivr.net/npm/@fontsource-variable/inter@5.3.2/files/inter-latin-wght-normal.woff2");
  });

  it("serves a host's own copy from its base", () => {
    expect(fontUrl("Inter", "inter-latin-wght-normal.woff2", { base: "/assets/fonts/" })).toBe("/assets/fonts/inter-latin-wght-normal.woff2");
  });

  it("declares each face to swap in, under a name of its own", () => {
    const css = fontFaceCss("Barlow Condensed", "cdn");
    expect(css.match(/@font-face/g)).toHaveLength(5);
    expect(css).toContain("font-display:swap");
    expect(css).toContain('font-family:"Surfaces Barlow Condensed"');
    expect(fontFaceCss("Fraunces", "cdn")).toContain("font-weight:100 900");
  });

  it("emits rules only for the families a theme names, and none where loading is off", () => {
    const theme = applyThemeRequest({ typeface: { display: "Fraunces", body: "Inter" } }, defaultTheme).theme;
    const css = themeFontCss(theme.typeface, "cdn");
    expect(css).toContain("Surfaces Fraunces");
    expect(css).toContain("Surfaces Inter");
    expect(css).not.toContain("Surfaces Manrope");
    expect(themeFontCss(theme.typeface, false)).toBe("");
    expect(themeFontCss(undefined, "cdn")).toBe("");
    expect(themeCss(theme)).not.toContain("@font-face");
  });
});

describe("the new theme fields", () => {
  it("name every choice for an agent's tool", () => {
    expect(THEME_REQUEST_FIELDS.typefaces).toBe(TYPEFACES);
    expect(THEME_REQUEST_FIELDS.seriesOrders).toContain("Accent");
    expect(THEME_REQUEST_FIELDS.layouts).toEqual(["dashboard", "editorial", "landing"]);
    expect(THEME_REQUEST_FIELDS.neutrals).toContain("sage");
    expect(THEME_REQUEST_FIELDS.scales).toEqual(["compact", "standard", "bold"]);
  });

  it("maps corners onto the radius and lets them win", () => {
    expect(applyThemeRequest({ corners: "square", radius: 12 }, defaultTheme).theme.radius).toBe(0);
    expect(applyThemeRequest({ corners: "soft" }, defaultTheme).theme.radius).toBe(8);
    expect(applyThemeRequest({ corners: "round" }, defaultTheme).theme.radius).toBe(16);
    expect(applyThemeRequest({ corners: "pointy" as never }, defaultTheme).problems).toHaveLength(1);
  });

  it("keeps scale, layout and typeface through parseTheme, and parses an old theme as before", () => {
    const { theme } = applyThemeRequest({ scale: "bold", layout: "editorial", typeface: "Newsreader" }, defaultTheme);
    expect(parseTheme(JSON.parse(JSON.stringify(theme)), defaultTheme)).toMatchObject({ scale: "bold", layout: "editorial", typeface: { display: "Newsreader", body: "Newsreader" } });
    const old = JSON.parse(JSON.stringify(defaultTheme));
    expect(parseTheme(old, defaultTheme)).toEqual(defaultTheme);
    expect(() => parseTheme({ ...old, layout: "wide" }, defaultTheme)).toThrow(/layout/);
    expect(() => parseTheme({ ...old, typeface: "Papyrus" }, defaultTheme)).toThrow(/typeface/);
  });
});

describe("checking a request for what can be applied", () => {
  it("keeps the good fields, drops the bad ones with a sentence each, and reads a typeface part by part", () => {
    const { request, problems } = checkThemeRequest({ preset: "Aurora", scale: "huge", typeface: { display: "Fraunces", body: "Comic Sans" }, layout: "editorial", flavour: 3 });
    expect(request).toEqual({ preset: "Aurora", typeface: { display: "Fraunces" }, layout: "editorial" });
    expect(problems).toHaveLength(3);
    for (const problem of problems) expect(problem).toMatch(/\.$/);
  });

  it("refuses a request that is not an object, and passes a whole one through untouched", () => {
    expect(checkThemeRequest("dark").problems).toHaveLength(1);
    const whole = { preset: "Sand", mode: "dark", typeface: "Inter", scale: "bold", neutral: "sage", corners: "round", layout: "landing", seriesOrder: "Accent" } as const;
    expect(checkThemeRequest(whole)).toEqual({ request: whole, problems: [] });
  });
});

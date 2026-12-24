import { describe, expect, it } from "vitest";
import { CHROME_RULES, themeCss } from "./css.js";
import { DISPLAY_STACKS } from "./derive.js";
import { defaultTheme } from "./presets.js";
import { applyThemeRequest } from "./request.js";
import { DISPLAY_FACES, parseTheme } from "./theme.js";

describe("a theme's display face", () => {
  it("is the body font unless the theme names one, and leaves each heading its own weight", () => {
    const css = themeCss(defaultTheme);
    expect(css).toContain("--sf-font-display: var(--sf-font);");
    expect(css).toContain("--sf-font-display-weight: initial;");
  });

  it("is a named stack with its weight", () => {
    const css = themeCss({ ...defaultTheme, display: "didone" });
    expect(css).toContain(`--sf-font-display: ${DISPLAY_STACKS.didone.family};`);
    expect(css).toContain("--sf-font-display-weight: 400;");
  });

  it("has a stack for every face but the body's, none holding anything but font names", () => {
    for (const face of DISPLAY_FACES) {
      if (face === "body") continue;
      expect(DISPLAY_STACKS[face].family).toMatch(/^[A-Za-z0-9 ",-]+$/);
    }
  });

  it("is refused when it is a font of the theme's own, so a theme cannot carry CSS", () => {
    expect(() => parseTheme({ display: "Comic Sans; } body { display: none" }, defaultTheme)).toThrow(/theme.display must be one of/);
    expect(parseTheme({ display: "grotesque" }, defaultTheme).display).toBe("grotesque");
    expect("display" in parseTheme({ display: "body" }, defaultTheme)).toBe(false);
  });
});

describe("a theme's chrome", () => {
  it("leaves every pane variable unset for panes, so components draw their own boxes and a theme inside one with rules gets its boxes back", () => {
    const css = themeCss(defaultTheme);
    for (const key of Object.keys(CHROME_RULES)) expect(css).toContain(`--sf-${key}: initial;`);
  });

  it("takes the fill, the edge and the stripes away for rules", () => {
    const css = themeCss({ ...defaultTheme, chrome: "rules" });
    for (const [key, value] of Object.entries(CHROME_RULES)) expect(css).toContain(`--sf-${key}: ${value};`);
  });

  it("is read from a stored theme, and anything else is refused", () => {
    expect(parseTheme({ chrome: "rules" }, defaultTheme).chrome).toBe("rules");
    expect("chrome" in parseTheme({ chrome: "panes" }, defaultTheme)).toBe(false);
    expect(() => parseTheme({ chrome: "glass" }, defaultTheme)).toThrow(/theme.chrome must be one of/);
  });
});

describe("a request for a look", () => {
  it("sets the display face and the chrome, and takes each back", () => {
    const report = applyThemeRequest({ display: "old-style", chrome: "rules" }, defaultTheme);
    expect(report.problems).toEqual([]);
    expect(report.theme).toMatchObject({ display: "old-style", chrome: "rules", name: "Custom" });
    const back = applyThemeRequest({ display: "body", chrome: "panes" }, report.theme).theme;
    expect("display" in back || "chrome" in back).toBe(false);
  });

  it("reports a face or a chrome it does not know and changes nothing", () => {
    const report = applyThemeRequest({ display: "papyrus" as never, chrome: "glass" as never }, defaultTheme);
    expect(report.problems).toHaveLength(2);
    expect(report.theme).toBe(defaultTheme);
  });
});

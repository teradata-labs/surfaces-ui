import { THEME_REQUEST_FIELDS, applyThemeRequest, checkThemeRequest, defaultTheme } from "@surfaces-ui/tokens";
import { describe, expect, it } from "vitest";
import { DESIGN_GUIDE_EXAMPLES, designGuide } from "./design-guide.js";

const guide = designGuide();

describe("the page design guide", () => {
  it("is short and does not change between calls", () => {
    expect(guide.length).toBeLessThan(8600);
    expect(designGuide()).toBe(guide);
  });

  it("names every value the theme contract offers", () => {
    const f = THEME_REQUEST_FIELDS;
    for (const value of [...f.presets, ...f.modes, ...f.densities, ...f.seriesOrders, ...f.typefaces, ...f.scales, ...f.neutrals, ...f.corners, ...f.layouts]) {
      expect(guide, value).toContain(value);
    }
  });

  it("gives example themes that are all accepted and all different", () => {
    expect(DESIGN_GUIDE_EXAMPLES).toHaveLength(6);
    const looks = new Set<string>();
    for (const { subject, theme } of DESIGN_GUIDE_EXAMPLES) {
      expect(checkThemeRequest(theme).problems, subject).toEqual([]);
      expect(applyThemeRequest(theme, defaultTheme).problems, subject).toEqual([]);
      expect(guide).toContain(JSON.stringify(theme));
      looks.add(`${theme.preset}/${JSON.stringify(theme.typeface)}`);
    }
    expect(looks.size).toBe(DESIGN_GUIDE_EXAMPLES.length);
    expect(DESIGN_GUIDE_EXAMPLES.some((e) => e.theme.mode === "dark")).toBe(true);
  });
});

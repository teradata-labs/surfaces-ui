import { describe, expect, it } from "vitest";
import { HUES } from "./charts.js";
import { contrast } from "./color.js";
import { presetByName } from "./presets.js";
import { applyThemeRequest, themeNames } from "./request.js";
import type { Theme } from "./theme.js";
import { defaultTheme } from "./presets.js";

describe("applyThemeRequest", () => {
  it("switches preset and mode, and leaves the rest alone", () => {
    const result = applyThemeRequest({ preset: "aurora", mode: "dark" }, defaultTheme);
    expect(result).toEqual({ theme: presetByName("Aurora"), mode: "dark", problems: [] });
    expect(applyThemeRequest({}, defaultTheme)).toEqual({ theme: defaultTheme, problems: [] });
  });

  it("changes single settings on top of the current theme", () => {
    const { theme, problems } = applyThemeRequest({ radius: 99, font: "mono", density: "compact", seriesOrder: "Berry", accent: "#0E7C66" }, defaultTheme);
    expect(problems).toEqual([]);
    expect(theme).toMatchObject({ name: "Custom", radius: 28, font: "mono", density: "compact" });
    expect(theme.charts.light.series[0]).toBe(HUES.magenta.light);
    expect(theme.light.accent).toBe("#0E7C66");
    expect(theme.light.background).toBe(defaultTheme.light.background);
  });

  it("refuses what it does not understand and says so, keeping the rest", () => {
    const { theme, mode, problems } = applyThemeRequest({ preset: "Neon", accent: "red", font: "comic" as never, mode: "dim" as never, density: "compact" }, defaultTheme);
    expect(theme.density).toBe("compact");
    expect(theme.light).toEqual(defaultTheme.light);
    expect(mode).toBeUndefined();
    expect(problems).toHaveLength(4);
    expect(problems[0]).toContain("There is no theme called Neon.");
  });

  describe("an accent too faint for a background", () => {
    it("is moved until it can be seen, and says which colour is used in its place: white on Ink", () => {
      const report = applyThemeRequest({ accent: "#FFFFFF" }, defaultTheme);
      const said = "That accent is too faint against the light background, so #8F8F8F is used in its place there.";
      expect(report.problems).toEqual([said]);
      expect(report.adjusted).toEqual([said]);
      expect(report.theme.light.accent).toBe("#8F8F8F");
      // Fine in dark, so it is the colour asked for there and nothing is said about dark.
      expect(report.theme.dark.accent).toBe("#FFFFFF");
      for (const mode of ["light", "dark"] as const) expect(contrast(report.theme[mode].accent, report.theme[mode].background)).toBeGreaterThanOrEqual(3);
    });

    it("says so for the dark background alone when only that one is too close", () => {
      const report = applyThemeRequest({ accent: "#101010" }, defaultTheme);
      expect(report.theme.light.accent).toBe("#101010");
      expect(report.problems).toEqual([`That accent is too faint against the dark background, so ${report.theme.dark.accent} is used in its place there.`]);
      expect(report.adjusted).toEqual(report.problems);
      expect(contrast(report.theme.dark.accent, report.theme.dark.background)).toBeGreaterThanOrEqual(3);
    });

    it("says it once when both backgrounds are too close, naming the colour for each", () => {
      // A host's theme whose two pages are both a middle grey: a middle grey accent is faint on each.
      const flat: Theme = { ...defaultTheme, name: "Flat", light: { ...defaultTheme.light, background: "#C8C8C8" }, dark: { ...defaultTheme.dark, background: "#3C3C3C" } };
      const report = applyThemeRequest({ accent: "#808080" }, flat);
      const { light, dark } = report.theme;
      expect(light.accent).not.toBe("#808080");
      expect(dark.accent).not.toBe("#808080");
      expect(report.problems).toEqual([`That accent is too faint against the light and dark backgrounds, so ${light.accent} (light) and ${dark.accent} (dark) are used in its place.`]);
      expect(report.adjusted).toEqual(report.problems);
    });

    it("says nothing about an accent that is used as it was asked for, however it was written", () => {
      for (const accent of ["#0E7C66", "#0e7c66", "#E4572E"]) {
        const report = applyThemeRequest({ accent }, defaultTheme);
        expect(report.problems, accent).toEqual([]);
        expect("adjusted" in report, accent).toBe(false);
        expect(report.theme.light.accent, accent).toBe(accent.toUpperCase());
      }
    });

    it("is said beside what was refused, and only the move is an adjustment", () => {
      const report = applyThemeRequest({ preset: "Neon", accent: "#FFFFFF" }, defaultTheme);
      expect(report.problems).toHaveLength(2);
      expect(report.adjusted).toEqual([report.problems[1]]);
    });

    it("is refused, and the theme keeps its accent, only where no lightness of it can be seen", () => {
      // On a page of this grey neither white nor black reaches 3 to 1 the way the accent is moved.
      const grey: Theme = { ...defaultTheme, name: "Grey", light: { ...defaultTheme.light, background: "#A0A0A0" } };
      const report = applyThemeRequest({ accent: "#B0B0B0" }, grey);
      expect(report.problems).toEqual(["That accent is too close to the light background to see, so it was not used."]);
      expect(report.adjusted).toBeUndefined();
      expect(report.theme).toBe(grey);
    });
  });

  describe("with the host's own themes", () => {
    const brand: Theme = { ...defaultTheme, name: "Acme", light: { ...defaultTheme.light, accent: "#1976D2" }, radius: 4 };
    const impostor: Theme = { ...defaultTheme, name: "aurora", radius: 0 };
    const themes = [brand, impostor];

    it("chooses one by name, ignoring case, and keeps its name", () => {
      expect(applyThemeRequest({ preset: "acme" }, defaultTheme, { themes })).toEqual({ theme: brand, problems: [] });
      expect(applyThemeRequest({ preset: "Acme", radius: 8 }, defaultTheme, { themes }).theme).toMatchObject({ name: "Custom", radius: 8 });
    });

    it("never lets a host theme stand in for a built-in name", () => {
      expect(applyThemeRequest({ preset: "Aurora" }, defaultTheme, { themes }).theme).toBe(presetByName("Aurora"));
      expect(presetByName("AURORA", themes)).toBe(presetByName("Aurora"));
      expect(themeNames(themes)).toEqual([...themeNames(), "Acme"]);
    });

    it("is unknown without them, and names them when a request misses", () => {
      expect(applyThemeRequest({ preset: "Acme" }, defaultTheme).problems[0]).toContain("There is no theme called Acme.");
      expect(applyThemeRequest({ preset: "Neon" }, defaultTheme, { themes }).problems[0]).toMatch(/Choose from .*Ink.*, Acme\.$/);
    });
  });
});

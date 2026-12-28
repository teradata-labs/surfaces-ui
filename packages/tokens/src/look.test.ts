import { describe, expect, it } from "vitest";
import { CHART_TONES, MARK_CONTRAST, chartColorsFrom, chartColorsLedBy, chartColorsNear, checkSeries, colorDistance, isGreyAccent } from "./charts.js";
import { contrast, ensureContrast, toOklab } from "./color.js";
import { CHROME_OUTLINES, CHROME_RULES, themeCss } from "./css.js";
import { echartsTheme } from "./echarts.js";
import { builtInThemes, lookPresets, presets } from "./presets.js";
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

describe("outlines for chrome", () => {
  it("draws a hairline box with no fill, and leaves padding and the query time as they are", () => {
    const css = themeCss({ ...defaultTheme, chrome: "outlines" });
    for (const [name, value] of Object.entries(CHROME_OUTLINES)) expect(css).toContain(`--sf-${name}: ${value};`);
    expect(css).toContain("--sf-chrome-pad: initial;");
    expect(css).toContain("--sf-chrome-meta: initial;");
    expect(parseTheme({ chrome: "outlines" }, defaultTheme).chrome).toBe("outlines");
    expect(applyThemeRequest({ chrome: "outlines" }, defaultTheme).theme.chrome).toBe("outlines");
  });
});

describe("a theme's data face", () => {
  it("is unset unless the theme asks for its display face, and then reaches charts too", () => {
    expect(themeCss({ ...defaultTheme, display: "mono" })).toContain("--sf-font-data: initial;");
    const log = { ...defaultTheme, display: "mono" as const, dataFace: "display" as const };
    expect(themeCss(log)).toContain(`--sf-font-data: ${DISPLAY_STACKS.mono.family};`);
    const axis = (echartsTheme(log, "light").valueAxis as { axisLabel: { fontFamily: string } }).axisLabel.fontFamily;
    expect(axis).toBe(DISPLAY_STACKS.mono.family);
    // With no display face there is nothing to set it in.
    expect(themeCss({ ...defaultTheme, dataFace: "display" })).toContain("--sf-font-data: initial;");
  });

  it("parses, is left out at its default, and is set and taken back by a request", () => {
    expect(parseTheme({ dataFace: "display" }, defaultTheme).dataFace).toBe("display");
    expect("dataFace" in parseTheme({ dataFace: "body" }, defaultTheme)).toBe(false);
    expect(() => parseTheme({ dataFace: "Papyrus" }, defaultTheme)).toThrow(/theme.dataFace must be one of/);
    const set = applyThemeRequest({ dataFace: "display" }, defaultTheme).theme;
    expect(set.dataFace).toBe("display");
    expect("dataFace" in applyThemeRequest({ dataFace: "body" }, set).theme).toBe(false);
    expect(applyThemeRequest({ dataFace: "loud" as never }, defaultTheme).problems).toHaveLength(1);
  });
});

describe("a tone for the colours beside the accent", () => {
  const chroma = (color: string) => Math.hypot(toOklab(color)[1], toOklab(color)[2]);
  // A grey accent has no hue to lead with, so these two take the nearest tested order in every tone, by design.
  const grey = builtInThemes.filter((theme) => isGreyAccent(theme.light.accent) || isGreyAccent(theme.dark.accent));
  const coloured = builtInThemes.filter((theme) => !grey.includes(theme));
  const modes = ["light", "dark"] as const;
  const lead = (theme: (typeof builtInThemes)[number], mode: "light" | "dark") => ensureContrast(ensureContrast(theme[mode].accent, theme[mode].background, MARK_CONTRAST), theme[mode].surface, MARK_CONTRAST);

  it("is thirteen built-in themes, two of them with a grey accent", () => {
    expect(builtInThemes).toHaveLength(13);
    expect(grey.map((theme) => theme.name)).toEqual(["Mono", "High contrast"]);
  });

  it("keeps the accent first and passes every series rule, in every tone, on every built-in theme with a coloured accent, light and dark", () => {
    for (const theme of coloured) {
      for (const tone of CHART_TONES) {
        const charts = chartColorsFrom(theme, tone);
        expect(chartColorsLedBy(theme, tone), `${theme.name} ${tone}`).toEqual(charts);
        for (const mode of modes) {
          const at = `${theme.name} ${tone} ${mode}`;
          const { series } = charts[mode];
          // The accent itself, or the step of it a mark can be seen in.
          expect(series[0], at).toBe(lead(theme, mode));
          expect(colorDistance(series[0]!, theme[mode].accent), at).toBeLessThan(8);
          expect(charts[mode].sequential, at).toBe(series[0]);
          expect(series.length, at).toBeGreaterThanOrEqual(4);
          for (const ground of [theme[mode].background, theme[mode].surface]) {
            expect(checkSeries(series, ground).filter((issue) => issue.severity === "error"), at).toEqual([]);
            // The accent, and every quiet colour, is a mark at 3:1 on the page and the pane. (A full hue is as it
            // is tested for the presets' panes, and may be fainter on a look's tinted pane: a warning, with a table.)
            for (const color of tone === "full" ? series.slice(0, 1) : series) expect(contrast(color, ground), `${at} ${color} on ${ground}`).toBeGreaterThanOrEqual(MARK_CONTRAST);
          }
          // No companion reads as the accent.
          for (const other of series.slice(1)) expect(colorDistance(series[0]!, other), `${at} ${other}`).toBeGreaterThanOrEqual(15);
        }
        // One series for one hue in both modes.
        expect(charts.light.series.length, `${theme.name} ${tone}`).toBe(charts.dark.series.length);
      }
    }
  });

  it("gives each look the tone it asks for: Broadsheet and Atlas are muted and lead with their own accent, not an orange", () => {
    const tones = { Broadsheet: "muted", Swiss: "ink", Zine: "full", Atlas: "muted", Logbook: "ink" } as const;
    expect(lookPresets.map((theme) => theme.name)).toEqual(Object.keys(tones));
    for (const theme of lookPresets) {
      const tone = tones[theme.name as keyof typeof tones];
      expect(theme.charts, theme.name).toEqual(chartColorsLedBy(theme, tone));
      for (const mode of modes) {
        expect(theme.charts[mode].series[0], `${theme.name} ${mode}`).toBe(lead(theme, mode));
        expect(theme.charts[mode].series, `${theme.name} ${mode}`).not.toEqual(chartColorsNear({ light: theme.light.accent, dark: theme.dark.accent })[mode].series);
      }
    }
    const broadsheet = lookPresets[0]!;
    expect([broadsheet.charts.light.series[0], broadsheet.charts.dark.series[0]]).toEqual(["#9E1B1B", "#E5847A"]);
    const atlas = lookPresets[3]!;
    expect([atlas.charts.light.series[0], atlas.charts.dark.series[0]]).toEqual(["#8A6A1F", "#CDAE6B"]);
  });

  it("a quiet tone is quiet on every look: no colour beside the accent is as strong as a full hue", () => {
    for (const theme of lookPresets) {
      for (const tone of ["muted", "ink"] as const) {
        const [full, quiet] = [chartColorsFrom(theme), chartColorsFrom(theme, tone)];
        for (const mode of modes) expect(Math.max(...quiet[mode].series.slice(1).map(chroma)), `${theme.name} ${tone} ${mode}`).toBeLessThan(Math.max(...full[mode].series.slice(1).map(chroma)) * 0.75);
      }
    }
  });

  it("a grey accent leads no charts: every tone gives the nearest tested order, and says so by giving nothing when asked", () => {
    for (const theme of grey) {
      for (const tone of CHART_TONES) {
        expect(chartColorsLedBy(theme, tone), `${theme.name} ${tone}`).toBeUndefined();
        const charts = chartColorsFrom(theme, tone);
        expect(charts, `${theme.name} ${tone}`).toEqual(chartColorsNear({ light: theme.light.accent, dark: theme.dark.accent }));
        for (const mode of modes) for (const ground of [theme[mode].background, theme[mode].surface]) expect(checkSeries(charts[mode].series, ground).filter((issue) => issue.severity === "error"), `${theme.name} ${tone} ${mode}`).toEqual([]);
      }
    }
  });

  it("a request for a tone on a theme with a grey accent is reported and leaves the theme's charts as they are", () => {
    for (const theme of grey) {
      for (const tone of CHART_TONES) {
        const report = applyThemeRequest({ chartTone: tone }, theme);
        expect(report.problems, `${theme.name} ${tone}`).toEqual(["This theme's accent is a grey, and chart colours in a tone lead with a coloured accent, so the chart tone was not used."]);
        expect(report.adjusted).toBeUndefined();
        expect(report.theme).toBe(theme);
      }
    }
    // By name too, as a document asks for it.
    expect(applyThemeRequest({ preset: "Mono", chartTone: "ink" }, defaultTheme)).toMatchObject({ theme: presets.find((preset) => preset.name === "Mono"), problems: [expect.stringContaining("accent is a grey")] });
    for (const theme of coloured) for (const tone of CHART_TONES) expect(applyThemeRequest({ chartTone: tone }, theme).problems, `${theme.name} ${tone}`).toEqual([]);
  });

  it("muted: every companion is quieter than the accent's own companions were", () => {
    for (const preset of coloured) {
      const [full, muted] = [chartColorsFrom(preset), chartColorsFrom(preset, "muted")];
      for (const mode of ["light", "dark"] as const) {
        const loudest = Math.max(...muted[mode].series.slice(1).map(chroma));
        expect(loudest, `${preset.name} ${mode}`).toBeLessThan(Math.max(...full[mode].series.slice(1).map(chroma)) * 0.75);
      }
    }
  });

  it("ink: where a grey can sit beside the accent, the second colour is one, and is not the text colour itself", () => {
    const sand = presets.find((preset) => preset.name === "Sand")!;
    const ink = chartColorsFrom(sand, "ink");
    for (const mode of ["light", "dark"] as const) {
      expect(chroma(ink[mode].series[1]!)).toBeLessThan(0.03);
      expect(colorDistance(ink[mode].series[1]!, sand[mode].text)).toBeGreaterThan(2);
    }
  });

  it("is asked for in a request, and an unknown tone changes nothing", () => {
    const sand = presets.find((preset) => preset.name === "Sand")!;
    const report = applyThemeRequest({ chartTone: "ink" }, sand);
    expect(report.problems).toEqual([]);
    expect(report.theme.charts).toEqual(chartColorsFrom(sand, "ink"));
    expect(applyThemeRequest({ chartTone: "neon" as never }, sand)).toMatchObject({ theme: sand, problems: [expect.stringContaining("chart tone")] });
  });
});

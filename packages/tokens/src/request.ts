import { CHART_TONES, type ChartTone, SERIES_ORDER_NAMES, type SeriesOrderName, chartColors, chartColorsLedBy, checkSeries, isGreyAccent } from "./charts.js";
import { contrast, isHex, normalizeHex } from "./color.js";
import { resolveColors } from "./derive.js";
import { builtInThemes, lookPresets, presetByName } from "./presets.js";
import { CHROMES, type Chrome, DATA_FACES, type DataFace, DENSITIES, type Density, DISPLAY_FACES, type DisplayFace, FONTS, type FontChoice, MODES, type Mode, RADIUS_MAX, RADIUS_MIN, type Theme, withAccent, withCharts } from "./theme.js";

/**
 * A change to the look of a page asked for in plain terms: by an agent, a
 * URL or a setting. Every part is optional; what is left out stays as it is.
 */
export interface ThemeRequest {
  /** A theme by name: a built-in one, e.g. "Aurora", or one the host adds (`ThemeRequestOptions.themes`). */
  preset?: string;
  mode?: Mode;
  /** A hex colour for buttons, links and selection. */
  accent?: string;
  radius?: number;
  font?: FontChoice;
  density?: Density;
  /** The face of headings and headline figures; "body" is the theme's own font. */
  display?: DisplayFace;
  /** "rules" draws figures, cards and tables with lines alone; "panes" gives each its box. */
  chrome?: Chrome;
  /** "display" sets labels, table cells and chart text in the display face; "body" in the theme's own font. */
  dataFace?: DataFace;
  /**
   * Chart colours led by the theme's own accent, with the colours beside it at full strength ("full"), quietened
   * ("muted"), or greys of the text first ("ink"). A quiet set holds fewer colours.
   */
  chartTone?: ChartTone;
  /** A named order of chart colours, e.g. "Aurora". */
  seriesOrder?: SeriesOrderName;
}

export interface ThemeRequestResult {
  theme: Theme;
  /** Set only when the request asked for a mode. */
  mode?: Mode;
  /** What was asked for but refused or adjusted, in words a person can read. */
  problems: string[];
  /**
   * The entries of `problems` that are adjustments, not refusals: that part of the request was applied, changed as
   * the entry says (an accent too faint for a background, moved until it can be seen). Set only when there is one.
   * A caller that turns a request with problems away keeps one whose problems are all here.
   */
  adjusted?: string[];
  /**
   * The modes an accent was moved for, when one was. Where a theme is drawn in one mode, an adjustment made only for
   * the other changes nothing a reader sees, and need not be said there.
   */
  adjustedModes?: ("light" | "dark")[];
}

export interface ThemeRequestOptions {
  /**
   * The host's own themes, chosen by name as the built-in presets are (a
   * company's brand themes, say). Each should come through `parseTheme`
   * first. A name a built-in preset has is never looked up here.
   */
  themes?: readonly Theme[];
}

/** The fields a theme request may carry, for an agent's tool or catalog description. */
export const THEME_REQUEST_FIELDS = {
  presets: builtInThemes.map((p) => p.name),
  /** The presets that are looks (a display face, lines or outlines, quiet charts): for a page that should read as a report. */
  looks: lookPresets.map((p) => p.name),
  modes: MODES,
  fonts: FONTS,
  densities: DENSITIES,
  displays: DISPLAY_FACES,
  chromes: CHROMES,
  dataFaces: DATA_FACES,
  chartTones: CHART_TONES,
  seriesOrders: SERIES_ORDER_NAMES,
  radius: [RADIUS_MIN, RADIUS_MAX],
} as const;

/**
 * Applies a request to a theme. Anything that is not understood, or that
 * would leave text or charts hard to read, is left out and reported: a
 * request can restyle a page but cannot make it unreadable.
 */
export function applyThemeRequest(request: ThemeRequest, current: Theme, options: ThemeRequestOptions = {}): ThemeRequestResult {
  const problems: string[] = [];
  const adjusted: string[] = [];
  let adjustedModes: ("light" | "dark")[] | undefined;
  const themes = options.themes ?? [];
  let theme = current;
  if (request.preset !== undefined) {
    const preset = typeof request.preset === "string" ? presetByName(request.preset, themes) : undefined;
    if (preset) theme = preset;
    else problems.push(`There is no theme called ${String(request.preset)}. Choose from ${themeNames(themes).join(", ")}.`);
  }
  if (request.accent !== undefined) {
    if (!isHex(request.accent)) problems.push("The accent must be a hex colour like #2F5BEA.");
    else {
      // An accent too faint for a background is moved in lightness until it can be seen there (`withAccent`), and
      // the person is told which colour is used in its place. It is refused only if even that cannot be seen.
      const next = withAccent(theme, request.accent);
      const modes = ["light", "dark"] as const;
      const unseen = modes.filter((m) => contrast(resolveColors(next[m]).accent, next[m].background) < 3);
      const moved = modes.filter((m) => next[m].accent !== normalizeHex(request.accent!));
      if (unseen.length > 0) problems.push(`That accent is too close to the ${unseen.join(" and ")} background to see, so it was not used.`);
      else {
        theme = next;
        if (moved.length > 0) {
          const used = moved.map((m) => next[m].accent);
          const said =
            moved.length === 1
              ? `That accent is too faint against the ${moved[0]} background, so ${used[0]} is used in its place there.`
              : used[0] === used[1]
                ? `That accent is too faint against the light and dark backgrounds, so ${used[0]} is used in its place.`
                : `That accent is too faint against the light and dark backgrounds, so ${used[0]} (light) and ${used[1]} (dark) are used in its place.`;
          problems.push(said);
          adjusted.push(said);
          adjustedModes = [...moved];
        }
      }
    }
  }
  if (request.radius !== undefined) {
    if (typeof request.radius !== "number" || !Number.isFinite(request.radius)) problems.push("The corner radius must be a number.");
    else theme = { ...theme, radius: Math.max(RADIUS_MIN, Math.min(RADIUS_MAX, Math.round(request.radius))) };
  }
  if (request.font !== undefined) {
    if (FONTS.includes(request.font)) theme = { ...theme, font: request.font };
    else problems.push(`The font must be one of ${FONTS.join(", ")}.`);
  }
  if (request.density !== undefined) {
    if (DENSITIES.includes(request.density)) theme = { ...theme, density: request.density };
    else problems.push(`The density must be one of ${DENSITIES.join(", ")}.`);
  }
  if (request.display !== undefined) {
    if (DISPLAY_FACES.includes(request.display)) {
      const { display: _was, ...rest } = theme;
      theme = request.display === "body" ? rest : { ...rest, display: request.display };
    } else problems.push(`The display face must be one of ${DISPLAY_FACES.join(", ")}.`);
  }
  if (request.chrome !== undefined) {
    if (CHROMES.includes(request.chrome)) {
      const { chrome: _was, ...rest } = theme;
      theme = request.chrome === "panes" ? rest : { ...rest, chrome: request.chrome };
    } else problems.push(`The chrome must be one of ${CHROMES.join(", ")}.`);
  }
  if (request.dataFace !== undefined) {
    if (DATA_FACES.includes(request.dataFace)) {
      const { dataFace: _was, ...rest } = theme;
      theme = request.dataFace === "body" ? rest : { ...rest, dataFace: request.dataFace };
    } else problems.push(`The data face must be one of ${DATA_FACES.join(", ")}.`);
  }
  if (request.chartTone !== undefined) {
    if (!CHART_TONES.includes(request.chartTone)) problems.push(`The chart tone must be one of ${CHART_TONES.join(", ")}.`);
    else {
      // Chart colours in a tone lead with the theme's accent. Where they cannot, the theme keeps the charts it has.
      const charts = chartColorsLedBy(theme, request.chartTone);
      const bad = charts === undefined || (["light", "dark"] as const).some((m) => checkSeries(charts[m].series, theme[m].surface).some((issue) => issue.severity === "error"));
      if (charts === undefined && (["light", "dark"] as const).some((m) => isGreyAccent(theme[m].accent))) problems.push("This theme's accent is a grey, and chart colours in a tone lead with a coloured accent, so the chart tone was not used.");
      else if (bad) problems.push("Chart colours in that tone cannot be told apart on this theme, so they were not used.");
      else theme = withCharts(theme, charts);
    }
  }
  if (request.seriesOrder !== undefined) {
    if (!SERIES_ORDER_NAMES.includes(request.seriesOrder)) problems.push(`The chart colours must be one of ${SERIES_ORDER_NAMES.join(", ")}.`);
    else {
      const charts = { light: chartColors(request.seriesOrder, "light"), dark: chartColors(request.seriesOrder, "dark") };
      const bad = (["light", "dark"] as const).some((m) => checkSeries(charts[m].series, theme[m].surface).some((issue) => issue.severity === "error"));
      if (bad) problems.push("Those chart colours cannot be told apart on this theme, so they were not used.");
      else theme = withCharts(theme, charts);
    }
  }
  let mode: Mode | undefined;
  if (request.mode !== undefined) {
    if (MODES.includes(request.mode)) mode = request.mode;
    else problems.push(`The mode must be one of ${MODES.join(", ")}.`);
  }
  // A named theme (built in or the host's) keeps its name only while it is unchanged.
  if (!builtInThemes.includes(theme) && !themes.includes(theme) && theme !== current) theme = { ...theme, name: "Custom" };
  return { theme, ...(mode ? { mode } : {}), problems, ...(adjusted.length > 0 ? { adjusted } : {}), ...(adjustedModes ? { adjustedModes } : {}) };
}

/** The names a request may choose from: the built-in presets, then the host's own themes whose names are not taken. */
export function themeNames(themes: readonly Theme[] = []): string[] {
  const names = builtInThemes.map((p) => p.name);
  for (const t of themes) if (!names.some((n) => n.toLowerCase() === t.name.toLowerCase())) names.push(t.name);
  return names;
}

import { ACCENT_ORDER, SERIES_ORDER_NAMES, type SeriesOrderName, THEME_SERIES_ORDERS, type ThemeSeriesOrder, VALUE_HUES, accentColors, chartColors, checkSeries, isValueHue } from "./charts.js";
import { contrast, isHex } from "./color.js";
import { resolveColors } from "./derive.js";
import { type TypefaceChoice, TYPEFACES, parseTypefaces } from "./fonts.js";
import { NEUTRALS, neutralGreys, withGreys } from "./neutral.js";
import { defaultTheme, presetByName, presets } from "./presets.js";
import { CORNERS, type Corners, DENSITIES, type Density, FONTS, type FontChoice, LAYOUTS, type Layout, MODES, type Mode, RADIUS_MAX, RADIUS_MIN, SCALES, type Theme, type TypeScale, withAccent, withAccentHue, withCharts } from "./theme.js";

/**
 * A change to the look of a page asked for in plain terms: by an agent, a
 * URL or a setting. Every part is optional; what is left out stays as it is.
 */
export interface ThemeRequest {
  /** A theme by name: a built-in one, e.g. "Aurora", or one the host adds (`ThemeRequestOptions.themes`). */
  preset?: string;
  mode?: Mode;
  /** For buttons, links and selection: one of the named hues (`teal`, `blue`, ...), or a hex colour. */
  accent?: string;
  radius?: number;
  font?: FontChoice;
  density?: Density;
  /** A named order of chart colours, e.g. "Aurora"; "Accent" leads with the accent, then a grey, so two series read "this, against the rest". */
  seriesOrder?: ThemeSeriesOrder;
  /** A typeface from `TYPEFACES`: one name for titles and text, or `{ display, body }`. Wins over `font`. */
  typeface?: TypefaceChoice;
  /** How far titles and headline figures stand above the text. Left out, "standard". */
  scale?: TypeScale;
  /** Tints the page's greys (background, panes, text): a name from `NEUTRALS` or a hex ground colour. The accent stays. */
  neutral?: string;
  /** "square" (0), "soft" (about 8) or "round" (about 16). Wins over `radius`. */
  corners?: Corners;
  /** "dashboard" (panes across the width), "editorial" (a report in a centred measure) or "landing" (spacious bands). */
  layout?: Layout;
}

export interface ThemeRequestResult {
  theme: Theme;
  /** Set only when the request asked for a mode. */
  mode?: Mode;
  /** What was asked for but refused or adjusted, in words a person can read. */
  problems: string[];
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
  presets: presets.map((p) => p.name),
  modes: MODES,
  fonts: FONTS,
  densities: DENSITIES,
  seriesOrders: THEME_SERIES_ORDERS,
  typefaces: TYPEFACES,
  scales: SCALES,
  neutrals: NEUTRALS,
  corners: Object.keys(CORNERS) as Corners[],
  layouts: LAYOUTS,
  radius: [RADIUS_MIN, RADIUS_MAX],
} as const;

/**
 * Applies a request to a theme. Anything that is not understood, or that
 * would leave text or charts hard to read, is left out and reported: a
 * request can restyle a page but cannot make it unreadable.
 */
export function applyThemeRequest(request: ThemeRequest, current: Theme, options: ThemeRequestOptions = {}): ThemeRequestResult {
  const problems: string[] = [];
  const themes = options.themes ?? [];
  let theme = current;
  if (request.preset !== undefined) {
    const preset = typeof request.preset === "string" ? presetByName(request.preset, themes) : undefined;
    if (preset) theme = preset;
    else problems.push(`There is no theme called ${String(request.preset)}. Choose from ${themeNames(themes).join(", ")}.`);
  }
  if (request.accent !== undefined) {
    if (!isValueHue(request.accent) && !isHex(request.accent)) problems.push(`The accent must be one of ${VALUE_HUES.join(", ")}, or a hex colour like #2F5BEA.`);
    else {
      const next = isValueHue(request.accent) ? withAccentHue(theme, request.accent) : withAccent(theme, request.accent);
      const faint = (["light", "dark"] as const).filter((m) => contrast(resolveColors(next[m]).accent, next[m].background) < 3);
      if (faint.length > 0) problems.push(`That accent is too close to the ${faint.join(" and ")} background to see, so it was not used.`);
      else theme = next;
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
  if (request.typeface !== undefined) {
    const parsed = parseTypefaces(request.typeface);
    problems.push(...parsed.problems);
    if (parsed.typeface.display || parsed.typeface.body) theme = { ...theme, typeface: parsed.typeface };
  }
  if (request.scale !== undefined) {
    if (SCALES.includes(request.scale)) theme = { ...theme, scale: request.scale };
    else problems.push(`The scale must be one of ${SCALES.join(", ")}.`);
  }
  if (request.layout !== undefined) {
    if (LAYOUTS.includes(request.layout)) theme = { ...theme, layout: request.layout };
    else problems.push(`The layout must be one of ${LAYOUTS.join(", ")}.`);
  }
  if (request.corners !== undefined) {
    if (typeof request.corners === "string" && Object.hasOwn(CORNERS, request.corners)) theme = { ...theme, radius: CORNERS[request.corners] };
    else problems.push(`The corners must be one of ${Object.keys(CORNERS).join(", ")}.`);
  }
  if (request.neutral !== undefined) {
    const result = neutralGreys(request.neutral);
    if ("problem" in result) problems.push(result.problem);
    else theme = withGreys(theme, result.greys);
  }
  if (request.density !== undefined) {
    if (DENSITIES.includes(request.density)) theme = { ...theme, density: request.density };
    else problems.push(`The density must be one of ${DENSITIES.join(", ")}.`);
  }
  // Chart colours that lead with the accent follow it when the accent changes.
  const followAccent = request.seriesOrder === undefined && (request.accent !== undefined || request.neutral !== undefined) && leadsWithAccent(current);
  if (request.seriesOrder !== undefined || followAccent) {
    const order = request.seriesOrder ?? ACCENT_ORDER;
    if (!THEME_SERIES_ORDERS.includes(order)) problems.push(`The chart colours must be one of ${THEME_SERIES_ORDERS.join(", ")}.`);
    else {
      const charts =
        order === ACCENT_ORDER
          ? { light: accentColors(theme.light.accent, "light"), dark: accentColors(theme.dark.accent, "dark") }
          : { light: chartColors(order as SeriesOrderName, "light"), dark: chartColors(order as SeriesOrderName, "dark") };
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
  if (!presets.includes(theme) && !themes.includes(theme) && theme !== current) theme = { ...theme, name: "Custom" };
  return { theme, ...(mode ? { mode } : {}), problems };
}

const REQUEST_KEYS = ["preset", "mode", "accent", "radius", "font", "density", "seriesOrder", "typeface", "scale", "neutral", "corners", "layout"] as const;

/**
 * Splits a request into what can be applied and what cannot, so a page can take the good fields and an agent be told of
 * the bad: each field is tried alone against the default theme. A typeface with one bad part keeps the good one. A
 * request that is not an object, or names a field there is not, is refused in words.
 */
export function checkThemeRequest(request: unknown, options: ThemeRequestOptions = {}): { request: ThemeRequest; problems: string[] } {
  if (request === null || typeof request !== "object" || Array.isArray(request)) return { request: {}, problems: [`A theme request is an object with any of ${REQUEST_KEYS.join(", ")}.`] };
  const problems: string[] = [];
  const kept: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(request)) {
    if (!(REQUEST_KEYS as readonly string[]).includes(key)) {
      problems.push(`A theme has no ${key}; use any of ${REQUEST_KEYS.join(", ")}.`);
      continue;
    }
    if (key === "typeface") {
      const parsed = parseTypefaces(value);
      problems.push(...parsed.problems);
      if (parsed.typeface.display || parsed.typeface.body) kept[key] = parsed.problems.length === 0 ? value : parsed.typeface;
      continue;
    }
    const result = applyThemeRequest({ [key]: value } as ThemeRequest, defaultTheme, options);
    if (result.problems.length > 0) problems.push(...result.problems);
    else kept[key] = value;
  }
  return { request: kept as ThemeRequest, problems };
}

/** Whether a theme's chart colours lead with its own accent and then a grey (the "Accent" order). */
export function leadsWithAccent(theme: Theme): boolean {
  return (["light", "dark"] as const).every((m) => {
    const [first, second] = theme.charts[m].series;
    return first?.toUpperCase() === theme[m].accent.toUpperCase() && second?.toUpperCase() === accentColors(theme[m].accent, m).series[1]!.toUpperCase();
  });
}

/** The names a request may choose from: the built-in presets, then the host's own themes whose names are not taken. */
export function themeNames(themes: readonly Theme[] = []): string[] {
  const names = presets.map((p) => p.name);
  for (const t of themes) if (!names.some((n) => n.toLowerCase() === t.name.toLowerCase())) names.push(t.name);
  return names;
}

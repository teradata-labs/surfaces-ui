import { contrast, ensureContrast, mixOklab, rgbChannels } from "./color.js";
import { GLASS, type ResolvedColors, type ResolvedTheme, resolveTheme } from "./derive.js";
import type { Theme } from "./theme.js";

/** Prefix of every CSS custom property this library defines. */
export const VAR_PREFIX = "--sf";

/** Smallest pressable size with a mouse (WCAG 2.2 AA, 2.5.8) and with a finger (2.5.5). */
export const TARGET_MIN = 24;
export const TARGET_MIN_TOUCH = 44;

/**
 * Timing for everything that moves. Fast answers a press or a hover; base
 * opens a menu or a popover; slow moves a sheet or a drawer. The spring
 * overshoots a little, for things that arrive; the rest ease out.
 *
 * Gummy is a damped spring (about 13% past, a little back, then still) over
 * `springy` milliseconds: a press springs back with it once released, a thumb
 * slides with it to the option picked, and a control that switches on or off
 * gives one soft squish. Where `linear()` easing is missing it falls back to a
 * cubic curve with a single overshoot.
 */
export const MOTION = {
  fast: 120,
  base: 200,
  slow: 320,
  ease: "cubic-bezier(0.2, 0, 0, 1)",
  easeOut: "cubic-bezier(0, 0, 0.2, 1)",
  spring: "cubic-bezier(0.34, 1.3, 0.64, 1)",
  springy: 520,
  gummy: "linear(0, 0.116, 0.366, 0.639, 0.867, 1.021, 1.103, 1.126, 1.113, 1.082, 1.047, 1.018, 0.998, 0.987, 0.984, 0.986, 0.99, 0.994, 0.998, 1, 1)",
  gummyFallback: "cubic-bezier(0.34, 1.45, 0.64, 1)",
  pressScale: 0.97,
} as const;

function colorVars(c: ResolvedColors): Record<string, string> {
  const vars: Record<string, string> = {
    "color-bg": c.background,
    "color-surface": c.surface,
    "color-surface-raised": c.surfaceRaised,
    "color-track": c.track,
    "color-text": c.text,
    "color-muted": c.muted,
    "color-accent": c.accent,
    "color-on-accent": c.onAccent,
    "color-accent-soft": c.accentSoft,
    "color-accent-text": c.accentText,
    "color-border": c.border,
    "color-border-strong": c.borderStrong,
    "color-focus": c.focus,
    "color-success": c.success,
    "color-warning": c.warning,
    "color-danger": c.danger,
    "color-info": c.info,
  };
  c.series.forEach((value, i) => {
    vars[`series-${i + 1}`] = value;
  });
  for (const [name, value] of Object.entries(c.hues)) vars[`hue-${name}`] = value;
  c.sequential.forEach((value, i) => {
    vars[`sequential-${i + 1}`] = value;
  });
  c.diverging.forEach((value, i) => {
    vars[`diverging-${i + 1}`] = value;
  });
  for (const [token, value] of Object.entries(c.code)) vars[`code-${token}`] = value;
  vars["color-divider"] = c.divider;
  vars["color-accent-hover"] = c.accentHover;
  vars["color-accent-pressed"] = c.accentPressed;
  const range = (name: string, values: readonly string[]) => values.forEach((value, i) => (vars[`${name}-${i + 1}`] = value));
  range("color-bg", c.bg);
  range("color-label", c.label);
  range("color-fill", c.fill);
  range("color-gray", c.gray);
  // Glass is assembled from channels, so the see-through amounts can be turned off in one place (see GLASS_FALLBACKS).
  vars["glass-tint"] = rgbChannels(c.glass.tint);
  vars["glass-dim-color"] = rgbChannels(c.glass.dim);
  vars["glass-edge-color"] = rgbChannels(c.glass.edge);
  vars["glass-edge-alpha"] = String(c.glass.edgeAlpha);
  vars["glass-highlight-alpha"] = String(c.glass.highlightAlpha);
  vars["glass-muted"] = c.glass.muted;
  vars["glass-shadow"] = c.glass.shadow;
  return vars;
}

/**
 * The glass layers, built from the per-mode channels above. Declared once,
 * whatever the mode, so the fallbacks below change them for every mode.
 */
function glassVars(): Record<string, string> {
  const p = VAR_PREFIX;
  return {
    "glass-alpha-regular": String(GLASS.regular),
    "glass-alpha-thick": String(GLASS.thick),
    "glass-alpha-clear": String(GLASS.clear),
    "glass-alpha-dim": String(GLASS.dim),
    "glass-blur": `${GLASS.blur}px`,
    "glass-saturate": `${GLASS.saturate}%`,
    "glass-regular": `rgb(var(${p}-glass-tint) / var(${p}-glass-alpha-regular))`,
    "glass-thick": `rgb(var(${p}-glass-tint) / var(${p}-glass-alpha-thick))`,
    "glass-clear": `rgb(var(${p}-glass-tint) / var(${p}-glass-alpha-clear))`,
    "glass-dim": `rgb(var(${p}-glass-dim-color) / var(${p}-glass-alpha-dim))`,
    "glass-edge": `rgb(var(${p}-glass-edge-color) / var(${p}-glass-edge-alpha))`,
    "glass-highlight": `rgb(255 255 255 / var(${p}-glass-highlight-alpha))`,
    "glass-filter": `blur(var(${p}-glass-blur)) saturate(var(${p}-glass-saturate))`,
  };
}

/**
 * When glass is turned off. Each keeps the edge and the layout, and only takes
 * away what is see-through: a person who asks for less transparency or more
 * contrast gets solid panes, forced colours get the system's own, and a
 * browser without backdrop blur gets panes nearly solid so text never sits
 * on raw content.
 */
const SOLID_GLASS = { "glass-alpha-regular": "1", "glass-alpha-thick": "1", "glass-alpha-clear": "1", "glass-blur": "0px", "glass-saturate": "100%" };
/** More contrast: glass is solid with a firm edge, and every pane and control draws its edge (`--sf-color-edge`). */
const MORE_CONTRAST = { ...SOLID_GLASS, "glass-edge-alpha": "0.6", "glass-highlight-alpha": "0", "color-edge": `var(${VAR_PREFIX}-color-border-strong)` };

function glassFallbacks(sel: string): string[] {
  const solid = SOLID_GLASS;
  const nearly = String(GLASS.fallback);
  return [
    `@supports not ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px))) {\n${block(sel, { "glass-alpha-regular": nearly, "glass-alpha-thick": nearly, "glass-alpha-clear": nearly })}\n}`,
    `@media (prefers-reduced-transparency: reduce) {\n${block(sel, solid)}\n}`,
    `@media (prefers-contrast: more) {\n${block(sel, MORE_CONTRAST)}\n}`,
    `@media (forced-colors: active) {\n${block(sel, { ...solid, "glass-shadow": "none" })}\n}`,
  ];
}

/**
 * The top of the type scale. Standard is the long-standing set of sizes, with the page's first title a little
 * larger. Compact tightens the top for dense tools. Bold lifts titles and headline figures far above the text: the
 * page title and the figure move with the width of the region they sit in (container units), the steps between
 * hold from a phone to a wide screen, and nothing falls under the body's own sizes.
 */
/**
 * Body, caption and lead sizes. The base is 16px (14px compact); `bold` sets body a pixel larger and keeps captions
 * from going under 14px, so supporting text grows with its headings. A small size is never under 13px (12px compact)
 * and the smallest never under 12px.
 */
function textSizes(t: ResolvedTheme): Record<string, string> {
  const bold = t.typeScale === "bold";
  const body = t.scale.fontSize + (bold ? 1 : 0);
  const xs = Math.max(bold ? 14 : 12, body - 3);
  const sm = Math.max(xs, body - 2);
  return {
    "font-size": `${body}px`,
    "font-size-sm": `${sm}px`,
    "font-size-xs": `${xs}px`,
    "font-size-lg": `${body + 2}px`,
    // A lead paragraph under a title: one step above body, a quarter above in bold.
    "font-size-lead": `${bold ? Math.round(body * 1.25) : body + 2}px`,
    // Table cells sit one step under body.
    "font-size-cell": `${Math.max(body - 1, 14)}px`,
    // The text of a table that has to give up a size to avoid scrolling, and a helper or summary line: never under 14px and 13px.
    "font-size-cell-small": `${Math.max(sm, 14)}px`,
    "font-size-note": `${Math.max(sm, 13)}px`,
  };
}

function titleSizes(t: ResolvedTheme): Record<string, string> {
  const f = t.scale.fontSize + (t.typeScale === "bold" ? 1 : 0);
  const steps = { standard: [4, 7, 11, 18], compact: [3, 5, 8, 14], bold: [6, 12, 20, 24] }[t.typeScale];
  const [title3, title2, title1, large] = steps as [number, number, number, number];
  const page = { standard: `${f + 14}px`, compact: `${f + 9}px`, bold: "clamp(34px, 4cqi + 16px, 60px)" }[t.typeScale];
  const figure = { standard: "28px", compact: "24px", bold: "clamp(32px, 2.6cqi + 12px, 44px)" }[t.typeScale];
  return {
    "font-size-title-3": `${f + title3}px`,
    "font-size-title-2": `${f + title2}px`,
    "font-size-title-1": `${f + title1}px`,
    "font-size-large-title": `${f + large}px`,
    // The first heading of a page, and the figure a Metric or Stat leads with.
    "font-size-page-title": page,
    "font-size-figure": figure,
  };
}

function sharedVars(t: ResolvedTheme): Record<string, string> {
  const u = t.scale.unit;
  return {
    "radius": `${t.radius}px`,
    "radius-sm": `${Math.round(t.radius / 2)}px`,
    "radius-lg": `${Math.round(t.radius * 1.5)}px`,
    "font": t.fontFamily,
    "font-mono": t.monoFamily,
    ...textSizes(t),
    // A type scale: caption, body, headline, then three title sizes. Weight and size carry hierarchy, so a heading needs no box.
    ...titleSizes(t),
    "font-weight-regular": "400",
    "font-weight-medium": "500",
    "font-weight-semibold": "600",
    "font-weight-bold": "700",
    "line-height": "1.45",
    "line-height-tight": "1.2",
    "letter-spacing-title": "-0.01em",
    // Titles and big figures in the display face when the theme names one. Left unset (`initial`) otherwise, so
    // `var(--sf-font-display, var(--sf-font))` follows whatever `--sf-font` is on the element it is read at, a host's own included.
    "font-display": t.displayFamily ?? "initial",
    "font-weight-display": t.display ? String(t.display.weight) : "initial",
    "letter-spacing-display": t.display?.tracking ?? "initial",
    // Small headings (chart and card titles, step names) in a condensed face: a size factor and tracking; unset (`initial`) for other faces.
    "heading-size": t.display?.smallSize ? String(t.display.smallSize) : "initial",
    "heading-tracking": t.display?.smallTracking ?? "initial",
    // Motion: short, eased, and gone for people who ask for none (see themeCss). A press answers at once and a sheet
    // settles with a little spring; nothing moves only to decorate.
    "duration-fast": `${MOTION.fast}ms`,
    "duration": `${MOTION.base}ms`,
    "duration-slow": `${MOTION.slow}ms`,
    "ease": MOTION.ease,
    "ease-out": MOTION.easeOut,
    "ease-spring": MOTION.spring,
    "duration-springy": `${MOTION.springy}ms`,
    "ease-gummy": MOTION.gummyFallback,
    "press-scale": String(MOTION.pressScale),
    // Concentric corners: an item inside a padded container takes the container's radius less the padding.
    "radius-xl": `${t.radius * 2}px`,
    "radius-full": "999px",
    "space-1": `${u}px`,
    "space-2": `${u * 2}px`,
    "space-3": `${u * 3}px`,
    "space-4": `${u * 4}px`,
    "space-6": `${u * 6}px`,
    "space-8": `${u * 8}px`,
    "control-height": `${t.scale.controlHeight}px`,
    // How tall a button, field or icon button is: follows density (32px comfortable, 24px compact). Controls use it with
    // max(--sf-target-min, ...), so on a touch screen they never go under the larger touch target.
    "control-size": `${t.scale.controlHeight - 4}px`,
    "row-height": `${t.scale.rowHeight}px`,
    // The weight of every icon's lines, on its 24 by 24 grid: about the weight of the text beside it at each size.
    "icon-stroke": "1.6",
    // WCAG 2.2 target size (2.5.8): nothing a person presses is smaller than this.
    "target-min": `${TARGET_MIN}px`,
  };
}

function block(selector: string, vars: Record<string, string>, extra = ""): string {
  const lines = Object.entries(vars).map(([k, v]) => `  ${VAR_PREFIX}-${k}: ${v};`);
  if (extra) lines.push(`  ${extra}`);
  return `${selector} {\n${lines.join("\n")}\n}`;
}

/** Variables as a flat map for one mode, e.g. for inline styles or tests. */
export function themeVars(theme: Theme, mode: "light" | "dark"): Record<string, string> {
  const resolved = resolveTheme(theme);
  const all = { ...sharedVars(resolved), ...glassVars(), ...colorVars(resolved[mode]) };
  return Object.fromEntries(Object.entries(all).map(([k, v]) => [`${VAR_PREFIX}-${k}`, v]));
}

/** A band of a page: a section or hero on a ground of its own, with every colour inside re-scoped to read on it. */
export const BAND_TONES = ["muted", "accent", "inverse"] as const;
export type BandTone = (typeof BAND_TONES)[number];

/**
 * An inverse band's palette (the other mode's), with the page's own button kept when it still shows against the band
 * (3:1), so a primary button is the same deep accent with white words on the page and in the band. Where it does not
 * (a deep accent on near-black), the button is the band's text colour with the band's ground as its words, which is
 * always readable, rather than dark words on a bright accent.
 */
function inverseColors(other: ResolvedColors, page: ResolvedColors): Record<string, string> {
  const vars = colorVars(other);
  if (contrast(page.accent, other.background) >= 3) {
    return { ...vars, "color-accent": page.accent, "color-on-accent": page.onAccent, "color-accent-hover": page.accentHover, "color-accent-pressed": page.accentPressed };
  }
  return {
    ...vars,
    "color-accent": other.text,
    "color-on-accent": other.background,
    "color-accent-hover": mixOklab(other.text, other.background, 0.12),
    "color-accent-pressed": mixOklab(other.text, other.background, 0.24),
  };
}

/**
 * The colour variables a band sets for itself, over a page in `mode`. Inside the band `--sf-color-bg` is its ground,
 * so text, links, buttons, cards and focus rings keep their contrast without each being restyled.
 * `muted` swaps the page's two grounds (the band takes the subtle surface, cards take the page's own);
 * `accent` is the accent tint with cards on the page's ground; `inverse` is the other mode's whole palette
 * (dark on a light page, light on a dark one), so it reads as a band in both.
 */
export function bandColors(theme: Theme, mode: "light" | "dark", tone: BandTone): Record<string, string> {
  const resolved = resolveTheme(theme);
  const c = resolved[mode];
  if (tone === "inverse") return inverseColors(resolved[mode === "light" ? "dark" : "light"], c);
  if (tone === "muted") return { "color-bg": c.surface, "color-surface": c.background, "color-bg-1": c.surface, "color-bg-2": c.background };
  return {
    "color-bg": c.accentSoft,
    "color-bg-1": c.accentSoft,
    "color-bg-2": c.background,
    "color-surface": c.background,
    "color-muted": ensureContrast(c.muted, c.accentSoft, 4.5),
    "color-label-2": ensureContrast(c.label[1], c.accentSoft, 4.5),
    "color-focus": ensureContrast(c.focus, c.accentSoft, 3),
  };
}

function bandBlocks(theme: Theme, sel: string): string[] {
  const out: string[] = [];
  const scheme = (tone: BandTone, mode: "light" | "dark") => (tone === "inverse" ? `color-scheme: ${mode === "light" ? "dark" : "light"};` : "");
  // The page's own rules carry no weight of their own (`:where`), so a themed region inside a page of the other mode (a
  // light surface on a dark page) wins by its selector: a band there takes that region's palette, not the page's.
  const page = (selector: string) => (sel === ":root" ? `:where(${selector})` : selector);
  for (const tone of BAND_TONES) out.push(block(`${page(sel)} [data-band="${tone}"]`, bandColors(theme, "light", tone), scheme(tone, "light")));
  out.push(`@media (prefers-color-scheme: dark) {\n${BAND_TONES.map((tone) => block(`${page(`${sel}:not([data-theme="light"])`)} [data-band="${tone}"]`, bandColors(theme, "dark", tone), scheme(tone, "dark"))).join("\n")}\n}`);
  for (const tone of BAND_TONES) out.push(block(`${page(`${sel}[data-theme="dark"]`)} [data-band="${tone}"]`, bandColors(theme, "dark", tone), scheme(tone, "dark")));
  return out;
}

export interface ThemeCssOptions {
  /**
   * Element the variables are set on. Defaults to `:root`. Use a class or
   * attribute selector to theme one region of a page.
   */
  selector?: string;
}

/**
 * CSS that defines every `--sf-*` variable for a theme.
 *
 * Light values apply by default and dark values follow the system setting.
 * Setting `data-theme="light"` or `data-theme="dark"` on the scoped element
 * forces a mode regardless of the system.
 */
export function themeCss(theme: Theme, options: ThemeCssOptions = {}): string {
  const sel = options.selector ?? ":root";
  const resolved = resolveTheme(theme);
  const light = colorVars(resolved.light);
  const dark = colorVars(resolved.dark);
  return [
    block(sel, { ...sharedVars(resolved), ...glassVars(), "color-edge": "transparent", ...light }, "color-scheme: light;"),
    `@media (prefers-color-scheme: dark) {\n${block(`${sel}:not([data-theme="light"])`, dark, "color-scheme: dark;")}\n}`,
    block(`${sel}[data-theme="dark"]`, dark, "color-scheme: dark;"),
    ...bandBlocks(theme, sel),
    `@media (pointer: coarse) {\n${block(sel, { "target-min": `${TARGET_MIN_TOUCH}px` })}\n}`,
    ...glassFallbacks(sel),
    // A theme that asks for more contrast gets it whatever the person's own setting, after the fallbacks so it wins.
    ...(resolved.contrast === "more" ? [block(sel, MORE_CONTRAST)] : []),
    `@supports (transition-timing-function: linear(0, 1)) {\n${block(sel, { "ease-gummy": MOTION.gummy })}\n}`,
    // 2.3.3: no movement for people who ask for none. Durations go to zero, so anything timed to them ends at once,
    // and a press no longer shrinks.
    `@media (prefers-reduced-motion: reduce) {\n${block(sel, { "duration-fast": "0ms", "duration": "0ms", "duration-slow": "0ms", "duration-springy": "0ms", "press-scale": "1" })}\n}`,
  ].join("\n\n");
}

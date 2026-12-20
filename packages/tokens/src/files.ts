import { VAR_PREFIX, themeVars } from "./css.js";
import { defaultTheme } from "./presets.js";
import type { Theme } from "./theme.js";

/**
 * Outputs of the theme for tools that are not this library: Tailwind, shadcn/ui
 * (and anything else that reads its variable names), and design-token tools
 * (Style Dictionary, Figma plugins, native apps). The bridges hold no values:
 * they point at the `--sf-*` variables, which a theme stylesheet (a preset's
 * file, `themeCss` or `ThemeProvider`) sets, so they follow the theme as it
 * changes, dark mode, density and scoped themes included.
 */

/** A file name for a theme: its name in lower case, words joined by hyphens ("High contrast" is `high-contrast`). */
export function themeFileName(theme: Pick<Theme, "name">): string {
  return theme.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "theme";
}

/** The variable names every theme sets, without the `--sf-` prefix, in a stable order. */
function names(): string[] {
  return Object.keys(themeVars(defaultTheme, "light")).map((k) => k.slice(VAR_PREFIX.length + 1));
}

const isColorName = (name: string) => /^(color-|series-|sequential-|diverging-|code-)/.test(name) || name === "glass-muted";
/** Glass layers that are colours with alpha, and so work as Tailwind colours. */
const GLASS_COLORS = ["glass-regular", "glass-thick", "glass-clear", "glass-dim", "glass-edge"];

/** The Tailwind v4 theme variable for one `--sf-*` name, or undefined when Tailwind has no place for it. */
function tailwindName(name: string): string | undefined {
  if (isColorName(name)) return `--color-sf-${name.replace(/^color-/, "")}`;
  if (GLASS_COLORS.includes(name)) return `--color-sf-${name}`;
  if (name === "glass-shadow") return "--shadow-sf-glass";
  if (name === "radius" || name.startsWith("radius-")) return `--radius-sf${name.slice("radius".length)}`;
  if (name.startsWith("space-")) return `--spacing-sf-${name.slice("space-".length)}`;
  if (name === "control-size") return "--spacing-sf-control";
  if (name === "row-height") return "--spacing-sf-row";
  if (name === "target-min") return "--spacing-sf-target";
  if (name === "font") return "--font-sf";
  if (name === "font-mono") return "--font-sf-mono";
  if (name === "font-heading") return "--font-sf-heading";
  if (name === "font-size" || name.startsWith("font-size-")) return `--text-sf${name.slice("font-size".length)}`;
  if (name.startsWith("font-weight-")) return `--font-weight-sf-${name.slice("font-weight-".length)}`;
  if (name === "line-height" || name.startsWith("line-height-")) return `--leading-sf${name.slice("line-height".length)}`;
  if (name === "letter-spacing-title") return "--tracking-sf-title";
  if (name === "ease" || name.startsWith("ease-")) return `--ease-sf${name.slice("ease".length)}`;
  return undefined;
}

/**
 * A Tailwind v4 stylesheet that names the theme's variables as Tailwind
 * theme values, each under `sf`: `bg-sf-bg-2`, `text-sf-label-1`,
 * `border-sf-border`, `fill-sf-series-3`, `rounded-sf`, `p-sf-3`,
 * `h-sf-control`, `font-sf`, `font-sf-heading`, `text-sf-title-2`, `font-sf-semibold`,
 * `ease-sf-out`, `shadow-sf-glass`. Written with `@theme inline`, so a
 * utility reads the `--sf-*` variable where it is used and follows the theme
 * live. It sets no values: load a theme stylesheet too.
 */
export function tailwindCss(): string {
  const lines = names().flatMap((name) => {
    const tw = tailwindName(name);
    return tw ? [`  ${tw}: var(${VAR_PREFIX}-${name});`] : [];
  });
  lines.push(`  --color-sf-edge: var(${VAR_PREFIX}-color-edge, transparent);`);
  return [
    "/* Surfaces UI theme for Tailwind v4: @surfaces-ui/tokens/tailwind.css. Values come from the --sf-* variables, */",
    "/* so load a theme too (@surfaces-ui/tokens/css/<preset>.css, themeCss or ThemeProvider). Generated; do not edit. */",
    "@theme inline {",
    ...lines,
    "}",
    "",
  ].join("\n");
}

/**
 * The variable names shadcn/ui uses (and with it many component libraries
 * built on Radix or Base UI), each pointed at the Surfaces UI variable that
 * plays the same part, chosen so every pair that is text on a ground keeps
 * the contrast the theme promises.
 */
export const SHADCN_VARIABLES: Readonly<Record<string, string>> = {
  "background": "color-bg",
  "foreground": "color-text",
  "card": "color-surface",
  "card-foreground": "color-text",
  "popover": "color-bg",
  "popover-foreground": "color-text",
  "primary": "color-accent",
  "primary-foreground": "color-on-accent",
  "secondary": "color-fill-2",
  "secondary-foreground": "color-text",
  "muted": "color-surface",
  "muted-foreground": "color-muted",
  "accent": "color-surface-raised",
  "accent-foreground": "color-text",
  "destructive": "color-danger",
  // Danger reaches 4.5:1 on the page colour, and contrast runs both ways.
  "destructive-foreground": "color-bg",
  "border": "color-border",
  "input": "color-border-strong",
  "ring": "color-focus",
  "radius": "radius",
  "chart-1": "series-1",
  "chart-2": "series-2",
  "chart-3": "series-3",
  "chart-4": "series-4",
  "chart-5": "series-5",
  "sidebar": "color-surface",
  "sidebar-foreground": "color-text",
  "sidebar-primary": "color-accent",
  "sidebar-primary-foreground": "color-on-accent",
  "sidebar-accent": "color-surface-raised",
  "sidebar-accent-foreground": "color-text",
  "sidebar-border": "color-border",
  "sidebar-ring": "color-focus",
};

export interface ShadcnCssOptions {
  /**
   * Where the names are declared. Defaults to `:root, [data-sf-scope]`, the
   * page and every region `ThemeProvider` themes on its own, since a variable
   * that points at another takes the value where it is declared.
   */
  selector?: string;
}

/**
 * A stylesheet that sets shadcn/ui's variables from the Surfaces UI theme. It
 * replaces the `:root` and `.dark` blocks of a shadcn `globals.css`; keep its
 * `@theme inline` block. Dark mode then follows the Surfaces UI theme (system,
 * or `data-theme`), not a `.dark` class.
 */
export function shadcnCss(options: ShadcnCssOptions = {}): string {
  const selector = options.selector ?? ":root, [data-sf-scope]";
  const lines = Object.entries(SHADCN_VARIABLES).map(([name, sf]) => `  --${name}: var(${VAR_PREFIX}-${sf});`);
  return [
    "/* shadcn/ui variables from the Surfaces UI theme: @surfaces-ui/tokens/shadcn.css. Load a theme too. Generated; do not edit. */",
    `${selector} {`,
    ...lines,
    "}",
    "",
  ].join("\n");
}

/** One token in the Design Tokens Format Module (2025.10). */
export interface DesignToken {
  $type: string;
  $value: unknown;
  $extensions?: Record<string, unknown>;
}
export interface DesignTokenGroup {
  [name: string]: DesignToken | DesignTokenGroup | string | undefined;
  $description?: string;
}

const px = (value: string) => ({ value: Number.parseFloat(value), unit: "px" });

function srgb(hex: string) {
  const h = hex.replace("#", "");
  const channel = (i: number) => Math.round((Number.parseInt(h.slice(i, i + 2), 16) / 255) * 10000) / 10000;
  return { colorSpace: "srgb", components: [channel(0), channel(2), channel(4)], hex: `#${h.slice(0, 6).toUpperCase()}` };
}

/** The design token for one `--sf-*` value, or undefined for what has no token type (glass built from other variables). */
function designToken(name: string, value: string): { group: string; token: DesignToken } | undefined {
  const ext = { "com.surfaces-ui": { cssVariable: `${VAR_PREFIX}-${name}` } };
  const token = (group: string, $type: string, $value: unknown) => ({ group, token: { $type, $value, $extensions: ext } });
  if (/^#[0-9a-f]{6}$/i.test(value)) return token("color", "color", srgb(value));
  if (name === "font" || name === "font-mono" || name === "font-heading") return token("font", "fontFamily", value.split(",").map((f) => f.trim().replace(/^"|"$/g, "")));
  if (name.startsWith("font-weight-")) return token("font", "fontWeight", Number(value));
  if (name === "line-height" || name.startsWith("line-height-") || name === "press-scale" || name === "icon-stroke") return token(name === "press-scale" || name === "icon-stroke" ? "misc" : "font", "number", Number(value));
  if (/^-?\d+(\.\d+)?ms$/.test(value)) return token("motion", "duration", { value: Number.parseFloat(value), unit: "ms" });
  const bezier = /^cubic-bezier\(([^)]+)\)$/.exec(value);
  if (bezier) return token("motion", "cubicBezier", bezier[1]!.split(",").map(Number));
  if (/^-?\d+(\.\d+)?px$/.test(value)) return token(name.startsWith("font-size") ? "font" : "size", "dimension", px(value));
  return undefined;
}

/**
 * A theme as design tokens (the W3C Design Tokens Format Module, 2025.10), for
 * Style Dictionary, Figma plugins and native apps: `color.light` and
 * `color.dark` hold every colour, and `size`, `font`, `motion` and `misc`
 * what both modes share. Each token is named as its CSS variable without
 * `--sf-` and says which variable it is in `$extensions["com.surfaces-ui"]`.
 * Values are those of the theme as drawn; prefers-contrast and the other
 * settings a page answers are not tokens.
 */
export function designTokens(theme: Theme): DesignTokenGroup {
  const out: DesignTokenGroup = {
    $description: `Surfaces UI theme "${theme.name}". Generated by @surfaces-ui/tokens; do not edit.`,
    color: { light: {}, dark: {} },
  };
  const group = (path: string[]): DesignTokenGroup => {
    let at = out;
    for (const key of path) at = (at[key] ??= {}) as DesignTokenGroup;
    return at;
  };
  for (const mode of ["light", "dark"] as const) {
    for (const [variable, value] of Object.entries(themeVars(theme, mode))) {
      const name = variable.slice(VAR_PREFIX.length + 1);
      const made = designToken(name, value);
      if (!made) continue;
      if (made.group === "color") group(["color", mode])[name.replace(/^color-/, "")] = made.token;
      else if (mode === "light") group([made.group])[name] = made.token;
    }
  }
  return out;
}

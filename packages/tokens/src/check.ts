import { checkSeries } from "./charts.js";
import { contrast } from "./color.js";
import { resolveTheme } from "./derive.js";
import type { Theme } from "./theme.js";

export interface ThemeIssue {
  /** "error": text or a control falls short of WCAG 2.2 AA. "warning": acceptable with care (the message says how). */
  severity: "error" | "warning";
  /** The mode it is in; left out for what is the same in both, such as fonts. */
  mode?: "light" | "dark";
  message: string;
}

/**
 * Checks a theme the way the built-in presets are tested, so a theme a team
 * writes for itself gets the same promise: text at 4.5:1 on the page and on
 * panes, text on the accent at 4.5:1, focus at 3:1, and chart colours that
 * can be told apart. Most levels are derived to pass whatever the palette, so
 * what fails is nearly always a colour the theme chose itself (its text, the
 * text on its accent, its chart colours).
 */
export function checkTheme(theme: Theme): ThemeIssue[] {
  const resolved = resolveTheme(theme);
  const issues: ThemeIssue[] = [];
  for (const mode of ["light", "dark"] as const) {
    const c = resolved[mode];
    const need = (fg: string, bg: string, ratio: number, what: string) => {
      const got = contrast(fg, bg);
      if (got < ratio) issues.push({ severity: "error", mode, message: `${what} is ${got.toFixed(2)}:1, under ${ratio}:1.` });
    };
    need(c.text, c.background, 4.5, "Text on the background");
    need(c.text, c.surface, 4.5, "Text on the surface");
    need(c.muted, c.background, 4.5, "Muted text on the background");
    need(c.muted, c.surface, 4.5, "Muted text on the surface");
    need(c.onAccent, c.accent, 4.5, "Text on the accent (onAccent)");
    need(c.focus, c.background, 3, "The focus ring on the background");
    const body = contrast(c.text, c.background);
    if (body >= 4.5 && body < 7) issues.push({ severity: "warning", mode, message: "Text on the background is under 7:1; every built-in preset reaches 7:1." });
    for (const issue of checkSeries(c.series, c.surface)) issues.push({ severity: issue.severity, mode, message: `Chart colours: ${issue.message}` });
  }
  // A face no list names is downloaded for nothing; usually a family name spelt two ways.
  const lists = [theme.typeface?.body, theme.typeface?.heading, theme.typeface?.code].filter(Boolean).join(",").toLowerCase();
  for (const face of theme.typeface?.faces ?? []) {
    if (!lists.includes(face.family.toLowerCase())) {
      issues.push({ severity: "warning", message: `The font file for "${face.family}" is loaded, but no font list in the typeface names it.` });
    }
  }
  return issues;
}

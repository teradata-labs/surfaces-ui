import { contrast, ensureContrast, fromOklab, isHex, luminance, mixOklab, normalizeHex, toOklab } from "./color.js";
import { resolveColors } from "./derive.js";
import type { Palette, Theme } from "./theme.js";

/** Named grounds for a page's greys: the hue the page's background, surfaces and text lean toward. */
export const NEUTRALS = ["cool", "warm", "slate", "stone", "sage", "plum", "pure"] as const;
export type NeutralName = (typeof NEUTRALS)[number];

/**
 * The hue (OKLCH degrees) and strength of each named ground. A neutral is a tint of grey: no ground is stronger
 * (in OKLCH chroma) than the strongest grey a preset has, about 0.0085, so the page reads as near-white or
 * near-black with a trace of hue and a card still reads as grey.
 */
const TINTS: Record<NeutralName, { hue: number; chroma: number }> = {
  cool: { hue: 250, chroma: 0.0035 },
  warm: { hue: 85, chroma: 0.0075 },
  slate: { hue: 250, chroma: 0.0072 },
  stone: { hue: 70, chroma: 0.0055 },
  sage: { hue: 150, chroma: 0.0065 },
  plum: { hue: 330, chroma: 0.006 },
  pure: { hue: 0, chroma: 0 },
};

/** The most chroma any derived grey takes, from a hex ground too. */
const MAX_CHROMA = 0.0085;

export type Greys = Pick<Palette, "background" | "surface" | "text" | "muted">;

/** A colour in OKLCH, with chroma lowered until the hue survives the sRGB gamut (a strong blue at near white would turn cyan). */
function oklch(L: number, C: number, hue: number): string {
  const rad = (hue * Math.PI) / 180;
  for (let c = C; ; c *= 0.8) {
    const hex = fromOklab([L, c * Math.cos(rad), c * Math.sin(rad)]);
    const [, a, b] = toOklab(hex);
    const drift = Math.abs((((Math.atan2(b, a) - rad) * 180) / Math.PI + 540) % 360 - 180);
    if (c < 0.0005 || Math.hypot(a, b) < 0.0015 || drift < 25) return hex;
  }
}

/** One mode's greys in a hue: a page, a pane a step toward the text, text and secondary text, each moved until it reads. */
function greysIn(mode: "light" | "dark", hue: number, chroma: number, ground?: string): Greys {
  const dark = mode === "dark";
  const background = ground ?? oklch(dark ? 0.15 : 0.985, chroma, hue);
  const text0 = oklch(dark ? 0.95 : 0.22, chroma, hue);
  const surface = mixOklab(background, text0, dark ? 0.07 : 0.045);
  const text = ensureContrast(text0, surface, 7);
  const muted0 = oklch(dark ? 0.74 : 0.45, chroma, hue);
  const muted = ensureContrast(ensureContrast(muted0, background, 4.5), surface, 4.5);
  return { background: normalizeHex(background), surface: normalizeHex(surface), text: normalizeHex(text), muted: normalizeHex(muted) };
}

export type NeutralResult = { greys: { light: Greys; dark: Greys } } | { problem: string };

/**
 * The greys of a page for a named ground or a hex colour, both modes. A hex ground is kept as the background of
 * the mode it suits (a light colour for light, a dark one for dark) and the other mode takes its hue. A ground that
 * cannot carry text at 7:1 and secondary text at 4.5:1 is refused in words.
 */
export function neutralGreys(neutral: unknown): NeutralResult {
  const named = typeof neutral === "string" ? NEUTRALS.find((n) => n === neutral.trim().toLowerCase()) : undefined;
  const refusal = { problem: `The neutral must be one of ${NEUTRALS.join(", ")}, or a hex ground colour like #F4EFE6.` };
  let light: Greys;
  let dark: Greys;
  if (named) {
    const { hue, chroma } = TINTS[named];
    light = greysIn("light", hue, chroma, named === "pure" ? "#FFFFFF" : undefined);
    dark = greysIn("dark", hue, chroma, named === "pure" ? "#0A0A0A" : undefined);
  } else if (isHex(neutral)) {
    const ground = normalizeHex(neutral);
    const [, a, b] = toOklab(ground);
    const hue = (Math.atan2(b, a) * 180) / Math.PI;
    const chroma = Math.min(Math.hypot(a, b), MAX_CHROMA);
    if (luminance(ground) > 0.2) {
      light = greysIn("light", hue, chroma, ground);
      dark = greysIn("dark", hue, chroma);
    } else {
      dark = greysIn("dark", hue, chroma, ground);
      light = greysIn("light", hue, chroma);
    }
    for (const [mode, g] of [["light", light], ["dark", dark]] as const) {
      const c = resolveColors({ ...g, accent: g.text, onAccent: g.background });
      const readable = contrast(g.text, g.background) >= 7 && contrast(g.text, g.surface) >= 4.5 && contrast(c.muted, g.background) >= 4.5 && contrast(c.muted, g.surface) >= 4.5;
      if (!readable) return { problem: `Text cannot be read at a comfortable contrast on ${ground} in the ${mode} mode, so that ground was not used. Choose a lighter or a darker one.` };
    }
  } else return refusal;
  return { greys: { light, dark } };
}

/**
 * The theme with these greys in place of its own, keeping its accent: an accent that no longer shows against the
 * new page (3:1) is moved just far enough, and the words on it are checked too.
 */
export function withGreys(theme: Theme, greys: { light: Greys; dark: Greys }): Theme {
  const apply = (palette: Palette, g: Greys): Palette => {
    let accent = ensureContrast(palette.accent, g.background, 3);
    const onAccent = contrast(palette.onAccent, accent) >= 4.5 ? palette.onAccent : contrast("#FFFFFF", accent) >= contrast("#000000", accent) ? "#FFFFFF" : "#000000";
    accent = normalizeHex(accent);
    return { ...palette, ...g, accent, onAccent };
  };
  return { ...theme, name: "Custom", light: apply(theme.light, greys.light), dark: apply(theme.dark, greys.dark) };
}

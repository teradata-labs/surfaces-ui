import { toOklab } from "@surfaces-ui/tokens";

/** How far apart two hues are, in degrees (0 to 180), in OKLab. A grey has no hue and is far from every one. */
function hueGap(a: string, b: string): number {
  const [, a1, b1] = toOklab(a);
  const [, a2, b2] = toOklab(b);
  if (Math.hypot(a1, b1) < 0.04 || Math.hypot(a2, b2) < 0.04) return 180;
  const gap = Math.abs((Math.atan2(b1, a1) - Math.atan2(b2, a2)) * (180 / Math.PI)) % 360;
  return gap > 180 ? 360 - gap : gap;
}

/** Hues this close to the alert colour read as it: a series in one looks like a warning on the same chart. */
const ALERT_GAP = 20;

/**
 * The theme's categorical colours for a series nobody coloured: without the one that reads as the alert colour, which a
 * reference line or a bar past a limit may be drawn in, so a plain series is never mistaken for "bad". The order of
 * the others is kept, and a series that was given a slot by number (`slot`) still counts in the full list. Never fewer than two.
 */
export function calmSeries(series: readonly string[], alert: string): string[] {
  const calm = series.filter((colour) => hueGap(colour, alert) > ALERT_GAP);
  return calm.length >= 2 ? calm : [...series];
}

/** Words that name the period a chart compares against: "Previous year", "Last quarter", "Prior", "Baseline". */
const EARLIER = /\b(prev|previous|prior|last|compar\w*|baseline|earlier|before)\b|^(py|ly)$/i;

/**
 * Of exactly two series, the one that is the earlier period to compare against, if the split looks like that: two years
 * (2025, 2026), or one named like a previous period. It is drawn in neutral grey and first, so the current one stands in the theme's lead colour.
 */
export function earlierSeries(keys: readonly string[]): string | undefined {
  if (keys.length !== 2) return undefined;
  if (keys.every((key) => /^(19|20)\d{2}$/.test(key.trim()))) return [...keys].sort((a, b) => Number(a) - Number(b))[0];
  const named = keys.filter((key) => EARLIER.test(key));
  return named.length === 1 ? named[0] : undefined;
}

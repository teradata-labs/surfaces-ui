import { contrast, ensureContrast, luminance, mixOklab } from "@surfaces-ui/tokens";

/** The least contrast text needs against its ground (WCAG 2.2 AA, normal size). */
export const TEXT_CONTRAST = 4.5;

const reads = (ink: string, fill: string, ratio: number): number => {
  try {
    return contrast(ink, fill);
  } catch {
    return 0;
  }
};

/**
 * The text colour that reads on `fill` at `ratio` (4.5:1 by default), made from the theme's own text and surface colours,
 * never a colour written here. Whichever of the two reads better as it is wins; where neither reaches the ratio (a mid-tone
 * fill, such as the accent) the darker one is moved toward the darkest that colour can be, or the lighter toward the lightest,
 * just far enough, and the smaller move wins. A fill that is not a hex colour gives `undefined`: the label goes elsewhere,
 * or is left out. So a fill gets a label colour that reads, and it is never one a reader has to strain for.
 */
export function inkOn(fill: string | undefined, candidates: readonly string[], ratio = TEXT_CONTRAST): string | undefined {
  if (!fill) return undefined;
  let best: string | undefined;
  let bestRatio = 0;
  for (const candidate of candidates) {
    const seen = reads(candidate, fill, ratio);
    if (seen >= ratio && seen > bestRatio) {
      best = candidate;
      bestRatio = seen;
    }
  }
  if (best) return best;
  const sorted = [...candidates].sort((a, b) => luminance(a) - luminance(b));
  const dark = sorted[0];
  const light = sorted[sorted.length - 1];
  if (!dark || !light || dark === light) return undefined;
  // The extremes of the two colours, found by asking for a ratio nothing can reach against the other end.
  const darkest = ensureContrast(dark, light, 99);
  const lightest = ensureContrast(light, dark, 99);
  for (let step = 1; step <= 10; step++) {
    const t = step / 10;
    const options = [mixOklab(dark, darkest, t), mixOklab(light, lightest, t)].filter((ink) => reads(ink, fill, ratio) >= ratio);
    if (options.length > 0) return options.sort((a, b) => reads(b, fill, ratio) - reads(a, fill, ratio))[0];
  }
  return undefined;
}

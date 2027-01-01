import { VAR_PREFIX, themeVars } from "./css.js";
import { defaultTheme } from "./presets.js";

/** One thing in a page's markup that will not follow the theme. */
export interface TokenUseProblem {
  kind: "colour" | "length" | "variable" | "class" | "font";
  /** What was written. */
  found: string;
  /** What is wrong and what to write in its place. */
  message: string;
}

export interface TokenUseOptions {
  /** Variables of the host's own that markup may also use (`--sf-figure-size`, one the page itself defines). */
  allow?: readonly string[];
}

const KNOWN = new Set(Object.keys(themeVars(defaultTheme, "light")));
/** Variables a host or a component sets that are not the theme's own, named in the styling guide. */
const HOST_VARIABLES = ["figure-size", "sticky-top"].map((name) => `${VAR_PREFIX}-${name}`);

const COLOUR_WORDS = "black|white|red|green|blue|gray|grey|silver|navy|teal|orange|purple|yellow|pink|maroon|olive|lime|aqua|fuchsia|gold|crimson|indigo|violet|coral|salmon|tomato|khaki|beige|ivory|tan|brown|cyan|magenta|whitesmoke|gainsboro|lightgray|lightgrey|darkgray|darkgrey|dimgray|dimgrey|slategray|slategrey";
const COLOUR_VALUE = new RegExp(`#[0-9a-fA-F]{3,8}\\b|\\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\\([^)]*\\)|(?<![-\\w])(?:${COLOUR_WORDS})(?![-\\w(])`, "g");
/** Properties whose value is a colour somewhere in it. */
const COLOUR_PROPERTY = /^(?:color|background(?:-color)?|border(?:-(?:top|right|bottom|left|block|inline)(?:-(?:start|end))?)?(?:-color)?|outline(?:-color)?|fill|stroke|box-shadow|text-shadow|text-decoration(?:-color)?|caret-color|accent-color|column-rule(?:-color)?)$/;
/** Properties whose lengths must come from the scale. */
const SCALE_PROPERTY = /^(?:margin|padding|gap|row-gap|column-gap|border-radius|font-size|inset)(?:-(?:top|right|bottom|left|block|inline)(?:-(?:start|end))?)?$|^border-(?:top|bottom|start|end)-(?:left|right|start|end)-radius$/;
// One way to read a number (digits, then perhaps a fraction, or a fraction alone), so a long run of digits is read once.
const LENGTH = /(?<![\w.#-])(\d+(?:\.\d+)?|\.\d+)(px|rem|em|pt)\b/g;
const DECLARATION = /(?<![\w-])([a-z][a-z-]*)\s*:\s*([^;{}"<>]+)/g;

const unique = (problems: TokenUseProblem[]) => [...new Map(problems.map((problem) => [`${problem.kind} ${problem.found}`, problem])).values()];

/** The text with every stretch from `open` to the next `close` left out (to the end, when it is never closed). */
function without(text: string, open: string, close: string): string {
  const lower = text.toLowerCase();
  let kept = "";
  let at = 0;
  for (;;) {
    const start = lower.indexOf(open, at);
    if (start < 0) return kept + text.slice(at);
    kept += text.slice(at, start);
    const end = lower.indexOf(close, start + open.length);
    if (end < 0) return kept;
    at = end + close.length;
  }
}

/**
 * What in a page's own HTML and CSS will not follow the theme: a colour written out, a gap or a text size in px, a
 * `--sf-` variable the theme does not have, a `.sf-` class styled or used, a font named outright. It reads text and
 * draws nothing, so it runs anywhere, and each problem says what to write in its place so it can go back to whoever
 * wrote the markup. An empty list means the markup takes its look from the theme; it says nothing about whether the
 * page is a good one. A hairline (`1px`) and `0` pass. Lengths in a media or container query pass: a breakpoint is
 * not a gap.
 */
export function checkTokenUse(markup: string, options: TokenUseOptions = {}): TokenUseProblem[] {
  const allowed = new Set([...KNOWN, ...HOST_VARIABLES, ...(options.allow ?? [])]);
  const problems: TokenUseProblem[] = [];
  // A variable the markup declares for itself (`--card-gap: var(--sf-space-4)`) is its own to use.
  // Scripts and comments are not styling. They are cut by position, not by pattern: the text is only read here, never
  // drawn, so nothing is being made safe, and a walk is linear whatever the markup holds.
  const text = without(without(without(markup, "<script", "</script>"), "/*", "*/"), "<!--", "-->");
  for (const [found] of text.matchAll(new RegExp(`${VAR_PREFIX}-[a-z0-9-]+`, "g"))) {
    if (!allowed.has(found)) problems.push({ kind: "variable", found, message: `The theme has no variable ${found}. Use one the design file lists.` });
  }
  for (const [found] of text.matchAll(/\.sf-[a-z0-9-]+|class\s*=\s*"[^"]*\bsf-[a-z0-9-]+/g)) {
    problems.push({ kind: "class", found: found.replace(/^class\s*=\s*"/, "").trim(), message: "The .sf- classes are the library's own and may change. Give the element a class of your own and style it with variables." });
  }
  for (const [, property, value] of text.matchAll(DECLARATION)) {
    if (!property || !value || property.startsWith("-")) continue;
    if (COLOUR_PROPERTY.test(property)) {
      for (const [found] of value.matchAll(COLOUR_VALUE)) {
        if (/^(?:transparent|currentcolor|inherit)$/i.test(found)) continue;
        problems.push({ kind: "colour", found: `${property}: ${found}`, message: `A colour written out does not change with the theme or in dark mode. Use a colour variable, such as var(${VAR_PREFIX}-color-text) or var(${VAR_PREFIX}-color-surface).` });
      }
    }
    if (SCALE_PROPERTY.test(property)) {
      for (const [found, amount] of value.matchAll(LENGTH)) {
        if (Number(amount) === 0 || found === "1px") continue;
        const instead = property === "font-size" ? `a text size, such as var(${VAR_PREFIX}-font-size-lg)` : property.includes("radius") ? `var(${VAR_PREFIX}-radius)` : `a step of the spacing scale, such as var(${VAR_PREFIX}-space-4)`;
        problems.push({ kind: "length", found: `${property}: ${found}`, message: `A length written out does not follow the theme's density. Use ${instead}.` });
      }
    }
    if (property === "font-family" && !/var\(/.test(value) && !/^\s*inherit\s*$/.test(value)) {
      problems.push({ kind: "font", found: `font-family: ${value.trim()}`, message: `A font named outright ignores the theme's faces. Use var(${VAR_PREFIX}-font), var(${VAR_PREFIX}-font-display) or var(${VAR_PREFIX}-font-mono).` });
    }
  }
  return unique(problems);
}

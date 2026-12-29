import { VAR_PREFIX, themeVars } from "./css.js";
import type { Theme } from "./theme.js";

/**
 * The variables a page's own markup is written with, each with what it is for. A short list on purpose: the file is
 * read on every call, so a variable is here only if plain markup needs it. Every name is checked against `themeVars`
 * by a test, so the file cannot name a variable the theme does not write.
 */
const ROLES: Record<"colors" | "typography" | "spacing" | "rounded" | "sizes", [name: string, role: string][]> = {
  colors: [
    ["color-bg", "the page"],
    ["color-surface", "a card or panel on the page"],
    ["color-surface-raised", "something raised on a card"],
    ["color-text", "text"],
    ["color-muted", "secondary text: captions, labels, help"],
    ["color-accent", "the fill of the one primary action"],
    ["color-on-accent", "text on the accent fill"],
    ["color-accent-text", "a link, or text in the accent colour"],
    ["color-accent-soft", "a quiet tint behind a callout or a selected item"],
    ["color-border", "the edge of a field or a box"],
    ["color-divider", "a rule between rows or sections"],
    ["color-focus", "the focus outline"],
    ["color-success", "text or a mark that says good"],
    ["color-warning", "text or a mark that says take care"],
    ["color-danger", "text or a mark that says wrong"],
    ["color-info", "text or a mark that says note"],
  ],
  typography: [
    ["font", "the body face"],
    ["font-display", "headings and headline figures"],
    ["font-mono", "code and figures in columns"],
    ["font-size-xs", "the smallest label"],
    ["font-size-sm", "a caption"],
    ["font-size", "body text"],
    ["font-size-lg", "a lead paragraph"],
    ["font-size-title-3", "a small heading"],
    ["font-size-title-2", "a section heading"],
    ["font-size-title-1", "a page heading"],
    ["font-size-large-title", "a headline or a headline figure"],
    ["font-weight-regular", "body"],
    ["font-weight-medium", "a label"],
    ["font-weight-semibold", "a heading"],
    ["line-height", "body text"],
    ["line-height-tight", "headings and figures"],
  ],
  spacing: [
    ["space-half", "the smallest gap"],
    ["space-1", ""],
    ["space-2", ""],
    ["space-3", ""],
    ["space-4", "the usual gap and padding"],
    ["space-6", ""],
    ["space-8", "between sections"],
  ],
  rounded: [
    ["radius-sm", "a chip or a tag"],
    ["radius", "a field, a button, a card"],
    ["radius-lg", "a large panel"],
    ["radius-full", "a pill or a dot"],
  ],
  sizes: [
    ["target-min", "the least height and width of anything pressed"],
    ["control-size", "the height of a button or a field"],
  ],
};

/** Every variable the design file names, as CSS writes it (`--sf-color-text`). */
export const DESIGN_FILE_VARIABLES: readonly string[] = Object.values(ROLES).flatMap((group) => group.map(([name]) => `${VAR_PREFIX}-${name}`));

const yamlValue = (value: string) => (/^[#\d-]/.test(value) && !/[,"]/.test(value) ? `"${value}"` : JSON.stringify(value));

/**
 * A theme written as a design file an agent reads before it writes plain HTML: the DESIGN.md format (YAML tokens in
 * front, then prose in a fixed order of sections), with each token named after the CSS variable that holds it. For a
 * small request no component does the work of (a heading and two paragraphs, a callout, three figures the caller
 * already has), where a component catalog would be far more input than the answer. Anything that reads data, takes
 * input or draws a chart is still a component's job, and the file says so. Check what comes back with
 * `checkTokenUse`: a file is guidance, and only a check holds.
 */
export function designFile(theme: Theme): string {
  const vars = themeVars(theme, "light");
  const group = (key: keyof typeof ROLES) => ROLES[key].map(([name]) => `  ${name}: ${yamlValue(String(vars[`${VAR_PREFIX}-${name}`]))}`);
  const list = (key: keyof typeof ROLES) => ROLES[key].map(([name, role]) => `- \`var(${VAR_PREFIX}-${name})\`${role ? `: ${role}` : ""}`);
  return [
    "---",
    "version: alpha",
    `name: ${JSON.stringify(theme.name)}`,
    "colors:",
    ...group("colors"),
    "typography:",
    ...group("typography"),
    "spacing:",
    ...group("spacing"),
    "rounded:",
    ...group("rounded"),
    "---",
    "",
    `# ${theme.name}`,
    "",
    "## Overview",
    "",
    `Each token above is a CSS variable the page already defines: \`colors.color-text\` is \`var(${VAR_PREFIX}-color-text)\`. Write the variable, never its value. The values above are the light theme's and are there to be read, not copied: they change with the theme and between light and dark, and only the variable follows.`,
    "",
    "Write plain HTML with one `<style>` block: no script, no framework, no web fonts, no images of your own. The look is quiet: near-neutral surfaces, one accent, hierarchy from size and weight.",
    "",
    "## Colors",
    "",
    ...list("colors"),
    "",
    "## Typography",
    "",
    ...list("typography"),
    "",
    "## Layout",
    "",
    ...list("spacing"),
    ...list("sizes"),
    "",
    "Lay out with flex or grid and `gap`. Let columns wrap (`repeat(auto-fit, minmax(min(100%, 16rem), 1fr))`) and give nothing a fixed width.",
    "",
    "## Shapes",
    "",
    ...list("rounded"),
    "",
    "## Do's and Don'ts",
    "",
    "- Do take every colour, font, text size, gap, padding and corner from a variable above.",
    `- Don't write a colour of your own in any form: no hex, \`rgb()\`, \`hsl()\`, \`oklch()\` or colour name.`,
    "- Don't write a length in px, rem or em for a gap, a margin, padding, a corner or a text size. A hairline of `1px` is the one exception.",
    `- Don't write a \`${VAR_PREFIX}-\` variable that is not listed above, and don't style a \`.sf-\` class.`,
    "- Don't put a box inside a box, and don't add a shadow.",
    "- Don't draw a chart, a table of data, a form or any control here. Those are components; ask for the component.",
    "- Do use real headings in order (`h1`, `h2`, `h3`), and say in words anything a colour says.",
    "",
  ].join("\n");
}

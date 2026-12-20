import { readFileSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { checkTheme } from "./check.js";
import { themeCss } from "./css.js";
import { designTokens, shadcnCss, tailwindCss } from "./files.js";
import { defaultTheme, presetByName, presets } from "./presets.js";
import { type ThemeRequest, applyThemeRequest } from "./request.js";
import { type Theme, parseFontFamily, parseTheme } from "./theme.js";

const HELP = `surfaces-tokens: theme files for Surfaces UI

Usage
  surfaces-tokens css [theme.json] [options]     the --sf-* variables for a theme
  surfaces-tokens tokens [theme.json] [options]  the theme as design tokens (W3C format, JSON)
  surfaces-tokens check [theme.json] [options]   check a theme for contrast and chart colours
  surfaces-tokens tailwind                       the Tailwind v4 bridge
  surfaces-tokens shadcn [--selector sel]        the shadcn/ui bridge
  surfaces-tokens presets                        list the built-in themes

A theme starts from a preset (Ink unless --preset says), then theme.json (a Theme, or any part of one),
then the options below. css and tokens refuse a theme with contrast errors; check lists every issue.

Options
  --preset <name>        a built-in theme to start from
  --accent <#hex>        the accent, moved until it is visible on the page in both modes
  --radius <px>          corner radius, 0 to 28
  --font <name>          system, rounded, serif or mono
  --font-family <list>   your own body font, a CSS font-family list ("Acme Sans"); --font is its fallback
  --heading-family <list>  your own font for headings and titles
  --code-family <list>   your own font for code
  --density <name>       comfortable or compact
  --series-order <name>  the order of chart colours, e.g. Classic
  --name <text>          the theme's name
  --selector <css>       where the variables are set (css, shadcn); default :root
  --out <file>           write here instead of to standard output
`;

export interface CliResult {
  code: number;
  stdout: string;
  stderr: string;
}

/** Runs the command line with no side effects but reading files, so it can be tested. */
export function runCli(argv: string[], readFile: (path: string) => string = (p) => readFileSync(p, "utf8")): CliResult {
  const err: string[] = [];
  let parsed;
  try {
    parsed = parseArgs({
      args: argv,
      allowPositionals: true,
      options: {
        preset: { type: "string" },
        accent: { type: "string" },
        radius: { type: "string" },
        font: { type: "string" },
        density: { type: "string" },
        "font-family": { type: "string" },
        "heading-family": { type: "string" },
        "code-family": { type: "string" },
        "series-order": { type: "string" },
        name: { type: "string" },
        selector: { type: "string" },
        out: { type: "string" },
        help: { type: "boolean", short: "h" },
      },
    });
  } catch (e) {
    return { code: 2, stdout: "", stderr: `${(e as Error).message}\n\n${HELP}` };
  }
  const { values, positionals } = parsed;
  const [command, file] = positionals;
  if (values.help || !command) return { code: command || values.help ? 0 : 2, stdout: HELP, stderr: "" };

  if (command === "tailwind") return { code: 0, stdout: tailwindCss(), stderr: "" };
  if (command === "shadcn") return { code: 0, stdout: shadcnCss(values.selector ? { selector: values.selector } : {}), stderr: "" };
  if (command === "presets") return { code: 0, stdout: `${presets.map((p) => p.name).join("\n")}\n`, stderr: "" };
  if (!["css", "tokens", "check"].includes(command)) return { code: 2, stdout: "", stderr: `Unknown command "${command}".\n\n${HELP}` };

  let theme: Theme = defaultTheme;
  try {
    if (values.preset !== undefined) {
      const preset = presetByName(values.preset);
      if (!preset) return { code: 2, stdout: "", stderr: `No preset named "${values.preset}". The presets: ${presets.map((p) => p.name).join(", ")}.\n` };
      theme = preset;
    }
    if (file) theme = parseTheme(JSON.parse(readFile(file)), theme);
  } catch (e) {
    return { code: 2, stdout: "", stderr: `${file ?? "theme"}: ${(e as Error).message}\n` };
  }
  const request: ThemeRequest = {};
  if (values.accent !== undefined) request.accent = values.accent;
  if (values.radius !== undefined) request.radius = Number(values.radius);
  if (values.font !== undefined) request.font = values.font as ThemeRequest["font"];
  if (values.density !== undefined) request.density = values.density as ThemeRequest["density"];
  if (values["series-order"] !== undefined) request.seriesOrder = values["series-order"] as ThemeRequest["seriesOrder"];
  if (Object.keys(request).length > 0) {
    const applied = applyThemeRequest(request, theme);
    theme = applied.theme;
    // A problem here is an option refused or adjusted; the theme is still sound, so say so and go on.
    for (const p of applied.problems) err.push(`note: ${p}`);
  }
  const families = { body: values["font-family"], heading: values["heading-family"], code: values["code-family"] };
  if (Object.values(families).some((v) => v !== undefined)) {
    try {
      const typeface = { ...theme.typeface };
      for (const [key, value] of Object.entries(families)) {
        if (value !== undefined) typeface[key as "body"] = parseFontFamily(value, `--${key === "body" ? "font" : key}-family`);
      }
      theme = { ...theme, name: "Custom", typeface };
    } catch (e) {
      return { code: 2, stdout: "", stderr: `${(e as Error).message}\n` };
    }
  }
  if (values.name !== undefined) theme = { ...theme, name: values.name };

  const issues = checkTheme(theme);
  for (const i of issues) err.push(`${i.severity}${i.mode ? ` (${i.mode})` : ""}: ${i.message}`);
  const errors = issues.filter((i) => i.severity === "error").length;
  const stderr = err.length ? `${err.join("\n")}\n` : "";
  if (command === "check") return { code: errors ? 1 : 0, stdout: errors ? "" : `"${theme.name}" passes.\n`, stderr };
  if (errors) return { code: 1, stdout: "", stderr: `${stderr}Not written: fix the errors above, or run check to see them all.\n` };
  const stdout = command === "css" ? `/* Surfaces UI theme "${theme.name}". Generated by @surfaces-ui/tokens; do not edit. */\n${themeCss(theme, values.selector ? { selector: values.selector } : {})}\n` : `${JSON.stringify(designTokens(theme), null, 2)}\n`;
  return { code: 0, stdout, stderr };
}

/** The `--out` option, read before running, so main can write the file. */
function outOf(argv: string[]): string | undefined {
  const i = argv.findIndex((a) => a === "--out" || a.startsWith("--out="));
  if (i < 0) return undefined;
  return argv[i]!.includes("=") ? argv[i]!.slice("--out=".length) : argv[i + 1];
}

/** Runs the command line for this process: what `surfaces-tokens` does. */
export function main(): void {
  const argv = process.argv.slice(2);
  const result = runCli(argv);
  if (result.stderr) process.stderr.write(result.stderr);
  const out = outOf(argv);
  if (result.stdout) {
    if (out && result.code === 0 && !argv.includes("check")) writeFileSync(out, result.stdout);
    else process.stdout.write(result.stdout);
  }
  process.exitCode = result.code;
}


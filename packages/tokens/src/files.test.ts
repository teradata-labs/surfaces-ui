import { describe, expect, it } from "vitest";
import { checkTheme } from "./check.js";
import { runCli } from "./cli.js";
import { themeVars } from "./css.js";
import { SHADCN_VARIABLES, designTokens, shadcnCss, tailwindCss, themeFileName } from "./files.js";
import { defaultTheme, presets } from "./presets.js";

const vars = themeVars(defaultTheme, "light");

describe("checkTheme", () => {
  it("passes every preset with no errors", () => {
    for (const preset of presets) expect(checkTheme(preset).filter((i) => i.severity === "error"), preset.name).toEqual([]);
  });

  it("reports text a theme chose that does not reach 4.5:1, by mode", () => {
    const pale = { ...defaultTheme, light: { ...defaultTheme.light, text: "#999999" } };
    const errors = checkTheme(pale).filter((i) => i.severity === "error");
    expect(errors.length).toBeGreaterThan(0);
    expect(errors.every((i) => i.mode === "light")).toBe(true);
    expect(errors[0]!.message).toMatch(/Text on the background is \d\.\d\d:1, under 4\.5:1/);
  });
});

describe("theme files", () => {
  it("names files from theme names", () => {
    expect(presets.map(themeFileName)).toEqual(["ink", "aurora", "sand", "berry", "harbor", "moss", "mono", "high-contrast"]);
    expect(themeFileName({ name: "  ACME Brand 2! " })).toBe("acme-brand-2");
  });

  it("gives Tailwind every colour, under sf, pointing at the variable", () => {
    const css = tailwindCss();
    expect(css).toMatch(/^@theme inline \{$/m);
    for (const name of Object.keys(vars).filter((n) => /^--sf-(color-|series-|sequential-|diverging-|code-)/.test(n))) {
      expect(css).toContain(`--color-sf-${name.slice("--sf-".length).replace(/^color-/, "")}: var(${name});`);
    }
    expect(css).toContain("--radius-sf: var(--sf-radius);");
    expect(css).toContain("--spacing-sf-3: var(--sf-space-3);");
    expect(css).toContain("--spacing-sf-control: var(--sf-control-size);");
    // The bridge holds no values, so it follows whichever theme is loaded.
    expect(css).not.toMatch(/#[0-9a-f]{6}/i);
  });

  it("points every shadcn variable at a variable the theme sets, on the page and on scoped themes", () => {
    for (const sf of Object.values(SHADCN_VARIABLES)) expect(vars).toHaveProperty(`--sf-${sf}`);
    const css = shadcnCss();
    expect(css).toContain(":root, [data-sf-scope] {");
    expect(css).toContain("--primary: var(--sf-color-accent);");
    expect(shadcnCss({ selector: ".app" })).toContain(".app {");
  });

  it("writes design tokens that hold the same values as the CSS, in both modes", () => {
    const tokens = designTokens(defaultTheme) as any;
    for (const mode of ["light", "dark"] as const) {
      const css = themeVars(defaultTheme, mode);
      for (const [name, token] of Object.entries<any>(tokens.color[mode])) {
        expect(token.$type).toBe("color");
        expect(token.$value.hex).toBe(css[token.$extensions["com.surfaces-ui"].cssVariable]);
        expect(token.$extensions["com.surfaces-ui"].cssVariable.replace(/^--sf-(color-)?/, "")).toBe(name);
      }
    }
    expect(tokens.color.light["bg-1"].$value.components).toHaveLength(3);
    expect(tokens.size.radius.$value).toEqual({ value: defaultTheme.radius, unit: "px" });
    expect(tokens.motion.ease.$type).toBe("cubicBezier");
    expect(tokens.font["font-weight-bold"].$value).toBe(700);
  });
});

describe("surfaces-tokens", () => {
  const files: Record<string, string> = {
    "brand.json": JSON.stringify({ name: "Brand", radius: 4 }),
    "pale.json": JSON.stringify({ light: { ...defaultTheme.light, text: "#999999" } }),
    "broken.json": "{",
  };
  const run = (...args: string[]) => runCli(args, (p) => {
    if (!(p in files)) throw new Error("not found");
    return files[p]!;
  });

  it("writes CSS for a preset with changes, moving an accent until it is visible", () => {
    const r = run("css", "--preset", "harbor", "--accent", "#FFFF00", "--name", "Acme");
    expect(r.code).toBe(0);
    expect(r.stdout).toContain('theme "Acme"');
    expect(r.stdout).toContain("--sf-color-accent:");
    // Yellow is moved darker on the light page; on the dark page it is already visible.
    const light = r.stdout.slice(0, r.stdout.indexOf("}"));
    expect(light).toContain("--sf-color-accent:");
    expect(light).not.toContain("--sf-color-accent: #FFFF00;");
  });

  it("starts from a theme file and scopes to a selector", () => {
    const r = run("css", "brand.json", "--selector", ".brand");
    expect(r.code).toBe(0);
    expect(r.stdout).toContain(".brand {");
    expect(r.stdout).toContain("--sf-radius: 4px;");
  });

  it("refuses a theme with contrast errors, and check lists them", () => {
    const css = run("css", "pale.json");
    expect(css.code).toBe(1);
    expect(css.stdout).toBe("");
    expect(css.stderr).toContain("error (light): Text on the background");
    expect(run("check", "pale.json").code).toBe(1);
    expect(run("check", "--preset", "Aurora").code).toBe(0);
  });

  it("writes design tokens and the bridges, and says what is wrong with bad input", () => {
    expect(JSON.parse(run("tokens", "--preset", "Moss").stdout).color.dark).toBeDefined();
    expect(run("tailwind").stdout).toBe(tailwindCss());
    expect(run("shadcn").stdout).toBe(shadcnCss());
    expect(run("presets").stdout.split("\n")).toContain("High contrast");
    expect(run("css", "--preset", "Nope").stderr).toContain('No preset named "Nope"');
    expect(run("css", "broken.json").code).toBe(2);
    expect(run("paint").code).toBe(2);
  });
});

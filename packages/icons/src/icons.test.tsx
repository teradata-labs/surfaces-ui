import fs from "node:fs";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { themeVars, presets } from "@surfaces-ui/tokens";
import { describe, expect, it } from "vitest";
import { generate, lucideLicense, LUCIDE_VERSION, parts, readIcons } from "../scripts/generate.mjs";
import { MEANINGS } from "../scripts/meanings.mjs";
import { ICONS } from "./all.js";
import { ICON_GROUPS } from "./groups.js";
import { ICON_INFO } from "./info.js";
import { searchIcons } from "./search.js";
import type { IconDrawing, IconNode } from "./drawing.js";
import { bounds, pathPoints } from "./geometry.js";
import { Icon, ICON_STROKE, isIconName } from "./Icon.js";
import { ICON_NAMES } from "./names.js";
import * as entry from "./index.js";

const root = path.resolve(import.meta.dirname, "..");
const drawings = ICON_NAMES.map((name) => ICONS[name]);
const own = ICON_NAMES.filter((name) => ICON_INFO[name].source === "surfaces");

/** The padding every drawing keeps: the middle of its lines stays inside 2 and 22. */
const PAD = 2;
/** Lucide drawings that go past the padding, and by how much at most. Ours never do. */
const PAST_PADDING: Record<string, number> = {
  // A rounded end that Lucide lets out by a hair.
  key: 0.04,
};
/** Lucide drawings with filled dots, where an outline would close up. Ours never fill. */
const FILLED_DOTS = ["key", "scatter-chart", "tag", "theme"];

const past = ({ nodes }: IconDrawing) => {
  const b = bounds(nodes);
  return Math.max(PAD - b.left, PAD - b.top, b.right - (24 - PAD), b.bottom - (24 - PAD), 0);
};
const isDot = ([tag, a]: IconNode) => tag === "circle" && a.r === ".5" && a.fill === "currentColor";

describe("the drawing rules", () => {
  it("keeps every line inside the 24 by 24 grid with 2 of padding, but for the exceptions listed", () => {
    const over = Object.fromEntries(drawings.map((d) => [d.name, Math.ceil(past(d) * 100) / 100]).filter(([, by]) => (by as number) > 0.02));
    expect(over).toEqual(PAST_PADDING);
    for (const name of Object.keys(over)) expect(ICON_INFO[name as keyof typeof ICON_INFO].source, name).toBe("lucide");
  });

  it("is drawn from geometry only: no colour, weight, cap, join, dash, transform or class of its own", () => {
    const geometry = /^(d|cx|cy|r|rx|ry|x|y|x1|y1|x2|y2|width|height|points)$/;
    for (const { name, nodes } of drawings) {
      for (const node of nodes) {
        for (const key of Object.keys(node[1])) expect(geometry.test(key) || (key === "fill" && isDot(node)), `${name}: ${key}`).toBe(true);
        expect(JSON.stringify(node[1]), name).not.toMatch(/#|rgb|hsl|oklch|url\(|var\(/i);
      }
    }
  });

  it("is outline only, but for the dots listed", () => {
    const filled = drawings.filter((d) => d.nodes.some(([, a]) => a.fill)).map((d) => d.name);
    expect(filled).toEqual(FILLED_DOTS);
    for (const name of filled) expect(ICON_INFO[name as keyof typeof ICON_INFO].source, name).toBe("lucide");
  });

  it("has unique names, in the form names take, each a drawing of its own", () => {
    expect(new Set(ICON_NAMES).size).toBe(ICON_NAMES.length);
    for (const name of ICON_NAMES) expect(name).toMatch(/^[a-z]+(-[a-z]+)*$/);
    const same = new Map<string, string>();
    for (const { name, nodes } of drawings) {
      const body = JSON.stringify(nodes);
      expect(same.get(body), `${name} is the same drawing as ${same.get(body)}`).toBeUndefined();
      same.set(body, name);
    }
    expect(ICON_NAMES.length - own.length).toBeLessThanOrEqual(200);
  });

  it("fills the grid as Lucide does, so ours are neither smaller nor larger beside them", () => {
    for (const name of own) {
      const b = bounds(ICONS[name].nodes);
      const [w, h] = [b.right - b.left, b.bottom - b.top];
      expect(Math.max(w, h), name).toBeGreaterThanOrEqual(17);
      // In the middle of the grid, to half a unit each way.
      expect(Math.abs((b.left + b.right) / 2 - 12), name).toBeLessThanOrEqual(1);
      expect(Math.abs((b.top + b.bottom) / 2 - 12), name).toBeLessThanOrEqual(1);
    }
  });
});

describe("Icon", () => {
  const markup = drawings.map((d) => renderToStaticMarkup(<Icon icon={d} />));

  it("draws every icon from either source at one weight, in the text colour, with round caps and joins", () => {
    for (const [i, html] of markup.entries()) {
      const name = ICON_NAMES[i]!;
      const svg = /^<svg[^>]*>/.exec(html)![0];
      for (const part of ['viewBox="0 0 24 24"', 'fill="none"', 'stroke="currentColor"', 'stroke-linecap="round"', 'stroke-linejoin="round"', `stroke-width="${ICON_STROKE}"`, `style="stroke-width:var(--sf-icon-stroke, ${ICON_STROKE})"`]) {
        expect(svg, name).toContain(part);
      }
      // Lucide's default weight of 2 reaches nothing, and no part sets a weight of its own.
      expect(html.slice(svg.length), name).not.toContain("stroke");
      expect(html, name).not.toContain('stroke-width="2"');
    }
  });

  it("takes its weight from the theme, between 1.6 and 1.75", () => {
    for (const theme of Object.values(presets)) for (const mode of ["light", "dark"] as const) expect(themeVars(theme, mode)["--sf-icon-stroke"]).toBe(String(ICON_STROKE));
    expect(ICON_STROKE).toBeGreaterThanOrEqual(1.6);
    expect(ICON_STROKE).toBeLessThanOrEqual(1.75);
  });

  it("is hidden unless it says something", () => {
    expect(markup[0]).toContain('aria-hidden="true"');
    const labelled = renderToStaticMarkup(<Icon icon={ICONS["left-join"]} label="Left join" size={20} />);
    expect(labelled).toContain('role="img"');
    expect(labelled).toContain('aria-label="Left join"');
    expect(labelled).toContain('width="20"');
    expect(labelled).not.toContain("aria-hidden");
  });

  it("knows its own names and no others", () => {
    expect(isIconName("undo")).toBe(true);
    for (const name of ["undo-2", "toString", "", undefined, 3]) expect(isIconName(name)).toBe(false);
  });
});

describe("the sources", () => {
  it("has every icon under its own name, each importable on its own", () => {
    for (const name of ICON_NAMES) {
      expect(ICONS[name].name).toBe(name);
      const key = `${name.replace(/-(.)/g, (_, c: string) => c.toUpperCase())}Icon`;
      expect((entry as Record<string, unknown>)[key], key).toBe(ICONS[name]);
    }
    const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
    expect(pkg.sideEffects).toBe(false);
    expect(pkg.exports["./icons/*"]).toBeTruthy();
  });

  it("is what the generator writes from the pinned Lucide and drawings/", () => {
    const files = generate() as Record<string, string>;
    for (const [file, text] of Object.entries(files)) expect(fs.readFileSync(path.join(root, "src", file), "utf8"), `${file} (run pnpm gen here)`).toBe(text);
    const committed = fs.readdirSync(path.join(root, "src", "icons")).map((file) => `icons/${file}`);
    expect(committed.filter((file) => !(file in files))).toEqual([]);
  });

  it("has nothing in src/icons but one file for each icon, since each file there is an entry point", () => {
    // `./icons/*` in package.json makes every file an import of its own. A list of them all kept there was once
    // `@surfaces-ui/icons/icons/index` by accident; it is `named.ts`, one folder up.
    const names = fs.readdirSync(path.join(root, "src", "icons")).map((file) => file.replace(/\.ts$/, ""));
    expect(names.sort()).toEqual([...ICON_NAMES].sort());
  });

  it("keeps Lucide pinned, out of what consumers install, and its license in NOTICE", () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
    expect(pkg.devDependencies["lucide-static"]).toBe(LUCIDE_VERSION);
    expect(JSON.stringify({ ...pkg.dependencies, ...pkg.peerDependencies })).not.toContain("lucide");
    const notice = fs.readFileSync(path.join(root, "NOTICE"), "utf8");
    expect(notice).toContain(lucideLicense().trim());
    expect(notice).toContain(`lucide-static ${LUCIDE_VERSION}`);
  });

  it("has the drawing files in the form Lucide's take, with nothing on them but the frame", () => {
    for (const icon of readIcons()) expect(icon.nodes.length, icon.name).toBeGreaterThan(0);
    for (const name of own) {
      const svg = fs.readFileSync(path.join(root, "drawings", `${name}.svg`), "utf8");
      expect(svg, name).toMatch(/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">/);
    }
  });
});

describe("finding an icon", () => {
  it("says what every icon means and the other words for it, and lists each in one category", () => {
    expect(Object.values(ICON_GROUPS).flat().sort()).toEqual([...ICON_NAMES].sort());
    for (const name of ICON_NAMES) {
      expect(ICON_INFO[name].meaning, name).toMatch(/^[A-Z0-9].{3,}[^.]$/);
      expect(ICON_INFO[name].words, name).toMatch(/^[a-z0-9][a-z0-9 -]+$/);
      expect(ICON_GROUPS[ICON_INFO[name].group] as readonly string[], name).toContain(name);
    }
    expect(Object.keys(MEANINGS).sort()).toEqual([...ICON_NAMES].sort());
  });

  it("finds by name, by what it means and by the words people use", () => {
    expect(searchIcons({ text: "bin" })[0]).toBe("remove");
    expect(searchIcons({ text: "trash" })).toEqual(["remove"]);
    expect(searchIcons({ text: "sql join" }).sort()).toEqual(["anti-join", "full-join", "inner-join", "left-join"]);
    expect(searchIcons({ text: "Left-Join" })[0]).toBe("left-join");
    expect(searchIcons({ text: "gear" })).toContain("settings");
    expect(searchIcons({ text: "data and analytics" })).toContain("pivot");
    for (const name of ICON_NAMES) expect(searchIcons({ text: name })[0], name).toBe(name);
    expect(searchIcons({ text: "zebra" })).toEqual([]);
    expect(searchIcons({})).toEqual([...ICON_NAMES]);
  });

  it("narrows by category and source together with the words", () => {
    expect(searchIcons({ source: "surfaces" })).toHaveLength(12);
    expect(searchIcons({ source: "surfaces", text: "join" })).toHaveLength(4);
    expect(searchIcons({ source: "surfaces", group: "actions" })).toEqual([]);
  });
});

describe("parts", () => {
  it("reads plain shapes after a license comment, and refuses anything else inside the drawing", () => {
    expect(parts('<!-- @license --><svg viewBox="0 0 24 24"><path d="M2 2h3" /></svg>', "x")).toEqual([["path", { d: "M2 2h3" }]]);
    for (const body of ['<path d="M2 2"/><!-- note -->', '<path d="M2 2"/><!--', '<path d="M2 2"/><script>1</script>', '<line x1="2" />']) expect(() => parts(`<svg>${body}</svg>`, "x"), body).toThrow();
  });
});

describe("pathPoints", () => {
  it("follows relative, repeated and joined commands, and arcs to their edge", () => {
    expect(pathPoints("m1 2 3 4h2v-1z")).toEqual([[1, 2], [4, 6], [6, 6], [6, 5], [1, 2]]);
    const halfCircle = bounds([["path", { d: "M2 12a10 10 0 0120 0" }]]);
    expect(halfCircle.top).toBeCloseTo(2, 2);
    expect(halfCircle.right).toBeCloseTo(22, 2);
    expect(bounds([["path", { d: "M0 0C0 8 8 8 8 0" }]]).bottom).toBeCloseTo(6, 2);
  });
});

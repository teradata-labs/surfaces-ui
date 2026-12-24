import { readFileSync } from "node:fs";
import { contrast, mixOklab, presets, resolveColors } from "@surfaces-ui/tokens";
import { describe, expect, it } from "vitest";

const css = readFileSync(new URL("../styles.css", import.meta.url), "utf8");
const rule = css.slice(css.indexOf(".sf-grid-bar {"), css.indexOf("}", css.indexOf(".sf-grid-bar {")));

describe("the bar in a grid cell", () => {
  it("is drawn under the figure, in the accent, from tokens only", () => {
    expect(rule).toContain("background: var(--sf-color-accent);");
    expect(rule).toContain("inset-block-end");
    expect(rule).not.toMatch(/inset-block:/);
    expect(rule).not.toMatch(/#[0-9a-f]{3,8}\b|rgb\(/i);
  });

  for (const preset of presets) {
    for (const mode of ["light", "dark"] as const) {
      it(`${preset.name} ${mode}: the bar keeps 3:1 against every ground a row has`, () => {
        const c = resolveColors(preset[mode], preset.charts[mode]);
        const zebra = mixOklab(c.background, c.surface, 0.45);
        for (const [name, ground] of [["page", c.background], ["surface", c.surface], ["striped row", zebra], ["chosen row", c.accentSoft]] as const) {
          expect(contrast(c.accent, ground), `bar on ${name}`).toBeGreaterThanOrEqual(3);
        }
        // The figure sits on the plain ground, never on the bar.
        expect(contrast(c.text, zebra)).toBeGreaterThanOrEqual(4.5);
      });
    }
  }
});

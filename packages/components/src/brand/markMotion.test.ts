import { describe, expect, it } from "vitest";
import { LOOP, type MarkMotion, START, layerSvg, layersAt } from "./markMotion.js";

const MOTIONS = Object.keys(LOOP) as MarkMotion[];

describe.each(MOTIONS)("the mark's %s", (motion) => {
  it("begins with the layers as the logo has them", () => {
    const layers = layersAt(motion, START[motion]);
    expect(layers.map((l) => l.color)).toEqual(["green", "purple", "blue"]);
    layers.forEach((l, i) => {
      expect(l.y).toBeCloseTo([-12.9, 0, 12.9][i]!, 5);
      expect(l.x ?? 0).toBeCloseTo(0, 5);
      expect(l.tilt).toBeCloseTo(0, 5);
      expect(l.opacity).toBe(1);
    });
  });
  it("never jumps, where it starts again included", () => {
    const frames = Math.round(LOOP[motion] * 60);
    for (let i = 0; i < frames; i++) {
      const [now, next] = [layersAt(motion, i / frames), layersAt(motion, ((i + 1) % frames) / frames)];
      for (const a of now) {
        // The nearest layer of its colour is where it went; one that has all but faded may have gone.
        const near = next.filter((l) => l.color === a.color).sort((p, q) => Math.abs(p.y - a.y) - Math.abs(q.y - a.y))[0];
        if (!near || Math.abs(near.y - a.y) > 8) {
          expect(a.opacity).toBeLessThan(0.1);
          continue;
        }
        expect(Math.abs(a.y - near.y)).toBeLessThan(3);
        expect(Math.abs((a.x ?? 0) - (near.x ?? 0))).toBeLessThan(2);
        expect(Math.abs(a.tilt - near.tilt)).toBeLessThan(0.1);
        expect(Math.abs(a.spin - near.spin)).toBeLessThan(0.25);
        expect(Math.abs(a.opacity - near.opacity)).toBeLessThan(0.1);
      }
    }
  });
  it("draws only numbers", () => {
    for (let u = 0; u < 1; u += 0.01) for (const l of layersAt(motion, u)) expect(layerSvg(l, "x")).not.toMatch(/NaN|undefined|Infinity/);
  });
});

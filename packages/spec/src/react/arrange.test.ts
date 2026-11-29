// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { drawnHeight, scrollFor } from "./arrange.js";

const html = (markup: string) => {
  const host = document.createElement("div");
  host.innerHTML = markup;
  return host.firstElementChild;
};

describe("drawnHeight", () => {
  it("reads the height a renderer gave the sized part, not the box with its toolbar around it", () => {
    expect(drawnHeight(html('<div><div class="toolbar"></div><div class="rows" style="height: 400px"></div></div>'))).toBe(400);
    expect(drawnHeight(html('<div style="height: 300px"><canvas></canvas></div>'))).toBe(300);
    // A workspace carries its height as a variable.
    expect(drawnHeight(html('<div style="--sf-workspace-height: 520px"></div>'))).toBe(520);
  });

  it("ignores heights that are not a size in pixels, and falls back when there is nothing to read", () => {
    expect(drawnHeight(html('<div><span style="height: 100%"></span><div style="height: 12px"></div><div style="height: 360px"></div></div>'))).toBe(360);
    expect(drawnHeight(html("<div><p>text</p></div>"))).toBe(320);
    expect(drawnHeight(undefined)).toBe(320);
  });
});

describe("scrollFor", () => {
  it("scrolls toward the edge a drag is held near, faster the nearer, and not in between", () => {
    expect(scrollFor(500, 100, 900)).toBe(0);
    expect(scrollFor(110, 100, 900)).toBeLessThan(0);
    expect(scrollFor(890, 100, 900)).toBeGreaterThan(0);
    expect(Math.abs(scrollFor(101, 100, 900))).toBeGreaterThan(Math.abs(scrollFor(150, 100, 900)));
    // Past the edge it is as fast as it gets, not faster.
    expect(scrollFor(40, 100, 900)).toBe(scrollFor(100, 100, 900));
  });
});

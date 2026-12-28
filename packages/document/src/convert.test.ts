import { describe, expect, it } from "vitest";
import { type CanvasDocument, type PageDocument, canvasToPage, childList, defineCatalog, dynamicString, pageToCanvas, validateCanvas, validatePage } from "./index.js";

// A catalog with nothing of Surfaces UI's own in it.
const catalog = defineCatalog({
  id: "urn:test:own:v1",
  title: "Own",
  description: "A made-up catalog.",
  components: {
    Stack: { description: "A column.", props: { children: childList }, example: { id: "root", component: "Stack", children: ["a"] } },
    Side: { description: "A row.", props: { children: childList }, example: { id: "root", component: "Side", children: ["a"] } },
    Box: { description: "A box that keeps what it holds.", props: { children: childList }, example: { id: "root", component: "Box", children: ["a"] } },
    Words: { description: "Text.", props: { text: dynamicString }, example: { id: "a", component: "Words", text: "Hello" } },
  },
});
const words = (id: string) => ({ id, component: "Words", text: id });
const tree = (page: PageDocument, id = "root"): unknown => {
  const part = page.components.find((component) => component.id === id)!;
  return Array.isArray(part.children) ? { [part.component]: (part.children as string[]).map((child) => tree(page, child)) } : id;
};

describe("a page as a canvas", () => {
  const page: PageDocument = {
    id: "p",
    title: "A page",
    catalogId: catalog.id,
    components: [
      { id: "root", component: "Stack", children: ["head", "pair", "box"] },
      words("head"),
      { id: "pair", component: "Side", children: ["left", "right"] },
      words("left"),
      words("right"),
      { id: "box", component: "Box", children: ["inside"] },
      words("inside"),
    ],
    data: { n: 1 },
  };

  it("takes the stacks and rows apart and places the rest where they would have been", () => {
    const canvas = pageToCanvas(page, { columns: ["Stack"], rows: ["Side"], heightOf: (component) => (component.component === "Box" ? 200 : 60) });
    expect(validateCanvas(canvas, catalog)).toEqual([]);
    expect(canvas.items).toEqual([
      { id: "head", x: 40, y: 40, w: 880, h: 60 },
      { id: "left", x: 40, y: 120, w: 430, h: 60 },
      { id: "right", x: 490, y: 120, w: 430, h: 60 },
      { id: "box", x: 40, y: 200, w: 880, h: 200 },
    ]);
    // The containers taken apart are gone; the one not named stays whole, with what it holds.
    expect(canvas.components.map((component) => component.id)).toEqual(["head", "left", "right", "box", "inside"]);
    expect(canvas).toMatchObject({ width: 960, height: 540, data: { n: 1 }, title: "A page" });
  });

  it("grows the board to hold a long page, and renames a root that is itself placed", () => {
    const long: PageDocument = { ...page, components: [{ id: "root", component: "Stack", children: ["a", "b", "c"] }, words("a"), words("b"), words("c")] };
    expect(pageToCanvas(long, { columns: ["Stack"], heightOf: () => 300 }).height).toBe(1020);
    const alone = pageToCanvas({ ...page, components: [{ id: "root", component: "Words", text: "Only" }] }, { columns: ["Stack"] });
    expect(alone.items.map((item) => item.id)).toEqual(["page"]);
    expect(validateCanvas(alone, catalog)).toEqual([]);
  });
});

describe("a canvas as a page", () => {
  const canvas: CanvasDocument = {
    id: "c",
    title: "A board",
    catalogId: catalog.id,
    width: 960,
    height: 540,
    items: [
      // Listed out of reading order, as a person arranging by hand would leave them.
      { id: "side-b", x: 500, y: 300, w: 420, h: 100 },
      { id: "chart", x: 40, y: 120, w: 440, h: 380 },
      { id: "head", x: 40, y: 40, w: 880, h: 60 },
      { id: "side-a", x: 500, y: 120, w: 420, h: 160 },
    ],
    components: [words("side-b"), words("chart"), words("head"), words("side-a")],
  };

  it("reads it top to bottom and left to right, nesting stacks in rows", () => {
    const page = canvasToPage(canvas, { column: "Stack", row: "Side" });
    expect(validatePage(page, catalog)).toEqual([]);
    expect(tree(page)).toEqual({ Stack: ["head", { Side: ["chart", { Stack: ["side-a", "side-b"] }] }] });
  });

  it("stacks what sits side by side when the catalog has no row, and what overlaps both ways", () => {
    expect(tree(canvasToPage(canvas, { column: "Stack" }))).toEqual({ Stack: ["head", { Stack: ["chart", { Stack: ["side-a", "side-b"] }] }] });
    const over: CanvasDocument = { ...canvas, items: [{ id: "head", x: 40, y: 40, w: 400, h: 200 }, { id: "chart", x: 200, y: 100, w: 400, h: 200 }], components: [words("head"), words("chart")] };
    expect(tree(canvasToPage(over, { column: "Stack", row: "Side" }))).toEqual({ Stack: ["head", "chart"] });
    expect(tree(canvasToPage({ ...canvas, items: [], components: [] }, { column: "Stack" }))).toEqual({ Stack: [] });
  });

  it("comes back as a canvas in the same arrangement", () => {
    const back = pageToCanvas(canvasToPage(canvas, { column: "Stack", row: "Side" }), { columns: ["Stack"], rows: ["Side"], heightOf: () => 100 });
    expect(back.items.map((item) => [item.id, item.x, item.y])).toEqual([
      ["head", 40, 40],
      ["chart", 40, 160],
      ["side-a", 490, 160],
      ["side-b", 490, 280],
    ]);
  });
});

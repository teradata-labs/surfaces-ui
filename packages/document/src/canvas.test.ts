import { describe, expect, it } from "vitest";
import { A2UI_VERSION, type CanvasDocument, canvasItemSurface, childList, copyCanvasItem, pasteCanvasItem, defineCatalog, dynamicString, editCanvas, parseCanvas, validateCanvas } from "./index.js";

// A catalog with nothing of Surfaces UI's own in it.
const catalog = defineCatalog({
  id: "urn:test:own:v1",
  title: "Own",
  description: "A made-up catalog.",
  components: {
    Stack: { description: "A column.", props: { children: childList }, example: { id: "root", component: "Stack", children: ["a"] } },
    Words: { description: "Text.", props: { text: dynamicString }, example: { id: "a", component: "Words", text: "Hello" } },
  },
});

const canvas: CanvasDocument = {
  id: "board",
  title: "A board",
  catalogId: catalog.id,
  a2ui: A2UI_VERSION,
  width: 960,
  height: 540,
  items: [
    { id: "head", x: 40, y: 40, w: 400, h: 60 },
    { id: "list", x: 40, y: 120, w: 400, h: 200 },
  ],
  components: [
    { id: "head", component: "Words", text: "A heading" },
    { id: "list", component: "Stack", children: ["one"] },
    { id: "one", component: "Words", text: "One" },
  ],
};
const messages = (issues: { message: string }[]) => issues.map((issue) => issue.message).join("\n");

describe("canvas documents", () => {
  it("reads a canvas and finds nothing wrong with a valid one", () => {
    expect("canvas" in parseCanvas(JSON.parse(JSON.stringify(canvas)))).toBe(true);
    expect(validateCanvas(canvas, catalog)).toEqual([]);
  });

  it("refuses an item with no component, one off the board, a root, and a component the catalog lacks", () => {
    expect(messages(validateCanvas({ ...canvas, items: [...canvas.items, { id: "ghost", x: 0, y: 0, w: 50, h: 50 }] }, catalog))).toMatch(/"ghost", which is not among the components/);
    expect(messages(validateCanvas({ ...canvas, items: [{ id: "head", x: 800, y: 40, w: 400, h: 60 }] }, catalog))).toMatch(/does not fit on the canvas/);
    expect(messages(validateCanvas({ ...canvas, components: [...canvas.components, { id: "root", component: "Words", text: "x" }] }, catalog))).toMatch(/"root"/);
    expect(messages(validateCanvas({ ...canvas, components: [...canvas.components, { id: "c", component: "Chart" }] }, catalog))).toMatch(/Chart/);
  });

  it("draws an item as a surface whose root is its component, with what it holds", () => {
    const surface = canvasItemSurface(canvas, "list");
    expect(surface.components.root).toMatchObject({ component: "Stack", children: ["one"] });
    expect(surface.components.one).toMatchObject({ text: "One" });
  });
});

describe("copying an item", () => {
  it("pastes a copy under new ids that still point at each other, beside the first", () => {
    const copy = copyCanvasItem(canvas, "list")!;
    expect(copyCanvasItem(canvas, "nothing")).toBeUndefined();
    const edit = pasteCanvasItem(canvas, copy);
    const result = editCanvas(canvas, [edit], catalog);
    expect(result.issues).toEqual([]);
    const made = result.canvas.items.at(-1)!;
    expect(made.id).not.toBe("list");
    expect([made.x, made.y, made.w, made.h]).toEqual([copy.item.x + 20, copy.item.y + 20, copy.item.w, copy.item.h]);
    const root = result.canvas.components.find((component) => component.id === made.id)!;
    const held = (root.children ?? [root.child]) as string[];
    // What it holds is its own, not the first one's.
    for (const id of held) expect(copy.components.some((component) => component.id === id)).toBe(false);
    expect(held.every((id) => result.canvas.components.some((component) => component.id === id))).toBe(true);
    // A second paste steps aside again.
    const again = pasteCanvasItem(result.canvas, copy);
    expect([again.item.x, again.item.y]).toEqual([copy.item.x + 40, copy.item.y + 40]);
  });
});

describe("editing a canvas", () => {
  it("places, orders, updates, adds and removes", () => {
    const { canvas: next, issues } = editCanvas(
      canvas,
      [
        { op: "place", id: "head", x: 100, w: 300 },
        { op: "order", id: "head", index: 1 },
        { op: "update", id: "one", props: { text: "First" } },
        { op: "add", item: { id: "note", x: 500, y: 40, w: 200, h: 80 }, components: [{ id: "note", component: "Words", text: "A note" }], index: 0 },
        { op: "remove", id: "list" },
        { op: "grid", grid: 10 },
      ],
      catalog,
    );
    expect(issues).toEqual([]);
    expect(next.items).toEqual([
      { id: "note", x: 500, y: 40, w: 200, h: 80 },
      { id: "head", x: 100, y: 40, w: 300, h: 60 },
    ]);
    // Removing an item takes what it held with it.
    expect(next.components.map((component) => component.id)).toEqual(["head", "note"]);
    expect(next.grid).toBe(10);
  });

  it("refuses an edit that would leave the canvas invalid, and still applies the rest", () => {
    const { canvas: next, issues } = editCanvas(
      canvas,
      [
        { op: "place", id: "head", x: 900 },
        { op: "place", id: "nobody", x: 0 },
        { op: "place", id: "list", y: 300 },
      ],
      catalog,
    );
    expect(issues.map((issue) => issue.path.split("/")[1])).toEqual(["0", "1"]);
    expect(messages(issues)).toMatch(/does not fit/);
    expect(messages(issues)).toMatch(/There is no item "nobody"/);
    expect(next.items[0]).toMatchObject({ x: 40 });
    expect(next.items[1]).toMatchObject({ y: 300 });
  });
});

describe("groups", () => {
  it("puts items in a group, selects them as one, and lets them go", async () => {
    const { defineCatalog, dynamicString, editCanvas, freshCanvasGroup, withCanvasGroups } = await import("./index.js");
    const own = defineCatalog({ id: "urn:test:group:v1", title: "Own", description: "Made up.", components: { Words: { description: "Text.", props: { text: dynamicString }, example: { id: "a", component: "Words", text: "Hello" } } } });
    const board = { id: "b", title: "B", catalogId: own.id, width: 400, height: 300, items: ["a", "b", "c"].map((id, at) => ({ id, x: 20 + at * 100, y: 20, w: 80, h: 40 })), components: ["a", "b", "c"].map((id) => ({ id, component: "Words", text: id })) };
    const name = freshCanvasGroup(board);
    const grouped = editCanvas(board, [{ op: "group", ids: ["a", "b"], group: name }], own);
    expect(grouped.issues).toEqual([]);
    expect(withCanvasGroups(grouped.canvas, ["a"]).sort()).toEqual(["a", "b"]);
    expect(withCanvasGroups(grouped.canvas, ["c"])).toEqual(["c"]);
    expect(freshCanvasGroup(grouped.canvas)).not.toBe(name);
    const apart = editCanvas(grouped.canvas, [{ op: "group", ids: ["a", "b"] }], own);
    expect(apart.canvas.items.some((item) => item.group)).toBe(false);
    expect(editCanvas(board, [{ op: "group", ids: ["zz"], group: "g" }], own).issues).toHaveLength(1);
  });
});

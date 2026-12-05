import { describe, expect, it } from "vitest";
import { analyticsCatalog } from "./analytics.js";
import { componentLabel, componentName, besideMessages, besidePageMessages, dropMessages, isMadeBeside, laysOutAcross, moveComponentMessages, pageEndMessages, stepComponentMessages, surfaceOutline } from "./arrange.js";
import { type PageDocument, editPage, editsFromMessages, pageSurface, validatePage } from "@surfaces-ui/document";
import { layoutEdits, personalisePage } from "@surfaces-ui/document";
import type { SurfaceComponent, SurfaceMessage } from "@surfaces-ui/document";

const c = (id: string, component: string, props: Record<string, unknown> = {}) => ({ id, component, ...props }) as unknown as SurfaceComponent;
const text = (id: string) => c(id, "Text", { text: id });
const page = (...components: SurfaceComponent[]): PageDocument => ({ id: "p", title: "P", catalogId: analyticsCatalog.id, components });
const ok = (result: { messages: SurfaceMessage[] } | { error: string }) => {
  if ("error" in result) throw new Error(result.error);
  return result.messages;
};
/** The page after a person's arrangement is taken in as page edits, as the studio does; nothing refused, nothing unreachable. */
const arranged = (p: PageDocument, messages: SurfaceMessage[]) => {
  const { edits, refused } = layoutEdits(p, messages);
  expect(refused).toEqual([]);
  const { page: next, rejected } = editPage(p, edits, analyticsCatalog);
  expect(rejected).toEqual([]);
  expect(validatePage(next, analyticsCatalog)).toEqual([]);
  // Every component on the page is reached from the root: no orphans.
  const reached = new Set(surfaceOutline(pageSurface(next)).map((item) => item.id));
  expect(next.components.filter((x) => !reached.has(x.id)).map((x) => x.id)).toEqual([]);
  return next;
};
const of = (p: PageDocument, id: string) => p.components.find((x) => x.id === id) as unknown as Record<string, unknown> | undefined;
const kids = (p: PageDocument, id: string) => of(p, id)?.children;

const base = page(c("root", "Column", { children: ["head", "a", "b", "tail"] }), text("head"), text("a"), text("b"), text("tail"));

describe("a grid made by putting one beside another", () => {
  it("is marked, so it can be told from a grid a person owns whatever its id", () => {
    const next = arranged(base, ok(besideMessages(pageSurface(base), "b", "a", "right")));
    expect(isMadeBeside(next.components.find((x) => x.id === "side-by-side"))).toBe(true);
    expect(of(next, "side-by-side")).toMatchObject({ component: "Grid", columns: 2, children: ["a", "b"], "@metadata": { extensions: { surfaces_beside: true } } });
  });

  it("is taken off when a move leaves it with one child, that child taking its place", () => {
    const grid = arranged(base, ok(besideMessages(pageSurface(base), "b", "a", "right")));
    expect(kids(grid, "root")).toEqual(["head", "side-by-side", "tail"]);
    // By a drop in a place, by keyboard step and by the page's own ends: none leaves a grid of one.
    const out = arranged(grid, ok(moveComponentMessages(pageSurface(grid), "b", "root", 0)));
    expect(kids(out, "root")).toEqual(["b", "head", "a", "tail"]);
    expect(of(out, "side-by-side")).toBeUndefined();
    const stepped = arranged(grid, ok(stepComponentMessages(pageSurface(grid), "side-by-side", -1)));
    expect(kids(stepped, "root")).toEqual(["side-by-side", "head", "tail"]);
    const above = arranged(grid, ok(pageEndMessages(pageSurface(grid), "b", "below")));
    expect(kids(above, "root")).toEqual(["head", "a", "tail", "b"]);
    const beside = arranged(grid, ok(besidePageMessages(pageSurface(grid), "b", "left")));
    expect(of(beside, "side-by-side")).toBeUndefined();
    expect(kids(beside, "page-content")).toEqual(["head", "a", "tail"]);
  });

  it("is kept for a grid that is not marked, one that is locked, and one that had one child already", () => {
    const own = page(c("root", "Column", { children: ["side-by-side", "x"] }), c("side-by-side", "Grid", { columns: 2, children: ["a", "b"] }), text("a"), text("b"), text("x"));
    const out = arranged(own, ok(moveComponentMessages(pageSurface(own), "b", "root", 2)));
    expect(kids(out, "side-by-side")).toEqual(["a"]);
    expect(kids(out, "root")).toEqual(["side-by-side", "x", "b"]);
    const meta = (extra: Record<string, unknown>) => ({ "@metadata": { extensions: { surfaces_beside: true, ...extra } } });
    const locked = page(c("root", "Column", { children: ["g", "x"] }), c("g", "Grid", { columns: 2, children: ["a", "b"], ...meta({ surfaces_locked: true }) }), text("a"), text("b"), text("x"));
    expect(kids(arranged(locked, ok(moveComponentMessages(pageSurface(locked), "b", "root", 2))), "g")).toEqual(["a"]);
    const had = page(c("root", "Column", { children: ["g", "x"] }), c("g", "Grid", { columns: 2, children: ["a"], ...meta({}) }), text("a"), text("x"));
    // Not "from two or more": it was one before this move.
    expect(kids(arranged(had, ok(moveComponentMessages(pageSurface(had), "x", "root", 0))), "root")).toEqual(["x", "g"]);
    // From three to two stays a grid.
    const three = page(c("root", "Column", { children: ["g", "x"] }), c("g", "Grid", { columns: 2, children: ["a", "b", "d"], ...meta({}) }), text("a"), text("b"), text("d"), text("x"));
    expect(kids(arranged(three, ok(moveComponentMessages(pageSurface(three), "d", "root", 0))), "g")).toEqual(["a", "b"]);
  });

  it("is taken off inside another grid, and when the move would put a column beside the grid itself", () => {
    const grid = arranged(base, ok(besideMessages(pageSurface(base), "b", "a", "right")));
    // Beside the made grid: the new grid holds the one left, not the old grid of one.
    const around = arranged(grid, ok(besideMessages(pageSurface(grid), "b", "side-by-side", "left")));
    expect(of(around, "side-by-side")).toBeUndefined();
    expect(of(around, "side-by-side-2")).toMatchObject({ children: ["b", "a"] });
    expect(kids(around, "root")).toEqual(["head", "side-by-side-2", "tail"]);
    // Nested: a made grid in a made grid.
    const nested = arranged(grid, ok(besideMessages(pageSurface(grid), "head", "side-by-side", "left")));
    expect(kids(nested, "side-by-side-2")).toEqual(["head", "side-by-side"]);
    const out = arranged(nested, ok(moveComponentMessages(pageSurface(nested), "a", "root", 0)));
    expect(of(out, "side-by-side")).toBeUndefined();
    expect(kids(out, "side-by-side-2")).toEqual(["head", "b"]);
    expect(kids(out, "root")).toEqual(["a", "side-by-side-2", "tail"]);
  });

  it("is dropped by a replay over the shipped page, with no orphan and nothing refused", () => {
    const grid = arranged(base, ok(besideMessages(pageSurface(base), "b", "a", "right")));
    const { edits } = layoutEdits(grid, ok(moveComponentMessages(pageSurface(grid), "b", "root", 0)));
    const replayed = personalisePage(grid, 1, { base: 1, edits }, analyticsCatalog);
    expect(replayed.dropped).toEqual([]);
    expect(kids(replayed.page, "root")).toEqual(["b", "head", "a", "tail"]);
    expect(of(replayed.page, "side-by-side")).toBeUndefined();
  });
});

describe("above or below everything on a surface", () => {
  const row = (...rest: SurfaceComponent[]) => page(...rest);
  it("puts back a page a column down its edge made side by side", () => {
    const p = row(c("root", "Row", { padding: 6, gap: "none", sizes: [{ fixed: 280 }, "fill"], children: ["hero", "page-content"] }), text("hero"), c("page-content", "Column", { gap: 4, children: ["a", "b"] }), text("a"), text("b"));
    expect(laysOutAcross(pageSurface(p))).toBe(true);
    const out = arranged(p, ok(pageEndMessages(pageSurface(p), "hero", "above")));
    expect(of(out, "root")).toEqual({ id: "root", component: "Column", padding: 6, gap: 4, children: ["hero", "a", "b"] });
    expect(out.components.map((x) => x.id).sort()).toEqual(["a", "b", "hero", "root"]);
    expect(kids(arranged(p, ok(pageEndMessages(pageSurface(p), "hero", "below"))), "root")).toEqual(["a", "b", "hero"]);
  });

  it("keeps what else is across in a row of its own, at its sizes", () => {
    const p = row(c("root", "Row", { padding: 2, gap: 4, sizes: [{ fixed: 280 }, "fill", "hug"], children: ["nav", "main", "x"] }), text("nav"), text("main"), text("x"));
    const out = arranged(p, ok(pageEndMessages(pageSurface(p), "x", "above")));
    expect(of(out, "root")).toEqual({ id: "root", component: "Column", padding: 2, gap: 4, children: ["x", "page-row"] });
    expect(of(out, "page-row")).toEqual({ id: "page-row", component: "Row", gap: 4, sizes: [{ fixed: 280 }, "fill"], children: ["nav", "main"] });
  });

  it("keeps the root's metadata, and moves within a stack, several together in order", () => {
    const locked = { "@metadata": { extensions: { surfaces_locked: true } } };
    const p = row(c("root", "Row", { children: ["a", "b"], ...locked }), text("a"), text("b"));
    expect(of(arranged(p, ok(pageEndMessages(pageSurface(p), "b", "above"))), "root")).toMatchObject({ component: "Column", ...locked });
    const q = row(c("root", "Column", { children: ["a", "r"] }), text("a"), c("r", "Row", { sizes: ["fill", "hug"], children: ["b", "d"] }), text("b"), text("d"));
    expect(kids(arranged(q, ok(pageEndMessages(pageSurface(q), ["b", "d"], "above"))), "root")).toEqual(["b", "d", "a", "r"]);
    expect(of(arranged(q, ok(pageEndMessages(pageSurface(q), "d", "above"))), "r")).toEqual({ id: "r", component: "Row", sizes: ["fill"], children: ["b"] });
    expect(kids(arranged(q, ok(pageEndMessages(pageSurface(q), ["r", "b"], "above"))), "root")).toEqual(["r", "a"]);
    // Where it already is, nothing.
    expect(ok(pageEndMessages(pageSurface(q), "a", "above"))).toEqual([]);
  });

  it("refuses the root, what has a fixed place and what is not there", () => {
    const p = row(c("root", "Column", { children: ["card", "a"] }), c("card", "Card", { child: "in" }), text("in"), text("a"));
    expect(pageEndMessages(pageSurface(p), "in", "above")).toHaveProperty("error");
    expect(pageEndMessages(pageSurface(p), "root", "above")).toHaveProperty("error");
    expect(pageEndMessages(pageSurface(p), "nope", "above")).toHaveProperty("error");
  });
});

describe("a drop as messages", () => {
  const slot = { left: 0, top: 0, width: 1, height: 1 };
  it("counts the place without the component, as dropTarget gives it", () => {
    const s = pageSurface(base);
    // Index 1 without "b" is before "tail"... which is after "a": [head, a, tail] -> before a.
    expect(kids(arranged(base, ok(dropMessages(s, "b", { kind: "place", container: "root", index: 1, slot, across: false, text: "" }))), "root")).toEqual(["head", "b", "a", "tail"]);
    expect(kids(arranged(base, ok(dropMessages(s, "head", { kind: "place", container: "root", index: 3, slot, across: false, text: "" }))), "root")).toEqual(["a", "b", "tail", "head"]);
    expect(ok(dropMessages(s, "a", { kind: "place", container: "root", index: 1, slot, across: false, text: "" }))).toEqual([]);
  });
  it("reads a column on the left of a right-to-left surface as the one after it", () => {
    const s = pageSurface(base);
    expect(of(arranged(base, ok(dropMessages(s, "b", { kind: "beside", of: "a", side: "left", container: "root", slot, text: "" }, { rtl: true }))), "side-by-side")).toMatchObject({ children: ["a", "b"] });
    expect(of(arranged(base, ok(dropMessages(s, "b", { kind: "beside", of: "a", side: "left", container: "root", slot, text: "" }))), "side-by-side")).toMatchObject({ children: ["b", "a"] });
  });
});

describe("what a component is called while dragging", () => {
  it("is its kind and name, its one child's name, and its kind and id when it has none", () => {
    const s = pageSurface(page(c("root", "Column", { children: ["a", "b", "go", "card", "long"] }), c("a", "Text", { text: " Welcome\n back " }), c("b", "Text", { text: { "@path": "/x" } }), c("go", "Button", { child: "words" }), c("words", "Text", { text: "Send" }), c("card", "Card", { child: "in" }), c("in", "Column", { children: [] }), c("long", "Text", { text: "😀".repeat(40) })));
    expect(["a", "b", "go", "card"].map((id) => componentLabel(s, id))).toEqual(["Text “Welcome back”", "Text b", "Button “Send”", "Card card"]);
    expect(componentLabel(s, "a", "Words")).toBe("Words “Welcome back”");
    expect(componentName(s, "long")).toBe(`${"😀".repeat(31)}…`);
  });
});

describe("what a page keeps", () => {
  it("keeps a Row, Column or Grid a person made when the move empties it, and takes off a Grid a drop made", () => {
    for (const kind of ["Row", "Column", "Grid"]) {
      const own = page(c("root", "Row", { children: ["own", "main"] }), c("own", kind, { children: ["a"] }), text("a"), c("main", "Column", { children: ["b"] }), text("b"));
      const next = arranged(own, ok(pageEndMessages(pageSurface(own), "a", "above")));
      expect([kids(next, "own"), kids(next, "page-row"), kids(next, "root")]).toEqual([[], ["own", "main"], ["a", "page-row"]]);
    }
    // The only thing across: an empty one is not dissolved either.
    const only = page(c("root", "Row", { children: ["own"] }), c("own", "Column", { children: ["a"] }), text("a"));
    expect(kids(arranged(only, ok(pageEndMessages(pageSurface(only), "a", "above"))), "own")).toEqual([]);
    const made = page(c("root", "Row", { children: ["g", "main"] }), c("g", "Grid", { columns: 2, children: ["a"], "@metadata": { extensions: { surfaces_beside: true } } }), text("a"), c("main", "Row", { children: ["b"] }), text("b"));
    expect(of(arranged(made, ok(pageEndMessages(pageSurface(made), "a", "above"))), "g")).toBeUndefined();
  });

  it("is not taken off by a move above everything, even when the move empties it", () => {
    const locked = { "@metadata": { extensions: { surfaces_locked: true } } };
    const p = page(c("root", "Row", { children: ["stack", "main"] }), c("stack", "Column", { children: ["a"], ...locked }), text("a"), c("main", "Column", { children: ["b"] }), text("b"));
    const next = arranged(p, ok(pageEndMessages(pageSurface(p), "a", "above")));
    expect(kids(next, "stack")).toEqual([]);
    expect(kids(next, "root")).toEqual(["a", "page-row"]);
  });
});

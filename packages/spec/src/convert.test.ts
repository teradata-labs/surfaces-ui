import { describe, expect, it } from "vitest";
import { type PageDocument, analyticsCatalog, canvasFromPage, pageFromCanvas, validateCanvas, validatePage } from "./index.js";

const page: PageDocument = {
  id: "dash",
  title: "Readmissions",
  catalogId: analyticsCatalog.id,
  components: [
    { id: "root", component: "Column", children: ["title", "numbers", "main"] },
    { id: "title", component: "Text", text: "Readmissions", variant: "h2" },
    { id: "numbers", component: "Grid", columns: 3, children: ["a", "b", "c"] },
    { id: "a", component: "Stat", label: "Rate", value: "21.6%" },
    { id: "b", component: "Stat", label: "Stays", value: "24,220" },
    { id: "c", component: "Stat", label: "Readmissions", value: "5,223" },
    { id: "main", component: "Row", widths: [2, 1], children: ["card", "why"] },
    { id: "card", component: "Card", child: "note" },
    { id: "note", component: "Markdown", text: "A note in a card." },
    { id: "why", component: "Markdown", text: "- One\n- Two" },
  ],
};

describe("pages and canvases of this library's catalogs", () => {
  it("makes a valid canvas of a page, a grid in its columns and a row in its shares", () => {
    const canvas = canvasFromPage(page);
    expect(validateCanvas(canvas, analyticsCatalog)).toEqual([]);
    const at = Object.fromEntries(canvas.items.map((item) => [item.id, item]));
    expect(Object.keys(at)).toEqual(["title", "a", "b", "c", "card", "why"]);
    expect([at.a!.x, at.b!.x, at.c!.x]).toEqual([40, 340, 640]);
    expect(at.b!.y).toBe(at.a!.y);
    // Two shares to one, of the 860 left after the gap.
    expect([at.card!.w, at.why!.x, at.why!.w]).toEqual([573, 633, 287]);
    // The card came whole.
    expect(canvas.components.map((component) => component.id)).toContain("note");
  });

  it("makes a valid page of that canvas, in the same order, a row keeping its shares", () => {
    const back = pageFromCanvas(canvasFromPage(page));
    expect(validatePage(back, analyticsCatalog)).toEqual([]);
    const root = back.components.find((component) => component.id === "root")!;
    expect(root.component).toBe("Column");
    // The page's own containers: the grid is a Grid again, and the row has its shares.
    const held = back.components.filter((component) => component.component === "Row" || component.component === "Grid");
    expect(held.map((each) => [each.component, each.children])).toEqual([["Grid", ["a", "b", "c"]], ["Row", ["card", "why"]]]);
    expect(held[1]!.widths).toEqual([2, 1]);
    expect((root.children as string[])[0]).toBe("title");
  });
});

describe("a page through a canvas and back", () => {
  const text = (id: string) => ({ id, component: "Text", text: id });
  const page: PageDocument = {
    id: "p",
    title: "Page",
    catalogId: analyticsCatalog.id,
    components: [
      { id: "root", component: "Column", gap: 6, children: ["head", "numbers", "body", "views"] },
      text("head"),
      // A grid that wraps: five in three columns.
      { id: "numbers", component: "Grid", columns: 3, gap: 4, children: ["n1", "n2", "n3", "n4", "n5"] },
      ...["n1", "n2", "n3", "n4", "n5"].map(text),
      { id: "body", component: "Row", widths: [2, 1], align: "start", children: ["wide", "side"] },
      text("wide"),
      // A column inside a row, with a column inside it.
      { id: "side", component: "Column", gap: 2, children: ["s1", "inner"] },
      text("s1"),
      { id: "inner", component: "Column", padding: 2, children: ["s2", "s3"] },
      text("s2"),
      text("s3"),
      { id: "views", component: "Tabs", tabs: [{ title: "One", child: "tab-one" }, { title: "Two", child: "tab-two" }] },
      { id: "tab-one", component: "Column", children: ["t1"] },
      text("t1"),
      text("tab-two"),
    ],
  };
  const byId = (doc: PageDocument) => Object.fromEntries(doc.components.map((component) => [component.id, component]));

  it("brings along what tabs hold", () => {
    const canvas = canvasFromPage(page);
    expect(validateCanvas(canvas, analyticsCatalog)).toEqual([]);
    expect(canvas.components.map((component) => component.id)).toEqual(expect.arrayContaining(["views", "tab-one", "t1", "tab-two"]));
  });

  it("comes back as it was when nothing is moved", () => {
    const back = pageFromCanvas(canvasFromPage(page));
    expect(validatePage(back, analyticsCatalog)).toEqual([]);
    expect(byId(back)).toEqual(byId(page));
  });

  it("keeps a container's id and settings when something is taken out of it or moved in it", () => {
    const canvas = canvasFromPage(page);
    const at = (id: string) => canvas.items.find((item) => item.id === id)!;
    // The second and third numbers change places; the fifth is taken off the canvas.
    const items = canvas.items.filter((item) => item.id !== "n5").map((item) => (item.id === "n2" ? { ...item, x: at("n3").x } : item.id === "n3" ? { ...item, x: at("n2").x } : item));
    const back = byId(pageFromCanvas({ ...canvas, items, components: canvas.components.filter((component) => component.id !== "n5") }));
    expect(back.numbers).toEqual({ id: "numbers", component: "Grid", columns: 3, gap: 4, children: ["n1", "n3", "n2", "n4"] });
    expect(back.body).toEqual(byId(page).body);
    expect(back.inner).toEqual(byId(page).inner);
    expect(back.root).toEqual(byId(page).root);
  });
});

// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { type PairCache, aimDrop, coveredAt, measureDrop, measurePair } from "./measure.js";
import { pageSurface } from "@surfaces-ui/document";

const rect = (left: number, top: number, width: number, height: number) => ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON: () => ({}) }) as DOMRect;

afterEach(() => vi.restoreAllMocks());

/** An element at 400 px in a holder; the two cells of the probe's grid land where `cells` says, as the stylesheet would have drawn them. */
function setup(cells: [DOMRect, DOMRect]) {
  document.body.innerHTML = '<div id="holder"><div class="sf-arrange-frame" data-component="el"></div></div>';
  const el = document.querySelector<HTMLElement>("[data-component=el]")!;
  const seen: string[] = [];
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
    if (this === el) return rect(10, 10, 400, 80);
    if (this.parentElement?.classList.contains("sf-a2-grid")) {
      seen.push("cell");
      return cells[[...this.parentElement.children].indexOf(this)]!;
    }
    // The probe's own frame: where it is put.
    return rect(0, 0, 400, 80);
  });
  return { el, seen };
}

describe("measurePair", () => {
  it("reads whether two land on one line, and their boxes and gap, from a hidden grid put where the element is", () => {
    const { el } = setup([rect(5, 5, 187, 70), rect(207, 5, 188, 70)]);
    const holder = el.parentElement!;
    let during: Element | null = null;
    const append = holder.append.bind(holder);
    holder.append = ((...nodes: Node[]) => {
      append(...nodes);
      during = holder.querySelector(":scope > [aria-hidden=true]");
    }) as typeof holder.append;
    const pair = measurePair(el);
    expect(pair).toEqual({ fits: true, gap: 15, left: { dx: 5, width: 187 }, right: { dx: 207, width: 188 } });
    // It was out of the way while it was there (absolute, hidden, inert, with the grid class the renderer uses), and is gone.
    expect(during).not.toBeNull();
    expect((during as unknown as HTMLElement).style.position).toBe("absolute");
    expect((during as unknown as HTMLElement).hasAttribute("inert")).toBe(true);
    expect((during as unknown as HTMLElement).querySelector(".sf-a2-grid")!.children).toHaveLength(2);
    expect(holder.children).toHaveLength(1);
  });

  it("says no where the stylesheet stacks them", () => {
    const { el } = setup([rect(5, 5, 390, 70), rect(5, 91, 390, 70)]);
    expect(measurePair(el)?.fits).toBe(false);
  });

  it("is kept for the drag, by what holds the element and its width, and read again by the next drag", () => {
    const { el, seen } = setup([rect(5, 5, 187, 70), rect(207, 5, 188, 70)]);
    const cache: PairCache = new Map();
    measurePair(el, cache);
    const once = seen.length;
    measurePair(el, cache);
    expect(seen.length).toBe(once);
    measurePair(el, new Map());
    expect(seen.length).toBeGreaterThan(once);
  });
});

describe("measureDrop and aimDrop", () => {
  it("reads containers and what they hold where they are drawn, leaves out what is dragged, and answers anywhere in view", () => {
    document.body.innerHTML = `<div class="sf-arrange-region">
      <div class="sf-arrange-root" data-component="root">
        <div class="sf-arrange-frame" data-component="a"></div>
        <div class="sf-arrange-frame" data-component="b"></div>
      </div></div>`;
    const surface = pageSurface({
      id: "p",
      title: "P",
      catalogId: "c",
      components: [
        { id: "root", component: "Column", children: ["a", "b"] },
        { id: "a", component: "Text", text: "a" },
        { id: "b", component: "Text", text: "b" },
      ],
    });
    const boxes: Record<string, DOMRect> = { root: rect(0, 0, 500, 300), a: rect(10, 10, 480, 100), b: rect(10, 134, 480, 100) };
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
      return boxes[(this as HTMLElement).dataset.component ?? ""] ?? (this.classList.contains("sf-arrange-region") ? rect(0, 0, 500, 300) : rect(0, 0, 0, 0));
    });
    const measure = measureDrop(surface, document.querySelector(".sf-arrange-region"), "a");
    expect(measure.boxes).toHaveLength(1);
    expect(measure.boxes[0]!.children.map((c) => c.id)).toEqual(["b"]);
    const shown = aimDrop(measure, { x: 250, y: 120 }, undefined);
    expect(shown.target).toMatchObject({ kind: "place", container: "root" });
    expect(aimDrop(measure, { x: 900, y: 120 }, undefined).target).toBeUndefined();
    // Every point in view has an answer, including the margin.
    for (let y = 0; y <= 300; y += 25) for (let x = 0; x <= 500; x += 25) expect(aimDrop(measure, { x, y }, undefined).target, `${x},${y}`).toBeDefined();
  });
});

describe("what is drawn inside tabs", () => {
  it("takes a drop, in a margin around the surface too", () => {
    document.body.innerHTML = '<div id="region"><div class="sf-arrange-root" data-component="root"><div class="sf-arrange-frame" data-component="tabs"><div class="sf-arrange-frame" data-component="inner"><div class="sf-arrange-frame" data-component="a"></div></div></div></div></div>';
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(() => rect(100, 100, 400, 300));
    const page = {
      id: "p",
      title: "P",
      components: [
        { id: "root", component: "Column", children: ["tabs"] },
        { id: "tabs", component: "Tabs", tabs: [{ title: "One", child: "inner" }] },
        { id: "inner", component: "Column", children: ["a"] },
        { id: "a", component: "Text", text: "A" },
      ],
    };
    const measured = measureDrop(pageSurface(page as never), document.getElementById("region"), "");
    expect(measured.boxes.map((b) => b.id)).toEqual(["root", "inner"]);
    expect(aimDrop(measured, { x: 90, y: 200 }, undefined).target).toBeDefined();
    // Above and below it, as after a drag scrolled to its end; not beside it.
    expect(aimDrop(measured, { x: 200, y: 5 }, undefined).target).toMatchObject({ kind: "place", container: "root", index: 0 });
    expect(aimDrop(measured, { x: 200, y: 700 }, undefined).target).toMatchObject({ kind: "place", container: "root", index: 1 });
    expect(aimDrop(measured, { x: 60, y: 200 }, undefined).target).toBeUndefined();
  });
});

describe("an empty container", () => {
  it("is marked below its bar, and takes a drop anywhere in it", () => {
    document.body.innerHTML = '<div id="region"><div class="sf-arrange-root" data-component="root"><div class="sf-arrange-frame" data-component="none"><div class="sf-arrange-bar"></div></div></div></div>';
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
      if (this.classList.contains("sf-arrange-bar")) return rect(105, 105, 390, 32);
      return this.getAttribute("data-component") === "none" ? rect(100, 100, 400, 82) : rect(100, 100, 400, 300);
    });
    const page = { id: "p", title: "P", components: [{ id: "root", component: "Column", children: ["none"] }, { id: "none", component: "Row", children: [] }] };
    const measured = measureDrop(pageSurface(page as never), document.getElementById("region"), "");
    for (const y of [104, 120, 140, 180]) expect(aimDrop(measured, { x: 300, y }, undefined).target).toMatchObject({ kind: "place", container: "none", index: 0, empty: true, slot: { left: 100, top: 137, width: 400, height: 45 } });
  });
});

describe("coveredAt", () => {
  const page = () => {
    document.body.innerHTML = '<div id="in"><h1 id="heading"></h1><div id="region"><p id="inside"></p></div><footer id="foot"></footer></div><aside id="side"></aside><div id="sheet" style="position: fixed"></div><div id="over"></div>';
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
      return { region: rect(100, 100, 400, 300), heading: rect(100, 0, 400, 100), foot: rect(100, 400, 400, 100), sheet: rect(0, 350, 600, 250), over: rect(100, 380, 400, 100), side: rect(505, 0, 95, 600) }[this.id] ?? rect(0, 0, 600, 600);
    });
    const at = (id: string, x: number, y: number) => {
      (document as unknown as { elementFromPoint: unknown }).elementFromPoint = () => document.getElementById(id);
      return coveredAt(document.getElementById("region"), { x, y });
    };
    return at;
  };
  it("is true for what lies over the surface, at its sides and over its ends, and never for what is in it or holds it", () => {
    const at = page();
    for (const [id, x, y] of [["inside", 300, 200], ["region", 300, 200], ["in", 300, 200], ["in", 300, 420]] as const) expect(at(id, x, y)).toBe(false);
    // In the page's flow, above and below: that is the surface's reach.
    expect(at("heading", 300, 50)).toBe(false);
    expect(at("foot", 300, 450)).toBe(false);
    // A fixed panel over it and beyond its end, one that overlaps it in the flow, and a panel beside it.
    for (const [id, x, y] of [["sheet", 300, 380], ["sheet", 300, 450], ["over", 300, 390], ["over", 300, 450], ["side", 510, 200]] as const) expect(at(id, x, y)).toBe(true);
  });
});

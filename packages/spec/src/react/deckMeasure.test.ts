// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import type { DeckDocument } from "@surfaces-ui/document";
import { measureDeckLayout } from "./deckMeasure.js";

// jsdom lays nothing out, so each element is given the box a browser would have measured.
type Box = { left: number; top: number; width: number; height: number };
const boxed = (element: HTMLElement, box: Box) => {
  element.getBoundingClientRect = () => ({ ...box, x: box.left, y: box.top, right: box.left + box.width, bottom: box.top + box.height, toJSON: () => box }) as DOMRect;
  return element;
};
const el = (className: string, box?: Box, attributes: Record<string, string> = {}) => {
  const element = document.createElement("div");
  element.className = className;
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
  return box ? boxed(element, box) : element;
};
const SLIDE: Box = { left: 0, top: 0, width: 960, height: 540 };
const slideEl = (id: string, layout: string, box: Box = SLIDE) => el("sf-deck-slide", box, { "data-slide": id, "data-layout": layout });

const deck: Pick<DeckDocument, "slides"> = {
  slides: [
    { id: "open", layout: "title", title: "A workbench", text: "What it is for.", points: [{ title: "One" }, { title: "Two" }] },
    { id: "numbers", layout: "free", title: "The numbers", canvas: { id: "numbers", title: "The numbers", catalogId: "c", width: 960, height: 540, items: [], components: [] } },
  ],
};

describe("what the drawn slides show is cut off", () => {
  it("says nothing was measured where no slide has a size", () => {
    const root = el("list");
    expect(measureDeckLayout(root, deck)).toBeUndefined();
    root.append(slideEl("open", "title", { left: 0, top: 0, width: 0, height: 0 }));
    expect(measureDeckLayout(root, deck)).toBeUndefined();
  });

  it("has no notes for a slide whose words are inside it", () => {
    const root = el("list");
    const slide = slideEl("open", "title");
    slide.append(el("sf-deck-title", { left: 40, top: 100, width: 800, height: 80 }), el("sf-deck-text", { left: 40, top: 200, width: 600, height: 60 }));
    root.append(slide);
    expect(measureDeckLayout(root, deck)).toEqual([]);
  });

  it("names the words of a fixed slide that run past its edge, and those that reach its foot", () => {
    const root = el("list");
    const slide = slideEl("open", "title");
    const points = el("sf-deck-points");
    const first = boxed(document.createElement("li"), { left: 40, top: 300, width: 400, height: 200 });
    const second = boxed(document.createElement("li"), { left: 40, top: 420, width: 400, height: 200 });
    points.append(first, second);
    slide.append(el("sf-deck-title", { left: 40, top: 100, width: 800, height: 80 }), points, el("sf-deck-foot", { left: 20, top: 490, width: 900, height: 40 }));
    root.append(slide);
    const notes = measureDeckLayout(root, deck)!;
    expect(notes.map((note) => `${note.kind}:${note.part}:${note.number}:${note.item}`)).toEqual(["cut-off:open:1:points/0", "cut-off:open:1:points/1"]);
    expect(notes[0]!.message).toContain("point 1 runs into the line at the foot");
    expect(notes[1]!.message).toContain("point 2 runs past the edge of the slide");
  });

  it("names an item of a free slide that holds more than its box shows", () => {
    const root = el("list");
    const slide = slideEl("numbers", "free");
    const fits = el("sf-canvas-item", undefined, { "data-item": "head" });
    Object.defineProperties(fits, { scrollHeight: { value: 61 }, clientHeight: { value: 60 }, scrollWidth: { value: 300 }, clientWidth: { value: 300 } });
    const spills = el("sf-canvas-item", undefined, { "data-item": "body" });
    Object.defineProperties(spills, { scrollHeight: { value: 240 }, clientHeight: { value: 180 }, scrollWidth: { value: 300 }, clientWidth: { value: 300 } });
    slide.append(fits, spills);
    root.append(slide);
    const notes = measureDeckLayout(root, deck)!;
    expect(notes).toHaveLength(1);
    expect(notes[0]).toMatchObject({ kind: "cut-off", part: "numbers", number: 2, item: "body" });
    expect(notes[0]!.message).toContain("60 taller");
  });

  it("reads a fixed slide an editor drew as a canvas by its fields, and asks for fewer words", () => {
    const root = el("list");
    // What the editor's list holds for a slide in a fixed layout: the canvas made of it.
    const slide = slideEl("open", "free");
    const sized = (item: string, scroll: number, client: number) => {
      const element = el("sf-canvas-item", undefined, { "data-item": item });
      Object.defineProperties(element, { scrollHeight: { value: scroll }, clientHeight: { value: client }, scrollWidth: { value: 300 }, clientWidth: { value: 300 } });
      return element;
    };
    slide.append(sized("title", 60, 60), sized("words", 190, 120), sized("point-2", 89, 28));
    root.append(slide);
    const notes = measureDeckLayout(root, deck)!;
    // One note for the slide: its fields are put right together.
    expect(notes).toHaveLength(1);
    expect(notes[0]!.item).toBeUndefined();
    expect(notes[0]!.message).toContain("the text and point 2 do not fit the room this layout gives them");
    expect(notes[0]!.message).not.toContain('"h"');
    slide.replaceChildren(sized("title", 90, 60));
    expect(measureDeckLayout(root, deck)).toMatchObject([{ item: "title" }]);
  });

  it("reads a slide once, from the first drawing of it that has a size", () => {
    const root = el("list");
    const hidden = slideEl("open", "title", { left: 0, top: 0, width: 0, height: 0 });
    const shown = slideEl("open", "title");
    shown.append(el("sf-deck-title", { left: 40, top: 500, width: 800, height: 80 }));
    const again = slideEl("open", "title");
    again.append(el("sf-deck-title", { left: 40, top: 500, width: 800, height: 80 }));
    root.append(hidden, shown, again, slideEl("gone", "title"));
    expect(measureDeckLayout(root, deck)).toHaveLength(1);
  });

  it("says which number is broken across two lines, though nothing is cut off", () => {
    // jsdom draws no lines, so the range is given the boxes a browser would have: the number on two lines.
    const real = document.createRange.bind(document);
    document.createRange = () => {
      const range = real();
      range.getClientRects = () => {
        const word = range.toString();
        const line = (top: number) => ({ top, left: 0, width: 80, height: 30 }) as DOMRect;
        return (word === "$7,277,705" ? [line(100), line(130)] : [line(100)]) as unknown as DOMRectList;
      };
      return range;
    };
    try {
      const root = el("list");
      const slide = slideEl("numbers", "free");
      const item = el("sf-canvas-item", { left: 40, top: 140, width: 200, height: 120 }, { "data-item": "revenue" });
      item.innerHTML = "<span>Revenue this year</span><strong>$7,277,705</strong><em>year-on-year</em>";
      slide.append(item);
      root.append(slide);
      expect(measureDeckLayout(root, deck)).toEqual([
        { kind: "split-word", part: "numbers", number: 2, item: "revenue", message: expect.stringContaining('"revenue" breaks "$7,277,705" across two lines') },
      ]);
    } finally {
      document.createRange = real;
    }
  });
  it("says when figures or a table take little of a tall box, and how much larger to draw them", () => {
    const real = document.createRange.bind(document);
    document.createRange = () => {
      const range = real();
      // Two lines of words at the top of the item: 60 of its 240.
      range.getClientRects = () => [{ top: 100, bottom: 160, left: 40, width: 80, height: 60 }] as unknown as DOMRectList;
      return range;
    };
    try {
      const placed = { slides: [deck.slides[0]!, { ...deck.slides[1]!, canvas: { id: "numbers", title: "The numbers", catalogId: "c", width: 960, height: 540, items: [{ id: "kpis", x: 40, y: 100, w: 880, h: 240 }, { id: "trend", x: 40, y: 100, w: 880, h: 240 }, { id: "note", x: 40, y: 400, w: 880, h: 60 }], components: [] } }] } as Pick<DeckDocument, "slides">;
      const root = el("list");
      const slide = slideEl("numbers", "free");
      const kpis = el("sf-canvas-item", { left: 40, top: 100, width: 880, height: 240 }, { "data-item": "kpis" });
      kpis.innerHTML = "<span>Revenue</span><strong>$7.28M</strong>";
      // A chart fills its box with what it draws, and a line of words in a low box is as it should be.
      const trend = el("sf-canvas-item", { left: 40, top: 100, width: 880, height: 240 }, { "data-item": "trend" });
      trend.innerHTML = "<span>Revenue</span><canvas></canvas>";
      const note = el("sf-canvas-item", { left: 40, top: 400, width: 880, height: 60 }, { "data-item": "note" });
      note.innerHTML = "<span>Completed orders only.</span>";
      slide.append(kpis, trend, note);
      root.append(slide);
      expect(measureDeckLayout(root, placed)).toEqual([{ kind: "unfilled", part: "numbers", number: 2, item: "kpis", message: expect.stringContaining('"kpis" fills 25% of its height') }]);
      expect(measureDeckLayout(root, placed)![0]!.message).toContain('"scale": 2, or give it a smaller "h" (about 80)');
    } finally {
      document.createRange = real;
    }
  });
});

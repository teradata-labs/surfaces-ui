import { describe, expect, it } from "vitest";
import { A2UI_VERSION, type CanvasItem, type DeckDocument, type ReportDocument, deckLayoutNotes, isStandInText, reportLayoutNotes } from "./index.js";

// A made-up catalog's names: nothing here knows a component, only that some hold words.
const free = (items: CanvasItem[], texts: Record<string, string | undefined> = {}): DeckDocument["slides"][number] => ({
  id: "numbers",
  layout: "free",
  title: "The numbers",
  canvas: {
    id: "numbers",
    title: "The numbers",
    catalogId: "urn:test:own:v1",
    a2ui: A2UI_VERSION,
    width: 960,
    height: 540,
    items,
    components: items.map((item) => (item.id in texts ? (texts[item.id] === undefined ? { id: item.id, component: "Picture" } : { id: item.id, component: "Words", text: texts[item.id] }) : { id: item.id, component: "Words", text: "Revenue rose 12%" })),
  },
});
const notesOf = (...slides: DeckDocument["slides"]) => deckLayoutNotes({ slides });
const kinds = (...slides: DeckDocument["slides"]) => notesOf(...slides).map((note) => `${note.kind}:${note.item ?? ""}`);

describe("what a deck's own numbers say of how it looks", () => {
  it("has nothing to say of a slide laid out with room", () => {
    expect(
      notesOf(
        { id: "open", layout: "title", title: "A workbench", text: "What it is for.", points: [{ title: "Agents build" }] },
        free([
          { id: "head", x: 40, y: 40, w: 880, h: 60 },
          { id: "body", x: 40, y: 120, w: 420, h: 380 },
          { id: "chart", x: 500, y: 120, w: 420, h: 380 },
        ]),
      ),
    ).toEqual([]);
  });

  it("names the slide by its number and title", () => {
    const [note] = notesOf({ id: "open", layout: "title", title: "A workbench" }, free([{ id: "head", x: 8, y: 100, w: 300, h: 60 }]));
    expect(note).toMatchObject({ kind: "near-edge", part: "numbers", number: 2, item: "head" });
    expect(note!.message).toContain('Slide 2 ("The numbers")');
    expect(note!.message).toContain("left edge");
  });

  it("notes words near the edge, and not a picture that fills the slide", () => {
    expect(kinds(free([{ id: "head", x: 8, y: 100, w: 300, h: 60 }]))).toEqual(["near-edge:head"]);
    expect(kinds(free([{ id: "photo", x: 0, y: 0, w: 960, h: 540 }], { photo: undefined }))).toEqual([]);
  });

  it("notes words over words, and not words over a picture, a shared border or items of one group", () => {
    const a = { id: "a", x: 40, y: 40, w: 400, h: 100 };
    expect(kinds(free([a, { id: "b", x: 200, y: 100, w: 400, h: 100 }]))).toEqual(["overlap:b"]);
    expect(kinds(free([{ id: "photo", x: 40, y: 40, w: 880, h: 460 }, a], { photo: undefined }))).toEqual([]);
    expect(kinds(free([a, { id: "b", x: 436, y: 40, w: 400, h: 100 }]))).toEqual([]);
    expect(kinds(free([{ ...a, group: "card" }, { id: "b", x: 60, y: 60, w: 200, h: 40, group: "card" }]))).toEqual([]);
  });

  it("finds words that stand in for words, on a fixed slide and a free one", () => {
    expect(kinds({ id: "s", layout: "title", title: "TODO title", text: "Lorem ipsum dolor", points: [{ title: "Fine" }, { title: "Second", text: "[insert figure]" }] })).toEqual(["placeholder:title", "placeholder:text", "placeholder:points/1"]);
    expect(kinds(free([{ id: "head", x: 40, y: 40, w: 400, h: 60 }], { head: "Click to add title" }))).toEqual(["placeholder:head"]);
  });

  it("does not take ordinary words for stand-ins", () => {
    for (const text of ["Replace the old pipeline", "Our to-do list", "A todo app", "XXL sizes", "Tbd Corp is not a word"]) expect(isStandInText(text), text).toBe(false);
    for (const text of ["TODO", "Owner: TBD", "REPLACE with the figure", "xxx", "Lorem ipsum", "[Insert name]", "Your title here"]) expect(isStandInText(text), text).toBe(true);
  });
});

describe("what a report's own words say", () => {
  it("finds a stand-in in a heading, a text and a caption, by the block's number", () => {
    const report: Pick<ReportDocument, "blocks"> = {
      blocks: [
        { id: "h", kind: "heading", text: "Summary" },
        { id: "t", kind: "text", text: "Lorem ipsum dolor sit amet." },
        { id: "f", kind: "figure", component: "chart", caption: "TODO caption" },
        { id: "b", kind: "break" },
      ],
    };
    expect(reportLayoutNotes(report).map((note) => `${note.kind}:${note.part}:${note.number}`)).toEqual(["placeholder:t:2", "placeholder:f:3"]);
  });
});

// @vitest-environment jsdom
import type { DeckDocument } from "@surfaces-ui/document";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { analyticsCatalog } from "../analytics.js";
import { DeckEditor, slideOnCanvas, slideWithWords } from "./deckEditor.js";
import { analyticsRenderers } from "./renderers.js";

const deck: DeckDocument = {
  id: "d",
  title: "A deck",
  catalogId: analyticsCatalog.id,
  slides: [
    { id: "one", layout: "title", title: "First" },
    { id: "two", layout: "media", title: "Second", media: { src: "shot", alt: "A screen." } },
  ],
};

function draw(onChange = vi.fn()) {
  render(<DeckEditor deck={deck} onChange={onChange} catalog={analyticsCatalog} renderers={analyticsRenderers} images={[{ name: "shot", shows: "A screen." }]} resolveImage={() => "/shot.png"} />);
  return onChange;
}

afterEach(cleanup);

// These tests draw a whole editor, or check every catalog example; on a busy runner (the release run, which builds and
// tests every package at once) they have gone past the default 5 seconds.
vi.setConfig({ testTimeout: 30_000 });

describe("DeckEditor", () => {
  it("arranges a free slide's canvas from the keyboard, and Undo takes it back", () => {
    const canvas = { id: "c", title: "C", catalogId: analyticsCatalog.id, width: 960, height: 540, items: [{ id: "words", x: 100, y: 100, w: 200, h: 60 }], components: [{ id: "words", component: "Text", text: "Hello" }] };
    let now: DeckDocument = { ...deck, slides: [{ id: "free", layout: "free", title: "Free", canvas }] };
    const onChange = vi.fn((next: DeckDocument) => {
      now = next;
    });
    const view = render(<DeckEditor deck={now} onChange={onChange} catalog={analyticsCatalog} renderers={analyticsRenderers} />);
    const again = () => view.rerender(<DeckEditor deck={now} onChange={onChange} catalog={analyticsCatalog} renderers={analyticsRenderers} />);
    const item = () => (now.slides[0] as unknown as { canvas: typeof canvas }).canvas.items[0];
    fireEvent.focus(screen.getByRole("button", { name: /Text words, at 100, 100/ }));
    again();
    const board = document.querySelector(".sf-deck-editor-stage .sf-canvas-board")!;
    fireEvent.keyDown(board, { key: "ArrowRight" });
    expect(item()).toMatchObject({ x: 120, y: 100 });
    again();
    fireEvent.keyDown(board, { key: "ArrowDown", shiftKey: true });
    expect(item()).toMatchObject({ w: 200, h: 80 });
    again();
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(item()).toMatchObject({ x: 120, h: 60 });
  });

  it("lists the slides and edits the current one's title", () => {
    const onChange = draw();
    expect(screen.getByRole("button", { name: /1\s*First\s*Title/ })).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Opening" } });
    expect(onChange.mock.lastCall![0].slides[0].title).toBe("Opening");
  });

  it("changes a slide's layout, keeping its words", () => {
    const onChange = draw();
    fireEvent.change(screen.getByLabelText("Layout"), { target: { value: "free" } });
    const slide = onChange.mock.lastCall![0].slides[0];
    expect(slide.layout).toBe("free");
    expect(slide.title).toBe("First");
    // Its title becomes a heading on the canvas, where a title slide has it and as large, a thing of its own to move.
    expect(slide.canvas.components).toEqual([{ id: "title", component: "Text", text: "First", variant: "h2" }]);
    expect(slide.canvas.items).toEqual([{ id: "title", x: 77, y: 162, w: 806, h: 64, scale: 2.4 }]);
  });

  it("types over any words of a canvas item in place: Enter starts, Tab goes to the next", () => {
    const canvas = { id: "c", title: "C", catalogId: analyticsCatalog.id, width: 960, height: 540, items: [{ id: "n", x: 100, y: 100, w: 220, h: 100 }], components: [{ id: "n", component: "Stat", label: "Stays", value: "12" }] };
    const onChange = vi.fn();
    render(<DeckEditor deck={{ ...deck, slides: [{ id: "free", layout: "free", title: "Free", canvas }] }} onChange={onChange} catalog={analyticsCatalog} renderers={analyticsRenderers} />);
    fireEvent.focus(screen.getByRole("button", { name: /Stat n, at 100, 100/ }));
    fireEvent.keyDown(document.querySelector(".sf-deck-editor-stage .sf-canvas-board")!, { key: "Enter" });
    const box = () => screen.getByRole("textbox", { name: "The words of the selected item" }) as HTMLTextAreaElement;
    // The number first, since that is what the item is for; Tab reaches its label.
    expect(box().value).toBe("12");
    fireEvent.keyDown(box(), { key: "Tab" });
    expect(box().value).toBe("Stays");
    fireEvent.change(box(), { target: { value: "Nights" } });
    fireEvent.keyDown(box(), { key: "Enter", metaKey: true });
    expect(onChange.mock.lastCall![0].slides[0].canvas.components[0]).toMatchObject({ label: "Nights", value: "12" });
  });

  it("keeps the words being typed when the board is pressed elsewhere", () => {
    const canvas = { id: "c", title: "C", catalogId: analyticsCatalog.id, width: 960, height: 540, items: [{ id: "words", x: 100, y: 100, w: 200, h: 60 }], components: [{ id: "words", component: "Text", text: "Hello" }] };
    const onChange = vi.fn();
    render(<DeckEditor deck={{ ...deck, slides: [{ id: "free", layout: "free", title: "Free", canvas }] }} onChange={onChange} catalog={analyticsCatalog} renderers={analyticsRenderers} />);
    fireEvent.focus(screen.getByRole("button", { name: /Text words, at 100, 100/ }));
    const board = document.querySelector(".sf-deck-editor-stage .sf-canvas-board")!;
    fireEvent.keyDown(board, { key: "Enter" });
    fireEvent.change(screen.getByRole("textbox", { name: "The words of the selected item" }), { target: { value: "Goodbye" } });
    fireEvent.pointerDown(board);
    expect(onChange.mock.lastCall![0].slides[0].canvas.components[0]).toMatchObject({ text: "Goodbye" });
    expect(screen.queryByRole("textbox", { name: "The words of the selected item" })).toBeNull();
  });

  it("copies, pastes, cuts and duplicates a canvas item, and Undo and Redo go both ways", () => {
    const canvas = { id: "c", title: "C", catalogId: analyticsCatalog.id, width: 960, height: 540, items: [{ id: "words", x: 100, y: 100, w: 200, h: 60 }], components: [{ id: "words", component: "Text", text: "Hello" }] };
    let now: DeckDocument = { ...deck, slides: [{ id: "free", layout: "free", title: "Free", canvas }] };
    const onChange = vi.fn((next: DeckDocument) => {
      now = next;
    });
    const view = render(<DeckEditor deck={now} onChange={onChange} catalog={analyticsCatalog} renderers={analyticsRenderers} />);
    const again = () => view.rerender(<DeckEditor deck={now} onChange={onChange} catalog={analyticsCatalog} renderers={analyticsRenderers} />);
    const items = () => (now.slides[0] as unknown as { canvas: typeof canvas }).canvas.items;
    const board = () => document.querySelector(".sf-deck-editor-stage .sf-canvas-board")!;
    const held = new Map<string, string>();
    const clipboardData = { setData: (type: string, value: string) => held.set(type, value), getData: (type: string) => held.get(type) ?? "", files: [] };
    fireEvent.focus(screen.getByRole("button", { name: /Text words, at 100, 100/ }));
    again();
    fireEvent.copy(board(), { clipboardData });
    expect(held.get("text/plain")).toBe("Hello");
    fireEvent.paste(board(), { clipboardData });
    expect(items().map((item) => [item.x, item.y])).toEqual([[100, 100], [120, 120]]);
    again();
    // The copy is selected: cutting takes it away again, and it can be pasted back.
    fireEvent.cut(board(), { clipboardData });
    expect(items()).toHaveLength(1);
    again();
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(items()).toHaveLength(2);
    again();
    fireEvent.click(screen.getByRole("button", { name: "Redo" }));
    expect(items()).toHaveLength(1);
    again();
    // The keys do the same from anywhere in the editor.
    fireEvent.keyDown(board(), { key: "z", metaKey: true });
    expect(items()).toHaveLength(2);
    again();
    fireEvent.keyDown(board(), { key: "z", metaKey: true, shiftKey: true });
    expect(items()).toHaveLength(1);
    again();
    // Plain words from somewhere else become a new piece of text.
    held.clear();
    held.set("text/plain", "From a note");
    fireEvent.paste(board(), { clipboardData });
    expect((now.slides[0] as unknown as { canvas: { components: { text?: string }[] } }).canvas.components.at(-1)).toMatchObject({ component: "Text", text: "From a note" });
  });

  it("selects several canvas items and moves, copies and removes them together", () => {
    const canvas = {
      id: "c",
      title: "C",
      catalogId: analyticsCatalog.id,
      width: 960,
      height: 540,
      items: [
        { id: "a", x: 100, y: 100, w: 200, h: 60 },
        { id: "b", x: 400, y: 100, w: 200, h: 60 },
        { id: "c", x: 100, y: 300, w: 200, h: 60 },
      ],
      components: [
        { id: "a", component: "Text", text: "A" },
        { id: "b", component: "Text", text: "B" },
        { id: "c", component: "Text", text: "C" },
      ],
    };
    let now: DeckDocument = { ...deck, slides: [{ id: "free", layout: "free", title: "Free", canvas }] };
    const onChange = vi.fn((next: DeckDocument) => {
      now = next;
    });
    const view = render(<DeckEditor deck={now} onChange={onChange} catalog={analyticsCatalog} renderers={analyticsRenderers} />);
    const again = () => view.rerender(<DeckEditor deck={now} onChange={onChange} catalog={analyticsCatalog} renderers={analyticsRenderers} />);
    const items = () => (now.slides[0] as unknown as { canvas: typeof canvas }).canvas.items;
    const board = () => document.querySelector(".sf-deck-editor-stage .sf-canvas-board")!;
    fireEvent.focus(screen.getByRole("button", { name: /Text a, at/ }));
    // Shift with a press adds another.
    fireEvent.pointerDown(screen.getByRole("button", { name: /Text b, at/ }), { button: 0, shiftKey: true });
    const chosen = () => [...document.querySelectorAll(".sf-deck-editor-stage .sf-canvas-board [data-selected]")].map((each) => each.getAttribute("data-item"));
    expect(chosen()).toEqual(["a", "b"]);
    fireEvent.keyDown(board(), { key: "ArrowDown" });
    expect(items().map((item) => item.y)).toEqual([120, 120, 300]);
    again();
    const held = new Map<string, string>();
    const clipboardData = { setData: (type: string, value: string) => held.set(type, value), getData: (type: string) => held.get(type) ?? "", files: [] };
    fireEvent.copy(board(), { clipboardData });
    fireEvent.paste(board(), { clipboardData });
    expect(items()).toHaveLength(5);
    // The copies keep their arrangement, a step aside, and are what is selected now.
    expect(items().slice(3).map((item) => [item.x, item.y])).toEqual([[120, 140], [420, 140]]);
    again();
    fireEvent.keyDown(board(), { key: "Delete" });
    expect(items().map((item) => item.id)).toEqual(["a", "b", "c"]);
    again();
    // Cmd+A takes everything.
    fireEvent.focus(screen.getByRole("button", { name: /Text c, at/ }));
    fireEvent.keyDown(board(), { key: "a", metaKey: true });
    expect(chosen()).toEqual(["a", "b", "c"]);
  });

  it("lines up several selected items from the panel, and changes a chart's settings", () => {
    const canvas = {
      id: "c",
      title: "C",
      catalogId: analyticsCatalog.id,
      width: 960,
      height: 540,
      items: [
        { id: "a", x: 100, y: 100, w: 200, h: 60 },
        { id: "b", x: 400, y: 160, w: 100, h: 40 },
        { id: "chart", x: 100, y: 260, w: 500, h: 260 },
      ],
      components: [
        { id: "a", component: "Text", text: "A" },
        { id: "b", component: "Text", text: "B", variant: "h2" },
        { id: "chart", component: "Chart", sourceId: "page", sql: "SELECT * FROM t", type: "bar", x: "name", y: [{ column: "amount", aggregate: "sum" }] },
      ],
    };
    let now: DeckDocument = { ...deck, slides: [{ id: "free", layout: "free", title: "Free", canvas }] };
    const onChange = vi.fn((next: DeckDocument) => {
      now = next;
    });
    const view = render(<DeckEditor deck={now} onChange={onChange} catalog={analyticsCatalog} renderers={analyticsRenderers} />);
    const again = () => view.rerender(<DeckEditor deck={now} onChange={onChange} catalog={analyticsCatalog} renderers={analyticsRenderers} />);
    const made = () => (now.slides[0] as unknown as { canvas: typeof canvas }).canvas;
    fireEvent.focus(screen.getByRole("button", { name: /Text a, at/ }));
    fireEvent.pointerDown(screen.getByRole("button", { name: /Text b, at/ }), { button: 0, shiftKey: true });
    // The panel is for both now.
    expect(screen.getByText("Selected: 2 items")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Top" }));
    expect(made().items.slice(0, 2).map((item) => item.y)).toEqual([100, 100]);
    again();
    fireEvent.click(screen.getByRole("button", { name: "Same width" }));
    expect(made().items.slice(0, 2).map((item) => item.w)).toEqual([100, 100]);
    again();
    fireEvent.change(screen.getByLabelText("Text colour"), { target: { value: "muted" } });
    expect(made().components.slice(0, 2).map((part) => (part as { color?: string }).color)).toEqual(["muted", "muted"]);
    again();
    // A chart alone: its form and what it measures.
    fireEvent.keyDown(document.querySelector(".sf-deck-editor-stage .sf-canvas-board")!, { key: "Escape" });
    fireEvent.focus(screen.getByRole("button", { name: /Chart chart, at/ }));
    fireEvent.change(screen.getByLabelText("Chart type"), { target: { value: "line" } });
    expect(made().components[2]).toMatchObject({ type: "line" });
    again();
    fireEvent.change(screen.getByLabelText("Called"), { target: { value: "Amount sold" } });
    expect(made().components[2]).toMatchObject({ y: [{ column: "amount", aggregate: "sum", label: "Amount sold" }] });
  });

  it("adds a chart over the host's data with its columns to pick, sizes a group by its box, and reorders slides by dragging", () => {
    const canvas = {
      id: "c",
      title: "C",
      catalogId: analyticsCatalog.id,
      width: 960,
      height: 540,
      items: [
        { id: "a", x: 100, y: 100, w: 100, h: 50 },
        { id: "b", x: 300, y: 200, w: 100, h: 50 },
      ],
      components: [
        { id: "a", component: "Text", text: "A" },
        { id: "b", component: "Text", text: "B" },
      ],
    };
    let now: DeckDocument = { ...deck, slides: [{ id: "free", layout: "free", title: "Free", canvas }, deck.slides[0]!, deck.slides[1]!] };
    const onChange = vi.fn((next: DeckDocument) => {
      now = next;
    });
    const tables = [{ source: "page", name: "sales", columns: [{ name: "region" }, { name: "amount", numeric: true }, { name: "units", numeric: true }] }];
    const draw = () => <DeckEditor deck={now} onChange={onChange} catalog={analyticsCatalog} renderers={analyticsRenderers} tables={tables} />;
    const view = render(draw());
    const again = () => view.rerender(draw());
    const made = () => (now.slides.find((each) => each.id === "free") as unknown as { canvas: typeof canvas }).canvas;
    // A chart starts on the table's first words and first number, and its columns are choices.
    fireEvent.click(screen.getByRole("button", { name: "Chart" }));
    expect(made().components.at(-1)).toMatchObject({ component: "Chart", sourceId: "page", sql: "SELECT * FROM sales", x: "region", y: [{ column: "amount", aggregate: "sum" }] });
    again();
    fireEvent.change(screen.getByLabelText("Column"), { target: { value: "units" } });
    expect(made().components.at(-1)).toMatchObject({ y: [{ column: "units", aggregate: "sum" }] });
    again();
    // Two selected: the box they span has handles, and dragging one sizes both.
    fireEvent.keyDown(document.querySelector(".sf-deck-editor-stage .sf-canvas-board")!, { key: "Escape" });
    fireEvent.focus(screen.getByRole("button", { name: /Text a, at/ }));
    fireEvent.pointerDown(screen.getByRole("button", { name: /Text b, at/ }), { button: 0, shiftKey: true });
    expect(document.querySelectorAll(".sf-canvas-selection[data-span] .sf-canvas-handle").length).toBe(8);
    // Slides: the third dragged onto the first takes its place.
    const rows = [...document.querySelectorAll(".sf-deck-editor-list li")];
    const held = new Map<string, string>();
    const dataTransfer = { setData: (type: string, value: string) => held.set(type, value), getData: (type: string) => held.get(type) ?? "", get types() { return [...held.keys()]; }, effectAllowed: "" };
    fireEvent.dragStart(rows[2]!, { dataTransfer });
    fireEvent.dragOver(rows[0]!, { dataTransfer });
    fireEvent.drop(rows[0]!, { dataTransfer });
    expect(now.slides.map((each) => each.id)).toEqual(["two", "free", "one"]);
  });

  it("duplicates a slide, and copies and pastes one from the list", () => {
    let now = deck;
    const onChange = vi.fn((next: DeckDocument) => {
      now = next;
    });
    const view = render(<DeckEditor deck={now} onChange={onChange} catalog={analyticsCatalog} renderers={analyticsRenderers} />);
    fireEvent.click(screen.getByRole("button", { name: 'Duplicate "First"' }));
    expect(now.slides.map((each) => [each.id === "one", each.title])).toEqual([[true, "First"], [false, "First"], [false, "Second"]]);
    view.rerender(<DeckEditor deck={now} onChange={onChange} catalog={analyticsCatalog} renderers={analyticsRenderers} />);
    const held = new Map<string, string>();
    const clipboardData = { setData: (type: string, value: string) => held.set(type, value), getData: (type: string) => held.get(type) ?? "" };
    const list = document.querySelector(".sf-deck-editor-list")!;
    fireEvent.copy(list, { clipboardData });
    expect(held.get("text/plain")).toBe("First");
    fireEvent.paste(list, { clipboardData });
    expect(now.slides.map((each) => each.title)).toEqual(["First", "First", "First", "Second"]);
    expect(new Set(now.slides.map((each) => each.id)).size).toBe(4);
  });

  it("keeps a slide in its layout while only its words change on the canvas", () => {
    const fixed = { id: "a", layout: "title", title: "First", section: "Part one", text: "Some words.", points: [{ title: "A point", text: "What it means." }, { title: "Another" }] } satisfies DeckDocument["slides"][number];
    const made = slideOnCanvas(fixed, { ...deck, slides: [fixed] }, analyticsCatalog);
    // A slide in a layout is drawn on a canvas, with its label and text in the layout's colours.
    expect(made.canvas.components.map((part) => [part.id, part.color])).toEqual([
      ["section", "accent"],
      ["title", undefined],
      ["words", "muted"],
      ["point-1", undefined],
      ["point-1-words", undefined],
      ["point-1-title", undefined],
      ["point-1-text", "muted"],
      ["point-2", undefined],
      ["point-2-words", undefined],
      ["point-2-title", undefined],
    ]);
    const typed = { ...made.canvas, components: made.canvas.components.map((part) => (part.id === "point-1-text" ? { ...part, text: "What it is for." } : part.id === "title" ? { ...part, text: "Second" } : part)) };
    expect(slideWithWords(fixed, typed)).toEqual({ ...fixed, title: "Second", points: [{ title: "A point", text: "What it is for." }, { title: "Another" }] });
  });

  it("moves anything on a slide in a layout at once, and puts the layout back", () => {
    let now: DeckDocument = { ...deck, slides: [{ id: "a", layout: "title", title: "First", text: "Some words." }] };
    const onChange = vi.fn((next: DeckDocument) => {
      now = next;
    });
    const view = render(<DeckEditor deck={now} onChange={onChange} catalog={analyticsCatalog} renderers={analyticsRenderers} />);
    const again = () => view.rerender(<DeckEditor deck={now} onChange={onChange} catalog={analyticsCatalog} renderers={analyticsRenderers} />);
    expect(screen.queryByRole("button", { name: "Put the layout back" })).toBeNull();
    fireEvent.focus(screen.getByRole("button", { name: /Text title, at/ }));
    again();
    fireEvent.keyDown(document.querySelector(".sf-deck-editor-stage .sf-canvas-board")!, { key: "ArrowRight" });
    // Moved: it is an arranged slide now, and remembers the layout it came from.
    expect(now.slides[0]).toMatchObject({ layout: "free", from: { layout: "title", title: "First", text: "Some words." } });
    again();
    fireEvent.click(screen.getByRole("button", { name: "Put the layout back" }));
    expect(now.slides[0]).toEqual({ id: "a", layout: "title", title: "First", text: "Some words." });
    again();
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(now.slides[0]!.layout).toBe("free");
  });

  it("adds a slide after the current one, and does not remove the last", () => {
    const onChange = draw();
    fireEvent.click(screen.getByRole("button", { name: "Add slide" }));
    expect(onChange.mock.lastCall![0].slides.map((s: { id: string }) => s.id)).toEqual(["one", "slide-3", "two"]);
    fireEvent.click(screen.getByRole("button", { name: 'Remove "First"' }));
    expect(onChange.mock.lastCall![0].slides.map((s: { id: string }) => s.id)).toEqual(["two"]);
  });
});

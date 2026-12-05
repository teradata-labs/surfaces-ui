// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useMemo, useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { basicsCatalog } from "../basics.js";
import { type PageDocument, editPage, pageSurface } from "@surfaces-ui/document";
import { layoutEdits } from "@surfaces-ui/document";
import type { SurfaceMessage } from "@surfaces-ui/document";
import { ArrangeToggle, receivingContainer, spaceLabel, useArrange } from "./arrange.js";
import { basicsRenderers } from "./renderers.js";
import { SurfaceView } from "./Surface.js";

afterEach(cleanup);

const page: PageDocument = {
  id: "home",
  title: "Home",
  catalogId: basicsCatalog.id,
  components: [
    { id: "root", component: "Column", children: ["title", "stats", "panel"] },
    { id: "title", component: "Text", text: "Home", variant: "h1" },
    { id: "stats", component: "Row", children: ["one", "two"] },
    { id: "one", component: "Text", text: "One" },
    { id: "two", component: "Text", text: "Two" },
    { id: "panel", component: "Card", child: "note" },
    { id: "note", component: "Text", text: "A note" },
  ],
};

function Host({ steps, kindName, start = page, said = [] }: { steps: { title: string; messages: SurfaceMessage[] }[]; kindName?(kind: string): string; start?: PageDocument; said?: string[] }) {
  const [now, setNow] = useState(start);
  const surface = useMemo(() => pageSurface(now), [now]);
  const arrange = useArrange({
    surface,
    catalog: basicsCatalog,
    apply: (messages, title) => {
      steps.push({ title, messages });
      setNow((was) => editPage(was, layoutEdits(was, messages).edits, basicsCatalog).page);
    },
    say: (status) => void said.push(status.text),
    remove: () => undefined,
    ...(kindName ? { kindName } : {}),
  });
  return (
    <>
      <ArrangeToggle arrange={arrange} />
      <div {...arrange.region}>
        <SurfaceView surface={arrange.shown(surface)} catalog={basicsCatalog} renderers={basicsRenderers} {...(arrange.surfaceFrame ? { frame: arrange.surfaceFrame } : {})} />
      </div>
      <output data-testid="page">{JSON.stringify(now.components)}</output>
    </>
  );
}

const component = (id: string) => (JSON.parse(screen.getByTestId("page").textContent ?? "[]") as Record<string, unknown>[]).find((c) => c.id === id);
const frame = (id: string) => document.querySelector<HTMLElement>(`[data-component="${id}"]`)!;
const arrangeOn = () => act(() => fireEvent.click(screen.getByRole("button", { name: "Arrange" })));

describe("gap and padding handles", () => {
  it("are shown only for the selected container", () => {
    render(<Host steps={[]} />);
    arrangeOn();
    expect(document.querySelector(".sf-arrange-space")).toBeNull();
    // A click on the row's frame selects it.
    act(() => fireEvent.click(frame("stats")));
    expect(frame("stats").hasAttribute("data-selected")).toBe(true);
    const names = [...document.querySelectorAll(".sf-arrange-space > [role=separator]")].map((s) => s.getAttribute("aria-label"));
    expect(names).toEqual([
      "Gap between the children of Row stats: drag, or use the arrow keys, to step through the spacing scale",
      "Padding of Row stats: drag, or use the arrow keys, to step through the spacing scale",
    ]);
    // The gap handle sits after the first child, across the row.
    expect(frame("one").querySelector(':scope > .sf-arrange-space[data-space="gap"] > [data-edge="right"]')).not.toBeNull();
    expect(frame("two").querySelector(".sf-arrange-space")).toBeNull();
  });

  it("selects a component when its bar is reached by keyboard", () => {
    render(<Host steps={[]} />);
    arrangeOn();
    act(() => frame("panel").querySelector<HTMLElement>(".sf-arrange-bar button")!.focus());
    expect(frame("panel").hasAttribute("data-selected")).toBe(true);
    // A Card has padding and no gap.
    expect([...document.querySelectorAll(".sf-arrange-space")].map((s) => s.getAttribute("data-space"))).toEqual(["padding"]);
  });

  it("step one token per arrow key, labelled with pixels and token, sent through apply", () => {
    const steps: { title: string; messages: SurfaceMessage[] }[] = [];
    render(<Host steps={steps} />);
    arrangeOn();
    act(() => fireEvent.click(frame("stats")));
    const gap = () => document.querySelector<HTMLElement>('.sf-arrange-space[data-space="gap"] > [role=separator]')!;
    expect(gap().getAttribute("aria-valuetext")).toBe("16 px · space-4");
    expect(document.querySelector('.sf-arrange-space[data-space="gap"] > .sf-arrange-space-label')!.textContent).toBe("16 px · space-4");
    fireEvent.keyDown(gap(), { key: "ArrowRight" });
    expect(component("stats")?.gap).toBe(6);
    expect(steps.at(-1)?.title).toBe('Set the gap of "stats" to 24 px · space-6');
    // The message is the one an agent would send: the Row whole, with its new gap.
    expect(steps.at(-1)?.messages[0]).toMatchObject({ updateComponents: { components: [{ id: "stats", component: "Row", children: ["one", "two"], gap: 6 }] } });
    fireEvent.keyDown(gap(), { key: "ArrowLeft" });
    fireEvent.keyDown(gap(), { key: "ArrowLeft" });
    expect(component("stats")?.gap).toBe(3);
    expect(gap().getAttribute("aria-valuetext")).toBe("12 px · space-3");
    // Home goes to none; Enter takes the prop off, back to the default.
    fireEvent.keyDown(gap(), { key: "Home" });
    expect(component("stats")?.gap).toBe("none");
    fireEvent.keyDown(gap(), { key: "Enter" });
    expect(component("stats")).not.toHaveProperty("gap");

    const padding = document.querySelector<HTMLElement>('.sf-arrange-space[data-space="padding"] > [role=separator]')!;
    expect(padding.getAttribute("aria-valuetext")).toBe("0 px · none");
    fireEvent.keyDown(padding, { key: "ArrowRight" });
    expect(component("stats")?.padding).toBe(1);
    expect(frame("stats").querySelector(".sf-a2-row")!.getAttribute("data-padding")).toBe("1");
  });

  it("snap from token to token as they are dragged, drawn before the release and sent once on it", () => {
    const steps: { title: string; messages: SurfaceMessage[] }[] = [];
    render(<Host steps={steps} />);
    arrangeOn();
    act(() => fireEvent.click(frame("stats")));
    const gap = document.querySelector<HTMLElement>('.sf-arrange-space[data-space="gap"] > [role=separator]')!;
    fireEvent.pointerDown(gap, { pointerType: "mouse", button: 0, clientX: 100, clientY: 0 });
    // A step is 8 px (space-2): 20 px on from space-4 (index 4 of the scale) is past its far end, space-8; 13 px back is two steps, space-2.
    fireEvent.pointerMove(window, { clientX: 100 + 20, clientY: 0 });
    expect(frame("stats").querySelector(".sf-a2-row")!.getAttribute("data-gap")).toBe("8");
    expect(steps).toHaveLength(0);
    fireEvent.pointerMove(window, { clientX: 100 - 13, clientY: 0 });
    expect(frame("stats").querySelector(".sf-a2-row")!.getAttribute("data-gap")).toBe("2");
    fireEvent.pointerUp(window, { clientX: 87, clientY: 0 });
    expect(steps).toHaveLength(1);
    expect(component("stats")?.gap).toBe(2);
  });

  it("say what a step is, with the theme's pixels where there is one", () => {
    expect(spaceLabel("none")).toBe("0 px · none");
    expect(spaceLabel(8)).toBe("32 px · space-8");
    const themed = document.createElement("div");
    themed.style.setProperty("--sf-space-4", "12px");
    document.body.append(themed);
    expect(spaceLabel(4, themed)).toBe("12 px · space-4");
    themed.remove();
  });
});


/** Where each frame is drawn, as jsdom has no layout: the frame of a component by id, then the surface's own region. */
const draw = (boxes: Record<string, [number, number, number, number]>) => {
  for (const [id, [left, top, width, height]] of Object.entries(boxes)) {
    const el = id === "region" ? document.querySelector<HTMLElement>(".sf-arrange-region")! : frame(id);
    el.getBoundingClientRect = () => ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON: () => ({}) });
  }
};
/** A page 800 wide: a heading, a row of two, a card; 24 between each. */
const LAID = {
  region: [0, 0, 800, 600],
  root: [0, 0, 800, 600],
  title: [20, 20, 760, 60],
  stats: [20, 104, 760, 100],
  one: [20, 104, 368, 100],
  two: [412, 104, 368, 100],
  panel: [20, 228, 760, 100],
} satisfies Record<string, [number, number, number, number]>;

describe("drop feedback", () => {
  /** Presses `from`'s bar and moves to each point in turn; returns a way to let go. */
  const hold = (from: string, ...points: [number, number][]) => {
    draw(LAID);
    fireEvent.pointerDown(frame(from).querySelector<HTMLElement>(".sf-arrange-bar")!, { button: 0, clientX: 0, clientY: 0 });
    for (const [x, y] of points) fireEvent.pointerMove(window, { clientX: x, clientY: y });
    const [x, y] = points.at(-1)!;
    return () => fireEvent.pointerUp(window, { clientX: x, clientY: y });
  };
  const marks = () => document.querySelector(".sf-arrange-marks");

  it("draws a line in the gap, names the place and outlines what receives the drop, from where things are drawn", () => {
    const steps: { title: string; messages: SurfaceMessage[] }[] = [];
    render(<Host steps={steps} />);
    arrangeOn();
    // The gap after the row: after "stats" in the page, not over any frame.
    const release = hold("title", [400, 216]);
    expect(marks()).not.toBeNull();
    expect(marks()!.querySelector(".sf-arrange-mark-line")).not.toBeNull();
    expect(marks()!.querySelector(".sf-arrange-mark-words")!.textContent).toBe("In the page, after Row stats");
    expect(marks()!.querySelector(".sf-arrange-mark-container")).not.toBeNull();
    expect(frame("root").hasAttribute("data-receiving")).toBe(true);
    expect(frame("stats").hasAttribute("data-receiving")).toBe(false);
    release();
    expect(marks()).toBeNull();
    expect(document.querySelector("[data-receiving]")).toBeNull();
    expect(component("root")?.children).toEqual(["stats", "title", "panel"]);
    expect(steps.at(-1)?.title).toBe('Moved "title": in the page, after Row stats');
  });

  it("answers in a gap and in the margin of the page, wherever the pointer is on it", () => {
    render(<Host steps={[]} />);
    arrangeOn();
    draw(LAID);
    fireEvent.pointerDown(frame("title").querySelector<HTMLElement>(".sf-arrange-bar")!, { button: 0, clientX: 0, clientY: 0 });
    for (const [x, y] of [[400, 92], [3, 3], [790, 590], [400, 216], [200, 340]] as const) {
      fireEvent.pointerMove(window, { clientX: x, clientY: y });
      expect(marks()?.querySelector(".sf-arrange-mark-words"), `${x},${y}`).not.toBeNull();
    }
    fireEvent.pointerUp(window, { clientX: 200, clientY: 340 });
  });

  it("offers a column only at a side zone, draws the half it takes, and makes it where it was dropped", () => {
    const steps: { title: string; messages: SurfaceMessage[] }[] = [];
    render(<Host steps={steps} />);
    arrangeOn();
    // Along the left edge of the card, however long: above or below it, never beside, so nothing is put side by side by resting.
    const release = hold("title", [30, 250], [30, 250]);
    expect(marks()!.querySelector(".sf-arrange-mark-half")).not.toBeNull();
    expect(marks()!.querySelector(".sf-arrange-mark-words")!.textContent).toBe("New column left of Card “A note”");
    release();
    expect(component("root")?.children).toEqual(["stats", "side-by-side"]);
    expect(component("side-by-side")).toMatchObject({ component: "Grid", children: ["title", "panel"], "@metadata": { extensions: { surfaces_beside: true } } });
  });

  it("does not put things side by side by resting at the edge of a stacked element or of the page", () => {
    render(<Host steps={[]} />);
    arrangeOn();
    // Past the side zone (72 px in at most), at the left of the heading, held still: a line, never a column.
    const release = hold("panel", [100, 60], [100, 60], [100, 60]);
    expect(marks()!.querySelector(".sf-arrange-mark-half")).toBeNull();
    expect(marks()!.querySelector(".sf-arrange-mark-line")).not.toBeNull();
    release();
    expect(component("root")?.children).toEqual(["title", "panel", "stats"]);
  });

  it("names the receiving container for each kind of drop", () => {
    const slot = { left: 0, top: 0, width: 1, height: 1 };
    expect(receivingContainer({ kind: "place", container: "stats", index: 1, slot, across: true, text: "" })).toBe("stats");
    expect(receivingContainer({ kind: "beside", of: "panel", side: "left", container: "root", slot, text: "" })).toBe("root");
    expect(receivingContainer({ kind: "page", where: "above", slot, text: "" })).toBe("root");
    expect(receivingContainer(undefined)).toBeUndefined();
  });

  it("stops at Escape: nothing lands and the marks go", () => {
    const steps: { title: string; messages: SurfaceMessage[] }[] = [];
    render(<Host steps={steps} />);
    arrangeOn();
    hold("title", [400, 216]);
    expect(marks()).not.toBeNull();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(marks()).toBeNull();
    fireEvent.pointerUp(window, { clientX: 400, clientY: 216 });
    expect(steps).toHaveLength(0);
    expect(component("root")?.children).toEqual(["title", "stats", "panel"]);
  });

  it("draws nothing when the pointer is off the surface", () => {
    render(<Host steps={[]} />);
    arrangeOn();
    hold("title", [900, 216]);
    expect(marks()!.querySelector(".sf-arrange-mark-words")).toBeNull();
    fireEvent.pointerUp(window, { clientX: 900, clientY: 216 });
    expect(component("root")?.children).toEqual(["title", "stats", "panel"]);
  });

  it("keeps keyboard arranging working", () => {
    const steps: { title: string; messages: SurfaceMessage[] }[] = [];
    render(<Host steps={steps} />);
    arrangeOn();
    fireEvent.click(frame("one").querySelector<HTMLElement>('.sf-arrange-bar [data-control="later"]')!);
    expect(component("stats")?.children).toEqual(["two", "one"]);
    expect(steps.at(-1)?.title).toBe('Moved "one" later');
  });

  it("starting a drag adds nothing to the page's flow: the marks are a fixed layer, and no strip is drawn in a container", () => {
    render(<Host steps={[]} />);
    arrangeOn();
    const flow = () => [...document.querySelectorAll(".sf-arrange-frame, .sf-arrange-root")].map((f) => [...f.children].filter((c) => !c.classList.contains("sf-arrange-marks")).length);
    const before = flow();
    hold("title", [400, 216]);
    expect(flow()).toEqual(before);
    expect(document.querySelector(".sf-arrange-inside")).toBeNull();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(flow()).toEqual(before);
  });
});

describe("a Button", () => {
  it("is framed as a whole, with nothing framed inside it: a bar's buttons cannot sit in a button", () => {
    const start: PageDocument = {
      ...page,
      components: [
        { id: "root", component: "Column", children: ["go"] },
        { id: "go", component: "Button", child: "label", action: { event: { name: "go" } } },
        { id: "label", component: "Row", children: ["icon", "words"] },
        { id: "icon", component: "Text", text: "+" },
        { id: "words", component: "Text", text: "Go" },
      ],
    };
    const errors = vi.spyOn(console, "error").mockImplementation(() => undefined);
    render(<Host steps={[]} start={start} />);
    arrangeOn();
    expect(document.querySelector("button button")).toBeNull();
    expect(frame("go").querySelector(":scope > .sf-arrange-bar")).not.toBeNull();
    expect(document.querySelector('[data-component="words"]')).toBeNull();
    expect(errors.mock.calls.flat().join(" ")).not.toMatch(/cannot (be a descendant|contain)/);
    errors.mockRestore();
  });
});

describe("names", () => {
  it("are the host's words for a kind on the bar and in the labels, and the catalog's otherwise", () => {
    const { unmount } = render(<Host steps={[]} kindName={(kind) => (kind === "Row" ? "Stack across" : kind)} />);
    arrangeOn();
    const bar = frame("stats").querySelector(".sf-arrange-name")!;
    expect(bar.textContent).toBe("Stack across stats");
    expect(frame("stats").querySelector("[aria-label=\"Stack across stats controls\"]")).toBeTruthy();
    expect(frame("title").querySelector(".sf-arrange-name")!.textContent).toBe("Text title");
    unmount();
    render(<Host steps={[]} />);
    arrangeOn();
    expect(frame("stats").querySelector(".sf-arrange-name")!.textContent).toBe("Row stats");
  });
});

describe("the order Tab goes in while arranging", () => {
  it("stops once on each component, at its controls, and on its size handles only once it is selected", () => {
    render(<Host steps={[]} />);
    arrangeOn();
    const widthOf = (id: string) => frame(id).querySelector<HTMLElement>(':scope > .sf-resize-handle[data-edge="right"]')!;
    expect(widthOf("one").tabIndex).toBe(-1);
    // Reaching its controls by keyboard selects it, and its handles come next.
    const control = frame("one").querySelector<HTMLElement>(':scope > .sf-arrange-bar [tabindex="0"]')!;
    act(() => control.focus());
    expect(frame("one").hasAttribute("data-selected")).toBe(true);
    expect(widthOf("one").tabIndex).toBe(0);
    expect(frame("two").querySelector<HTMLElement>(":scope > .sf-resize-handle")?.tabIndex ?? -1).toBe(-1);
  });
});


describe("dragging, as people found it", () => {
  it("puts focus back on the arrow pressed, so Enter twice moves twice", async () => {
    const start: PageDocument = { ...page, components: [...page.components.map((c) => (c.id === "stats" ? { ...c, children: ["one", "two", "three"] } : c)), { id: "three", component: "Text", text: "Three" }] };
    render(<Host steps={[]} start={start} />);
    arrangeOn();
    fireEvent.click(frame("one").querySelector<HTMLElement>('.sf-arrange-bar [data-control="later"]')!);
    await act(() => new Promise((done) => setTimeout(done, 20)));
    expect((document.activeElement as HTMLElement | null)?.dataset.control).toBe("later");
    fireEvent.click(document.activeElement as HTMLElement);
    expect(component("stats")?.children).toEqual(["two", "three", "one"]);
  });

  it("drops into the list a card holds, from its own box, and near its edge before or after it", () => {
    const start: PageDocument = {
      ...page,
      components: [
        { id: "root", component: "Column", children: ["title", "panel"] },
        { id: "title", component: "Text", text: "Home", variant: "h1" },
        { id: "panel", component: "Card", child: "inner" },
        { id: "inner", component: "Column", children: ["note"] },
        { id: "note", component: "Text", text: "A note" },
      ],
    };
    render(<Host steps={[]} start={start} />);
    arrangeOn();
    draw({ region: [0, 0, 800, 600], root: [0, 0, 800, 600], title: [20, 20, 760, 60], panel: [20, 104, 760, 200], inner: [40, 124, 720, 160], note: [40, 124, 720, 60] });
    fireEvent.pointerDown(frame("title").querySelector<HTMLElement>(".sf-arrange-bar")!, { button: 0, clientX: 0, clientY: 0 });
    fireEvent.pointerMove(window, { clientX: 400, clientY: 270 });
    fireEvent.pointerUp(window, { clientX: 400, clientY: 270 });
    expect(component("inner")?.children).toEqual(["note", "title"]);
    expect(component("root")?.children).toEqual(["panel"]);
  });

  it("says a drop where something already is changes nothing", () => {
    const said: string[] = [];
    render(<Host steps={[]} said={said} />);
    arrangeOn();
    draw(LAID);
    fireEvent.pointerDown(frame("one").querySelector<HTMLElement>(".sf-arrange-bar")!, { button: 0, clientX: 0, clientY: 0 });
    fireEvent.pointerMove(window, { clientX: 100, clientY: 150 });
    fireEvent.pointerUp(window, { clientX: 100, clientY: 150 });
    expect(said.at(-1)).toBe("It is already there.");
    expect(component("stats")?.children).toEqual(["one", "two"]);
  });

  it("offers no width handle in a row whose children are sized, which a drag would wipe", () => {
    const start: PageDocument = { ...page, components: page.components.map((c) => (c.id === "stats" ? { ...c, sizes: ["hug", "fill"] } : c)) };
    render(<Host steps={[]} start={start} />);
    arrangeOn();
    expect(frame("one").querySelector(':scope > .sf-resize-handle[data-edge="right"]')).toBeNull();
  });

  it("does not make a column of the page at its edge: the keyboard form does, as a host offers it", () => {
    const steps: { title: string; messages: SurfaceMessage[] }[] = [];
    function Offer() {
      const [now, setNow] = useState(page);
      const surface = useMemo(() => pageSurface(now), [now]);
      const arrange = useArrange({
        surface,
        catalog: basicsCatalog,
        apply: (messages, title) => {
          steps.push({ title, messages });
          setNow((was) => editPage(was, layoutEdits(was, messages).edits, basicsCatalog).page);
        },
        say: () => undefined,
        remove: () => undefined,
      });
      return (
        <>
          <button type="button" onClick={() => arrange.toPageSide("panel", "left")}>
            side
          </button>
          <button type="button" onClick={() => arrange.toPageEnd("one", "above")}>
            above
          </button>
          <output data-testid="page">{JSON.stringify(now.components)}</output>
        </>
      );
    }
    render(<Offer />);
    fireEvent.click(screen.getByRole("button", { name: "side" }));
    expect(component("root")).toMatchObject({ component: "Row", children: ["panel", "page-content"] });
    expect(component("page-content")?.children).toEqual(["title", "stats"]);
    expect(steps.at(-1)?.title).toBe('Put "panel" in a column on the left of the page');
    // The page now lays out across: above everything takes it back to a stack of its own, and the one left takes its place.
    fireEvent.click(screen.getByRole("button", { name: "above" }));
    expect(component("root")).toMatchObject({ component: "Column", children: ["one", "page-row"] });
    expect(steps.at(-1)?.title).toBe('Put "one" above everything');
  });
});

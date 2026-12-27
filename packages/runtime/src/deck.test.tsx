// @vitest-environment jsdom
import { A2UI_VERSION, type DeckDocument, childList, defineCatalog, dynamicString } from "@surfaces-ui/document";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { type ComponentRenderer, DeckView } from "./index.js";

afterEach(cleanup);

// A team's own catalog and its renderers in plain HTML: nothing here comes from @surfaces-ui/components.
const catalog = defineCatalog({
  id: "urn:test:own:v1",
  title: "Own",
  description: "A made-up catalog.",
  components: {
    Stack: { description: "A column.", props: { children: childList }, example: { id: "root", component: "Stack", children: ["a"] } },
    Words: { description: "Text.", props: { text: dynamicString }, example: { id: "a", component: "Words", text: "Hello" } },
  },
});
const renderers: Record<string, ComponentRenderer> = {
  Stack: ({ component, children }) => <div>{children(component.children)}</div>,
  Words: ({ props }) => <p>{String(props.text ?? "")}</p>,
};

const deck: DeckDocument = {
  id: "walkthrough",
  title: "A walkthrough",
  catalogId: catalog.id,
  a2ui: A2UI_VERSION,
  slides: [
    { id: "open", layout: "title", title: "A workbench", text: "What it is for.", points: [{ title: "Agentic first", text: "Agents build." }] },
    { id: "ask", layout: "media", section: "Brief", title: "Start with the words", text: "One sentence.", media: { src: "workspace", alt: "The workspace page." } },
    { id: "both", layout: "split", title: "Words beside a picture", points: [{ title: "A point" }], media: { src: "unknown", alt: "A picture with no address." }, mediaSide: "start" },
    {
      id: "numbers",
      layout: "free",
      title: "The numbers",
      canvas: { id: "numbers", title: "The numbers", catalogId: catalog.id, a2ui: A2UI_VERSION, width: 960, height: 540, items: [{ id: "a", x: 40, y: 60, w: 300, h: 80 }], components: [{ id: "a", component: "Words", text: "21.6%" }] },
    },
  ],
};
const resolve = (name: string) => (name === "workspace" ? "/files/workspace.png" : undefined);
const shown = () => document.querySelector(".sf-deck-slide[data-current]")!;
const deckBox = () => screen.getByRole("region", { name: "A walkthrough" });

describe("DeckView", () => {
  it("opens on the first slide and says where it is", () => {
    render(<DeckView deck={deck} catalog={catalog} renderers={renderers} resolveImage={resolve} />);
    expect(shown().getAttribute("aria-label")).toBe("1 of 4: A workbench");
    expect(shown().textContent).toContain("Agentic first");
    expect(screen.getByText("1 of 4")).toBeTruthy();
    expect((screen.getByRole("button", { name: "Previous" }) as HTMLButtonElement).disabled).toBe(true);
    // The others are there for the printer, and hidden from a screen reader until shown.
    expect(document.querySelectorAll('.sf-deck-slide[aria-hidden="true"]')).toHaveLength(3);
  });

  it("moves with the buttons and the keys, and stops at each end", () => {
    const moved = vi.fn();
    render(<DeckView deck={deck} catalog={catalog} renderers={renderers} resolveImage={resolve} onCurrent={moved} />);
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(shown().getAttribute("data-layout")).toBe("media");
    fireEvent.keyDown(deckBox(), { key: "End" });
    expect(shown().getAttribute("aria-label")).toBe("4 of 4: The numbers");
    expect((screen.getByRole("button", { name: "Next" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.keyDown(deckBox(), { key: "ArrowRight" });
    fireEvent.keyDown(deckBox(), { key: "ArrowLeft" });
    fireEvent.keyDown(deckBox(), { key: "Home" });
    expect(moved.mock.calls.map(([id]) => id)).toEqual(["ask", "numbers", "both", "open"]);
  });

  it("draws a picture only at the address the host gives its name, and its description otherwise", () => {
    render(<DeckView deck={deck} catalog={catalog} renderers={renderers} resolveImage={resolve} />);
    const image = document.querySelector('.sf-deck-slide[data-layout="media"] img') as HTMLImageElement;
    expect([image.getAttribute("src"), image.alt]).toEqual(["/files/workspace.png", "The workspace page."]);
    const split = document.querySelector('.sf-deck-slide[data-layout="split"]')!;
    expect(split.querySelector("img")).toBeNull();
    expect(split.textContent).toContain("A picture with no address.");
    expect(split.getAttribute("data-media-side")).toBe("start");
  });

  it("draws a free slide's canvas only when it is shown, or for the printer, each item at its place", () => {
    render(<DeckView deck={deck} catalog={catalog} renderers={renderers} />);
    expect(screen.queryByText("21.6%")).toBeNull();
    fireEvent(window, new Event("beforeprint"));
    expect(screen.getByText("21.6%")).toBeTruthy();
    fireEvent(window, new Event("afterprint"));
    expect(screen.queryByText("21.6%")).toBeNull();
    fireEvent.keyDown(deckBox(), { key: "End" });
    expect(screen.getByText("21.6%")).toBeTruthy();
    const item = document.querySelector<HTMLElement>('[data-item="a"]')!;
    expect([item.style.left, item.style.top, item.style.width, item.style.height]).toEqual(["40px", "60px", "300px", "80px"]);
  });

  it("leaves the keys alone while a person types", () => {
    render(<DeckView deck={deck} catalog={catalog} renderers={renderers} actions={<input aria-label="Find" />} />);
    fireEvent.keyDown(screen.getByLabelText("Find"), { key: "ArrowRight" });
    expect(shown().getAttribute("aria-label")).toBe("1 of 4: A workbench");
  });

  it("shows the slide its host names, and falls back to the first when that slide is gone", () => {
    function Host() {
      const [at, setAt] = useState("both");
      return <DeckView deck={deck} catalog={catalog} renderers={renderers} current={at} onCurrent={setAt} />;
    }
    const { rerender } = render(<Host />);
    expect(shown().getAttribute("aria-label")).toBe("3 of 4: Words beside a picture");
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(shown().getAttribute("aria-label")).toBe("4 of 4: The numbers");
    rerender(<DeckView deck={deck} catalog={catalog} renderers={renderers} current="removed" />);
    expect(shown().getAttribute("aria-label")).toBe("1 of 4: A workbench");
  });

  it("takes a host's own picture component", () => {
    render(<DeckView deck={deck} catalog={catalog} renderers={renderers} media={({ src, alt }) => <span data-own={src}>{alt}</span>} />);
    expect(document.querySelector('[data-own="workspace"]')!.textContent).toBe("The workspace page.");
  });
});

describe("a deck that builds", () => {
  it("brings a slide's points one step at a time, and its foot on every slide", () => {
    const building: DeckDocument = { ...deck, transition: "fade", look: { footer: "For the board", numbers: true }, slides: [{ ...deck.slides[0]!, points: [{ title: "First" }, { title: "Second" }], build: true } as DeckDocument["slides"][number], ...deck.slides.slice(1)] };
    const { container } = render(<DeckView deck={building} catalog={catalog} renderers={renderers} dataAsOf="2026-12-01T12:00:00Z" />);
    const out = () => container.querySelectorAll('.sf-deck-slide[data-current] [data-build="out"]').length;
    expect(container.querySelector(".sf-deck")?.getAttribute("data-transition")).toBe("fade");
    expect(out()).toBe(2);
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(out()).toBe(1);
    expect(screen.getByText("1 of 4")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(out()).toBe(0);
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(screen.getByText("2 of 4")).toBeTruthy();
    // Back to a slide that builds: it is whole, and steps back a point at a time.
    fireEvent.click(screen.getByRole("button", { name: "Previous" }));
    expect(out()).toBe(0);
    fireEvent.click(screen.getByRole("button", { name: "Previous" }));
    expect(out()).toBe(1);
    expect(container.querySelector(".sf-deck-slide[data-current] .sf-deck-footer")?.textContent).toMatch(/^For the board · Data as of \d* ?\w+ \d*,? ?2026$/);
    expect(container.querySelector(".sf-deck-slide[data-current] .sf-deck-number")?.textContent).toBe("1");
  });

  it("shows everything at once where it is still", () => {
    const building: DeckDocument = { ...deck, transition: "fade", slides: [{ ...deck.slides[0]!, build: true } as DeckDocument["slides"][number], ...deck.slides.slice(1)] };
    const { container } = render(<DeckView deck={building} catalog={catalog} renderers={renderers} still />);
    expect(container.querySelectorAll("[data-build]").length).toBe(0);
    expect(container.querySelector(".sf-deck")?.hasAttribute("data-transition")).toBe(false);
  });
});

describe("the layouts that set figures and one chart out themselves", () => {
  const more: DeckDocument = {
    ...deck,
    slides: [
      { id: "kpis", layout: "stats", title: "Revenue grew", stats: [{ label: "Revenue", value: "$7.28M", note: "+8% on last year" }, { label: "Margin", value: "49.7%" }] },
      { id: "by-region", layout: "figure", title: "The South leads", text: "Twice the East.", figure: [{ id: "chart", component: "Words", text: "A chart" }] },
    ],
  };

  it("draws a tile for each figure, all at the size the layout worked out", () => {
    const { container } = render(<DeckView deck={more} catalog={catalog} renderers={renderers} />);
    const tiles = [...container.querySelectorAll(".sf-deck-stats > li")];
    expect(tiles.map((tile) => tile.querySelector(".sf-deck-stat-value")!.textContent)).toEqual(["$7.28M", "49.7%"]);
    expect(tiles[0]!.textContent).toContain("+8% on last year");
    const list = container.querySelector<HTMLElement>(".sf-deck-stats")!;
    expect(list.style.getPropertyValue("--sf-deck-stat-columns")).toBe("2");
    expect(list.style.getPropertyValue("--sf-deck-stat-size")).toBe("5.2");
  });

  it("draws a figure's component only when it is shown, at the place the layout gives it, with its words beside it", () => {
    const { container } = render(<DeckView deck={more} catalog={catalog} renderers={renderers} />);
    expect(container.querySelector(".sf-deck-figure")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    const figure = container.querySelector<HTMLElement>(".sf-deck-figure")!;
    expect(figure.querySelector('[data-item="chart"]')!.textContent).toBe("A chart");
    expect(Number.parseFloat(figure.style.width)).toBeGreaterThan(55);
    const words = shown().querySelector<HTMLElement>(".sf-deck-words")!;
    expect(words.textContent).toBe("Twice the East.");
    expect(Number.parseFloat(words.style.left)).toBeGreaterThan(Number.parseFloat(figure.style.left) + Number.parseFloat(figure.style.width));
    expect(shown().querySelector<HTMLElement>(".sf-deck-head")!.style.top).not.toBe("");
  });
});

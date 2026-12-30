// @vitest-environment jsdom
import { A2UI_VERSION, DECK_PACKAGE_FORMAT, DECK_PACKAGE_VERSION, analyticsCatalog } from "@surfaces-ui/spec";
import { act, fireEvent, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { mountDocument } from "./document.js";

const file = {
  format: DECK_PACKAGE_FORMAT,
  version: DECK_PACKAGE_VERSION,
  deck: {
    id: "brief",
    title: "The brief",
    catalogId: analyticsCatalog.id,
    a2ui: A2UI_VERSION,
    slides: [
      { id: "open", layout: "title", title: "Where we are", notes: "Thank the room first." },
      { id: "next", layout: "title", title: "What comes next" },
    ],
  },
};

let mounted: { unmount(): void } | undefined;
afterEach(() => {
  act(() => mounted?.unmount());
  mounted = undefined;
  document.body.innerHTML = "";
  Object.defineProperty(document, "fullscreenElement", { configurable: true, value: null });
});

const settle = () => act(async () => void (await new Promise((done) => setTimeout(done, 20))));

function present() {
  const element = document.createElement("div");
  document.body.append(element);
  act(() => {
    mounted = mountDocument(element, file);
  });
  fireEvent.click(screen.getByRole("button", { name: "Present" }));
}
const presenting = () => document.querySelector(".sf-document")!.hasAttribute("data-showing");
const slide = () => document.querySelector(".sf-deck[data-presenting] .sf-deck-slide[data-current]")?.getAttribute("aria-label");

describe("mountDocument, presenting a deck", () => {
  it("has the keys at once, shows the notes when asked, and goes back to the editor on Escape", () => {
    present();
    expect(presenting()).toBe(true);
    expect(document.activeElement?.getAttribute("aria-label")).toBe("The brief");
    fireEvent.keyDown(document.activeElement!, { key: " " });
    expect(slide()).toBe("2 of 2: What comes next");
    fireEvent.keyDown(document.body, { key: "ArrowUp" });
    expect(slide()).toBe("1 of 2: Where we are");
    expect(screen.queryByRole("complementary", { name: "Speaker notes" })).toBeNull();
    fireEvent.keyDown(document.body, { key: "n" });
    expect(screen.getByRole("complementary", { name: "Speaker notes" }).textContent).toBe("Thank the room first.");
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(presenting()).toBe(false);
    // Focus is back on the button that began it, not nowhere.
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Present" }));
  });

  it("ends when the browser leaves the whole screen, but not when its own Full screen button does", () => {
    present();
    const whole = (on: boolean) => {
      Object.defineProperty(document, "fullscreenElement", { configurable: true, value: on ? document.querySelector(".sf-document") : null });
      fireEvent(document, new Event("fullscreenchange"));
    };
    document.exitFullscreen = () => Promise.resolve();
    whole(true);
    expect(presenting()).toBe(true);
    // The page's own button: the whole screen goes, the deck stays.
    // In the whole screen the button says what it will do next.
    expect(screen.queryByRole("button", { name: "Full screen" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Exit full screen" }));
    whole(false);
    expect(presenting()).toBe(true);
    expect(screen.getByRole("button", { name: "Full screen" })).toBeTruthy();
    // Escape in the whole screen never reaches the page as a key: the browser leaves, and says only that it did.
    whole(true);
    whole(false);
    expect(presenting()).toBe(false);
  });

  it("stays presenting when a save leaves the whole screen for the host's confirmation", async () => {
    const saved: string[] = [];
    const host = { use: async (name: string) => (name === "downloads" ? { save: async (request: { filename: string }) => void saved.push(request.filename) } : null) };
    const element = document.createElement("div");
    document.body.append(element);
    act(() => {
      mounted = mountDocument(element, file, { host });
    });
    await settle();
    fireEvent.click(screen.getByRole("button", { name: "Present" }));
    const whole = (on: boolean) => {
      Object.defineProperty(document, "fullscreenElement", { configurable: true, value: on ? document.querySelector(".sf-document") : null });
      fireEvent(document, new Event("fullscreenchange"));
    };
    document.exitFullscreen = async () => whole(false);
    whole(true);
    // While presenting the bar is icons: the files are in the one menu, and each icon keeps its name.
    expect(screen.queryByRole("button", { name: "PowerPoint" })).toBeNull();
    for (const name of ["Edit", "Presenter view", "Exit full screen"]) expect(screen.getByRole("button", { name }).querySelector("svg")).not.toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Save and export" }));
    fireEvent.click([...document.querySelectorAll<HTMLElement>(".sf-menu-item")].find((item) => item.textContent?.includes("PowerPoint"))!);
    await settle();
    expect(document.fullscreenElement).toBeNull();
    expect(presenting()).toBe(true);
  });
});

/** A host that keeps records in memory, as a Claude artifact's `db` does: what a second window would read and write. */
function standIn() {
  const docs = new Map<string, Record<string, unknown>>();
  const watching = new Map<string, Set<(snap: unknown) => void>>();
  const snap = (path: string) => ({ id: path.split("/")[1], exists: docs.has(path), data: () => docs.get(path), metadata: { fromCache: false, hasPendingWrites: false } });
  const put = (path: string, data: Record<string, unknown>) => {
    docs.set(path, data);
    for (const next of watching.get(path) ?? []) next(snap(path));
  };
  const db = {
    doc: (path: string) => ({
      set: async (data: Record<string, unknown>) => put(path, data),
      delete: async () => void docs.delete(path),
      onSnapshot(next: (snap: unknown) => void) {
        if (!watching.has(path)) watching.set(path, new Set());
        watching.get(path)!.add(next);
        queueMicrotask(() => next(snap(path)));
        return () => void watching.get(path)!.delete(next);
      },
    }),
    collection: () => ({
      onSnapshot(next: (snap: unknown) => void) {
        queueMicrotask(() => next({ docs: [], metadata: { fromCache: false, hasPendingWrites: false } }));
        return () => undefined;
      },
    }),
  };
  return { docs, put, host: { use: async (name: string) => (name === "db" ? db : null) } };
}

describe("a deck presented from two windows", () => {
  it("tells the other windows where it is, follows them, and has a presenter's view with the notes open", async () => {
    const other = standIn();
    // What was there when the presenting began is not followed.
    other.docs.set("present/main", { slide: "next", step: 0, by: "yesterday" });
    const element = document.createElement("div");
    document.body.append(element);
    act(() => {
      mounted = mountDocument(element, file, { host: other.host });
    });
    await settle();
    fireEvent.click(screen.getByRole("button", { name: "Present" }));
    await settle();
    expect(slide()).toContain("Where we are");
    expect(other.docs.get("present/main")).toMatchObject({ slide: "open", step: 0 });
    const me = other.docs.get("present/main")!.by;

    fireEvent.keyDown(document.body, { key: "ArrowRight" });
    await settle();
    expect(other.docs.get("present/main")).toMatchObject({ slide: "next", step: 0, by: me });

    // The other window goes back: this one follows, and does not say so again as if it had moved itself.
    await act(async () => other.put("present/main", { slide: "open", step: 0, by: "other" }));
    await settle();
    expect(slide()).toContain("Where we are");
    expect(other.docs.get("present/main")!.by).toBe("other");

    const view = screen.getByRole("button", { name: "Presenter view" });
    expect(view.getAttribute("aria-pressed")).toBe("false");
    expect(document.querySelector(".sf-deck-notes")).toBeNull();
    fireEvent.click(view);
    expect(view.getAttribute("aria-pressed")).toBe("true");
    expect(document.querySelector(".sf-deck-notes")!.textContent).toContain("Thank the room first.");
    expect(document.querySelector(".sf-deck-notes")!.textContent).toContain("Next: What comes next");
  });
});

describe("mountDocument, the bar at the top", () => {
  it("is shown and hidden from the editor's rail while the document is worked on, and the choice is kept", () => {
    localStorage.removeItem("sf-document-bar");
    const element = document.createElement("div");
    document.body.append(element);
    act(() => {
      mounted = mountDocument(element, file);
    });
    expect(document.querySelector(".sf-document-bar")?.hasAttribute("data-ribbon")).toBe(true);
    expect(screen.queryByRole("button", { name: "Hide this bar" })).toBeNull();
    const toggle = screen.getByRole("button", { name: "Toolbar" });
    expect(toggle.getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(toggle);
    expect(document.querySelector(".sf-document-bar")).toBeNull();
    expect(screen.getByRole("button", { name: "Toolbar" }).getAttribute("aria-pressed")).toBe("false");
    // No tab over the editor: the rail's button is the way back.
    expect(screen.queryByRole("button", { name: "Show toolbar" })).toBeNull();
    expect(localStorage.getItem("sf-document-bar")).toBe("hidden");
    fireEvent.click(screen.getByRole("button", { name: "Toolbar" }));
    expect(screen.getByRole("button", { name: "Present" })).toBeTruthy();
    localStorage.removeItem("sf-document-bar");
  });

  it("is put away and brought back while presenting, with focus kept on the button, and the choice is kept", () => {
    localStorage.removeItem("sf-document-bar");
    present();
    fireEvent.click(screen.getByRole("button", { name: "Hide this bar" }));
    expect(document.querySelector(".sf-document-bar")).toBeNull();
    const back = screen.getByRole("button", { name: "Show toolbar" });
    expect(back.getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(back);
    // What the page has to say is still said to assistive technology while the bar is away.
    expect(document.querySelector('[role="status"]')).not.toBeNull();
    expect(localStorage.getItem("sf-document-bar")).toBe("hidden");
    fireEvent.click(screen.getByRole("button", { name: "Show toolbar" }));
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Hide this bar" }));
    localStorage.removeItem("sf-document-bar");
  });

  it("rests the controls at an edge five seconds after the pointer left it while presenting, and wakes them when it comes near", () => {
    vi.useFakeTimers();
    try {
      present();
      const page = document.querySelector<HTMLElement>(".sf-document")!;
      page.getBoundingClientRect = () => ({ top: 0, bottom: 800, left: 0, right: 1200, width: 1200, height: 800, x: 0, y: 0, toJSON: () => ({}) });
      expect(page.hasAttribute("data-rest-top")).toBe(false);
      act(() => void vi.advanceTimersByTime(5000));
      expect(page.hasAttribute("data-rest-top")).toBe(true);
      expect(page.hasAttribute("data-rest-bottom")).toBe(true);
      // The middle of the slide wakes neither; near the bottom wakes the slide controls only.
      fireEvent.pointerMove(page, { clientY: 400 });
      expect(page.hasAttribute("data-rest-bottom")).toBe(true);
      fireEvent.pointerMove(page, { clientY: 780 });
      expect(page.hasAttribute("data-rest-bottom")).toBe(false);
      expect(page.hasAttribute("data-rest-top")).toBe(true);
      fireEvent.pointerMove(page, { clientY: 10 });
      expect(page.hasAttribute("data-rest-top")).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });
});

// @vitest-environment jsdom
import { A2UI_VERSION, DECK_PACKAGE_FORMAT, DECK_PACKAGE_VERSION, analyticsCatalog } from "@surfaces-ui/spec";
import { act, fireEvent, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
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
  const snap = (path: string, fromCache = false) => ({ id: path.split("/")[1], exists: docs.has(path), data: () => docs.get(path), metadata: { fromCache, hasPendingWrites: false } });
  const put = (path: string, data: Record<string, unknown>, fromCache = false) => {
    docs.set(path, data);
    for (const next of watching.get(path) ?? []) next(snap(path, fromCache));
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

/** This browser's channel between its own windows: what a second tab of the page would hear and say. Never heard in the same turn it was said in, as in a browser. */
class Channel {
  static open: Channel[] = [];
  onmessage: ((event: { data: unknown }) => void) | null = null;
  heard: Record<string, unknown>[] = [];
  constructor(readonly name: string) {
    Channel.open.push(this);
  }
  postMessage(data: Record<string, unknown>) {
    for (const each of Channel.open) {
      if (each === this || each.name !== this.name) continue;
      queueMicrotask(() => {
        if (!Channel.open.includes(each)) return;
        each.heard.push(data);
        each.onmessage?.({ data });
      });
    }
  }
  close() {
    Channel.open = Channel.open.filter((each) => each !== this);
  }
}

describe("a deck presented from two windows", () => {
  let room: Channel;
  beforeEach(() => {
    vi.stubGlobal("BroadcastChannel", Channel);
    room = new Channel("surfaces-present:brief");
  });
  afterEach(() => {
    act(() => mounted?.unmount());
    mounted = undefined;
    Channel.open = [];
    vi.unstubAllGlobals();
  });
  const places = () => room.heard.filter((said) => !said.ask);
  const open = async (host?: { use(name: string): Promise<unknown> }) => {
    const element = document.createElement("div");
    document.body.append(element);
    act(() => {
      mounted = mountDocument(element, file, host ? { host } : {});
    });
    await settle();
    fireEvent.click(screen.getByRole("button", { name: "Present" }));
    await settle();
  };

  it("tells its place to this browser's windows and to the host's records, and takes the newest from either without saying it back", async () => {
    const other = standIn();
    // A window that stopped, and so nobody presenting: this window's own place is the one told.
    other.docs.set("present/main", { slide: "next", step: 0, by: "earlier", at: Date.now() - 1000, over: true });
    await open(other.host);
    expect(slide()).toContain("Where we are");
    expect(room.heard[0]).toMatchObject({ ask: expect.any(String) });
    expect(other.docs.get("present/main")).toMatchObject({ slide: "open", step: 0 });
    expect(places()).toEqual([other.docs.get("present/main")]);
    const me = other.docs.get("present/main")!.by;

    fireEvent.keyDown(document.body, { key: "ArrowRight" });
    await settle();
    expect(other.docs.get("present/main")).toMatchObject({ slide: "next", step: 0, by: me });
    expect(places().at(-1)).toEqual(other.docs.get("present/main"));
    const told = places().length;
    const last = Number(other.docs.get("present/main")!.at);

    // The other window goes back, heard on the channel first: this one follows and tells nothing.
    const back = { slide: "open", step: 0, by: "other", at: last + 5 };
    act(() => room.postMessage(back));
    await settle();
    expect(slide()).toContain("Where we are");
    expect(places().length).toBe(told);
    expect(other.docs.get("present/main")!.by).toBe(me);

    // A move of this window's own, then the records catching up with the older place: it is not gone back to.
    fireEvent.keyDown(document.body, { key: "ArrowRight" });
    await settle();
    expect(Number(other.docs.get("present/main")!.at)).toBeGreaterThan(last + 5);
    const mine = other.docs.get("present/main");
    await act(async () => other.put("present/main", back));
    await settle();
    expect(slide()).toContain("What comes next");

    // A newer place that only the records bring, and as a snapshot the host calls cached: still a move, still taken.
    await act(async () => other.put("present/main", { slide: "open", step: 0, by: "other", at: Number(mine!.at) + 5 }, true));
    await settle();
    expect(slide()).toContain("Where we are");
    expect(places().length).toBe(told + 1);

    // Leaving says so, on both, so the next window to begin does not go to a place nobody is at.
    fireEvent.keyDown(document.body, { key: "Escape" });
    await settle();
    expect(other.docs.get("present/main")).toMatchObject({ by: me, over: true });
    expect(places().at(-1)).toMatchObject({ by: me, over: true });
  });

  it("goes to the place of a window already presenting, as the host's records have it, and leaves that place alone until it is moved here", async () => {
    const other = standIn();
    const theirs = { slide: "next", step: 0, by: "presenter", at: Date.now() - 60_000 };
    other.docs.set("present/main", theirs);
    await open(other.host);
    expect(slide()).toContain("What comes next");
    expect(other.docs.get("present/main")).toEqual(theirs);
    expect(places()).toEqual([]);
    // Following another window is not announced: the slide it opens on says so.
    expect(document.body.textContent).not.toContain("Following the window");

    fireEvent.keyDown(document.body, { key: "ArrowLeft" });
    await settle();
    expect(other.docs.get("present/main")).toMatchObject({ slide: "open", step: 0 });
    expect(other.docs.get("present/main")!.by).not.toBe("presenter");
    expect(Number(other.docs.get("present/main")!.at)).toBeGreaterThan(theirs.at);
  });

  it("does not go to a place left a day ago by a window that never said it stopped", async () => {
    const other = standIn();
    other.docs.set("present/main", { slide: "next", step: 0, by: "yesterday", at: Date.now() - 24 * 60 * 60 * 1000 });
    await open(other.host);
    expect(slide()).toContain("Where we are");
    expect(other.docs.get("present/main")).toMatchObject({ slide: "open", step: 0 });
  });

  it("asks this browser's windows where they are when it begins, and answers a window that asks", async () => {
    // With no host: the window presenting answers, and the one beginning goes there.
    room.onmessage = (event) => {
      if ((event.data as { ask?: string }).ask) room.postMessage({ slide: "next", step: 0, by: "presenter", at: Date.now() });
    };
    await open();
    expect(slide()).toContain("What comes next");
    expect(places()).toEqual([]);

    room.onmessage = null;
    act(() => room.postMessage({ ask: "third" }));
    await settle();
    expect(places()).toHaveLength(1);
    expect(places()[0]).toMatchObject({ slide: "next", step: 0 });
    expect(places()[0]!.by).not.toBe("presenter");
  });

  it("has a presenter's view with the notes open", async () => {
    await open(standIn().host);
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

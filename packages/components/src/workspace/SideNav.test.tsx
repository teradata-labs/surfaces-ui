// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SIDENAV_CLOSE_AFTER, SIDENAV_OPEN_AFTER, SideNav, navigationName } from "./SideNav.js";

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const groups = [{ label: "Build", items: [{ id: "playground", label: "Playground", href: "#playground" }, { id: "chat", label: "Chat", count: 3, countOf: "replies waiting" }] }];
const rootOf = (container: HTMLElement) => container.querySelector<HTMLElement>(".sf-sidenav")!;
const wait = (ms: number) => act(() => void vi.advanceTimersByTime(ms));
/** A window, or a region, too narrow to dock the navigation. */
function narrowWindow(run: () => void) {
  const real = window.matchMedia;
  window.matchMedia = ((query: string) => ({ matches: true, media: query, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
  try {
    run();
  } finally {
    window.matchMedia = real;
  }
}

describe("SideNav", () => {
  it("marks the current item and reports a choice, for links and buttons alike", () => {
    const onSelect = vi.fn();
    render(<SideNav label="Site" groups={groups} current="playground" onSelect={onSelect} />);
    const nav = screen.getByRole("navigation", { name: "Site" });
    expect(within(nav).getByRole("link", { name: "Playground" }).getAttribute("aria-current")).toBe("page");
    fireEvent.click(within(nav).getByRole("button", { name: /Chat/ }));
    expect(onSelect).toHaveBeenCalledWith("chat", expect.anything());
    expect(navigationName("Site")).toBe("Site navigation");
    expect(navigationName("Main navigation")).toBe("Main navigation");
  });

  it("keeps every item's name while folded, its count with what it counts, and a letter where it has no icon", () => {
    const { container } = render(<SideNav label="Site" groups={groups} defaultPinned={false} footerItems={[{ id: "settings", label: "Settings", icon: <svg /> }]} />);
    expect(rootOf(container).hasAttribute("data-open")).toBe(false);
    expect(screen.getByRole("button", { name: "Chat 3 replies waiting" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Playground" }).querySelector(".sf-sidenav-icon")!.textContent).toBe("P");
    expect(screen.getByRole("region", { name: "Build" })).toBeTruthy();
    // The items at the foot are in the navigation, apart from the groups.
    const settings = screen.getByRole("button", { name: "Settings" });
    expect(settings.closest(".sf-sidenav-foot")).toBeTruthy();
    expect(settings.querySelector(".sf-sidenav-icon")!.hasAttribute("data-letter")).toBe(false);
  });

  it("opens under a mouse after a moment and folds a moment after it leaves; a finger does not open it", () => {
    const { container } = render(<SideNav label="Site" groups={groups} defaultPinned={false} />);
    const root = rootOf(container);
    fireEvent.pointerEnter(root);
    wait(SIDENAV_OPEN_AFTER - 10);
    expect(root.hasAttribute("data-open")).toBe(false);
    wait(10);
    expect(root.hasAttribute("data-open")).toBe(true);
    // Open over the page it is not pinned: the page keeps its room.
    expect(root.getAttribute("data-pinned")).toBe("false");
    fireEvent.pointerLeave(root);
    wait(SIDENAV_CLOSE_AFTER - 10);
    expect(root.hasAttribute("data-open")).toBe(true);
    // Back before it folds: it stays.
    fireEvent.pointerEnter(root);
    wait(SIDENAV_CLOSE_AFTER);
    expect(root.hasAttribute("data-open")).toBe(true);
    fireEvent.pointerLeave(root);
    wait(SIDENAV_CLOSE_AFTER);
    expect(root.hasAttribute("data-open")).toBe(false);
    fireEvent.pointerEnter(root, { pointerType: "touch" });
    wait(SIDENAV_OPEN_AFTER * 4);
    expect(root.hasAttribute("data-open")).toBe(false);
  });

  it("opens for the keyboard, folds when focus leaves, on Escape and on a press elsewhere", () => {
    const { container } = render(
      <>
        <SideNav label="Site" groups={groups} defaultPinned={false} />
        <button type="button">Elsewhere</button>
      </>,
    );
    const root = rootOf(container);
    const chat = screen.getByRole("button", { name: /Chat/ });
    act(() => chat.focus());
    expect(root.hasAttribute("data-open")).toBe(true);
    act(() => screen.getByRole("button", { name: "Elsewhere" }).focus());
    expect(root.hasAttribute("data-open")).toBe(false);
    act(() => chat.focus());
    fireEvent.keyDown(window, { key: "Escape" });
    expect(root.hasAttribute("data-open")).toBe(false);
    // Focus is still on the item, which keeps its name.
    expect(document.activeElement).toBe(chat);
    fireEvent.focus(chat);
    expect(root.hasAttribute("data-open")).toBe(true);
    fireEvent.pointerDown(screen.getByRole("button", { name: "Elsewhere" }));
    expect(root.hasAttribute("data-open")).toBe(false);
    // Chosen by key, with no pointer over it, it folds by itself.
    fireEvent.focus(chat);
    fireEvent.click(chat);
    expect(root.hasAttribute("data-open")).toBe(false);
  });

  it("is kept open beside the page and collapsed again from its foot, and tells the host", () => {
    const onPinnedChange = vi.fn();
    const { container } = render(<SideNav label="Site" groups={groups} onPinnedChange={onPinnedChange} />);
    const root = rootOf(container);
    expect(root.getAttribute("data-pinned")).toBe("true");
    expect(root.hasAttribute("data-open")).toBe(true);
    const collapse = screen.getByRole("button", { name: "Collapse" });
    expect(collapse.getAttribute("aria-expanded")).toBe("true");
    fireEvent.click(collapse);
    expect(onPinnedChange).toHaveBeenLastCalledWith(false);
    expect(root.getAttribute("data-pinned")).toBe("false");
    expect(root.hasAttribute("data-open")).toBe(false);
    const keep = screen.getByRole("button", { name: "Keep open" });
    expect(keep.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(keep);
    expect(onPinnedChange).toHaveBeenLastCalledWith(true);
    expect(root.getAttribute("data-pinned")).toBe("true");
  });

  it("follows a host that holds the choice", () => {
    const onPinnedChange = vi.fn();
    const { container, rerender } = render(<SideNav label="Site" groups={groups} pinned={false} onPinnedChange={onPinnedChange} />);
    fireEvent.click(screen.getByRole("button", { name: "Keep open" }));
    expect(onPinnedChange).toHaveBeenCalledWith(true);
    rerender(<SideNav label="Site" groups={groups} pinned onPinnedChange={onPinnedChange} />);
    expect(rootOf(container).getAttribute("data-pinned")).toBe("true");
  });

  it("is always the strip on a narrow screen, opened and closed from its foot for as long as it is needed", () => {
    narrowWindow(() => {
      const onPinnedChange = vi.fn();
      const { container } = render(<SideNav label="Site" groups={groups} pinned onPinnedChange={onPinnedChange} />);
      const root = rootOf(container);
      expect(root.getAttribute("data-pinned")).toBe("false");
      expect(root.hasAttribute("data-narrow")).toBe(true);
      expect(screen.queryByRole("button", { name: /Keep open|Collapse/ })).toBeNull();
      const open = screen.getByRole("button", { name: "Open navigation" });
      expect(open.getAttribute("aria-expanded")).toBe("false");
      fireEvent.click(open);
      expect(root.hasAttribute("data-open")).toBe(true);
      wait(SIDENAV_CLOSE_AFTER * 4);
      expect(root.hasAttribute("data-open")).toBe(true);
      const close = screen.getByRole("button", { name: "Close navigation" });
      expect(close.getAttribute("aria-expanded")).toBe("true");
      fireEvent.click(close);
      expect(root.hasAttribute("data-open")).toBe(false);
      // It was never pinned or unpinned: the choice is kept for a wider screen.
      expect(onPinnedChange).not.toHaveBeenCalled();
    });
  });

  it("folds on a narrow screen once an item is chosen, with a mouse still over it, and stays open on a wide one", () => {
    narrowWindow(() => {
      const onSelect = vi.fn();
      const { container } = render(<SideNav label="Site" groups={groups} onSelect={onSelect} />);
      const root = rootOf(container);
      fireEvent.pointerEnter(root);
      wait(SIDENAV_OPEN_AFTER);
      expect(root.hasAttribute("data-open")).toBe(true);
      fireEvent.click(screen.getByRole("button", { name: /Chat/ }));
      expect(onSelect).toHaveBeenCalledWith("chat", expect.anything());
      // It covered the page that was just opened; the pointer has not moved.
      expect(root.hasAttribute("data-open")).toBe(false);
    });
    cleanup();
    const { container } = render(<SideNav label="Site" groups={groups} defaultPinned={false} />);
    const root = rootOf(container);
    fireEvent.pointerEnter(root);
    wait(SIDENAV_OPEN_AFTER);
    fireEvent.click(screen.getByRole("button", { name: /Chat/ }));
    expect(root.hasAttribute("data-open")).toBe(true);
  });

  it("is the strip in a narrow region whatever the window, from its first paint, and is never placed over the window", () => {
    const realObserver = globalThis.ResizeObserver;
    const realRect = Element.prototype.getBoundingClientRect;
    globalThis.ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    } as unknown as typeof ResizeObserver;
    Element.prototype.getBoundingClientRect = function (this: Element) {
      return (this.classList.contains("sf-container") ? { top: 100, left: 300, width: 500, height: 600, right: 800, bottom: 700, x: 300, y: 100, toJSON() {} } : realRect.call(this)) as DOMRect;
    };
    try {
      const { container } = render(
        <div className="sf-container">
          <SideNav label="Site" groups={groups} pinned />
        </div>,
      );
      const root = rootOf(container);
      // 500px is under 40rem: the strip, though the window is wide, and before anything is allowed to move.
      expect(root.getAttribute("data-pinned")).toBe("false");
      expect(root.hasAttribute("data-ready")).toBe(false);
      fireEvent.click(screen.getByRole("button", { name: "Open navigation" }));
      expect(root.hasAttribute("data-open")).toBe(true);
      // Nothing is a dialog, nothing dims the page, and no place in the window is worked out for it.
      expect(screen.queryByRole("dialog")).toBeNull();
      expect(root.getAttribute("style")).toBeNull();
    } finally {
      globalThis.ResizeObserver = realObserver;
      Element.prototype.getBoundingClientRect = realRect;
    }
  });

  it("shows a host's header beside a mark, and its footer", () => {
    render(<SideNav label="Site" groups={groups} header={<strong>Acme</strong>} footer={<p>Signed in</p>} />);
    const head = screen.getByText("Acme").closest(".sf-sidenav-head")!;
    expect(head.querySelector(".sf-sidenav-icon")!.textContent).toBe("S");
    expect(screen.getByText("Signed in").closest(".sf-sidenav-footer")).toBeTruthy();
  });
});

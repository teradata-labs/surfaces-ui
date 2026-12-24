// @vitest-environment jsdom
import { memoryDataSource } from "@surfaces-ui/data";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DataGrid } from "./DataGrid.js";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const orders = [
  { id: 1, region: "North", plan: "A", total: 5, rate: 0.1, note: "x" },
  { id: 2, region: "South", plan: "B", total: 7, rate: 0.2, note: "y" },
];
const source = memoryDataSource({ tables: { orders } });
// Six columns of 150 in a view of 200: the table is 900 wide and lies mostly out of view.
const widths = { id: 150, region: 150, plan: 150, total: 150, rate: 150, note: 150 };
const grid = (extra: Partial<Parameters<typeof DataGrid>[0]> = {}) =>
  render(<DataGrid dataSource={source} sourceId="memory" sql="SELECT * FROM orders" height={300} rowHeight={30} columns={{ widths }} {...extra} />);
/** jsdom has no layout: the scroll area reports this width. */
const widthOf = (width: number) => vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockImplementation(function (this: HTMLElement) { return this.classList.contains("sf-grid-scroll") ? width : 0; });
const ready = () => waitFor(() => expect(screen.getAllByRole("gridcell").length).toBeGreaterThan(0));
const more = () => screen.getByRole("button", { name: /^Show \d+ more columns?$/ });
const earlier = () => screen.queryByRole("button", { name: /^Show \d+ earlier columns?$/ });

describe("the cue that more columns lie out of view", () => {
  it("is a button in the footer that names how many, for a grid that scrolls sideways", async () => {
    widthOf(200);
    const { container } = grid();
    await ready();
    expect(more().getAttribute("aria-label")).toBe("Show 5 more columns");
    expect(more().closest(".sf-grid-footer")).not.toBeNull();
    expect(more().textContent).toBe("5 more columns");
    // Nothing earlier yet: its place is kept (so nothing moves when it scrolls) but it cannot be reached or read.
    expect(earlier()).toBeNull();
    expect(container.querySelector(".sf-grid-more-button[data-side=start]")!.hasAttribute("data-idle")).toBe(true);
    // The grid says how many columns there are without sight.
    expect(screen.getByRole("grid").getAttribute("aria-colcount")).toBe("6");
  });

  it("is not announced as the grid loads, only as a person presses it", async () => {
    widthOf(200);
    grid();
    await ready();
    const status = () => within(document.querySelector(".sf-grid-more") as HTMLElement).getByRole("status");
    expect(status().textContent).toBe("");
    fireEvent.click(more());
    expect(status().textContent).toBe("Showing columns 2 to 2 of 6.");
  });

  it("scrolls a page of columns in, and its count and the earlier button follow the scroll", async () => {
    widthOf(200);
    grid();
    await ready();
    const scroller = screen.getByRole("grid");
    fireEvent.click(more());
    expect(scroller.scrollLeft).toBe(150);
    fireEvent.scroll(scroller);
    expect(more().getAttribute("aria-label")).toBe("Show 4 more columns");
    expect(earlier()!.getAttribute("aria-label")).toBe("Show 1 earlier column");
    fireEvent.click(earlier()!);
    expect(scroller.scrollLeft).toBe(0);
    fireEvent.scroll(scroller);
    expect(earlier()).toBeNull();
  });

  it("follows a scroll made any other way, such as the keyboard moving the active cell", async () => {
    widthOf(200);
    grid();
    await ready();
    const scroller = screen.getByRole("grid");
    scroller.scrollLeft = 700;
    fireEvent.scroll(scroller);
    expect(screen.queryByRole("button", { name: /more column/ })).toBeNull();
    expect(earlier()!.getAttribute("aria-label")).toBe("Show 5 earlier columns");
  });

  it("follows the keyboard: an arrow brings the next column in, and Home takes the scroll back to the start", async () => {
    widthOf(200);
    grid();
    await ready();
    const scroller = screen.getByRole("grid");
    scroller.focus();
    fireEvent.keyDown(scroller, { key: "ArrowDown" });
    for (let i = 0; i < 3; i++) fireEvent.keyDown(scroller, { key: "ArrowRight" });
    expect(scroller.scrollLeft).toBe(400);
    fireEvent.scroll(scroller);
    expect(more().getAttribute("aria-label")).toBe("Show 2 more columns");
    fireEvent.keyDown(scroller, { key: "End" });
    fireEvent.scroll(scroller);
    expect(screen.queryByRole("button", { name: /more column/ })).toBeNull();
    fireEvent.keyDown(scroller, { key: "Home" });
    expect(scroller.scrollLeft).toBe(0);
    fireEvent.scroll(scroller);
    expect(more().getAttribute("aria-label")).toBe("Show 5 more columns");
  });

  it("moves focus on when the button pressed has nothing left to show", async () => {
    widthOf(200);
    grid();
    await ready();
    const scroller = screen.getByRole("grid");
    scroller.scrollLeft = 600;
    fireEvent.scroll(scroller);
    more().focus();
    fireEvent.click(more());
    fireEvent.scroll(scroller);
    await waitFor(() => expect(document.activeElement).toBe(earlier()));
  });

  it("is not there when every column fits, or before the grid has a width", async () => {
    widthOf(2000);
    const { container, unmount } = grid();
    await ready();
    expect(container.querySelector(".sf-grid-more")).toBeNull();
    unmount();
    vi.restoreAllMocks();
    const second = grid();
    await ready();
    expect(second.container.querySelector(".sf-grid-more")).toBeNull();
  });

  it("is left out with moreColumns false, and the edge cue and column count stay", async () => {
    widthOf(200);
    const { container } = grid({ moreColumns: false });
    await ready();
    expect(container.querySelector(".sf-grid-more")).toBeNull();
    expect(container.querySelector(".sf-grid-frame")!.hasAttribute("data-more-end")).toBe(true);
    expect(screen.getByRole("grid").getAttribute("aria-colcount")).toBe("6");
  });

  it("has a row of its own when the footer is left out, and the count is still announced", async () => {
    widthOf(200);
    const { container } = grid({ footer: false });
    await ready();
    const footer = container.querySelector(".sf-grid-footer")!;
    expect(footer.hasAttribute("data-cue-only")).toBe(true);
    expect(within(footer as HTMLElement).getByRole("button", { name: "Show 5 more columns" })).toBeTruthy();
    expect(footer.querySelector("[aria-live=polite]")!.textContent).toBe("2 rows");
    expect(footer.querySelector(".sf-grid-refresh, .sf-grid-note")).toBeNull();
  });

  it("sits beside the pager of a paged grid whose footer is left out", async () => {
    widthOf(200);
    const { container } = grid({ footer: false, mode: "pages", pageSize: 1 });
    await ready();
    const footer = container.querySelector(".sf-grid-footer")!;
    expect(footer.getAttribute("data-pager-only")).toBe("true");
    expect(within(footer as HTMLElement).getByRole("button", { name: "Show 5 more columns" })).toBeTruthy();
    expect(within(footer as HTMLElement).getByRole("button", { name: "Next" })).toBeTruthy();
  });
});

describe("a grid that scrolls keeps its sorted column and its numbers in view", () => {
  const rows = [{ id: 1, name: "Alpha", note: "a long note", place: "North", status: "Open", amount: 5, days: 2 }];
  const wide = memoryDataSource({ tables: { jobs: rows } });
  const widthsOf = { id: 100, name: 150, note: 150, place: 150, status: 150, amount: 100, days: 100 };
  const heads = () => screen.getAllByRole("columnheader").sort((a, b) => Number(a.getAttribute("aria-colindex")) - Number(b.getAttribute("aria-colindex"))).map((head) => head.textContent);
  const draw = (extra: Partial<Parameters<typeof DataGrid>[0]> = {}) =>
    render(<DataGrid dataSource={wide} sourceId="memory" sql="SELECT * FROM jobs" height={300} rowHeight={30} columns={{ widths: widthsOf }} {...extra} />);

  it("keeps the author's order among the columns that fit, and lets a narrower one in when the next does not", async () => {
    widthOf(500);
    draw();
    await waitFor(() => expect(screen.getAllByRole("gridcell").length).toBeGreaterThan(0));
    // Id, Name and Note take 400 of the 500: Place (150) does not fit, Amount (100) does.
    expect(heads().slice(0, 4).join(" ")).toMatch(/Id.*Name.*Note.*Amount/i);
  });

  it("brings a status column into view before the text that would be cut off", async () => {
    widthOf(500);
    draw({ formats: { status: { kind: "badge" } } });
    await waitFor(() => expect(screen.getAllByRole("gridcell").length).toBeGreaterThan(0));
    const names = heads();
    expect(names.slice(0, 3).join(" ")).toMatch(/Id.*Name.*Status/i);
    expect(names.findIndex((name) => /Place/.test(name ?? ""))).toBeGreaterThan(2);
  });

  it("leaves a grid that fits as the author wrote it", async () => {
    widthOf(2000);
    draw();
    await waitFor(() => expect(screen.getAllByRole("gridcell").length).toBeGreaterThan(0));
    expect(heads().map((name) => name?.replace(/\W.*$/, "")).slice(0, 3)).toEqual(["Id", "Name", "Note"]);
  });

  it("keeps a sorted text column in view", async () => {
    widthOf(500);
    draw({ sorts: [{ column: "status", desc: false }] });
    await waitFor(() => expect(screen.getAllByRole("gridcell").length).toBeGreaterThan(0));
    expect(heads().slice(0, 3).join(" ")).toMatch(/Id.*Name.*Status/i);
  });
});

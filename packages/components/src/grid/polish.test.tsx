// @vitest-environment jsdom
import { filtersFromSpec, memoryDataSource } from "@surfaces-ui/data";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DataGrid } from "./DataGrid.js";
import { HEAD_PADDING, textWidth } from "./widths.js";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const sales = [
  { id: 1, region: "North", revenue: 963.9, share: 0.5, note: "A very long note that cannot possibly fit in a narrow column of a table" },
  { id: 2, region: "South", revenue: 100, share: 0.25, note: "Short" },
  { id: 3, region: "East", revenue: 50.5, share: 0.25, note: "Short" },
];
const source = memoryDataSource({ tables: { sales, pair: [{ id: 1, region: "North" }, { id: 2, region: "South" }], many: Array.from({ length: 46 }, (_, i) => ({ id: i + 1, name: `n${i + 1}` })) } });
const grid = (extra: Partial<Parameters<typeof DataGrid>[0]> = {}) => render(<DataGrid dataSource={source} sourceId="memory" sql="SELECT * FROM sales" height={300} rowHeight={30} rawNames {...extra} />);
const ready = () => waitFor(() => expect(screen.getAllByRole("gridcell").length).toBeGreaterThan(0));
const rowOf = (text: string) => screen.getByText(text).closest("[role=row]") as HTMLElement;
/** jsdom has no layout: the scroll area reports this width. */
const widthOf = (width: number) =>
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockImplementation(function (this: HTMLElement) {
    return this.classList.contains("sf-grid-scroll") ? width : 0;
  });

describe("formats", () => {
  it("writes a column the way it was asked to", async () => {
    grid({ formats: { revenue: { kind: "currency" }, share: { kind: "percent" } } });
    await ready();
    expect(screen.getByText("$963.90")).toBeTruthy();
    expect(screen.getByText("50%")).toBeTruthy();
  });
});

describe("footer in pages mode", () => {
  const paged = (extra: Partial<Parameters<typeof DataGrid>[0]> = {}) => grid({ sql: "SELECT * FROM many", mode: "pages", pageSize: 10, ...extra });

  it("keeps only the pager when it is left out, and still announces the count", async () => {
    const { container } = paged({ footer: false });
    await screen.findByText("1–10 of 46");
    const footer = container.querySelector(".sf-grid-footer")!;
    expect(footer.getAttribute("data-pager-only")).toBe("true");
    expect(footer.querySelector(".sf-grid-note, .sf-grid-refresh")).toBeNull();
    expect(footer.textContent).not.toMatch(/ms/);
    expect(screen.getByText("46 rows").className).toBe("sf-visually-hidden");
    expect(screen.getByText("46 rows").getAttribute("aria-live")).toBe("polite");
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    await screen.findByText("11–20 of 46");
  });

  it("says the range once by default, the same words as the pager alone, and still announces the count", async () => {
    const { container } = paged({ summary: true });
    await screen.findByText("1–10 of 46");
    expect(screen.queryByText(/Page 1 of/)).toBeNull();
    expect(container.querySelector(".sf-grid-footer")!.getAttribute("data-pager-only")).toBeNull();
    // The count is said once to the eye, in the line above the rows; the footer only announces it.
    const announced = container.querySelector(".sf-grid-footer [aria-live=polite]")!;
    expect(announced.textContent).toBe("46 rows");
    expect(announced.className).toBe("sf-visually-hidden");
    expect(container.querySelector(".sf-grid-summary")!.textContent).toBe("46 rows");
  });
});

describe("choosing a row", () => {
  it("draws the chosen row selected, from the key it is given", async () => {
    grid({ rowKey: "id", selectedKey: "2", onSelectedKeyChange: () => {} });
    await ready();
    const chosen = rowOf("South");
    expect(chosen.getAttribute("aria-selected")).toBe("true");
    expect(chosen.hasAttribute("data-selected")).toBe(true);
    expect(rowOf("North").getAttribute("aria-selected")).toBe("false");
    expect(rowOf("North").hasAttribute("data-selected")).toBe(false);
  });

  it("calls back with the key on a click, and null on the chosen row again", async () => {
    const chosen = vi.fn();
    const clicked = vi.fn();
    const { rerender } = grid({ rowKey: "id", onSelectedKeyChange: chosen, onRowClick: clicked });
    await ready();
    fireEvent.click(screen.getByText("East"));
    expect(chosen).toHaveBeenLastCalledWith("3", expect.objectContaining({ region: "East" }), 2);
    expect(clicked).toHaveBeenCalledTimes(1);
    rerender(<DataGrid dataSource={source} sourceId="memory" sql="SELECT * FROM sales" height={300} rowHeight={30} rowKey="id" selectedKey="3" onSelectedKeyChange={chosen} />);
    fireEvent.click(screen.getByText("East"));
    expect(chosen).toHaveBeenLastCalledWith(null, expect.anything(), 2);
  });

  it("chooses the active row with Enter", async () => {
    const chosen = vi.fn();
    grid({ rowKey: "id", onSelectedKeyChange: chosen });
    await ready();
    const scroller = screen.getByRole("grid");
    fireEvent.mouseDown(screen.getByText("South"));
    fireEvent.keyDown(scroller, { key: "Enter" });
    expect(chosen).toHaveBeenCalledWith("2", expect.objectContaining({ region: "South" }), 1);
  });

  it("is not selectable without a rowKey that is a column", async () => {
    const chosen = vi.fn();
    grid({ rowKey: "nope", onSelectedKeyChange: chosen });
    await ready();
    fireEvent.click(screen.getByText("East"));
    expect(chosen).not.toHaveBeenCalled();
    expect(rowOf("East").hasAttribute("aria-selected")).toBe(false);
  });
});

describe("width", () => {
  it("gives the room left over to the text that needs it, so a table with prose spans the grid and numbers stay near their headings", async () => {
    widthOf(1200);
    grid();
    await ready();
    const heads = screen.getAllByRole("columnheader") as HTMLElement[];
    const width = (name: string) => Number.parseFloat(heads.find((head) => head.textContent?.startsWith(name))!.style.width);
    expect(heads.reduce((sum, head) => sum + Number.parseFloat(head.style.width), 0)).toBe(1200);
    expect(width("note")).toBeGreaterThan(500);
    expect(width("revenue")).toBeLessThan(140);
  });

  it("keeps the width somebody gave a column", async () => {
    widthOf(1200);
    grid({ columns: { widths: { id: 100 } } });
    await ready();
    const heads = screen.getAllByRole("columnheader") as HTMLElement[];
    expect(heads[0]!.style.width).toBe("100px");
    expect(heads.reduce((sum, head) => sum + Number.parseFloat(head.style.width), 0)).toBe(1200);
  });

  it("marks the edge that more columns lie beyond, and drops the mark at the end of the scroll", async () => {
    widthOf(200);
    const { container } = grid({ columns: { widths: { id: 150, region: 150, revenue: 150, share: 150, note: 150 } } });
    await ready();
    const frame = container.querySelector(".sf-grid-frame")!;
    expect(frame.hasAttribute("data-more-end")).toBe(true);
    expect(frame.hasAttribute("data-more-start")).toBe(false);
    const scroller = screen.getByRole("grid");
    scroller.scrollLeft = 550;
    fireEvent.scroll(scroller);
    expect(frame.hasAttribute("data-more-start")).toBe(true);
    expect(frame.hasAttribute("data-more-end")).toBe(false);
  });

  it("sizes a column to its values and its header, not to its type", async () => {
    grid({ sql: "SELECT * FROM pair" });
    await ready();
    const [id] = screen.getAllByRole("columnheader") as HTMLElement[];
    // The heading and its sort arrow (and the 2px line a first column keeps for pinning), not the type's 120px.
    expect(id!.style.width).toBe(`${textWidth(2, HEAD_PADDING) + 2}px`);
  });
});

describe("text that does not fit", () => {
  it("gives a cell that is cut its whole text on hover, and leaves short ones alone", async () => {
    grid({ columns: { widths: { note: 120 } } });
    await ready();
    const long = sales[0]!.note;
    expect(screen.getByText(long).getAttribute("title")).toBe(long);
    expect(screen.getAllByText("Short")[0]!.hasAttribute("title")).toBe(false);
  });

  it("gives a header that is cut its whole name", async () => {
    grid({ columns: { widths: { note: 80 }, labels: { note: "A heading far too long for its column" } } });
    await ready();
    expect(screen.getByRole("button", { name: "A heading far too long for its column" }).getAttribute("title")).toMatch(/^A heading far too long for its column · note · /);
  });
});

describe("height", () => {
  it("is as tall as its rows when they need less than height, and height when there is nothing to fit", async () => {
    const { container } = grid();
    const root = container.querySelector<HTMLElement>(".sf-grid")!;
    expect(root.style.height).toBe("300px");
    await ready();
    await waitFor(() => expect(root.style.maxHeight).toBe("300px"));
    expect(root.style.height).toBe("");
  });

  it("draws a whole page of rows with no height of its own, and at most 420px when it scrolls", async () => {
    const paged = render(<DataGrid dataSource={source} sourceId="memory" sql="SELECT * FROM sales" mode="pages" pageSize={10} rowHeight={30} summary={false} />);
    const pagedRoot = paged.container.querySelector<HTMLElement>(".sf-grid")!;
    // Before it has rows it holds the room a page needs.
    expect(pagedRoot.style.height).toBe("420px");
    await ready();
    await waitFor(() => expect(pagedRoot.style.height).toBe(""));
    expect(pagedRoot.style.maxHeight).toBe("");
    paged.unmount();
    const scrolling = render(<DataGrid dataSource={source} sourceId="memory" sql="SELECT * FROM sales" rowHeight={30} summary={false} />);
    const root = scrolling.container.querySelector<HTMLElement>(".sf-grid")!;
    await ready();
    await waitFor(() => expect(root.style.maxHeight).toBe("420px"));
  });

  /** jsdom has no layout: the grid is as tall as its max-height lets it be (400px without one), and `chrome` px of that are not the scroll area (summary, footer). */
  const layout = (chrome: number) => {
    vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockImplementation(function (this: HTMLElement) {
      return this.classList.contains("sf-grid") ? parseInt(this.style.maxHeight || "400", 10) : 0;
    });
    vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockImplementation(function (this: HTMLElement) {
      return this.classList.contains("sf-grid-scroll") ? parseInt(this.closest<HTMLElement>(".sf-grid")?.style.maxHeight || "400", 10) - chrome : 0;
    });
  };
  const many = (extra: Partial<Parameters<typeof DataGrid>[0]> = {}) => grid({ sql: "SELECT * FROM many", ...extra });

  it("shows at least six rows however small its height, and no row cut through at the bottom", async () => {
    layout(100);
    const { container } = many({ height: 200 });
    const root = container.querySelector<HTMLElement>(".sf-grid")!;
    await ready();
    // 100 for the summary and footer, a 30px heading, six rows of 30.
    await waitFor(() => expect(root.style.maxHeight).toBe("310px"));
  });

  it("trims its height to a whole number of rows", async () => {
    layout(100);
    const { container } = many({ height: 500 });
    const root = container.querySelector<HTMLElement>(".sf-grid")!;
    await ready();
    await waitFor(() => expect(root.style.maxHeight).toBe("490px"));
  });

  it("grows to show the last rows when height would cut off only a few of them", async () => {
    layout(100);
    const { container } = many({ filters: filtersFromSpec([{ column: "id", op: "lt", values: [9] }]) });
    const root = container.querySelector<HTMLElement>(".sf-grid")!;
    await ready();
    await waitFor(() => expect(root.style.maxHeight).toBe("370px"));
  });

  it("is only as tall as its rows when there are fewer than that", async () => {
    layout(100);
    const { container } = grid();
    const root = container.querySelector<HTMLElement>(".sf-grid")!;
    await ready();
    await waitFor(() => expect(root.style.maxHeight).toBe("220px"));
  });

  it("stays height tall when it has no rows", async () => {
    const { container } = grid({ filters: filtersFromSpec([{ column: "id", op: "gt", values: [99] }]) });
    await screen.findByText("No rows match.");
    expect(container.querySelector<HTMLElement>(".sf-grid")!.style.height).toBe("300px");
  });
});

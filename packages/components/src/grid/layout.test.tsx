// @vitest-environment jsdom
import { memoryDataSource } from "@surfaces-ui/data";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DataGrid, type GridNote } from "./DataGrid.js";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const sales = [
  { id: 1, region: "North", revenue: 963.9, note: "A very long note that cannot possibly fit in a narrow column of a table" },
  { id: 2, region: "South", revenue: 100, note: "Short" },
  { id: 3, region: "East", revenue: 50.5, note: "Short" },
];
const source = memoryDataSource({
  tables: {
    sales,
    many: Array.from({ length: 12 }, (_, i) => ({ id: i + 1, score: i + 1 })),
    months: Array.from({ length: 6 }, (_, i) => ({ month_start: `2026-0${i + 1}-01`, total: 10 * (i + 1) })),
    days: Array.from({ length: 6 }, (_, i) => ({ day: `2026-01-0${i + 1}`, total: 10 * (i + 1) })),
  },
});
const grid = (extra: Partial<Parameters<typeof DataGrid>[0]> = {}) => render(<DataGrid dataSource={source} sourceId="memory" sql="SELECT * FROM sales" height={300} rowHeight={30} rawNames {...extra} />);
const ready = () => waitFor(() => expect(screen.getAllByRole("gridcell").length).toBeGreaterThan(0));
/** jsdom has no layout: the scroll area reports this width. */
const widthOf = (width: number) =>
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockImplementation(function (this: HTMLElement) {
    return this.classList.contains("sf-grid-scroll") ? width : 0;
  });
const wide = { widths: { id: 150, region: 150, revenue: 150, note: 150 } };
const pinned = () => screen.getAllByRole("columnheader").filter((head) => head.hasAttribute("data-pinned")).map((head) => head.textContent);

describe("the first column of a table that scrolls sideways", () => {
  it("stays in view when the table has to scroll and nothing was pinned", async () => {
    widthOf(300);
    grid({ columns: wide });
    await ready();
    expect(pinned()).toEqual(["id"]);
  });

  it("names its first and last cell by column, though pinned cells are drawn after the others", async () => {
    widthOf(300);
    grid({ columns: { ...wide, pinned: ["region"] } });
    await ready();
    const row = screen.getAllByRole("gridcell")[0]!.parentElement!;
    const marked = (attribute: string) => [...row.children].filter((cell) => cell.hasAttribute(attribute)).map((cell) => cell.getAttribute("aria-colindex"));
    // `region` is pinned and so is the last child of the row; neither is the first or last column.
    expect((row.lastElementChild as HTMLElement).getAttribute("data-pinned")).toBe("true");
    expect(marked("data-first")).toEqual(["1"]);
    expect(marked("data-last")).toEqual(["4"]);
  });

  it("is not pinned when the table fits", async () => {
    widthOf(2000);
    grid({ columns: wide });
    await ready();
    expect(pinned()).toEqual([]);
  });

  it("gives way to the columns somebody pinned, and `pinned: []` turns it off", async () => {
    widthOf(300);
    const { rerender } = grid({ columns: { ...wide, pinned: ["region"] } });
    await ready();
    expect(pinned()).toEqual(["region"]);
    rerender(<DataGrid dataSource={source} sourceId="memory" sql="SELECT * FROM sales" height={300} rowHeight={30} rawNames columns={{ ...wide, pinned: [] }} />);
    await waitFor(() => expect(pinned()).toEqual([]));
  });

  it("is offered as one to unpin, and unpinning it turns it off", async () => {
    widthOf(300);
    const onColumnsChange = vi.fn();
    grid({ columns: wide, onColumnsChange });
    await ready();
    fireEvent.contextMenu(screen.getAllByRole("columnheader").find((head) => head.hasAttribute("data-pinned"))!, { clientX: 5, clientY: 5 });
    fireEvent.click(screen.getByRole("menuitem", { name: "Unpin column" }));
    expect(onColumnsChange).toHaveBeenLastCalledWith(expect.objectContaining({ pinned: [] }));
  });
});

describe("a column that wraps", () => {
  it("draws every row two lines tall, clamps the wrapping cells and keeps their whole text as a title", async () => {
    widthOf(400);
    const { container } = grid({ columns: { wrap: ["note"], widths: { id: 80, region: 110, revenue: 110 } } });
    await ready();
    const row = container.querySelector<HTMLElement>(".sf-grid-body .sf-grid-row")!;
    expect(Number.parseFloat(row.style.height)).toBeGreaterThan(30);
    const long = screen.getByText(sales[0]!.note);
    expect(long.className).toBe("sf-grid-wrap");
    expect(long.closest("[role=gridcell]")!.getAttribute("data-wrap")).toBe("true");
    expect(long.closest("[role=gridcell]")!.getAttribute("title")).toBe(sales[0]!.note);
    // The heading keeps the row height of a table with no wrapping.
    expect(container.querySelector<HTMLElement>(".sf-grid-header")!.style.height).toBe("30px");
  });

  it("keeps the rows one line tall while every value fits on one line", async () => {
    widthOf(3000);
    const { container } = grid({ columns: { wrap: ["note"] } });
    await ready();
    expect(container.querySelector<HTMLElement>(".sf-grid-body .sf-grid-row")!.style.height).toBe("30px");
    expect(container.querySelector(".sf-grid-wrap")).toBeNull();
  });
});

describe("rules and what their marks mean", () => {
  it("write a labelled rule once, under the table, and with each marked cell", async () => {
    const { container } = grid({ sql: "SELECT * FROM many", rules: [{ column: "score", op: "gt", value: 9, tone: "danger", label: "Over target" }] });
    await ready();
    const legend = container.querySelector(".sf-grid-legend")!;
    expect(legend.textContent).toBe("Over target");
    expect(legend.querySelector(".sf-grid-mark")).toBeTruthy();
    expect(container.querySelector("[role=grid]")!.getAttribute("aria-describedby")).toBe(legend.id);
    const marked = [...container.querySelectorAll("[data-marked]")];
    expect(marked.map((cell) => cell.textContent)).toEqual(["10, Over target", "11, Over target", "12, Over target"]);
    expect(marked[0]!.getAttribute("title")).toBe("Over target");
    // The mark is the cell's first child, drawn at its start edge by CSS; the digits stay at the end.
    expect(marked[0]!.firstElementChild!.className).toBe("sf-grid-mark");
  });

  it("say what an unlabelled rule tests, in words, instead of a bare shape", async () => {
    const { container } = grid({ sql: "SELECT * FROM many", columns: { labels: { score: "Score" } }, rules: [{ column: "score", op: "between", value: 3, to: 5, tone: "warning" }, { column: "score", op: "lte", value: 1, tone: "info" }] });
    await ready();
    expect([...container.querySelectorAll(".sf-grid-legend li")].map((li) => li.textContent)).toEqual(["Score 3 to 5", "Score 1 or less"]);
    expect(container.querySelector("[data-marked]")!.textContent).toBe("1, 1 or less");
  });

  it("draw a rule that marks every row as a plain emphasis, with no mark and no legend, and tell the author", async () => {
    const onAdvice = vi.fn<(notes: GridNote[]) => void>();
    const { container } = grid({ sql: "SELECT * FROM many", rules: [{ column: "score", op: "gte", value: 0, tone: "danger" }], onAdvice });
    await ready();
    await waitFor(() => expect(onAdvice).toHaveBeenCalledTimes(1));
    expect(onAdvice.mock.calls[0]![0]).toEqual([expect.objectContaining({ rule: "rule-marks-every-row", message: "The rule on score marks every row.", instead: expect.stringContaining("threshold that separates rows") })]);
    expect(container.querySelector(".sf-grid-mark")).toBeNull();
    expect(container.querySelector(".sf-grid-legend")).toBeNull();
    expect(container.querySelector("[data-tone]")).toBeNull();
    expect(container.querySelectorAll("[data-emphasis]").length).toBe(12);
    expect(container.textContent).not.toMatch(/marks every row/);
  });

  it("do not tell the author anything for a rule that separates rows", async () => {
    const onAdvice = vi.fn();
    grid({ sql: "SELECT * FROM many", rules: [{ column: "score", op: "gt", value: 6, tone: "danger" }], onAdvice });
    await ready();
    expect(onAdvice).not.toHaveBeenCalled();
  });
});

describe("dates that are all the first of a month", () => {
  it("tell the author to format them as months, and print the day when asked for a date", async () => {
    const onAdvice = vi.fn<(notes: GridNote[]) => void>();
    grid({ sql: "SELECT * FROM months", formats: { month_start: { kind: "date" } }, onAdvice });
    await screen.findByText("Jan 1, 2026");
    await waitFor(() => expect(onAdvice).toHaveBeenCalledTimes(1));
    expect(onAdvice.mock.calls[0]![0][0]).toEqual({ rule: "month-grain-date", message: 'month_start holds only firsts of the month, and "date" prints "Jan 1, 2026".', instead: 'Format it as "month": it prints "Jan 2026".' });
  });

  it("print Jan 2026 for the month format, and say nothing", async () => {
    const onAdvice = vi.fn();
    grid({ sql: "SELECT * FROM months", formats: { month_start: { kind: "month" } }, onAdvice });
    await screen.findByText("Jan 2026");
    expect(onAdvice).not.toHaveBeenCalled();
  });

  it("say nothing about dates that are not all firsts of a month", async () => {
    const onAdvice = vi.fn();
    grid({ sql: "SELECT * FROM days", formats: { day: { kind: "date" } }, onAdvice });
    await screen.findByText("Jan 3, 2026");
    expect(onAdvice).not.toHaveBeenCalled();
  });
});

// @vitest-environment jsdom
import { memoryDataSource } from "@surfaces-ui/data";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DataGrid, type GridColumns, arrangeColumns, prettyJson } from "./DataGrid.js";
import { type GridRule, barShare, cellRule, ruleMatches } from "./rules.js";

afterEach(cleanup);

const dataSource = memoryDataSource({
  tables: {
    accounts: [
      { id: 1, name: "Ada", spend: 120, budget: 100, status: "active", notes: '{"tier":"gold","tags":["a","b"]}' },
      { id: 2, name: "Bo", spend: 40, budget: 100, status: "paused", notes: "A long note about Bo that a cell would cut short." },
      { id: 3, name: "Cy", spend: 95, budget: 100, status: "active", notes: null },
    ],
  },
});
const grid = (extra: Partial<Parameters<typeof DataGrid>[0]> = {}) => render(<DataGrid dataSource={dataSource} sourceId="memory" sql="SELECT * FROM accounts" height={300} rowHeight={30} rawNames {...extra} />);
const ready = () => waitFor(() => expect(screen.getAllByRole("gridcell").length).toBeGreaterThan(0));
const cell = (row: number, column: number) => within(screen.getAllByRole("row")[row]!).getAllByRole("gridcell").find((c) => c.getAttribute("aria-colindex") === String(column))!;
const headerAt = (column: number) => screen.getAllByRole("columnheader").find((h) => h.getAttribute("aria-colindex") === String(column))!;

describe("conditional formatting rules", () => {
  it("compares numbers as numbers and text as text", () => {
    const over: GridRule = { column: "spend", op: "gt", value: "100", tone: "danger" };
    expect(ruleMatches(over, 120)).toBe(true);
    expect(ruleMatches(over, 95)).toBe(false);
    expect(ruleMatches(over, null)).toBe(false);
    expect(ruleMatches({ column: "spend", op: "between", value: 90, to: 100, tone: "warning" }, 100)).toBe(true);
    expect(ruleMatches({ column: "status", op: "eq", value: "paused", tone: "info" }, "paused")).toBe(true);
    expect(ruleMatches({ column: "status", op: "contains", value: "ACT", tone: "info" }, "active")).toBe(true);
    expect(ruleMatches({ column: "notes", op: "empty", tone: "warning" }, null)).toBe(true);
    expect(ruleMatches({ column: "notes", op: "notEmpty", tone: "info" }, "")).toBe(false);
    expect(ruleMatches({ column: "spend", op: "gt", value: "lots", tone: "danger" }, 120)).toBe(false);
  });

  it("gives a cell the first rule that matches, and a row rule to every cell of its row", () => {
    const row = { spend: 120, status: "paused" } as Record<string, unknown>;
    const valueOf = (column: string) => (column in row ? { value: row[column] } : undefined);
    const rules: GridRule[] = [
      { column: "spend", op: "gt", value: 100, tone: "danger" },
      { column: "spend", op: "gt", value: 50, tone: "warning" },
      { column: "status", op: "eq", value: "paused", tone: "info", row: true },
      { column: "gone", op: "empty", tone: "danger" },
    ];
    expect(cellRule(rules, "spend", valueOf)?.tone).toBe("danger");
    expect(cellRule(rules, "name", valueOf)?.tone).toBe("info");
    expect(cellRule(rules, "gone", valueOf)?.tone).toBe("info");
    expect(cellRule(undefined, "spend", valueOf)).toBeUndefined();
  });

  it("sizes a bar from zero unless told otherwise", () => {
    expect(barShare({ column: "spend", max: 200 }, 50)).toBe(0.25);
    expect(barShare({ column: "spend", min: 100, max: 200 }, 50)).toBe(0);
    expect(barShare({ column: "spend", max: 200 }, 900)).toBe(1);
    expect(barShare({ column: "spend", max: 200 }, "n/a")).toBeUndefined();
  });

  it("marks the cells that pass, in words as well as a tone, and draws bars", async () => {
    grid({ rules: [{ column: "spend", op: "gt", value: 100, tone: "danger", label: "Over budget" }], bars: [{ column: "budget", max: 200 }] });
    await ready();
    const over = cell(1, 3);
    expect(over.getAttribute("data-tone")).toBe("danger");
    expect(over.getAttribute("title")).toBe("Over budget");
    expect(over.textContent).toBe("120, Over budget");
    expect(cell(2, 3).getAttribute("data-tone")).toBeNull();
    expect((cell(1, 4).querySelector(".sf-grid-bar") as HTMLElement).style.inlineSize).toBe("50%");
  });
});

describe("pinned columns", () => {
  it("puts pinned columns first, in their own order among themselves", () => {
    const names = ["id", "name", "spend", "status"];
    expect(arrangeColumns(names, { pinned: ["status", "name"] })).toEqual(["name", "status", "id", "spend"]);
    expect(arrangeColumns(names, { pinned: ["status"], hidden: ["status"] })).toEqual(["id", "name", "spend"]);
  });

  it("keeps a pinned column at the edge and marks where the pinned ones end", async () => {
    grid({ columns: { pinned: ["name"] } });
    await ready();
    expect(headerAt(1).textContent).toBe("name");
    expect(headerAt(1).hasAttribute("data-pinned")).toBe(true);
    expect(headerAt(1).hasAttribute("data-pin-edge")).toBe(true);
    expect(headerAt(2).hasAttribute("data-pinned")).toBe(false);
    expect(cell(1, 1).textContent).toBe("Ada");
    expect(cell(1, 1).hasAttribute("data-pinned")).toBe(true);
    // Scrolled sideways, the pinned column moves along with the scroll.
    fireEvent.scroll(screen.getByRole("grid"), { target: { scrollLeft: 240 } });
    await waitFor(() => expect(headerAt(1).style.left).toBe("240px"));
    expect(cell(1, 1).style.left).toBe("240px");
  });

  it("pins and unpins from the column's menu, as part of the layout", async () => {
    const onColumnsChange = vi.fn<(columns: GridColumns) => void>();
    grid({ onColumnsChange });
    await ready();
    fireEvent.contextMenu(headerAt(2));
    fireEvent.click(screen.getByRole("menuitem", { name: "Pin column" }));
    expect(onColumnsChange).toHaveBeenLastCalledWith({ pinned: ["name"] });
    await waitFor(() => expect(headerAt(1).textContent).toBe("name"));
    fireEvent.contextMenu(headerAt(1));
    fireEvent.click(screen.getByRole("menuitem", { name: "Unpin column" }));
    expect(onColumnsChange).toHaveBeenLastCalledWith({ pinned: [] });
  });
});

describe("value and row viewer", () => {
  it("sets JSON out and leaves other text alone", () => {
    expect(prettyJson('{"a":[1,2]}')).toBe('{\n  "a": [\n    1,\n    2\n  ]\n}');
    expect(prettyJson("{not json")).toBeUndefined();
    expect(prettyJson("plain words")).toBeUndefined();
  });

  it("opens a cell's whole value on a double click or Space, JSON set out", async () => {
    grid();
    await ready();
    fireEvent.doubleClick(cell(2, 6));
    const dialog = await screen.findByRole("dialog", { name: "notes" });
    expect(dialog.textContent).toContain("A long note about Bo that a cell would cut short.");
    fireEvent.click(within(dialog).getByRole("button", { name: "Close" }));

    fireEvent.mouseDown(cell(1, 6));
    fireEvent.keyDown(screen.getByRole("grid"), { key: " " });
    await waitFor(() => expect(screen.getByRole("dialog", { name: "notes" }).textContent).toContain('"tier": "gold"'));
  });

  it("opens a row as a list of its fields from the cell's menu, and can be switched off", async () => {
    const view = grid();
    await ready();
    fireEvent.contextMenu(cell(3, 2));
    fireEvent.click(screen.getByRole("menuitem", { name: "View row" }));
    const dialog = await screen.findByRole("dialog", { name: "Row 3" });
    expect(within(dialog).getAllByRole("term").map((t) => t.textContent)).toEqual(["id", "name", "spend", "budget", "status", "notes"]);
    expect(within(dialog).getAllByRole("definition")[1]!.textContent).toBe("Cy");
    view.unmount();

    grid({ detail: false });
    await ready();
    fireEvent.contextMenu(cell(1, 2));
    expect(screen.queryByRole("menuitem", { name: "View row" })).toBeNull();
  });
});

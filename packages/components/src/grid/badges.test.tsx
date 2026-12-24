// @vitest-environment jsdom
import { memoryDataSource } from "@surfaces-ui/data";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DataGrid } from "./DataGrid.js";
import { BADGE_CHARS, textWidth, visualLength } from "./widths.js";

afterEach(cleanup);

const dataSource = memoryDataSource({
  tables: {
    members: [
      { id: 1, name: "Ada", tier: "GOLD", joined: "2026-03-05", secret: "s1" },
      { id: 2, name: "Bo", tier: "BRONZE", joined: "2026-03-06T23:30:00Z", secret: "s2" },
      { id: 3, name: "Cy", tier: "SILVER", joined: "soon", secret: "s3" },
    ],
    one: [{ id: 1, tier: "GOLD" }],
  },
});
const grid = (extra: Partial<Parameters<typeof DataGrid>[0]> = {}) => render(<DataGrid dataSource={dataSource} sourceId="memory" sql="SELECT * FROM members" height={300} rowHeight={30} rawNames {...extra} />);
const ready = () => waitFor(() => expect(screen.getAllByRole("gridcell").length).toBeGreaterThan(0));
const cellOf = (text: string) => screen.getByText(text).closest("[role=gridcell]") as HTMLElement;
const tier = { kind: "badge", labels: { GOLD: "Gold", BRONZE: "Bronze" }, tones: { GOLD: "warning", BRONZE: "success" } } as const;
const headers = () => screen.getAllByRole("columnheader").map((h) => h.textContent);

describe("a badge format", () => {
  it("draws the label as a badge with a shape for its tone, and the raw value in the title", async () => {
    grid({ formats: { tier } });
    await ready();
    const gold = screen.getByText("Gold");
    expect(gold.className).toContain("sf-status");
    expect(gold.getAttribute("data-tone")).toBe("warning");
    expect(gold.querySelector(".sf-status-mark")?.getAttribute("aria-hidden")).toBe("true");
    expect(cellOf("Gold").textContent).toBe("Gold");
    expect(cellOf("Gold").getAttribute("title")).toBe("Gold (GOLD)");
    expect(screen.getByText("Bronze").getAttribute("data-tone")).toBe("success");
    // A value that is not listed shows as it is, neutral, with nothing to add to its title.
    expect(screen.getByText("SILVER").getAttribute("data-tone")).toBe("neutral");
    expect(cellOf("SILVER").getAttribute("title")).toBeNull();
  });

  it("draws a badge from a values map: a tone as before, a category in its slot of the categorical colours", async () => {
    grid({ formats: { tier: { kind: "badge", values: { GOLD: { label: "Gold", tone: "warning" }, SILVER: { label: "Silver", color: 2 } } } } });
    await ready();
    const gold = screen.getByText("Gold");
    expect(gold.getAttribute("data-tone")).toBe("warning");
    expect(gold.getAttribute("data-slot")).toBeNull();
    const silver = screen.getByText("Silver");
    expect(silver.getAttribute("data-slot")).toBe("2");
    expect(silver.getAttribute("style")).toContain("var(--sf-series-2");
    // The words carry the meaning; the shape mark is decoration for a screen reader.
    expect(silver.querySelector(".sf-status-mark")?.getAttribute("aria-hidden")).toBe("true");
  });

  it("keeps the raw value for copy, the viewer and 'Filter to this value'", async () => {
    const onCellFilter = vi.fn();
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { clipboard: { writeText } });
    grid({ formats: { tier }, onCellFilter });
    await ready();
    fireEvent.contextMenu(cellOf("Gold"), { clientX: 5, clientY: 5 });
    fireEvent.click(screen.getByRole("menuitem", { name: "Filter to this value" }));
    expect(onCellFilter).toHaveBeenCalledWith("tier", "GOLD", false);
    fireEvent.contextMenu(cellOf("Gold"), { clientX: 5, clientY: 5 });
    fireEvent.click(screen.getByRole("menuitem", { name: /^Copy value/ }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith("GOLD"));
    fireEvent.contextMenu(cellOf("Gold"), { clientX: 5, clientY: 5 });
    fireEvent.click(screen.getByRole("menuitem", { name: "View row" }));
    expect(within(screen.getByRole("dialog")).getByText("Gold (GOLD)")).toBeTruthy();
  });

  it("is sized for its label and the badge's own room, not for the value", async () => {
    const label = "Platinum member tier";
    grid({ formats: { tier: { kind: "badge", labels: { GOLD: label } } }, sql: "SELECT * FROM one" });
    await ready();
    expect(cellOf(label).style.width).toBe(`${textWidth(visualLength(label) + BADGE_CHARS)}px`);
  });

  it("draws no bar behind a badge", async () => {
    grid({ formats: { id: { kind: "badge" } }, bars: [{ column: "id", max: 3 }] });
    await ready();
    expect(document.querySelector(".sf-grid-bar")).toBeNull();
  });
});

describe("labels without a badge", () => {
  it("write codes as plain words", async () => {
    grid({ formats: { tier: { kind: "text", labels: { GOLD: "Gold" } } } });
    await ready();
    const cell = cellOf("Gold");
    expect(cell.querySelector(".sf-status")).toBeNull();
    expect(cell.getAttribute("title")).toBe("Gold (GOLD)");
    expect(screen.getByText("BRONZE")).toBeTruthy();
  });
});

describe("readable dates", () => {
  it("write ISO text as a day, in UTC, and leave what is not a date", async () => {
    grid({ formats: { joined: { kind: "date" } } });
    await ready();
    expect(screen.getByText("Mar 5, 2026")).toBeTruthy();
    expect(screen.getByText("Mar 6, 2026")).toBeTruthy();
    expect(screen.getByText("soon")).toBeTruthy();
  });
});

describe("columns the page leaves out", () => {
  it("are not drawn, counted or offered back, while one a person hid is, and showing it back works", async () => {
    grid({ leftOut: ["secret", "joined"], columns: undefined });
    await ready();
    expect(headers()).toEqual(["id", "name", "tier"]);
    expect(screen.queryByRole("button", { name: /hidden column/ })).toBeNull();
    fireEvent.contextMenu(screen.getByRole("columnheader", { name: /name/ }), { clientX: 10, clientY: 10 });
    const menu = screen.getByRole("menu", { name: "name column" });
    expect(within(menu).getByRole("menuitem", { name: "Show all columns" }).getAttribute("aria-disabled") ?? (within(menu).getByRole("menuitem", { name: "Show all columns" }) as HTMLButtonElement).disabled).toBeTruthy();
    fireEvent.click(within(menu).getByRole("menuitem", { name: /Hide column/ }));
    expect(headers()).toEqual(["id", "tier"]);
    // Only the one a person hid is counted.
    fireEvent.click(screen.getByRole("button", { name: "Show 1 hidden column" }));
    expect(headers()).toEqual(["id", "name", "tier"]);
    expect(screen.queryByRole("button", { name: /hidden column/ })).toBeNull();
  });

  it("stay out of the row viewer and the copied row, though the grid still fetched them", async () => {
    const onRowClick = vi.fn();
    grid({ leftOut: ["secret"], onRowClick });
    await ready();
    fireEvent.contextMenu(cellOf("Ada"), { clientX: 5, clientY: 5 });
    fireEvent.click(screen.getByRole("menuitem", { name: "View row" }));
    const dialog = screen.getByRole("dialog");
    expect(dialog.textContent).not.toContain("s1");
    expect(dialog.textContent).toContain("Ada");
    fireEvent.click(cellOf("Bo"));
    expect(onRowClick).toHaveBeenCalledWith(expect.objectContaining({ secret: "s2" }), 1);
  });

  it("do not make a host's own columns.hidden any different", async () => {
    grid({ columns: { hidden: ["secret"] } });
    await ready();
    expect(screen.getByRole("button", { name: "Show 1 hidden column" })).toBeTruthy();
  });
});

describe("codes as words in a grid", () => {
  const cells = memoryDataSource({
    tables: {
      cells: [
        { area: "URBAN_METRO", cell: "CELL_R1_001", tier: "BRONZE" },
        { area: "SUBURBAN", cell: "CELL_R1_002", tier: "SILVER" },
        { area: "in_progress", cell: "SKU-4411", tier: "GOLD" },
      ],
    },
  });
  const view = (formats: Parameters<typeof DataGrid>[0]["formats"], extra: Partial<Parameters<typeof DataGrid>[0]> = {}) =>
    render(<DataGrid dataSource={cells} sourceId="memory" sql="SELECT * FROM cells" height={300} rowHeight={30} formats={formats} {...extra} />);
  it("shows the words, keeps the code in the title, and leaves ids and other columns alone", async () => {
    view({ area: { kind: "text", words: true }, cell: { kind: "text", words: true } });
    await ready();
    expect(cellOf("Urban metro").getAttribute("title")).toBe("Urban metro (URBAN_METRO)");
    expect(cellOf("In progress").getAttribute("title")).toBe("In progress (in_progress)");
    expect(screen.getByText("CELL_R1_001")).toBeTruthy();
    expect(cellOf("CELL_R1_001").getAttribute("title")).toBeNull();
    expect(screen.getByText("SKU-4411")).toBeTruthy();
    expect(screen.getByText("BRONZE")).toBeTruthy();
  });
  it("does nothing unless asked", async () => {
    view({ area: { kind: "text" } });
    await ready();
    expect(screen.getByText("URBAN_METRO")).toBeTruthy();
  });
  it("works with a badge, and a listed label or a named colour wins or adds to it", async () => {
    view({ area: { kind: "badge", words: true }, tier: { kind: "badge", words: true, values: { BRONZE: { label: "Bronze", color: "orange" }, SILVER: { color: "gray" } } } });
    await ready();
    expect(screen.getByText("Urban metro").getAttribute("data-tone")).toBe("neutral");
    const bronze = screen.getByText("Bronze");
    expect(bronze.getAttribute("data-slot")).toBe("orange");
    expect(bronze.getAttribute("style")).toContain("var(--sf-hue-orange");
    // SILVER has a colour and no label: the automatic words fill in.
    const silver = screen.getByText("Silver");
    expect(silver.getAttribute("data-slot")).toBe("gray");
    // GOLD is not listed, so it is only worded.
    expect(screen.getByText("Gold").getAttribute("data-slot")).toBeNull();
  });
  it("keeps the code for the filter on a cell, and for copying", async () => {
    const onCellFilter = vi.fn();
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { clipboard: { writeText } });
    view({ area: { kind: "text", words: true } }, { onCellFilter });
    await ready();
    fireEvent.contextMenu(cellOf("Urban metro"));
    fireEvent.click(await screen.findByRole("menuitem", { name: /Filter to this value/ }));
    expect(onCellFilter).toHaveBeenCalledWith("area", "URBAN_METRO", false);
    fireEvent.contextMenu(cellOf("Urban metro"));
    fireEvent.click(await screen.findByRole("menuitem", { name: /Copy value/ }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith("URBAN_METRO"));
  });
});

describe("a rule on a text column that says the cell's own words", () => {
  it("draws the cell as a badge of the rule's tone, not a fill across the cell, and leaves it out of the legend", async () => {
    const { container } = grid({ rules: [{ column: "tier", op: "eq", value: "GOLD", tone: "warning", label: "Gold tier" }, { column: "tier", op: "eq", value: "BRONZE", tone: "success", label: "Bronze tier" }] });
    await ready();
    const gold = screen.getByText("GOLD");
    expect(gold.className).toContain("sf-status");
    expect(gold.getAttribute("data-tone")).toBe("warning");
    const cell = cellOf("GOLD");
    expect(cell.getAttribute("data-tone")).toBeNull();
    expect(cell.querySelector(".sf-grid-mark")).toBeNull();
    expect(container.querySelector(".sf-grid-legend")).toBeNull();
  });

  it("keeps the tint and the mark across a number's cell, where the rule marks a threshold", async () => {
    grid({ sql: "SELECT * FROM members", rules: [{ column: "id", op: "gt", value: 1, tone: "danger", label: "Late" }] });
    await ready();
    const cell = screen.getAllByRole("gridcell").find((c) => c.getAttribute("data-tone") === "danger")!;
    expect(cell.querySelector(".sf-grid-mark")).not.toBeNull();
    expect(cell.querySelector(".sf-status")).toBeNull();
  });
});

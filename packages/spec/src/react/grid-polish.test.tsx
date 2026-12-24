// @vitest-environment jsdom
import { DataSourceProvider } from "@surfaces-ui/components";
import { memoryDataSource } from "@surfaces-ui/data";
import { A2UI_VERSION, type SurfaceAction, type SurfaceComponent, applyMessages } from "@surfaces-ui/document";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { analyticsCatalog } from "../analytics.js";
import { SurfaceView, analyticsRenderers } from "./index.js";

afterEach(cleanup);

const dataSource = memoryDataSource({
  tables: {
    orders: [
      { order_id: "A-1", customer: "Ada", amount: 963.9, share: 0.5 },
      { order_id: "B-2", customer: "Grace", amount: 80, share: 0.3 },
      { order_id: "C-3", customer: "Linus", amount: 20, share: 0.2 },
    ],
    many: Array.from({ length: 30 }, (_, i) => ({ id: i + 1, name: `n${i + 1}` })),
  },
});
const draw = (given: SurfaceComponent[], data: unknown = {}, onAction = vi.fn<(a: SurfaceAction) => void>(), onContext = vi.fn()) => {
  // A lone component is drawn inside a root.
  const components = given.some((c) => c.id === "root") ? given : [{ id: "root", component: "Column", children: given.map((c) => c.id) } as SurfaceComponent, ...given];
  const surface = applyMessages({}, [{ version: A2UI_VERSION, createSurface: { surfaceId: "main", catalogId: analyticsCatalog.id, components, dataModel: data as Record<string, unknown> } }]).main!;
  render(
    <DataSourceProvider dataSource={dataSource}>
      <SurfaceView surface={surface} catalog={analyticsCatalog} renderers={analyticsRenderers} onAction={onAction} onContext={onContext} />
    </DataSourceProvider>,
  );
  return { onAction, onContext };
};
const grid = (extra: Record<string, unknown> = {}): SurfaceComponent => ({ id: "table", component: "DataGrid", sourceId: "memory", sql: "SELECT * FROM orders", height: 300, ...extra }) as SurfaceComponent;
const rowOf = (text: string) => screen.getByText(text).closest("[role=row]") as HTMLElement;

describe("DataGrid height", () => {
  const sized = () => (document.querySelector(".sf-grid") as HTMLElement).style;
  it("is the author's where the table stands in a row beside other things", async () => {
    const table = grid({ id: "table", sql: "SELECT * FROM many", height: 300, pageSize: 10 });
    draw([{ id: "root", component: "Row", children: ["table", "other"] } as SurfaceComponent, table, { id: "other", component: "Text", text: "Beside" } as SurfaceComponent]);
    await screen.findByText("n1");
    expect(`${sized().height}${sized().maxHeight}`).toContain("300px");
  });

  it("is dropped for a page of rows that is the page's main content: it is drawn whole, not in a box that shows a few", async () => {
    draw([grid({ sql: "SELECT * FROM many", height: 300, pageSize: 25 })]);
    await screen.findByText("n1");
    expect(`${sized().height}${sized().maxHeight}`).not.toContain("300px");
  });
});

describe("DataGrid formats, pageSize and footer", () => {
  it("are valid, and reach the table", async () => {
    const table = grid({ formats: { amount: { format: "currency", currency: "USD" }, share: "percent" }, footer: false });
    expect(analyticsCatalog.validateComponent(table)).toEqual([]);
    draw([table]);
    await screen.findByText("$963.90");
    expect(screen.getByText("50%")).toBeTruthy();
    expect(document.querySelector(".sf-grid-footer")).toBeNull();
  });

  it("page the table when pageSize is given, with only the pager when the footer is left out", async () => {
    const table = grid({ sql: "SELECT * FROM many", pageSize: 10, footer: false });
    expect(analyticsCatalog.validateComponent(table)).toEqual([]);
    // Beside other content the author's small page is kept.
    draw([{ id: "root", component: "Row", children: ["table", "note"] } as SurfaceComponent, table, { id: "note", component: "Text", text: "Beside" } as SurfaceComponent]);
    await screen.findByText("1–10 of 30");
    expect(screen.getAllByRole("row")).toHaveLength(11);
  });

  it("show a page of 25 rows when the table is the main content and the author asked for fewer", async () => {
    draw([grid({ sql: "SELECT * FROM many", pageSize: 10, footer: false })]);
    await screen.findByText("1–25 of 30");
  });

  it("keep scrolling when mode says so", async () => {
    draw([grid({ sql: "SELECT * FROM many", pageSize: 10, mode: "scroll" })]);
    await screen.findAllByText("30 rows");
    expect(screen.queryByRole("button", { name: "Next" })).toBeNull();
  });

  it("are refused, with what is allowed, when wrong", () => {
    const refused = (extra: Record<string, unknown>) => analyticsCatalog.validateComponent(grid(extra));
    expect(refused({ formats: { amount: "money" } }).map((i) => i.path)).toEqual(expect.arrayContaining([expect.stringContaining("/formats/amount")]));
    expect(refused({ formats: { amount: { format: "currency", currency: "dollars" } } })[0]!.message).toBe("A currency is a 3-letter ISO code such as USD or EUR.");
    expect(refused({ formats: { amount: { format: "number", decimals: 9 } } })).not.toEqual([]);
    expect(refused({ formats: { amount: { kind: "currency" } } })).not.toEqual([]);
    expect(refused({ pageSize: 2 })).not.toEqual([]);
    expect(refused({ pageSize: 1000 })).not.toEqual([]);
    expect(refused({ footer: "no" })).not.toEqual([]);
    expect(refused({ select: "/chosen" })).not.toEqual([]);
  });
});

describe("DataGrid wrap, month and rule notes", () => {
  it("take columns.wrap, the month format and a labelled rule, and refuse wrong shapes saying what is allowed", () => {
    const table = grid({ columns: { wrap: ["customer"], pinned: [] }, formats: { order_id: "month" }, rules: [{ column: "amount", op: "gt", value: 50, tone: "danger", label: "Over 50" }] });
    expect(analyticsCatalog.validateComponent(table)).toEqual([]);
    const refused = (extra: Record<string, unknown>) => analyticsCatalog.validateComponent(grid(extra)).map((i) => `${i.path}: ${i.message}`);
    expect(refused({ columns: { wrap: "customer" } }).join(" ")).toContain("/columns/wrap");
    expect(refused({ columns: { wrap: [3] } }).join(" ")).toContain("/columns/wrap/0");
    expect(refused({ formats: { order_id: "months" } }).join(" ")).toContain('"month"');
  });

  it("wrap a column that is too narrow for its text, and reach the table", async () => {
    draw([grid({ columns: { wrap: ["customer"], widths: { order_id: 60, amount: 60, share: 60, customer: 70 } } })]);
    await screen.findByText("Ada");
    expect(screen.getByText("Ada").className).toBe("sf-grid-wrap");
  });

  it("report what the author should know as advice.grid with the component's id, and never draw it", async () => {
    const { onContext } = draw([grid({ sql: "SELECT * FROM many", rules: [{ column: "id", op: "gte", value: 0, tone: "danger" }] })]);
    await screen.findAllByText("30 rows");
    await waitFor(() => expect(onContext).toHaveBeenCalled());
    const notes = onContext.mock.calls.filter(([id, note]) => id === "table" && note.kind === "advice.grid");
    expect(notes).toHaveLength(1);
    expect(notes[0]![1].summary).toBe('Advice on table "table", not an error (the surface is valid and the reader does not see it): The rule on id marks every row. Better: Give it a threshold that separates rows, or remove it.');
    expect(notes[0]![1].subject).toEqual({ rules: ["rule-marks-every-row"] });
    expect(document.body.textContent).not.toMatch(/marks every row/);
  });
});

describe("DataGrid badge formats and hidden columns", () => {
  const rows = memoryDataSource({
    tables: {
      members: [
        { id: 1, name: "Ada", tier: "GOLD", joined: "2026-03-05", secret: "s1" },
        { id: 2, name: "Bo", tier: "SILVER", joined: "2026-03-06", secret: "s2" },
      ],
    },
  });
  const tiers = { format: "badge", labels: { GOLD: "Gold" }, tones: { GOLD: "warning", SILVER: "neutral" } };
  const members = (extra: Record<string, unknown> = {}) => grid({ sql: "SELECT * FROM members", ...extra });
  const drawMembers = (given: SurfaceComponent, onContext = vi.fn()) => {
    const components = [{ id: "root", component: "Column", children: [given.id] } as SurfaceComponent, given];
    const surface = applyMessages({}, [{ version: A2UI_VERSION, createSurface: { surfaceId: "main", catalogId: analyticsCatalog.id, components } }]).main!;
    render(
      <DataSourceProvider dataSource={rows}>
        <SurfaceView surface={surface} catalog={analyticsCatalog} renderers={analyticsRenderers} onControlsChange={onContext} />
      </DataSourceProvider>,
    );
    return onContext;
  };

  it("take a badge with labels and tones, a bare badge, and labels on plain text", async () => {
    const table = members({ formats: { tier: tiers, name: "badge", joined: "date", id: { format: "text", labels: { "1": "One" } } } });
    expect(analyticsCatalog.validateComponent(table)).toEqual([]);
    drawMembers(table);
    const gold = await screen.findByText("Gold");
    expect(gold.className).toContain("sf-status");
    expect(gold.getAttribute("data-tone")).toBe("warning");
    expect(screen.getByText("Ada").getAttribute("data-tone")).toBe("neutral");
    expect(screen.getByText("Mar 5, 2026")).toBeTruthy();
    expect(screen.getByText("One")).toBeTruthy();
  });

  it("refuse a tone or labels that are wrong, saying what is allowed", () => {
    const refused = (format: unknown) => analyticsCatalog.validateComponent(members({ formats: { tier: format } })).map((i) => i.message);
    expect(refused({ format: "badge", tones: { GOLD: "orange" } }).join(" ")).toContain('one of "neutral", "info", "success", "warning", "danger"');
    expect(refused({ format: "badge", labels: { GOLD: 5 } }).join(" ")).toContain("A label is text");
    expect(refused({ format: "badge", labels: { GOLD: "x".repeat(61) } }).join(" ")).toContain("at most 60 characters");
    expect(refused({ format: "badge", labels: Object.fromEntries(Array.from({ length: 51 }, (_, i) => [`k${i}`, "v"])) }).join(" ")).toContain("at most 50 values");
    expect(refused({ format: "currency", tones: { GOLD: "info" } }).join(" ")).toContain('use `"format": "badge"`');
    expect(refused({ format: "number", labels: { GOLD: "Gold" } }).join(" ")).toContain("text");
    expect(refused({ format: "iso-date" })).toEqual([]);
    expect(refused("iso-datetime")).toEqual([]);
  });

  it("leave out the author's hidden columns for good, and offer back only what a person hides, reporting both", async () => {
    const table = members({ columns: { hidden: ["secret", "joined"] } });
    expect(analyticsCatalog.validateComponent(table)).toEqual([]);
    const onControls = drawMembers(table);
    await screen.findByText("Ada");
    expect(screen.getAllByRole("columnheader").map((h) => h.textContent)).toEqual(["Id", "Name", "Tier"]);
    expect(screen.queryByRole("button", { name: /hidden column/ })).toBeNull();
    fireEvent.contextMenu(screen.getByRole("columnheader", { name: /tier/i }), { clientX: 5, clientY: 5 });
    fireEvent.click(screen.getByRole("menuitem", { name: /Hide column/ }));
    await screen.findByRole("button", { name: "Show 1 hidden column" });
    expect(onControls).toHaveBeenLastCalledWith("table", expect.objectContaining({ columns: { hidden: ["secret", "joined", "tier"] } }));
    fireEvent.click(screen.getByRole("button", { name: "Show 1 hidden column" }));
    await waitFor(() => expect(screen.getAllByRole("columnheader").map((h) => h.textContent)).toEqual(["Id", "Name", "Tier"]));
    expect(screen.queryByRole("button", { name: /hidden column/ })).toBeNull();
    expect(onControls).toHaveBeenLastCalledWith("table", expect.objectContaining({ columns: { hidden: ["secret", "joined"] } }));
  });
});

describe("DataGrid select", () => {
  const picker = grid({ rowKey: "order_id", select: { "@path": "/chosen" } });
  const shown: SurfaceComponent = { id: "shown", component: "Text", text: { "@path": "/chosen" } } as SurfaceComponent;
  const page = [{ id: "root", component: "Column", children: ["table", "shown"] } as SurfaceComponent, picker, shown];

  it("is valid with a path and a rowKey", () => {
    expect(analyticsCatalog.validateComponent(picker)).toEqual([]);
  });

  it("writes the pressed row's key to the data model, and clears it when pressed again", async () => {
    const { onContext } = draw(page);
    fireEvent.click(await screen.findByText("Grace"));
    await waitFor(() => expect(screen.getByText("B-2", { selector: "p, span, div:not([role])" })).toBeTruthy());
    expect(rowOf("Grace").getAttribute("aria-selected")).toBe("true");
    expect(rowOf("Ada").getAttribute("aria-selected")).toBe("false");
    expect(onContext).toHaveBeenLastCalledWith("table", expect.objectContaining({ kind: "row.selected", subject: { column: "order_id", value: "B-2" } }));
    fireEvent.click(screen.getByText("Linus"));
    await waitFor(() => expect(rowOf("Linus").getAttribute("aria-selected")).toBe("true"));
    expect(rowOf("Grace").getAttribute("aria-selected")).toBe("false");
    fireEvent.click(screen.getByText("Linus"));
    await waitFor(() => expect(rowOf("Linus").getAttribute("aria-selected")).toBe("false"));
    expect(onContext).toHaveBeenLastCalledWith("table", expect.objectContaining({ subject: { column: "order_id", value: null } }));
  });

  it("starts with the row the data model already names", async () => {
    draw(page, { chosen: "C-3" });
    await screen.findByText("Linus");
    expect(rowOf("Linus").getAttribute("aria-selected")).toBe("true");
  });

  it("chooses with Enter on the active row", async () => {
    draw(page);
    fireEvent.mouseDown(await screen.findByText("Ada"));
    fireEvent.keyDown(screen.getByRole("grid"), { key: "Enter" });
    await waitFor(() => expect(rowOf("Ada").getAttribute("aria-selected")).toBe("true"));
  });

  it("feeds a detail view filtered by the same path", async () => {
    const detail = grid({ id: "detail", sql: "SELECT * FROM orders", filters: [{ column: "order_id", op: "eq", values: [{ "@path": "/chosen" }] }] });
    draw([{ id: "root", component: "Column", children: ["table", "detail"] } as SurfaceComponent, picker, detail]);
    expect(screen.getByRole("note").textContent).toBe("Make a choice above to see this.");
    expect(screen.queryByText(/order_id/)).toBeNull();
    fireEvent.click(await screen.findByText("Grace"));
    await waitFor(() => expect(screen.queryByRole("note")).toBeNull());
    await waitFor(() => expect(screen.getAllByText("Grace")).toHaveLength(2));
    expect(screen.getAllByText("Ada")).toHaveLength(1);
  });

  it("writes first, then runs the action when both are given; a second press only clears", async () => {
    const both = grid({ rowKey: "order_id", select: { "@path": "/chosen" }, action: { functionCall: { "@call": "navigate", args: { to: "/orders/[id]", values: { id: { "@path": "/@event/key" } } } } } });
    const { onAction } = draw([{ id: "root", component: "Column", children: ["table", "shown"] } as SurfaceComponent, both, shown]);
    fireEvent.click(await screen.findByText("Grace"));
    await waitFor(() => expect(rowOf("Grace").getAttribute("aria-selected")).toBe("true"));
    expect(onAction).toHaveBeenCalledTimes(1);
    expect(onAction.mock.calls[0]![0]).toMatchObject({ name: "navigate", context: { to: "/orders/B-2" } });
    fireEvent.click(screen.getByText("Grace"));
    await waitFor(() => expect(rowOf("Grace").getAttribute("aria-selected")).toBe("false"));
    expect(onAction).toHaveBeenCalledTimes(1);
  });

  it("is refused by the catalog without rowKey, with a message that says to add it", () => {
    const refused = analyticsCatalog.validateComponent({ id: "t", component: "DataGrid", sourceId: "s", sql: "SELECT 1", select: { "@path": "/chosen" } });
    expect(refused).toHaveLength(1);
    expect(refused[0]!.message).toMatch(/add `rowKey`/);
    expect(analyticsCatalog.validateComponent({ id: "t", component: "DataGrid", sourceId: "s", sql: "SELECT 1", rowKey: "id", select: { "@path": "/chosen" } })).toEqual([]);
  });

  it("draws the catalog's refusal, not the table, when rowKey is missing", async () => {
    draw([grid({ select: { "@path": "/chosen" } })]);
    expect(screen.getByRole("note").textContent).toMatch(/add `rowKey`/);
    expect(document.querySelector("[role=grid]")).toBeNull();
  });
});

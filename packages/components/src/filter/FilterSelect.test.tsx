// @vitest-environment jsdom
import { type FilterSpec, memoryDataSource } from "@surfaces-ui/data";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DataSourceProvider } from "../data/DataSourceProvider.js";
import { FilterSelect, type FilterSelectProps } from "./FilterSelect.js";

afterEach(cleanup);

const region: FilterSpec = { column: "region", op: "eq", values: ["EU"] };
const dataSource = memoryDataSource({
  tables: {
    customers: [
      { tier: "Silver", seats: 3 },
      { tier: "Gold", seats: 10 },
      { tier: "Silver", seats: 2 },
      { tier: "Bronze", seats: 1 },
      { tier: null, seats: 4 },
    ],
  },
});
const ui = (props: Partial<FilterSelectProps>) => (
  <DataSourceProvider dataSource={dataSource}>
    <FilterSelect label="Tier" column="tier" filters={[region]} onChange={() => {}} {...props} />
  </DataSourceProvider>
);
const select = () => screen.getByRole("combobox", { name: "Tier" }) as HTMLSelectElement;
const texts = (box: HTMLElement) => Array.from(box.querySelectorAll("option")).map((o) => o.textContent);

describe("FilterSelect as a select", () => {
  it("offers All and the given options, in order, and writes an eq filter beside the others", () => {
    const onChange = vi.fn();
    render(ui({ options: ["Gold", "Silver", { label: "Entry level", value: "Bronze" }], onChange }));
    expect(texts(select())).toEqual(["All", "Gold", "Silver", "Entry level"]);
    expect(select().value).toBe("");
    fireEvent.change(select(), { target: { value: "Silver" } });
    expect(onChange).toHaveBeenCalledWith({ filters: [region, { column: "tier", op: "eq", values: ["Silver"] }], value: "Silver" });
  });

  it("shows what the list holds, replaces it, and All clears it", () => {
    const onChange = vi.fn();
    render(ui({ options: ["Gold", "Silver"], filters: [region, { column: "tier", op: "eq", values: ["Silver"] }], onChange }));
    expect(select().selectedOptions[0]?.textContent).toBe("Silver");
    fireEvent.change(select(), { target: { value: "Gold" } });
    expect(onChange).toHaveBeenLastCalledWith({ filters: [region, { column: "tier", op: "eq", values: ["Gold"] }], value: "Gold" });
    fireEvent.change(select(), { target: { value: "" } });
    expect(onChange).toHaveBeenLastCalledWith({ filters: [region], value: null });
  });

  it("keeps a value the page holds that the options do not list", () => {
    render(ui({ options: ["Gold"], filters: [{ column: "tier", op: "eq", values: ["Platinum"] }] }));
    expect(texts(select())).toEqual(["All", "Gold", "Platinum"]);
    expect(select().selectedOptions[0]?.textContent).toBe("Platinum");
  });

  it("leaves out All when required, and asks for a choice until there is one", () => {
    const onChange = vi.fn();
    render(ui({ options: ["Gold", "Silver"], required: true, onChange }));
    expect(texts(select())).toEqual(["Choose…", "Gold", "Silver"]);
    fireEvent.change(select(), { target: { value: "Silver" } });
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ value: "Silver" }));
  });

  it("shows the prompt, not a blank choice, while a required select holds an empty value", () => {
    render(ui({ options: ["Gold", "Silver"], required: true, filters: undefined, value: "" }));
    expect(texts(select())).toEqual(["Choose…", "Gold", "Silver"]);
    expect(select().value).toBe("");
    cleanup();
    render(ui({ options: ["Gold", "Silver"], filters: undefined, value: "" }));
    expect(texts(select())).toEqual(["All", "Gold", "Silver"]);
    expect(select().selectedOptions[0]?.textContent).toBe("All");
  });

  it("reads the distinct values from the database, sorted, and none of them null", async () => {
    const onChange = vi.fn();
    render(ui({ sourceId: "memory", sql: "SELECT * FROM customers", onChange }));
    await waitFor(() => expect(texts(select())).toEqual(["All", "Bronze", "Gold", "Silver"]));
    fireEvent.change(select(), { target: { value: "Gold" } });
    expect(onChange).toHaveBeenCalledWith({ filters: [region, { column: "tier", op: "eq", values: ["Gold"] }], value: "Gold" });
  });

  it("says when the values could not be read", async () => {
    render(ui({ sourceId: "memory", sql: "SELECT * FROM nowhere" }));
    expect((await screen.findByRole("alert")).textContent).toBe("The values of Tier could not be loaded.");
  });

  it("works from a value alone, with no filter list", () => {
    const onChange = vi.fn();
    render(ui({ filters: undefined, value: "Gold", options: ["Gold", "Silver"], onChange }));
    expect(select().selectedOptions[0]?.textContent).toBe("Gold");
    fireEvent.change(select(), { target: { value: "Silver" } });
    expect(onChange).toHaveBeenCalledWith({ filters: [{ column: "tier", op: "eq", values: ["Silver"] }], value: "Silver" });
  });

  it("holds each choice's own value, never its place in the list", () => {
    render(ui({ options: ["Gold", { label: "Entry level", value: "Bronze" }, { label: "Level 3", value: 3 }, { label: "None", value: "" }] }));
    expect(Array.from(select().options).map((o) => o.value)).toEqual(["", "Gold", "Bronze", "3", "\u0000empty"]);
    // The select's value is what a form post or a script would read as the answer.
    expect(select().value).toBe("");
    cleanup();
    render(ui({ filters: [{ column: "tier", op: "eq", values: ["Bronze"] }], options: ["Gold", { label: "Entry level", value: "Bronze" }] }));
    expect(select().value).toBe("Bronze");
    expect(select().selectedOptions[0]?.textContent).toBe("Entry level");
  });

  it("writes a number as a number and an empty value as itself", () => {
    const onChange = vi.fn();
    render(ui({ filters: undefined, options: [{ label: "Level 3", value: 3 }, { label: "None", value: "" }], onChange }));
    fireEvent.change(select(), { target: { value: "3" } });
    expect(onChange).toHaveBeenLastCalledWith({ filters: [{ column: "tier", op: "eq", values: [3] }], value: 3 });
    fireEvent.change(select(), { target: { value: "\u0000empty" } });
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ value: "" }));
  });

  it("is reached by keyboard like any select, and names itself", () => {
    render(ui({ options: ["Gold"] }));
    select().focus();
    expect(document.activeElement).toBe(select());
    expect(select().tabIndex).toBe(0);
  });

  it("tells the agent what was chosen in words", () => {
    const onContext = vi.fn();
    render(ui({ options: [{ label: "Entry level", value: "Bronze" }], onContext }));
    fireEvent.change(select(), { target: { value: "Bronze" } });
    expect(onContext).toHaveBeenCalledWith({ kind: "filter.changed", summary: "Set Tier to Entry level", subject: { label: "Tier", column: "tier", values: ["Bronze"] } });
    fireEvent.change(select(), { target: { value: "" } });
    expect(onContext).toHaveBeenLastCalledWith(expect.objectContaining({ summary: "Cleared Tier" }));
  });
});

describe("FilterSelect as a bar", () => {
  it("is a radio group with All first, and falls back to a select past six", () => {
    const onChange = vi.fn();
    const { unmount } = render(ui({ display: "segmented", options: ["Gold", "Silver"], onChange }));
    const group = screen.getByRole("radiogroup", { name: "Tier" });
    expect(within(group).getAllByRole("radio").map((r) => (r as HTMLInputElement).checked)).toEqual([true, false, false]);
    fireEvent.click(within(group).getByRole("radio", { name: "Silver" }));
    expect(onChange).toHaveBeenCalledWith({ filters: [region, { column: "tier", op: "eq", values: ["Silver"] }], value: "Silver" });
    unmount();
    render(ui({ display: "segmented", options: ["a", "b", "c", "d", "e", "f", "g"] }));
    expect(screen.queryByRole("radiogroup")).toBeNull();
    expect(select()).toBeTruthy();
  });

  it("becomes a select when the bar is wider than its box", async () => {
    // jsdom lays nothing out: the box is 200 wide and the bar wants 380.
    const width = vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockImplementation(function (this: HTMLElement) {
      return this.classList.contains("sf-filter-select") ? 200 : 0;
    });
    const wants = vi.spyOn(HTMLElement.prototype, "scrollWidth", "get").mockImplementation(function (this: HTMLElement) {
      return this.classList.contains("sf-segmented") ? 380 : 0;
    });
    render(ui({ display: "segmented", options: ["flight-critical", "mission-essential", "standard"] }));
    await waitFor(() => expect(screen.queryByRole("radiogroup")).toBeNull());
    expect(select()).toBeTruthy();
    width.mockRestore();
    wants.mockRestore();
  });

  it("stays a select when the select's box is wider than the bar's was", async () => {
    // Around a bar the box is 300 wide and the bar wants 380; around the select it is 600, which would hold the bar.
    // Read as room for the bar, that swapped the two until React stopped the page.
    const width = vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockImplementation(function (this: HTMLElement) {
      return !this.classList.contains("sf-filter-select") ? 0 : this.classList.contains("sf-fieldbox") ? 300 : 600;
    });
    const wants = vi.spyOn(HTMLElement.prototype, "scrollWidth", "get").mockImplementation(function (this: HTMLElement) {
      return this.classList.contains("sf-segmented") ? 380 : 0;
    });
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    render(ui({ display: "segmented", options: ["flight-critical", "mission-essential", "standard"] }));
    await waitFor(() => expect(screen.queryByRole("radiogroup")).toBeNull());
    expect(select()).toBeTruthy();
    expect(errors).not.toHaveBeenCalled();
    width.mockRestore();
    wants.mockRestore();
    errors.mockRestore();
  });
});

describe("FilterSelect with several values", () => {
  it("writes in for two values and eq for one, and clears with the last", () => {
    const onChange = vi.fn();
    const { rerender } = render(ui({ multiple: true, options: ["Gold", "Silver", "Bronze"], onChange }));
    const chips = screen.getByRole("group", { name: "Tier" });
    fireEvent.click(within(chips).getByRole("checkbox", { name: "Gold" }));
    expect(onChange).toHaveBeenLastCalledWith({ filters: [region, { column: "tier", op: "eq", values: ["Gold"] }], value: ["Gold"] });
    rerender(ui({ multiple: true, options: ["Gold", "Silver", "Bronze"], onChange, filters: [region, { column: "tier", op: "eq", values: ["Gold"] }] }));
    fireEvent.click(within(screen.getByRole("group", { name: "Tier" })).getByRole("checkbox", { name: "Silver" }));
    expect(onChange).toHaveBeenLastCalledWith({ filters: [region, { column: "tier", op: "in", values: ["Gold", "Silver"] }], value: ["Gold", "Silver"] });
    rerender(ui({ multiple: true, options: ["Gold", "Silver", "Bronze"], onChange, filters: [region, { column: "tier", op: "in", values: ["Gold", "Silver"] }] }));
    expect((within(screen.getByRole("group", { name: "Tier" })).getByRole("checkbox", { name: "Silver" }) as HTMLInputElement).checked).toBe(true);
    rerender(ui({ multiple: true, options: ["Gold", "Silver", "Bronze"], onChange, filters: [region, { column: "tier", op: "eq", values: ["Gold"] }] }));
    fireEvent.click(within(screen.getByRole("group", { name: "Tier" })).getByRole("checkbox", { name: "Gold" }));
    expect(onChange).toHaveBeenLastCalledWith({ filters: [region], value: null });
  });
});

describe("FilterSelect with words", () => {
  const areas = memoryDataSource({ tables: { cells: [{ area: "URBAN_METRO" }, { area: "SUBURBAN" }, { area: "CELL_R1_001" }, { area: "Gold" }] } });
  it("offers codes read from the database as words, an id as it is, and writes the code", async () => {
    const onChange = vi.fn();
    render(
      <DataSourceProvider dataSource={areas}>
        <FilterSelect label="Area" column="area" sourceId="memory" sql="SELECT * FROM cells" words filters={[]} onChange={onChange} />
      </DataSourceProvider>,
    );
    const field = (await screen.findByRole("combobox", { name: "Area" })) as HTMLSelectElement;
    await waitFor(() => expect(texts(field).length).toBeGreaterThan(1));
    expect(texts(field)).toEqual(["All", "CELL_R1_001", "Gold", "Suburban", "Urban metro"]);
    fireEvent.change(field, { target: { value: "URBAN_METRO" } });
    expect(onChange).toHaveBeenCalledWith({ filters: [{ column: "area", op: "eq", values: ["URBAN_METRO"] }], value: "URBAN_METRO" });
  });
  it("words plain text options and a code the page holds, but never a label it was given", () => {
    render(ui({ column: "area", label: "Area", words: true, options: ["URBAN_METRO", { label: "HIGHWAY_X", value: "HIGHWAY" }], filters: [{ column: "area", op: "eq", values: ["NOT_LISTED"] }] }));
    expect(texts(screen.getByRole("combobox", { name: "Area" }))).toEqual(["All", "Urban metro", "HIGHWAY_X", "Not listed"]);
  });
  it("does nothing unless asked", () => {
    render(ui({ options: ["URBAN_METRO"], filters: [] }));
    expect(texts(select())).toEqual(["All", "URBAN_METRO"]);
  });
});

// @vitest-environment jsdom
import { FilterOperator } from "@surfaces-ui/proto";
import { Field, Utf8 } from "apache-arrow";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FilterBar } from "./FilterBar.js";

afterEach(cleanup);

const fields = [new Field("country", new Utf8()), new Field("plan", new Utf8())];
const usa = { column: "country", operator: FilterOperator.EQ, values: [{ kind: { case: "stringValue" as const, value: "USA" } }] };

describe("FilterBar with no filter set", () => {
  it("is one quiet button, with no builder, no chips and no Clear all in the way", () => {
    const { container } = render(<FilterBar fields={fields} filters={[]} onChange={() => {}} />);
    expect(screen.getByRole("button", { name: "Filter" }).getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByRole("list", { name: "Active filters" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Clear all" })).toBeNull();
    // The builder is in a panel that is closed: nothing to see or reach.
    expect(screen.queryByRole("form")).toBeNull();
    expect(container.querySelector(".sf-popover-panel")!.hasAttribute("hidden")).toBe(true);
  });

  it("opens the builder on a press and puts focus back on the button when Escape closes it", () => {
    render(<FilterBar fields={fields} filters={[]} onChange={() => {}} />);
    const button = screen.getByRole("button", { name: "Filter" });
    fireEvent.click(button);
    expect(button.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByRole("form", { name: "Add a filter" })).toBeTruthy();
    fireEvent.keyDown(screen.getByLabelText("Value"), { key: "Escape" });
    expect(button.getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(button);
  });

  it("closes the builder once a filter is added, and focus goes back to the button", () => {
    const onChange = vi.fn();
    render(<FilterBar fields={fields} filters={[]} onChange={onChange} />);
    const button = screen.getByRole("button", { name: "Filter" });
    fireEvent.click(button);
    fireEvent.change(screen.getByLabelText("Value"), { target: { value: "USA" } });
    fireEvent.click(screen.getByRole("button", { name: "Add filter" }));
    expect(onChange).toHaveBeenCalledWith([expect.objectContaining({ column: "country", operator: FilterOperator.CONTAINS })]);
    expect(button.getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(button);
  });

  it("adds on Enter in the value box, without the browser submitting a form (a sandboxed frame refuses that)", () => {
    const onChange = vi.fn();
    render(<FilterBar fields={fields} filters={[]} onChange={onChange} />);
    fireEvent.click(screen.getByRole("button", { name: "Filter" }));
    fireEvent.change(screen.getByLabelText("Value"), { target: { value: "USA" } });
    fireEvent.keyDown(screen.getByLabelText("Value"), { key: "Enter" });
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "Add filter", hidden: true }).getAttribute("type")).toBe("button");
  });

  it("keeps the builder open, with its words, when the value does not fit", () => {
    render(<FilterBar fields={[new Field("total", new Utf8())]} filters={[]} onChange={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "Filter" }));
    fireEvent.click(screen.getByRole("button", { name: "Add filter" }));
    expect(screen.getByRole("alert").textContent).toBe("Enter a value.");
    expect(screen.getByRole("button", { name: "Filter" }).getAttribute("aria-expanded")).toBe("true");
  });
});

describe("FilterBar with filters set", () => {
  it("shows each as a removable chip in words, and Clear all", () => {
    const onChange = vi.fn();
    render(<FilterBar fields={fields} filters={[usa, { column: "plan", operator: FilterOperator.CONTAINS, values: [{ kind: { case: "stringValue", value: "Gold" } }] }]} onChange={onChange} />);
    const chips = screen.getByRole("list", { name: "Active filters" });
    expect([...chips.querySelectorAll("li > span")].map((span) => span.textContent)).toEqual(["Country is USA", "Plan contains Gold"]);
    fireEvent.click(screen.getByRole("button", { name: "Remove filter Country is USA" }));
    expect(onChange).toHaveBeenLastCalledWith([expect.objectContaining({ column: "plan" })]);
    fireEvent.click(screen.getByRole("button", { name: "Clear all" }));
    expect(onChange).toHaveBeenLastCalledWith([]);
  });

  it("clears the relative ranges too, once, when the host holds both in one list", () => {
    const onClear = vi.fn();
    const onChange = vi.fn();
    render(<FilterBar fields={fields} filters={[usa]} onChange={onChange} relative={{ ordered_at: "30d" }} onRelativeChange={() => {}} onClear={onClear} />);
    fireEvent.click(screen.getByRole("button", { name: "Clear all" }));
    expect(onClear).toHaveBeenCalledTimes(1);
    expect(onChange).not.toHaveBeenCalled();
  });

  it("has Clear all for a relative range alone", () => {
    const onRelativeChange = vi.fn();
    render(<FilterBar fields={fields} filters={[]} onChange={() => {}} relative={{ ordered_at: "30d" }} onRelativeChange={onRelativeChange} />);
    fireEvent.click(screen.getByRole("button", { name: "Clear all" }));
    expect(onRelativeChange).toHaveBeenCalledWith({});
  });
});

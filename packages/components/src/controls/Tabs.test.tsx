// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TABS_MENU_FROM, Tabs } from "./Tabs.js";

afterEach(cleanup);

const tabs = (count: number) => Array.from({ length: count }, (_, index) => ({ id: `t${index}`, label: `Tab ${index + 1}` }));
const panel = (id: string) => <p>Panel {id}</p>;

describe("Tabs", () => {
  it("draws a few tabs as a tab list with one tab stop and the chosen tab's panel", () => {
    render(<Tabs label="View" tabs={tabs(3)}>{panel}</Tabs>);
    const list = screen.getByRole("tablist", { name: "View" });
    const all = within(list).getAllByRole("tab");
    expect(all.map((tab) => tab.getAttribute("aria-selected"))).toEqual(["true", "false", "false"]);
    expect(all.map((tab) => tab.tabIndex)).toEqual([0, -1, -1]);
    expect(screen.getByRole("tabpanel", { name: "Tab 1" }).textContent).toBe("Panel t0");
    // The scrolling bar is the segmented control's: the thumb is placed from the segment marked chosen.
    expect(list.classList.contains("sf-segmented-control")).toBe(true);
    expect(list.querySelectorAll(".sf-segment[data-checked]")).toHaveLength(1);
  });

  it("chooses with a press and with the arrow keys, Home and End, and moves focus with the choice", () => {
    const onChange = vi.fn();
    render(<Tabs tabs={tabs(3)} onChange={onChange}>{panel}</Tabs>);
    fireEvent.click(screen.getByRole("tab", { name: "Tab 2" }));
    expect(onChange).toHaveBeenLastCalledWith("t1");
    expect(screen.getByRole("tabpanel").textContent).toBe("Panel t1");
    const list = screen.getByRole("tablist");
    fireEvent.keyDown(list, { key: "ArrowRight" });
    expect(screen.getByRole("tab", { name: "Tab 3" })).toBe(document.activeElement);
    fireEvent.keyDown(list, { key: "ArrowRight" });
    expect(onChange).toHaveBeenLastCalledWith("t0");
    fireEvent.keyDown(list, { key: "End" });
    expect(onChange).toHaveBeenLastCalledWith("t2");
    fireEvent.keyDown(list, { key: "ArrowLeft" });
    fireEvent.keyDown(list, { key: "Home" });
    expect(screen.getByRole("tab", { name: "Tab 1" }).getAttribute("aria-selected")).toBe("true");
  });

  it("draws many tabs as one button that names the chosen tab and its place, and a list to choose from", () => {
    const onChange = vi.fn();
    render(<Tabs label="Section" tabs={tabs(TABS_MENU_FROM)} defaultValue="t1" onChange={onChange}>{panel}</Tabs>);
    expect(screen.queryByRole("tablist")).toBeNull();
    const button = screen.getByRole("button", { name: /Section.*Tab 2 · 2 of 7/ });
    expect(screen.getByRole("group", { name: "Tab 2" }).textContent).toBe("Panel t1");
    fireEvent.click(button);
    const options = screen.getAllByRole("radio");
    expect(options).toHaveLength(TABS_MENU_FROM);
    expect(options.map((option) => option.getAttribute("aria-checked")).indexOf("true")).toBe(1);
    fireEvent.click(screen.getByRole("radio", { name: "Tab 5" }));
    expect(onChange).toHaveBeenCalledWith("t4");
    expect(screen.getByRole("group", { name: "Tab 5" }).textContent).toBe("Panel t4");
    expect(button.getAttribute("aria-expanded")).toBe("false");
  });

  it("can be told which form to take", () => {
    const { rerender } = render(<Tabs tabs={tabs(9)} overflow="scroll">{panel}</Tabs>);
    expect(screen.getAllByRole("tab")).toHaveLength(9);
    rerender(<Tabs tabs={tabs(2)} overflow="menu">{panel}</Tabs>);
    expect(screen.queryByRole("tablist")).toBeNull();
  });

  it("takes the number of tabs that make a menu, and the words for the chosen tab's place", () => {
    const { rerender } = render(<Tabs tabs={tabs(4)} menuFrom={4} positionText={(position, count) => `${position} von ${count}`}>{panel}</Tabs>);
    expect(screen.getByRole("button", { name: /Section.*Tab 1 · 1 von 4/ })).toBeTruthy();
    rerender(<Tabs tabs={tabs(9)} menuFrom={12}>{panel}</Tabs>);
    expect(screen.getAllByRole("tab")).toHaveLength(9);
  });

  it("becomes a menu when the bar would be more than twice as wide as its room", () => {
    const width = vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(200);
    const scroll = vi.spyOn(HTMLElement.prototype, "scrollWidth", "get").mockReturnValue(500);
    render(<Tabs tabs={tabs(4)}>{panel}</Tabs>);
    expect(screen.queryByRole("tablist")).toBeNull();
    width.mockRestore();
    scroll.mockRestore();
  });
});

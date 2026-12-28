// @vitest-environment jsdom
import type { FilterSpec } from "@surfaces-ui/data";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FilterSearch, SEARCH_DELAY_MS } from "./FilterSearch.js";

afterEach(cleanup);
beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

const region: FilterSpec = { column: "region", op: "eq", values: ["EU"] };

/** The box as a page holds it: the list lives outside, and what it writes comes back as `filters`. */
function Held({ start = [region], onList, onContext }: { start?: FilterSpec[]; onList?(list: FilterSpec[]): void; onContext?: (note: unknown) => void }) {
  const [filters, setFilters] = useState(start);
  return (
    <>
      <FilterSearch label="Search by name" column="name" filters={filters} placeholder="Name contains…" onContext={onContext as never} onChange={(next) => (setFilters(next), onList?.(next))} />
      <button type="button" onClick={() => setFilters([])}>
        Reset
      </button>
    </>
  );
}
const box = () => screen.getByRole("searchbox", { name: "Search by name" }) as HTMLInputElement;
const type = (text: string) => fireEvent.change(box(), { target: { value: text } });
const rest = () => act(() => void vi.advanceTimersByTime(SEARCH_DELAY_MS));

describe("FilterSearch", () => {
  it("is a labelled search box", () => {
    render(<Held />);
    expect(box().type).toBe("search");
    expect(box().placeholder).toBe("Name contains…");
    expect(screen.queryByRole("button", { name: /Clear/ })).toBeNull();
  });

  it("writes a contains filter once typing rests, and keeps the other filters", () => {
    const onList = vi.fn();
    render(<Held onList={onList} />);
    type("a");
    type("an");
    type("ann ");
    expect(onList).not.toHaveBeenCalled();
    rest();
    // One write, with the blank edge trimmed; the box keeps what was typed.
    expect(onList).toHaveBeenCalledTimes(1);
    expect(onList).toHaveBeenCalledWith([region, { column: "name", op: "contains", values: ["ann"] }]);
    expect(box().value).toBe("ann ");
  });

  it("replaces its own filter and takes it off when the text is empty", () => {
    const onList = vi.fn();
    render(<Held start={[{ column: "name", op: "contains", values: ["bo"] }, region]} onList={onList} />);
    expect(box().value).toBe("bo");
    type("bob");
    rest();
    expect(onList).toHaveBeenLastCalledWith([{ column: "name", op: "contains", values: ["bob"] }, region]);
    type("  ");
    rest();
    expect(onList).toHaveBeenLastCalledWith([region]);
  });

  it("clears with its button and with Escape, at once, giving the box back", () => {
    const onList = vi.fn();
    render(<Held onList={onList} />);
    type("ann");
    rest();
    fireEvent.click(screen.getByRole("button", { name: "Clear Search by name" }));
    expect(onList).toHaveBeenLastCalledWith([region]);
    expect(box().value).toBe("");
    type("bo");
    rest();
    fireEvent.keyDown(box(), { key: "Escape" });
    expect(onList).toHaveBeenLastCalledWith([region]);
    expect(box().value).toBe("");
    expect(screen.queryByRole("button", { name: /Clear/ })).toBeNull();
  });

  it("writes at once on Enter", () => {
    const onList = vi.fn();
    render(<Held onList={onList} />);
    type("ann");
    fireEvent.keyDown(box(), { key: "Enter" });
    expect(onList).toHaveBeenCalledWith([region, { column: "name", op: "contains", values: ["ann"] }]);
    rest();
    expect(onList).toHaveBeenCalledTimes(1);
  });

  it("follows the list: a filter taken off elsewhere empties the box", () => {
    render(<Held start={[{ column: "name", op: "contains", values: ["bo"] }]} />);
    expect(box().value).toBe("bo");
    fireEvent.click(screen.getByRole("button", { name: "Reset" }));
    expect(box().value).toBe("");
  });

  it("tells the agent what was searched, and nothing for text that changes no filter", () => {
    const onContext = vi.fn();
    render(<Held onContext={onContext} />);
    type("ann");
    rest();
    expect(onContext).toHaveBeenLastCalledWith({ kind: "filter.changed", summary: 'Searched Search by name for "ann"', subject: { label: "Search by name", column: "name", text: "ann" } });
    onContext.mockClear();
    type("ann  ");
    rest();
    expect(onContext).not.toHaveBeenCalled();
  });
});

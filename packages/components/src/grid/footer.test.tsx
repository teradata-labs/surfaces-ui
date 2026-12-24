// @vitest-environment jsdom
import { type DataSource, memoryDataSource } from "@surfaces-ui/data";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DataGrid, type DataGridInfo } from "./DataGrid.js";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const memory = memoryDataSource({ tables: { many: Array.from({ length: 46 }, (_, i) => ({ id: i + 1, name: `n${i + 1}` })) } });

/** A source whose answer is a kept result until a run asks for rows newer than it, as the query service does. */
function keptSource(createdAt: string, delay = 0) {
  const calls: (string | undefined)[] = [];
  const source: DataSource = {
    ...memory,
    async *execute(request, options) {
      calls.push(request.notBefore);
      if (delay) await new Promise((resolve) => setTimeout(resolve, delay));
      for await (const message of memory.execute(request, options)) {
        if (message.part.case === "header" && !request.notBefore) message.part.value.stored = { createdAt, rowCount: 46n } as never;
        yield message;
      }
    },
  };
  return { source, calls };
}
const show = (source: DataSource, extra: Partial<Parameters<typeof DataGrid>[0]> = {}) =>
  render(<DataGrid dataSource={source} sourceId="memory" sql="SELECT * FROM many" height={300} rowHeight={30} summary={false} {...extra} />);
const minutesAgo = (n: number) => new Date(Date.now() - n * 60_000).toISOString();

describe("the default footer", () => {
  it("shows the row count and no query time", async () => {
    const { container } = show(memory);
    await screen.findByText("46 rows");
    expect(container.querySelector(".sf-grid-footer")!.textContent).not.toMatch(/\bms\b/);
    expect(container.querySelector(".sf-grid-refresh")).toBeNull();
    expect(screen.getByText("46 rows").getAttribute("aria-live")).toBe("polite");
  });

  it("brings the query time back with `timing`, and always gives it to onInfo", async () => {
    const infos: DataGridInfo[] = [];
    const { container } = show(memory, { timing: true, onInfo: (info) => infos.push(info) });
    await waitFor(() => expect(container.querySelector(".sf-grid-footer")!.textContent).toMatch(/\d+ ms/));
    expect(infos.some((info) => typeof info.elapsedMs === "number")).toBe(true);
  });

  it("has no refresh button for a live result", async () => {
    show(memory);
    await screen.findByText("46 rows");
    expect(screen.queryByRole("button", { name: /Refresh/ })).toBeNull();
  });
});

describe("a kept result", () => {
  it("is marked by one refresh button whose name has the action and the time", async () => {
    const { source } = keptSource(minutesAgo(5));
    const { container } = show(source);
    const button = await screen.findByRole("button", { name: /^Refresh\. Rows as of / });
    // The time says what it is ("As of 8:24 AM"), so it is not a clock chip nobody can explain.
    const shown = container.querySelector(".sf-grid-refresh-time")!.textContent!;
    expect(shown).toMatch(/^As of .*\d/);
    expect(button.getAttribute("aria-label")).toBe(`Refresh. Rows ${shown.replace(/^As/, "as")}`);
    expect(container.querySelector(".sf-grid-footer")!.textContent).not.toMatch(/Run again|\bms\b/);
    expect(button.getAttribute("type")).toBe("button");
  });

  it("has no refresh button and no footer on a table that shows every row and has no filters", async () => {
    const { source } = keptSource(minutesAgo(5));
    const { container } = show(source, { mode: "pages", pageSize: 100, height: 3000 });
    await waitFor(() => expect(screen.getAllByRole("row").length).toBeGreaterThan(40));
    expect(screen.queryByRole("button", { name: /Refresh/ })).toBeNull();
    expect(container.querySelector(".sf-grid-footer")).toBeNull();
  });

  it("writes the date too once the rows are over a day old", async () => {
    const { source } = keptSource(minutesAgo(3 * 24 * 60));
    show(source);
    const button = await screen.findByRole("button", { name: /^Refresh\. Rows as of / });
    expect(button.getAttribute("aria-label")).toMatch(/[A-Za-z]{3,}.*\d/);
  });

  it("shows its tooltip on keyboard focus", async () => {
    const { source } = keptSource(minutesAgo(5));
    show(source);
    const button = await screen.findByRole("button", { name: /^Refresh/ });
    act(() => button.focus());
    const tip = await screen.findByRole("tooltip");
    expect(tip.textContent).toMatch(/^As of .+ · Refresh$/);
    expect(button.getAttribute("aria-describedby")).toBe(tip.id);
  });

  it("runs again when pressed, stays while it runs, and puts focus on the grid when the rows are live", async () => {
    const { source, calls } = keptSource(minutesAgo(5), 30);
    show(source);
    const button = await screen.findByRole("button", { name: /^Refresh/ });
    act(() => button.focus());
    fireEvent.click(button);
    await waitFor(() => expect(screen.getByRole("button", { name: /^Refreshing\./ }).getAttribute("aria-busy")).toBe("true"));
    expect(screen.getByText("Loading…")).toBeTruthy();
    expect(calls.at(-1)).toBeTruthy();
    await waitFor(() => expect(screen.queryByRole("button", { name: /Refresh/ })).toBeNull());
    expect(document.activeElement).toBe(screen.getByRole("grid"));
    expect(screen.getByText("46 rows")).toBeTruthy();
  });
});

describe("the footer in pages mode", () => {
  it("says the range once, with the count announced and no 'Page 1 of'", async () => {
    const { container } = show(memory, { mode: "pages", pageSize: 10 });
    await screen.findByText("1–10 of 46");
    expect(screen.queryByText(/Page \d+ of/)).toBeNull();
    expect(screen.getByText("46 rows").className).toBe("sf-visually-hidden");
    expect(container.querySelector(".sf-grid-pager")).not.toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    await screen.findByText("11–20 of 46");
  });

  it("keeps the pager alone, with the same range, under footer={false}", async () => {
    const { container } = show(memory, { mode: "pages", pageSize: 10, footer: false });
    await screen.findByText("1–10 of 46");
    expect(container.querySelector(".sf-grid-footer")!.getAttribute("data-pager-only")).toBe("true");
  });
});

// @vitest-environment jsdom
import { type DataSource, memoryDataSource } from "@surfaces-ui/data";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Int32, Table, Utf8, vectorFromArray } from "apache-arrow";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DataSourceProvider } from "../data/DataSourceProvider.js";
import { DataGrid } from "./DataGrid.js";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const N = 100_000;
// The tests over N rows build and sort them in memory: well under a second here, but past vitest's
// 5 seconds on a busy runner (a release run builds every package and runs all test files at once).
const LARGE_RESULT_TIMEOUT = 20_000;
function bigSource() {
  const table = new Table({
    id: vectorFromArray(Array.from({ length: N }, (_, i) => i + 1), new Int32()),
    name: vectorFromArray(Array.from({ length: N }, (_, i) => (i % 10 === 3 ? null : `row ${i + 1}`)), new Utf8()),
  });
  const source = memoryDataSource({ tables: { big: table } });
  const calls: { limit: number; offset: number; sorts: number }[] = [];
  const spy: DataSource = {
    ...source,
    execute(request, options) {
      calls.push({
        limit: request.query?.page?.limit ?? 0,
        offset: Number(request.query?.page?.offset ?? 0n),
        sorts: request.query?.sorts?.length ?? 0,
      });
      return source.execute(request, options);
    },
  };
  return { spy, calls };
}

const cells = () => [...document.querySelectorAll(".sf-grid-row")].map((r) => r.textContent);
const scrollTo = (top: number) => {
  const scroller = screen.getByRole("grid");
  scroller.scrollTop = top;
  fireEvent.scroll(scroller);
};

describe("DataGrid", () => {
  it("renders only the visible rows of a large result and fetches one block", async () => {
    const { spy, calls } = bigSource();
    render(<DataGrid dataSource={spy} sourceId="memory" sql="SELECT * FROM big" height={400} rowHeight={20} />);
    await screen.findByText("100,000 rows");
    await waitFor(() => expect(cells()[0]).toBe("1row 1"));
    expect(document.querySelectorAll(".sf-grid-row").length).toBeLessThan(60);
    expect(calls).toEqual([{ limit: 200, offset: 0, sorts: 0 }]);
    expect(screen.getByRole("grid").getAttribute("aria-rowcount")).toBe("100001");
    expect(screen.getAllByText("null")[0]!.getAttribute("data-null")).toBe("true");
  }, LARGE_RESULT_TIMEOUT);

  it("loads the block it scrolls to, not the ones in between", async () => {
    const { spy, calls } = bigSource();
    render(<DataGrid dataSource={spy} sourceId="memory" sql="SELECT * FROM big" height={400} rowHeight={20} />);
    await screen.findByText("100,000 rows");
    scrollTo(50_000 * 20);
    await waitFor(() => expect(cells().some((c) => c === "50001row 50001")).toBe(true));
    const offsets = calls.map((c) => c.offset);
    expect(offsets.every((o) => o === 0 || (o >= 49_800 && o <= 50_200))).toBe(true);
    expect(calls.length).toBeLessThanOrEqual(3);
  }, LARGE_RESULT_TIMEOUT);

  it("sorts by asking the source again, cycling ascending, descending, none", async () => {
    const { spy, calls } = bigSource();
    render(<DataGrid dataSource={spy} sourceId="memory" sql="SELECT * FROM big" height={400} rowHeight={20} />);
    await screen.findByText("100,000 rows");
    const header = () => screen.getByRole("columnheader", { name: /^ID/ });
    fireEvent.click(screen.getByRole("button", { name: /^ID/ }));
    fireEvent.click(screen.getByRole("button", { name: /^ID/ }));
    expect(header().getAttribute("aria-sort")).toBe("descending");
    await waitFor(() => expect(cells()[0]).toBe("100000row 100000"));
    expect(calls.at(-1)).toEqual({ limit: 200, offset: 0, sorts: 1 });
    fireEvent.click(screen.getByRole("button", { name: /^ID/ }));
    expect(header().getAttribute("aria-sort")).toBe("none");
  }, LARGE_RESULT_TIMEOUT);

  it("maps the scrollbar proportionally when rows exceed the browser's height limit", async () => {
    const { spy } = bigSource();
    render(<DataGrid dataSource={spy} sourceId="memory" sql="SELECT * FROM big" height={400} rowHeight={200} />);
    await screen.findByText("100,000 rows");
    const body = document.querySelector<HTMLElement>(".sf-grid-body")!;
    expect(body.style.height).toBe("10000000px");
    scrollTo(10_000_000);
    await waitFor(() => expect(cells().some((c) => c === "100000row 100000")).toBe(true));
  }, LARGE_RESULT_TIMEOUT);

  it("pages when asked to", async () => {
    const { spy, calls } = bigSource();
    render(
      <DataSourceProvider dataSource={spy}>
        <DataGrid sourceId="memory" sql="SELECT * FROM big" mode="pages" pageSize={25} height={900} rowHeight={20} />
      </DataSourceProvider>,
    );
    await screen.findByText("Page 1 of 4,000");
    await waitFor(() => expect(cells()).toHaveLength(25));
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    await waitFor(() => expect(cells()[0]).toBe("26row 26"));
    expect(calls.at(-1)).toEqual({ limit: 25, offset: 25, sorts: 0 });
    expect((screen.getByRole("button", { name: "Previous" }) as HTMLButtonElement).disabled).toBe(false);
  }, LARGE_RESULT_TIMEOUT);

  it("shows errors and empty results", async () => {
    const source = memoryDataSource({ tables: { t: [{ a: 1 }] } });
    const { rerender } = render(<DataGrid dataSource={source} sourceId="memory" sql="SELECT * FROM missing" />);
    expect((await screen.findByRole("alert")).textContent).toMatch(/Table not found/);
    rerender(
      <DataGrid
        dataSource={source}
        sourceId="memory"
        sql="SELECT * FROM t"
        filters={[{ column: "a", operator: 5, values: [{ kind: { case: "intValue", value: 5n } }] }]}
      />,
    );
    expect(await screen.findByText("No rows match.")).toBeTruthy();
  });
});

describe("plain", () => {
  it("is marked plain and leaves the query time out, keeping the row count", async () => {
    const source = memoryDataSource({ tables: { t: Array.from({ length: 4 }, (_, i) => ({ id: i })) } });
    const boxed = render(<DataGrid dataSource={source} sourceId="memory" sql="SELECT * FROM t" height={300} rowHeight={30} />);
    await waitFor(() => expect(boxed.container.querySelector(".sf-grid-footer")!.textContent).toContain("ms"));
    expect(boxed.container.querySelector(".sf-grid")!.hasAttribute("data-plain")).toBe(false);
    boxed.unmount();
    const plain = render(<DataGrid dataSource={source} sourceId="memory" sql="SELECT * FROM t" height={300} rowHeight={30} plain />);
    await waitFor(() => expect(plain.container.querySelector(".sf-grid-footer")!.textContent).toContain("4 rows"));
    expect(plain.container.querySelector(".sf-grid")!.hasAttribute("data-plain")).toBe(true);
    expect(plain.container.querySelector(".sf-grid-footer")!.textContent).not.toContain("ms");
  });

  it("leaves the query time out for a reader with queryInfo off, keeps the count, and sizes a column for a long heading", async () => {
    const source = memoryDataSource({ tables: { t: Array.from({ length: 4 }, (_, i) => ({ id: i })) } });
    const quiet = render(
      <DataGrid dataSource={source} sourceId="memory" sql="SELECT * FROM t" height={300} rowHeight={30} queryInfo={false} columns={{ labels: { id: "Days past the promised delivery date" } }} />,
    );
    await waitFor(() => expect(quiet.container.querySelector(".sf-grid-footer")!.textContent).toContain("4 rows"));
    expect(quiet.container.querySelector(".sf-grid-elapsed")).toBeNull();
    expect(screen.queryByRole("button", { name: "Run again" })).toBeNull();
    // 36 letters at 9 to a letter and 48 of padding is past the 120 a number column takes by default.
    expect(parseFloat((quiet.container.querySelector(".sf-grid-head") as HTMLElement).style.width)).toBeGreaterThan(300);
  });
});

describe("column widths", () => {
  it("sizes a column for the values in its first rows, and keeps one a host has set", async () => {
    const rows = Array.from({ length: 4 }, (_, i) => ({ code: `A${i}`, name: "A supplier with a long trading name" }));
    const source = memoryDataSource({ tables: { t: rows } });
    const view = render(<DataGrid dataSource={source} sourceId="memory" sql="SELECT * FROM t" height={300} rowHeight={30} />);
    await waitFor(() => expect(view.container.querySelector(".sf-grid-footer")!.textContent).toContain("4 rows"));
    const widthOf = (index: number) => parseFloat((view.container.querySelectorAll(".sf-grid-head")[index] as HTMLElement).style.width);
    // Two letters need no more than the heading does; 35 letters need more than the 180 a text column began with.
    await waitFor(() => expect(widthOf(0)).toBeLessThan(120));
    expect(widthOf(1)).toBeGreaterThan(250);
    expect(widthOf(1)).toBeLessThanOrEqual(320);
    view.unmount();
    const set = render(<DataGrid dataSource={source} sourceId="memory" sql="SELECT * FROM t" height={300} rowHeight={30} columns={{ widths: { code: 200 } }} />);
    await waitFor(() => expect(set.container.querySelector(".sf-grid-footer")!.textContent).toContain("4 rows"));
    expect(parseFloat((set.container.querySelector(".sf-grid-head") as HTMLElement).style.width)).toBe(200);
  });
});

describe("footer", () => {
  it("can be left out, with the row count still announced", async () => {
    const source = memoryDataSource({ tables: { t: Array.from({ length: 7 }, (_, i) => ({ id: i })) } });
    const { container } = render(<DataGrid dataSource={source} sourceId="memory" sql="SELECT * FROM t" height={300} rowHeight={30} footer={false} />);
    await waitFor(() => expect(screen.getByText("7 rows")).toBeTruthy());
    expect(container.querySelector(".sf-grid-footer")).toBeNull();
    expect(screen.getByText("7 rows").className).toBe("sf-visually-hidden");
    expect(screen.getByText("7 rows").getAttribute("aria-live")).toBe("polite");
  });
  it("stays in pages mode, which needs Previous and Next", async () => {
    const source = memoryDataSource({ tables: { t: Array.from({ length: 7 }, (_, i) => ({ id: i })) } });
    const { container } = render(<DataGrid dataSource={source} sourceId="memory" sql="SELECT * FROM t" mode="pages" pageSize={5} footer={false} />);
    await waitFor(() => expect(container.querySelector(".sf-grid-footer")).not.toBeNull());
  });
});

describe("counting", () => {
  it("does not run a count when the first block already shows every row", async () => {
    const small = memoryDataSource({ tables: { t: Array.from({ length: 7 }, (_, i) => ({ id: i })) } });
    let counts = 0;
    const counting: DataSource = { ...small, count: (request, options) => (counts++, small.count(request, options)) };
    render(<DataGrid dataSource={counting} sourceId="memory" sql="SELECT * FROM t" height={300} rowHeight={30} />);
    await waitFor(() => expect(screen.getByText("7 rows")).toBeTruthy());
    expect(counts).toBe(0);
  });
});

describe("headings", () => {
  const source = () => memoryDataSource({ tables: { t: new Table({ customer_id: vectorFromArray([1], new Int32()), orderedAt: vectorFromArray(["a"], new Utf8()) }) } });
  const headings = () => screen.getAllByRole("columnheader").map((h) => h.querySelector(".sf-grid-name")?.textContent);

  it("read as words, with the column's own name in the tooltip", async () => {
    render(<DataGrid dataSource={source()} sourceId="memory" sql="SELECT * FROM t" height={200} />);
    await screen.findByText("1 row");
    expect(headings()).toEqual(["Customer ID", "Ordered at"]);
    expect(screen.getByRole("button", { name: "Customer ID" }).getAttribute("title")).toMatch(/^customer_id · /);
  });

  it("keep the column's own name with rawNames, and a given label either way", async () => {
    render(<DataGrid rawNames columns={{ labels: { orderedAt: "Placed" } }} dataSource={source()} sourceId="memory" sql="SELECT * FROM t" height={200} />);
    await screen.findByText("1 row");
    expect(headings()).toEqual(["customer_id", "Placed"]);
  });
});

describe("the last rows", () => {
  const few = () => memoryDataSource({ tables: { few: new Table({ id: vectorFromArray([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], new Int32()) }) } });
  /** jsdom has no layout: the scroll area holds `held` px and shows `shown` px, plus whatever the table grew by. */
  const overflow = (held: number, shown: number) => {
    vi.spyOn(HTMLElement.prototype, "scrollHeight", "get").mockImplementation(function (this: HTMLElement) {
      return this.classList.contains("sf-grid-scroll") ? held : 0;
    });
    vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockImplementation(function (this: HTMLElement) {
      if (!this.classList.contains("sf-grid-scroll")) return 0;
      const given = parseInt(this.closest<HTMLElement>(".sf-grid")?.style.height || "0", 10);
      return Math.min(held, shown + (given - 300));
    });
  };

  it("grows to show them when height would cut off only a few", async () => {
    overflow(260, 200);
    const { container } = render(<DataGrid dataSource={few()} sourceId="memory" sql="SELECT * FROM few" height={300} rowHeight={20} />);
    await screen.findByText("12 rows");
    await waitFor(() => expect(container.querySelector<HTMLElement>(".sf-grid")!.style.height).toBe("360px"));
  });

  it("keeps to height when more rows than that would be cut off", async () => {
    overflow(1000, 200);
    const { container } = render(<DataGrid dataSource={few()} sourceId="memory" sql="SELECT * FROM few" height={300} rowHeight={20} />);
    await screen.findByText("12 rows");
    expect(container.querySelector<HTMLElement>(".sf-grid")!.style.height).toBe("300px");
  });
});

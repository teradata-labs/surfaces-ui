// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { type QueryHistoryRun, QueryHistory, queryDurationText, filterRuns, groupRunsByDay, sqlPreview } from "./QueryHistory.js";
import { QueryParameters, bindParameters, findParameters } from "./QueryParameters.js";

afterEach(cleanup);

const NOW = new Date(2026, 11, 12, 15, 0, 0);
const at = (daysAgo: number, hour: number) => new Date(2026, 11, 12 - daysAgo, hour, 30).toISOString();
const RUNS: QueryHistoryRun[] = [
  { id: "a", sql: "SELECT region, sum(amount)\nFROM orders -- by region\nGROUP BY 1", ranAt: at(0, 9), status: "done", durationMs: 420, rowCount: 8, source: "Warehouse", by: "Ana López" },
  { id: "b", sql: "SELECT * FROM customers", ranAt: at(0, 14), status: "failed", error: "Table customers does not exist", durationMs: 65_000 },
  { id: "c", sql: "SELECT count(*) FROM orders", ranAt: at(1, 11), status: "done", rowCount: 1 },
  { id: "d", sql: "SELECT * FROM refunds WHERE amount > 100", ranAt: at(9, 11), name: "Large refunds", saved: true },
];

describe("history helpers", () => {
  it("writes a query on one line without its comments", () => {
    expect(sqlPreview(RUNS[0]!.sql)).toBe("SELECT region, sum(amount) FROM orders GROUP BY 1");
    expect(sqlPreview("/* weekly */ SELECT 1")).toBe("SELECT 1");
    expect(sqlPreview("SELECT " + "x, ".repeat(100), 20)).toBe("SELECT x, x, x, x,…");
  });

  it("finds runs by any word in the SQL, the name, the source or the person", () => {
    expect(filterRuns(RUNS, "orders region").map((run) => run.id)).toEqual(["a"]);
    expect(filterRuns(RUNS, "ana").map((run) => run.id)).toEqual(["a"]);
    expect(filterRuns(RUNS, "LARGE").map((run) => run.id)).toEqual(["d"]);
    expect(filterRuns(RUNS, "", "failed").map((run) => run.id)).toEqual(["b"]);
    expect(filterRuns(RUNS, "", "saved").map((run) => run.id)).toEqual(["d"]);
  });

  it("groups by day, newest first, with the saved ones on top", () => {
    const groups = groupRunsByDay(RUNS, NOW);
    expect(groups.map((group) => group.label)).toEqual(["Saved", "Today", "Yesterday"]);
    expect(groups[1]!.runs.map((run) => run.id)).toEqual(["b", "a"]);
  });

  it("writes how long a run took", () => {
    expect(queryDurationText(420)).toBe("420 ms");
    expect(queryDurationText(4200)).toBe("4.2 s");
    expect(queryDurationText(65_000)).toBe("1 min 5 s");
  });
});

describe("QueryHistory", () => {
  it("lists each run with what is known about it, and opens, reruns, saves and removes on request", () => {
    const open = vi.fn();
    const again = vi.fn();
    const save = vi.fn();
    const remove = vi.fn();
    render(<QueryHistory runs={RUNS} now={NOW} onOpen={open} onRunAgain={again} onSave={save} onRemove={remove} />);
    const history = screen.getByRole("region", { name: "Query history" });
    const today = within(history).getByRole("group", { name: "Today" });
    const rows = within(today).getAllByRole("listitem");
    expect(rows).toHaveLength(2);
    expect(rows[1]!.textContent).toContain("420 ms");
    expect(rows[1]!.textContent).toContain("8 rows");
    expect(rows[1]!.textContent).toContain("Ana López");
    expect(within(rows[0]!).getByText("Failed")).toBeTruthy();

    fireEvent.click(within(rows[1]!).getByRole("button", { name: /SELECT region/ }));
    expect(open).toHaveBeenCalledWith(RUNS[0]);
    fireEvent.click(within(rows[1]!).getByRole("button", { name: "Run again" }));
    expect(again).toHaveBeenCalledWith(RUNS[0]);
    fireEvent.click(within(rows[1]!).getByRole("button", { name: "Save query" }));
    expect(save).toHaveBeenCalledWith(RUNS[0], true);

    const saved = within(history).getByRole("group", { name: "Saved" });
    expect(within(saved).getByRole("button", { name: /Large refunds/ })).toBeTruthy();
    const kept = within(saved).getByRole("button", { name: "Remove from saved" });
    expect(kept.getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(kept);
    expect(save).toHaveBeenLastCalledWith(RUNS[3], false);
    fireEvent.click(within(saved).getByRole("button", { name: "Remove from history" }));
    expect(remove).toHaveBeenCalledWith(RUNS[3]);
  });

  it("searches as a person types and says how many match", () => {
    render(<QueryHistory runs={RUNS} now={NOW} search />);
    fireEvent.change(screen.getByRole("searchbox", { name: "Search queries" }), { target: { value: "orders" } });
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
    expect(screen.getByRole("status").textContent).toBe("2 queries");
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "nothing like this" } });
    expect(screen.queryAllByRole("listitem")).toHaveLength(0);
    expect(screen.getByRole("status").textContent).toBe("No queries match.");
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "" } });
    fireEvent.click(screen.getByRole("radio", { name: "Failed" }));
    expect(screen.getAllByRole("listitem")).toHaveLength(1);
  });

  it("says when nothing has been run", () => {
    render(<QueryHistory runs={[]} emptyMessage="Run a query and it will be kept here." />);
    expect(screen.getByRole("status").textContent).toBe("Run a query and it will be kept here.");
  });
});

describe("query parameters", () => {
  const sql = "SELECT * FROM orders WHERE region = :region AND ordered_at >= {{ since }} AND note <> ':not_one' AND amount::int > :min -- :nor_this\n AND region <> :region";

  it("finds the named values, leaving quotes, casts and comments alone", () => {
    expect(findParameters(sql)).toEqual(["region", "since", "min"]);
    expect(findParameters("SELECT 'it''s :here', \"a:b\" /* :there */ FROM t")).toEqual([]);
    expect(findParameters("SELECT 1")).toEqual([]);
  });

  it("binds values beside the statement, never into it", () => {
    const bound = bindParameters(sql, { region: "West'; DROP TABLE orders; --", since: "2026-01-01", min: 50 });
    expect(bound.sql).toBe("SELECT * FROM orders WHERE region = ? AND ordered_at >= ? AND note <> ':not_one' AND amount::int > ? -- :nor_this\n AND region <> ?");
    expect(bound.values).toEqual(["West'; DROP TABLE orders; --", "2026-01-01", 50, "West'; DROP TABLE orders; --"]);
    expect(bound.missing).toEqual([]);
    expect(bindParameters(sql, { region: "West" }).missing).toEqual(["since", "min"]);
  });

  it("draws an input for each, typed by what the host says, and hands back the bound query on Run", () => {
    const change = vi.fn();
    const run = vi.fn();
    const values = { region: "West", since: "2026-01-01", min: 50 };
    render(
      <QueryParameters
        sql={sql}
        values={values}
        onChange={change}
        onRun={run}
        parameters={[
          { name: "region", options: [{ value: "West" }, { value: "East" }] },
          { name: "since", type: "date", label: "Ordered since" },
          { name: "min", type: "number", label: "Least amount", optional: true },
        ]}
      />,
    );
    const form = screen.getByRole("form", { name: "Query parameters" });
    expect((within(form).getByLabelText("Region") as HTMLSelectElement).value).toBe("West");
    expect(within(form).getByLabelText("Ordered since").getAttribute("type")).toBe("date");
    fireEvent.change(within(form).getByLabelText(/Least amount/), { target: { value: "75" } });
    expect(change).toHaveBeenCalledWith({ ...values, min: 75 });
    fireEvent.submit(form);
    expect(run.mock.calls[0]![0].values).toEqual(["West", "2026-01-01", 50, "West"]);
  });

  it("draws nothing for a query with no parameters", () => {
    const { container } = render(<QueryParameters sql="SELECT 1" values={{}} onChange={() => {}} />);
    expect(container.innerHTML).toBe("");
  });
});

// @vitest-environment jsdom
import { memoryDataSource } from "@surfaces-ui/data";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { DataSourceProvider } from "../data/DataSourceProvider.js";
import { QueryFilters } from "./QueryFilters.js";

afterEach(cleanup);

const dataSource = memoryDataSource({ tables: { orders: [{ month_start: "2026-01-01", tier: "Gold", region: "EU" }] } });
const names = () => Array.from(screen.getByLabelText("Column").querySelectorAll("option")).map((o) => o.textContent);
const bar = (columns?: string[]) => (
  <DataSourceProvider dataSource={dataSource}>
    <QueryFilters sourceId="memory" sql="SELECT * FROM orders" filters={[]} onChange={() => {}} columns={columns} />
  </DataSourceProvider>
);

describe("QueryFilters columns", () => {
  it("offers the columns in the order the author lists them, so the first listed is the one it opens on", async () => {
    render(bar(["tier", "month_start", "region"]));
    await waitFor(() => expect(names()).toEqual(["tier", "month_start", "region"]));
    expect((screen.getByLabelText("Column") as HTMLSelectElement).value).toBe("tier");
  });

  it("leaves out a column the query does not have, and offers all of the query's when none are listed", async () => {
    const { unmount } = render(bar(["region", "nope", "tier"]));
    await waitFor(() => expect(names()).toEqual(["region", "tier"]));
    unmount();
    render(bar());
    await waitFor(() => expect(names()).toEqual(["month_start", "tier", "region"]));
  });
});

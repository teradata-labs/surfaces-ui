// @vitest-environment jsdom
import { filtersFromSpec, memoryDataSource } from "@surfaces-ui/data";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { Metric, metricChange } from "./Metric.js";

afterEach(cleanup);

const sales = [
  { month: "2026-10", amount: 400 },
  { month: "2026-10", amount: 400 },
  { month: "2026-11", amount: 500 },
  { month: "2026-11", amount: 500 },
];
const dataSource = memoryDataSource({ tables: { sales } });
const month = (value: string) => filtersFromSpec([{ column: "month", op: "eq", values: [value] }]);
const metric = (extra: Partial<Parameters<typeof Metric>[0]> = {}) =>
  render(<Metric dataSource={dataSource} sourceId="memory" sql="SELECT * FROM sales" column="amount" aggregate="sum" label="Revenue" filters={month("2026-11")} {...extra} />);

describe("Metric comparison", () => {
  it("works out how far a number moved", () => {
    expect(metricChange(1000, 800)).toEqual({ direction: "up", difference: 200, share: 0.25 });
    expect(metricChange(600, 800).direction).toBe("down");
    expect(metricChange(5, 5).direction).toBe("same");
    expect(metricChange(5, 0).share).toBeUndefined();
  });

  it("says how far the number moved from the rows it is compared with, in words", async () => {
    const { container } = metric({ compare: { filters: month("2026-10"), label: "last month", better: "up" } });
    await waitFor(() => expect(screen.getByText("1,000")).toBeTruthy());
    const change = container.querySelector(".sf-metric-change")!;
    expect(change.textContent).toBe("Up 25% from 800 last month");
    expect(change.getAttribute("data-tone")).toBe("success");
  });

  it("reads a fall as bad when up is better, and says when there is nothing to compare with", async () => {
    const view = metric({ filters: month("2026-10"), compare: { filters: month("2026-11"), label: "the month after", better: "up" } });
    await waitFor(() => expect(view.container.querySelector(".sf-metric-change")?.textContent).toBe("Down 20% from 1,000 the month after"));
    expect(view.container.querySelector(".sf-metric-change")!.getAttribute("data-tone")).toBe("danger");
    view.unmount();
    const none = metric({ compare: { filters: month("2020-01"), label: "last year" } });
    await waitFor(() => expect(none.container.querySelector(".sf-metric-change")?.textContent).toBe("Nothing to compare with last year"));
  });

  it("is a card unless it is asked to be plain", async () => {
    const card = metric();
    expect(card.container.querySelector(".sf-metric")!.hasAttribute("data-plain")).toBe(false);
    card.unmount();
    const plain = metric({ plain: true });
    expect(plain.container.querySelector(".sf-metric")!.hasAttribute("data-plain")).toBe(true);
  });
  it("draws no comparison unless asked", async () => {
    const { container } = metric();
    await waitFor(() => expect(screen.getByText("1,000")).toBeTruthy());
    expect(container.querySelector(".sf-metric-change")).toBeNull();
  });
});

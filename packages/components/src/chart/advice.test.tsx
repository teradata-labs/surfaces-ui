// @vitest-environment jsdom
import { memoryDataSource } from "@surfaces-ui/data";
import { cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Chart } from "./Chart.js";

// jsdom has no canvas: the drawing is left out, and what is tested is everything around it.
vi.mock("echarts/core", async (original) => ({
  ...(await original<typeof import("echarts/core")>()),
  init: () => ({ setOption() {}, on() {}, resize() {}, dispose() {}, dispatchAction() {}, getWidth: () => 0, getHeight: () => 0, getModel: () => undefined, getOption: () => ({}) }),
}));

// Thirty months, one row each: bars in a row that hide their trend.
const orders = Array.from({ length: 30 }, (_, i) => ({ amount: 10 + i, at: new Date(Date.UTC(2024, i, 5)) }));
const dataSource = memoryDataSource({ tables: { orders } });
const chart = (extra: Record<string, unknown> = {}) => (
  <Chart dataSource={dataSource} sourceId="memory" sql="SELECT * FROM orders" type="bar" x="at" xGrain="month" y={[{ column: "amount", aggregate: "sum" }]} {...extra} />
);

afterEach(cleanup);

describe("a chart's advice is for its author", () => {
  it("is not drawn, or read out, for a reader by default, and is told to whoever asked", async () => {
    const onAdvice = vi.fn();
    const { container } = render(chart({ onAdvice }));
    await waitFor(() => expect(onAdvice).toHaveBeenCalled());
    expect(container.querySelector(".sf-chart-advice")).toBeNull();
    expect(container.textContent).not.toMatch(/Better:|hide the trend/);
    expect(container.querySelector('[aria-live], [role="status"], [role="alert"]')).toBeNull();
    const notes = onAdvice.mock.calls[0]![0] as { rule: string; message: string; instead?: string }[];
    expect(notes.map((note) => note.rule)).toEqual(["bars-over-time"]);
    expect(notes[0]!.message).toContain("hide the trend");
    expect(notes[0]!.instead).toContain("A line");
  });
  it("is drawn where the person is the author (advice)", async () => {
    const { container } = render(chart({ advice: true }));
    await waitFor(() => expect(container.querySelector(".sf-chart-advice")).not.toBeNull());
    expect(container.querySelector(".sf-chart-advice")!.textContent).toContain("Better: A line");
  });
  it("is off altogether with advice false", async () => {
    const onAdvice = vi.fn();
    const { container } = render(chart({ advice: false, onAdvice }));
    await waitFor(() => expect(container.querySelector("[aria-busy='false']")).not.toBeNull());
    expect(container.querySelector(".sf-chart-advice")).toBeNull();
    expect(onAdvice).not.toHaveBeenCalled();
  });
  it("tells the author a values map could not be read, and still draws", async () => {
    const onAdvice = vi.fn();
    const { container } = render(chart({ onAdvice, type: "line", values: { GOLD: { tone: "purple" } } }));
    await waitFor(() => expect(onAdvice).toHaveBeenCalled());
    const rules = (onAdvice.mock.calls[0]![0] as { rule: string }[]).map((note) => note.rule);
    expect(rules).toContain("values-unreadable");
    expect(container.querySelector(".sf-chart-canvas")).not.toBeNull();
  });
});

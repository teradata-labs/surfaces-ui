// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { BarList } from "./BarList.js";

afterEach(cleanup);

const items = [
  { label: "Quality", value: 48.6, note: "109 lines" },
  { label: "Customs", value: 24.3 },
  { label: "Credit", value: -2 },
];

describe("BarList", () => {
  it("is a table with a caption, a row for each bar and its number written out", () => {
    render(<BarList label="Average days late, by cause" items={items} />);
    expect(screen.getByRole("table", { name: "Average days late, by cause" })).toBeTruthy();
    expect(screen.getAllByRole("row")).toHaveLength(3);
    expect(screen.getByRole("rowheader", { name: "Quality" })).toBeTruthy();
    expect(screen.getByText("48.6", { exact: false }).textContent).toBe("48.6 109 lines");
  });

  it("draws each bar from zero as a share of the largest, and a negative as none", () => {
    const { container } = render(<BarList label="Days" items={items} />);
    const widths = [...container.querySelectorAll<HTMLElement>(".sf-barlist-bar")].map((bar) => bar.style.inlineSize);
    expect(widths).toEqual(["100%", "50%", "0%"]);
    expect(screen.getByText("-2")).toBeTruthy();
  });

  it("marks the highlighted row and formats the numbers as asked", () => {
    const { container } = render(<BarList label="Share late" items={[{ label: "Late", value: 0.51 }, { label: "At risk", value: 0.4 }]} format="percent" highlight="Late" />);
    expect(container.querySelectorAll("[data-on]")).toHaveLength(1);
    expect(screen.getByText("51%")).toBeTruthy();
  });
});

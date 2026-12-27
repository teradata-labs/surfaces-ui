// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { ChartTable, sizedTheme } from "./Chart.js";

afterEach(cleanup);

describe("a chart's numbers as a table", () => {
  it("lists the rows the chart draws, each measure under its label", () => {
    const rows = [
      { month: "Jan", days: 760 },
      { month: "Feb", days: 1091.25 },
      { month: "Mar", days: null },
    ];
    const { container } = render(<ChartTable summary="Show as table" rows={rows} fields={[]} x="month" xTitle="Month" measures={[{ column: "days", label: "Days of delay" }]} />);
    expect(container.querySelector("summary")!.textContent).toBe("Show as table");
    expect(container.querySelector("thead")!.textContent).toBe("MonthDays of delay");
    expect([...container.querySelectorAll("tbody tr")].map((row) => row.textContent)).toEqual(["Jan760", "Feb1,091.25", "Mar–"]);
  });
});

describe("a chart's text size", () => {
  it("follows --sf-chart-font-size when the page sets it, and the theme otherwise", () => {
    const theme = { textStyle: { color: "#111", fontSize: 12 }, valueAxis: { axisLabel: { color: "#555" } } };
    const box = document.createElement("div");
    document.body.append(box);
    expect(sizedTheme(theme, box)).toBe(theme);
    box.style.setProperty("--sf-chart-font-size", "14px");
    const sized = sizedTheme(theme, box) as unknown as { textStyle: { color: string; fontSize: number }; valueAxis: { axisLabel: { color: string; fontSize: number } }; bar: { label: { fontSize: number } } };
    expect(sized.textStyle).toEqual({ color: "#111", fontSize: 14 });
    expect(sized.valueAxis.axisLabel).toEqual({ color: "#555", fontSize: 14 });
    expect(sized.bar.label.fontSize).toBe(14);
    box.remove();
  });
});

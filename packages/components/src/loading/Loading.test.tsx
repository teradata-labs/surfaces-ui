// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ChartLoader, DraftCard, LOADER_CHARTS, Loading, WorkingLine } from "../index.js";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});
const chartOf = (el: Element) => el.querySelector("svg")?.getAttribute("data-chart");

describe("ChartLoader", () => {
  it("draws every chart, with something in it", () => {
    for (const chart of LOADER_CHARTS) {
      const { container } = render(<ChartLoader chart={chart} />);
      expect(chartOf(container)).toBe(chart);
      expect(container.querySelectorAll("rect, path, circle, polyline").length).toBeGreaterThan(1);
      expect(container.innerHTML).not.toMatch(/NaN|undefined/);
      cleanup();
    }
  });
  it("keeps the chart a seed picks when it is taken down and put back", () => {
    const first = chartOf(render(<ChartLoader seed="turn 7" />).container);
    cleanup();
    expect(chartOf(render(<ChartLoader seed="turn 7" />).container)).toBe(first);
  });
  it("is drawn the same on a server each time", () => expect(renderToString(<ChartLoader />)).toBe(renderToString(<ChartLoader />)));
});

describe("Loading", () => {
  it("reads out what is waited for, and nothing of the picture", () => {
    render(<Loading label="Opening the report…" size="page" />);
    expect(screen.getByRole("status").textContent).toBe("Opening the report…");
    expect(document.querySelector(".sf-draft")?.getAttribute("aria-hidden")).toBe("true");
  });
  it("draws the host's picture in place of its own", () => {
    const { container } = render(<Loading label="Opening…" picture={<b>mark</b>} />);
    expect(container.querySelector(".sf-chart-loader")).toBeNull();
    expect(container.querySelector(".sf-loading-picture")?.getAttribute("aria-hidden")).toBe("true");
  });
});

describe("DraftCard", () => {
  it("fans out as many cards as it is given, three at most", () => {
    for (const [given, drawn] of [[1, 1], [3, 3], [9, 3], [0, 1], [Number.NaN, 1]] as const) {
      const { container } = render(<DraftCard cards={given} />);
      expect(container.querySelectorAll(".sf-draft-card")).toHaveLength(drawn);
      expect(container.querySelector(".sf-draft")!.hasAttribute("data-fan")).toBe(drawn > 1);
      cleanup();
    }
  });
  it("goes on to the next card when its own animation ends, not when a part's does", () => {
    const { container } = render(<DraftCard />);
    const tone = () => container.querySelector(".sf-draft-card")!.getAttribute("data-tone");
    // jsdom has no animations, so React listens for the prefixed event there.
    const ended = (selector: string) => fireEvent(container.querySelector(selector)!, new Event("webkitAnimationEnd", { bubbles: true }));
    ended(".sf-draft-part");
    expect(tone()).toBe("1");
    ended(".sf-draft-card");
    expect(tone()).toBe("2");
  });
});

describe("WorkingLine", () => {
  it("shows how long it has been without reading it out", () => {
    vi.useFakeTimers({ now: 100_000 });
    const { container } = render(<WorkingLine label="Reading orders…" since={100_000 - 65_000} />);
    const time = container.querySelector(".sf-working-time")!;
    expect(time.textContent).toBe("1:05");
    expect(time.getAttribute("aria-hidden")).toBe("true");
    expect(screen.getByRole("status").textContent).toBe("Reading orders…");
  });
  it("is quiet inside something that is read out itself", () => {
    render(<WorkingLine label="Reading…" announce={false} />);
    expect(screen.queryByRole("status")).toBeNull();
  });
});

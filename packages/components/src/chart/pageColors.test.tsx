// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { type ColorReport, PageColors, sharedColors, usePageColors, usePageScale } from "./pageColors.js";
import { buildChartOption } from "./option.js";
import { flowNodes } from "./flow.js";

afterEach(cleanup);
const palette = ["#a1", "#a2", "#a3", "#a4", "#a5"];
const report = (keys: string[], pins: Record<string, string> = {}): ColorReport => ({ keys, pins });

describe("sharedColors", () => {
  it("leaves a value that one chart alone draws to that chart", () => {
    expect(sharedColors([report(["a", "b"])], palette)).toEqual({});
    expect(sharedColors([report(["a", "b"]), report(["c", "d"])], palette)).toEqual({});
  });

  it("gives a value two charts draw one colour, and the values of a chart different ones", () => {
    const colors = sharedColors([report(["b", "a", "z"]), report(["a", "b", "y"])], palette);
    expect(Object.keys(colors).sort()).toEqual(["a", "b"]);
    expect(colors.a).not.toBe(colors.b);
  });

  it("keeps a colour a chart pins, in the others", () => {
    const colors = sharedColors([report(["a", "b"]), report(["a", "b"], { b: "#a1" })], palette);
    expect(colors.b).toBe("#a1");
    expect(colors.a).not.toBe("#a1");
  });

  it("is the same whatever order the charts answered in", () => {
    const one = report(["a", "b", "c"]);
    const two = report(["c", "d"]);
    const three = report(["a", "d", "b"]);
    expect(sharedColors([one, two, three], palette)).toEqual(sharedColors([three, one, two], palette));
  });

  it("keeps the values of one chart apart across chains of shared values", () => {
    const colors = sharedColors([report(["a", "b"]), report(["b", "c"]), report(["a", "b", "c"])], palette);
    expect(new Set([colors.a, colors.b, colors.c]).size).toBe(3);
  });
});

function Probe({ id, keys, pins }: { id: string; keys: string[]; pins?: Record<string, string> }) {
  const mine = usePageColors(id, report(keys, pins), palette);
  return <output data-testid={id}>{JSON.stringify(mine ?? null)}</output>;
}

describe("PageColors", () => {
  it("hands two charts of a page the same colour for the same value", async () => {
    render(
      <PageColors>
        <Probe id="one" keys={["north", "south"]} />
        <Probe id="two" keys={["south", "east"]} />
      </PageColors>,
    );
    await waitFor(() => expect(screen.getByTestId("one").textContent).not.toBe("null"));
    expect(JSON.parse(screen.getByTestId("one").textContent!).south).toBe(JSON.parse(screen.getByTestId("two").textContent!).south);
    expect(JSON.parse(screen.getByTestId("one").textContent!).north).toBeUndefined();
  });

  it("gives a chart on no page nothing, and one a page cannot match nothing", async () => {
    render(<Probe id="alone" keys={["north"]} />);
    expect(screen.getByTestId("alone").textContent).toBe("null");
    cleanup();
    render(
      <PageColors>
        <Probe id="one" keys={["north"]} />
        <Probe id="two" keys={["south"]} />
      </PageColors>,
    );
    expect(screen.getByTestId("one").textContent).toBe("null");
  });

  it("does not give a chart a colour for a value it fixes itself", async () => {
    render(
      <PageColors>
        <Probe id="one" keys={["north", "south"]} pins={{ south: "#a3" }} />
        <Probe id="two" keys={["south"]} />
      </PageColors>,
    );
    await waitFor(() => expect(screen.getByTestId("two").textContent).toContain("#a3"));
    expect(screen.getByTestId("one").textContent).toBe("null");
  });
});

describe("drawing with the colours of a page", () => {
  const fields = [{ name: "month" }, { name: "cause" }, { name: "n" }] as never;
  const rows = ["a", "b", "c"].flatMap((cause) => ["Jan", "Feb"].map((month) => ({ month, cause, n: 1 })));
  const base = { type: "bar" as const, x: "month", splitBy: "cause", series: [{ column: "n", label: "n" }], fields, rows, stacked: true, palette };
  const colorsOf = (option: Record<string, unknown>) => (option.series as { name: string; itemStyle?: { color?: string } }[]).map((s) => [s.name, s.itemStyle?.color]);

  it("colours a split chart's pinned value as the page says and gives the others what is left", () => {
    const drawn = colorsOf(buildChartOption({ ...base, splitColors: { b: "#a1" } }));
    const byName = Object.fromEntries(drawn as [string, string][]);
    expect(byName.b).toBe("#a1");
    expect(new Set(Object.values(byName)).size).toBe(3);
  });

  it("is unchanged with no page colours", () => {
    expect(colorsOf(buildChartOption(base))).toEqual([["a", "#a1"], ["b", "#a2"], ["c", "#a3"]].sort());
  });

  it("colours the nodes of a flow the page pinned as it says, and leaves the others neutral", () => {
    const nodes = flowNodes([{ source: "x", target: "a", value: 1 }, { source: "x", target: "b", value: 1 }], undefined, { b: "#a1" });
    expect(nodes.find((n) => n.key === "b")!.color).toBe("#a1");
    expect(nodes.filter((n) => n.key !== "b").every((n) => n.color === undefined)).toBe(true);
  });

  it("colours the slices of a pie as the page says", () => {
    const option = buildChartOption({ ...base, type: "pie", splitBy: undefined, x: "cause", stacked: false, rows: ["a", "b"].map((cause) => ({ month: "Jan", cause, n: 1 })), splitColors: { b: "#a4" } });
    const data = ((option.series as { data: { name: string; itemStyle?: { color: string } }[] }[])[0]!).data;
    expect(data.find((d) => d.name === "b")!.itemStyle!.color).toBe("#a4");
    expect(data.find((d) => d.name === "a")!.itemStyle!.color).not.toBe("#a4");
  });
});

describe("usePageScale", () => {
  const Probe = ({ id, unit, compact }: { id: string; unit: string; compact: boolean }) => <p data-testid={id}>{String(usePageScale(id, unit, compact))}</p>;
  it("makes the charts of one unit write numbers alike: all compact when any needs it, others left alone", async () => {
    render(
      <PageColors>
        <Probe id="big" unit="days" compact />
        <Probe id="small" unit="days" compact={false} />
        <Probe id="other" unit="orders" compact={false} />
      </PageColors>,
    );
    await waitFor(() => expect(screen.getByTestId("small").textContent).toBe("true"));
    expect(screen.getByTestId("other").textContent).toBe("false");
  });
  it("is the chart's own need where no page holds it", () => {
    render(<Probe id="alone" unit="days" compact={false} />);
    expect(screen.getByTestId("alone").textContent).toBe("false");
  });
});

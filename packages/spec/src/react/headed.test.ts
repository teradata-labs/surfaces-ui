import type { Surface } from "@surfaces-ui/document";
import { describe, expect, it } from "vitest";
import { headedCharts } from "./headed.js";

const surface = (components: Record<string, unknown>[]): Surface => ({ surfaceId: "s", catalogId: "c", components: Object.fromEntries(components.map((component) => [component.id as string, component])) }) as unknown as Surface;
const text = (id: string, variant: string) => ({ id, component: "Text", text: id, variant });
const chart = (id: string) => ({ id, component: "Chart" });

describe("charts that have a heading above them", () => {
  it("finds a heading text before the chart, or before a caption or body line between them", () => {
    const found = headedCharts(
      surface([
        { id: "root", component: "Column", children: ["h", "a", "h2", "cap", "b", "body", "c", "d"] },
        text("h", "h3"),
        chart("a"),
        text("h2", "h4"),
        text("cap", "caption"),
        chart("b"),
        text("body", "body"),
        chart("c"),
        chart("d"),
      ]),
    );
    expect([...found].sort()).toEqual(["a", "b"]);
  });

  it("leaves a chart that starts its container, follows another chart, or follows something that is not text", () => {
    const found = headedCharts(surface([{ id: "root", component: "Column", children: ["a", "h", "m", "b", "g", "c"] }, chart("a"), text("h", "h3"), chart("m"), chart("b"), { id: "g", component: "Grid", children: [] }, chart("c")]));
    expect([...found]).toEqual(["m"]);
  });
});

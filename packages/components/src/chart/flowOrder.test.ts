import { describe, expect, it } from "vitest";
import { flowCrossings, flowDepths, orderFlow } from "./flowOrder.js";

describe("the order of a flow's nodes", () => {
  const nodes = (spec: Record<string, [number, number]>) => Object.entries(spec).map(([key, [depth, value]]) => ({ key, depth, value }));
  // Three columns whose largest-first order tangles: each source feeds the middle node that is last in size order.
  const tangled = {
    nodes: nodes({ A: [0, 50], B: [0, 40], C: [0, 30], X: [1, 60], Y: [1, 40], Z: [1, 20], P: [2, 70], Q: [2, 50] }),
    links: [
      { source: "A", target: "Z", value: 20 },
      { source: "A", target: "X", value: 30 },
      { source: "B", target: "Y", value: 40 },
      { source: "C", target: "X", value: 30 },
      { source: "X", target: "Q", value: 50 },
      { source: "X", target: "P", value: 10 },
      { source: "Y", target: "P", value: 40 },
      { source: "Z", target: "P", value: 20 },
    ],
  };

  it("crosses fewer ribbons than the largest-first order", () => {
    const start = new Map(tangled.nodes.map((node) => [node.key, [...tangled.nodes].filter((other) => other.depth === node.depth).sort((a, b) => b.value - a.value).indexOf(node)]));
    const before = flowCrossings(tangled.nodes, tangled.links, start);
    expect(before).toBeGreaterThan(0);
    expect(flowCrossings(tangled.nodes, tangled.links, orderFlow(tangled.nodes, tangled.links))).toBeLessThan(before);
  });

  it("finds an order with no crossing where one exists, and gives the same order for the same flows", () => {
    const flows = [
      { source: "a", target: "y", value: 5 },
      { source: "b", target: "x", value: 9 },
      { source: "c", target: "z", value: 4 },
    ];
    const list = nodes({ a: [0, 5], b: [0, 9], c: [0, 4], x: [1, 9], y: [1, 5], z: [1, 4] });
    const order = orderFlow(list, flows);
    expect(flowCrossings(list, flows, order)).toBe(0);
    expect([...orderFlow(list, flows)]).toEqual([...order]);
  });

  it("puts each node in the column of the longest path to it, and a node nothing leaves in the last", () => {
    expect(Object.fromEntries(flowDepths(tangled.links))).toEqual({ A: 0, B: 0, C: 0, X: 1, Y: 1, Z: 1, P: 2, Q: 2 });
    expect(flowDepths([{ source: "a", target: "end", value: 1 }, { source: "a", target: "b", value: 1 }, { source: "b", target: "c", value: 1 }]).get("end")).toBe(2);
  });
});

import { describe, expect, it } from "vitest";
import { appTool } from "./app-tool.js";
import { type ModelChunk, type ModelMessage, toolCallingAgent } from "./tools.js";

const check = (app: unknown) => {
  const pages = (app as { pages?: { route: string }[] }).pages ?? [];
  return pages.some((p) => p.route === "/") ? [] : [{ path: "/pages", message: 'An app opens on "/": give one page that route.' }];
};

describe("appTool", () => {
  it("returns every problem to the model, and keeps only an app with none", async () => {
    const kept: unknown[] = [];
    const seen: ModelMessage[][] = [];
    const replies: ModelChunk[][] = [
      [{ type: "tool_call", call: { id: "1", name: "write_app", input: { app: { id: "a", pages: [{ route: "/home" }] } } } }],
      [{ type: "tool_call", call: { id: "2", name: "write_app", input: { app: { id: "a", pages: [{ route: "/" }, { route: "/orders" }] } } } }],
      [{ type: "text", delta: "Two pages: a start page and the orders." }],
    ];
    const agent = toolCallingAgent({
      system: "app prompt",
      tools: [appTool({ check, onApp: (app) => void kept.push(app) })],
      async *complete({ messages }) {
        seen.push(structuredClone(messages));
        yield* replies.shift()!;
      },
    });
    for await (const _ of agent.send({ input: { case: "text", value: "An orders app" } })) void _;
    const firstAnswer = seen[1]!.findLast((m) => m.role === "tool")!;
    expect(firstAnswer.isError).toBe(true);
    expect(firstAnswer.content).toContain('/pages: An app opens on \\"/\\"');
    const secondAnswer = seen[2]!.findLast((m) => m.role === "tool")!;
    expect(JSON.parse(secondAnswer.content)).toEqual({ kept: true, routes: ["/", "/orders"] });
    expect(kept).toHaveLength(1);
  });

  it("waits for a check that asks the data, and gives the model what it found in the same turn", async () => {
    const kept: unknown[] = [];
    const seen: ModelMessage[][] = [];
    // A check that answers later, as one that runs each query for its columns does.
    const columns = async (app: unknown) => {
      await new Promise((resolve) => setTimeout(resolve, 5));
      return (app as { rowKey?: string }).rowKey === "order_id" ? [] : [{ path: "/pages/0/page/grid/rowKey", message: '"id" is not a column of this component\'s query. Columns: order_id, amount.' }];
    };
    const replies: ModelChunk[][] = [
      [{ type: "tool_call", call: { id: "1", name: "write_app", input: { app: { id: "a", rowKey: "id" } } } }],
      [{ type: "tool_call", call: { id: "2", name: "write_app", input: { app: { id: "a", rowKey: "order_id" } } } }],
      [{ type: "text", delta: "Done." }],
    ];
    const agent = toolCallingAgent({
      system: "app prompt",
      tools: [appTool({ check: columns, onApp: (app) => void kept.push(app) })],
      async *complete({ messages }) {
        seen.push(structuredClone(messages));
        yield* replies.shift()!;
      },
    });
    for await (const _ of agent.send({ input: { case: "text", value: "An orders app" } })) void _;
    const firstAnswer = seen[1]!.findLast((m) => m.role === "tool")!;
    expect(firstAnswer.isError).toBe(true);
    expect(firstAnswer.content).toContain("/pages/0/page/grid/rowKey");
    expect(firstAnswer.content).toContain("Columns: order_id, amount.");
    expect(kept).toEqual([{ id: "a", rowKey: "order_id" }]);
  });
});

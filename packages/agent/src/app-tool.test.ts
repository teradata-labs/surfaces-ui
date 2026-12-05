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
});

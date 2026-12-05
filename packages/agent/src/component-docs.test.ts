import { describe, expect, it } from "vitest";
import { componentDocsTool } from "./component-docs.js";
import { type ModelChunk, type ModelMessage, toolCallingAgent } from "./tools.js";

const docs = (names: string[]) => names.map((n) => `### ${n}\nProps of ${n}.`).join("\n");

describe("componentDocsTool", () => {
  it("returns the docs of the components named, and lists the catalog's names in its schema", async () => {
    const tool = componentDocsTool({ names: ["Explorer", "PivotTable"], docs });
    expect(tool.name).toBe("component_docs");
    expect(tool.approval).toBeUndefined();
    expect(JSON.stringify(tool.inputSchema)).toContain('"enum":["Explorer","PivotTable"]');
    expect(await tool.run({ names: ["Explorer"] })).toBe("### Explorer\nProps of Explorer.");
    await expect(tool.run({ names: [] })).rejects.toThrow("Name one or more components.");
    await expect(tool.run({})).rejects.toThrow();
  });

  it("is read by the model in the turn before it draws", async () => {
    const seen: ModelMessage[][] = [];
    const replies: ModelChunk[][] = [
      [{ type: "tool_call", call: { id: "d", name: "component_docs", input: { names: ["Explorer"] } } }],
      [
        {
          type: "tool_call",
          call: { id: "r", name: "render_surface", input: { messages: [{ version: "1.0", createSurface: { surfaceId: "main", catalogId: "c", components: [{ id: "root", component: "Explorer" }] } }] } },
        },
      ],
      [{ type: "text", delta: "Here it is." }],
    ];
    const agent = toolCallingAgent({
      system: "trimmed prompt",
      tools: [componentDocsTool({ names: ["Explorer"], docs })],
      async *complete({ messages }) {
        seen.push(structuredClone(messages));
        yield* replies.shift()!;
      },
    });
    const events: { event: { case?: string } }[] = [];
    for await (const e of agent.send({ input: { case: "text", value: "Let me explore orders" } })) events.push(e);
    expect(seen[1]!.find((m) => m.role === "tool")!.content).toBe(JSON.stringify("### Explorer\nProps of Explorer."));
    expect(events.filter((e) => e.event.case === "surface")).toHaveLength(1);
    expect(events.at(-1)!.event.case).toBe("done");
  });
});

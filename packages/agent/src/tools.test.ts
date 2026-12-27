import { describe, expect, it } from "vitest";
import { type ModelChunk, type ModelMessage, toolCallingAgent } from "./tools.js";
import { turnText } from "./turn.js";

const collect = async <T>(items: AsyncIterable<T>) => {
  const out: T[] = [];
  for await (const item of items) out.push(item);
  return out;
};

describe("toolCallingAgent", () => {
  it("draws through render_surface, runs other tools, and hands the person's reply back with its state", async () => {
    const seen: ModelMessage[][] = [];
    const replies: ModelChunk[][] = [
      [
        { type: "tool_call", call: { id: "t1", name: "list_tables", input: {} } },
      ],
      [
        { type: "text", delta: "Pick one." },
        {
          type: "tool_call",
          call: {
            id: "t2",
            name: "render_surface",
            input: {
              messages: [
                { version: "1.0", createSurface: { surfaceId: "main", catalogId: "c", metadata: { extensions: { surfaces_expects: { choose: { type: "object", required: ["choice"] } } } } } },
                { version: "1.0", updateComponents: { surfaceId: "main", components: [{ id: "root", component: "Chips" }] } },
              ],
            },
          },
        },
      ],
      [{ type: "text", delta: "Done." }, { type: "done", model: "test-model" }],
      [{ type: "text", delta: "Got it." }],
    ];
    const agent = toolCallingAgent({
      system: "catalog prompt",
      tools: [{ name: "list_tables", description: "Tables", inputSchema: { type: "object" }, run: async () => ["orders"] }],
      complete: async function* ({ messages, tools }) {
        seen.push(structuredClone(messages));
        expect(tools.map((t) => t.name)).toEqual(["render_surface", "list_tables"]);
        yield* replies.shift()!;
      },
    });

    const first = await collect(agent.send({ input: { case: "text", value: "Which region?" } }));
    expect(first.filter((e) => e.event.case === "surface")).toHaveLength(2);
    expect(first.some((e) => e.event.case === "step" && e.event.value.status === 2)).toBe(true);
    const done = first.at(-1)!;
    expect(done.event.case).toBe("done");
    const sessionId = done.event.case === "done" ? done.event.value.sessionId : "";
    expect(done.event.case === "done" && done.event.value.generatedBy).toBe("test-model");
    expect(seen[1]!.find((m) => m.role === "tool")!.content).toBe('["orders"]');

    await collect(
      agent.send({
        sessionId,
        input: { case: "action", value: { name: "choose", surfaceId: "main", sourceComponentId: "root", context: { choice: "Europe" } } },
        surfaces: [{ surfaceId: "main", dataModel: { note: "urgent" }, controls: { grid: { sorts: [{ column: "amount", desc: true }] } }, expects: [{ event: "choose", schema: { type: "object" } }] }],
        surfaceErrors: [{ surfaceId: "main", code: "VALIDATION_FAILED", path: "/root/values", message: "Required" }],
      }),
    );
    const last = seen.at(-1)!.at(-1)!;
    expect(last.role).toBe("user");
    expect(last.content).toContain('"choose"');
    expect(last.content).toContain('{"choice":"Europe"}');
    expect(last.content).toContain('"grid" controls {"sorts":[{"column":"amount","desc":true}]}');
    expect(last.content).toContain("VALIDATION_FAILED");
    expect(seen.at(-1)![0]).toEqual({ role: "system", content: "catalog prompt" });
  });

  it("stops a turn that never ends", async () => {
    const agent = toolCallingAgent({
      system: "",
      maxSteps: 2,
      complete: async function* () {
        yield { type: "tool_call", call: { id: "x", name: "missing", input: {} } } as ModelChunk;
      },
    });
    const events = await collect(agent.send({ input: { case: "text", value: "hi" } }));
    expect(events.at(-1)!.event.case).toBe("error");
  });
});

describe("turnText", () => {
  it("says only what the turn carries", () => {
    expect(turnText({ input: { case: "text", value: "hello" } })).toBe("hello");
  });
});

describe("toolCallingAgent checkSurface", () => {
  it("returns catalog problems to the model in the same turn instead of drawing a broken message", async () => {
    const { toolCallingAgent } = await import("./tools.js");
    const seen: string[] = [];
    let call = 0;
    const agent = toolCallingAgent({
      system: "s",
      checkSurface: (m) => ((m as Record<string, unknown>).createSurface ? [] : [{ path: "/", message: "Expected one of createSurface" }]),
      async *complete({ messages }) {
        seen.push(messages.at(-1)!.content);
        if (call++ === 0) {
          yield { type: "tool_call", call: { id: "1", name: "render_surface", input: { messages: [{ catalogId: "x" }] } } };
          yield { type: "done" };
        } else if (call === 2) {
          yield { type: "tool_call", call: { id: "2", name: "render_surface", input: { messages: [{ version: "1.0", createSurface: { surfaceId: "main", catalogId: "x" } }] } } };
          yield { type: "done" };
        } else yield { type: "done" };
      },
    });
    const kinds: string[] = [];
    for await (const e of agent.send({ input: { case: "text", value: "draw" } })) kinds.push(e.event.case ?? "");
    expect(kinds.filter((k) => k === "surface")).toHaveLength(1);
    expect(seen[1]).toContain("Expected one of createSurface");
  });
});

describe("an agent that does not draw", () => {
  it("is not offered render_surface, and is told so when it calls it anyway", async () => {
    const seen: ModelMessage[][] = [];
    const replies: ModelChunk[][] = [[{ type: "tool_call", call: { id: "t1", name: "render_surface", input: { messages: [{ version: "1.0", deleteSurface: { surfaceId: "main" } }] } } }], [{ type: "text", delta: "In words." }]];
    const agent = toolCallingAgent({
      system: "s",
      draws: false,
      complete: async function* ({ messages, tools }) {
        expect(tools).toEqual([]);
        seen.push(structuredClone(messages));
        yield* replies.shift()!;
      },
    });
    const events = await collect(agent.send({ input: { case: "text", value: "x" } }));
    expect(events.some((e) => e.event.case === "surface")).toBe(false);
    expect(seen[1]!.at(-1)).toMatchObject({ role: "tool", toolCallId: "t1", isError: true });
  });
});

describe("render_surface input that is not quite the list it asks for", () => {
  const message = { version: "1.0", updateComponents: { surfaceId: "main", components: [{ id: "root", component: "Text", text: "Orders" }] } };
  /** One call with this input; what was drawn, and what the model was told. */
  async function call(input: unknown, repairs?: { code: "stray_closer"; message: string; where: string }[]) {
    const told: string[] = [];
    let step = 0;
    const agent = toolCallingAgent({
      system: "s",
      async *complete({ messages }) {
        const last = messages.at(-1)!;
        if (last.role === "tool") told.push(last.content);
        if (step++ === 0) yield { type: "tool_call", call: { id: "c", name: "render_surface", input, ...(repairs ? { repairs } : {}) } };
        yield { type: "done" };
      },
    });
    const events = await collect(agent.send({ input: { case: "text", value: "go" } }));
    return { drawn: events.filter((e) => e.event.case === "surface").map((e) => e.event.value), told };
  }

  it("takes one message as a list of one, and JSON in a string as the list it holds, and tells the model", async () => {
    const one = await call({ messages: message });
    expect(one.drawn).toEqual([message]);
    expect(JSON.parse(one.told[0]!)).toMatchObject({ drawn: 1, repaired: [expect.stringMatching(/not a list/)] });
    const text = await call({ messages: JSON.stringify([message]) + "}" });
    expect(text.drawn).toEqual([message]);
    expect(JSON.parse(text.told[0]!).repaired).toHaveLength(2);
  });

  it("tells the model what an adapter put right in the call's arguments", async () => {
    const made = await call({ messages: [message] }, [{ code: "stray_closer", message: "A closing } with nothing open to close was left out (line 1).", where: "line 1" }]);
    expect(made.drawn).toEqual([message]);
    expect(JSON.parse(made.told[0]!).repaired[0]).toMatch(/A closing } with nothing open/);
  });

  it("refuses what is neither, as it did, and says what was unreadable in a string", async () => {
    const none = await call({ messages: 42 });
    expect(none.drawn).toEqual([]);
    expect(JSON.parse(none.told[0]!).error).toMatch(/needs `messages`/);
    const broken = await call({ messages: '{"version": "1.0", "updateComponents": {"surfaceId": "main"' });
    expect(broken.drawn).toEqual([]);
    expect(JSON.parse(broken.told[0]!).refused[0].message).toMatch(/never closed/);
  });
});

import { describe, expect, it } from "vitest";
import { withInstead } from "./instead.js";
import { toolCallingAgent } from "./tools.js";

const message = { version: "1.0", updateComponents: { surfaceId: "s", components: [{ id: "root", component: "Row", children: ["i", "j"] }, { id: "i", component: "Icon", name: "trash" }, { id: "j", component: "Icon", name: "bin" }] } };
const instead = (id: string) => ({ id, component: "Text", text: "" });
const issue = (n: number, id?: string) => ({ path: `/updateComponents/components/${n}/name`, message: "There is no icon.", ...(id ? { instead: instead(id) } : {}) });

describe("withInstead", () => {
  it("puts each stand-in in its place and changes nothing else, the message given included", () => {
    const before = JSON.stringify(message);
    const drawn = withInstead(message, [issue(1, "i"), issue(2, "j")])!;
    expect(drawn.updateComponents.components).toEqual([message.updateComponents.components[0], instead("i"), instead("j")]);
    expect(JSON.stringify(message)).toBe(before);
    expect(withInstead(message, [])).toBe(message);
  });

  it("refuses the whole message when anything wrong with it has no stand-in, or is not where a component is", () => {
    expect(withInstead(message, [issue(1, "i"), issue(0)])).toBeUndefined();
    expect(withInstead(message, [{ path: "/version", message: "x", instead: instead("i") }])).toBeUndefined();
    expect(withInstead(message, [issue(9, "i")])).toBeUndefined();
  });
});

describe("toolCallingAgent with a stand-in", () => {
  it("draws the rest and tells the model in the same turn", async () => {
    const seen: string[] = [];
    const agent = toolCallingAgent({
      system: "",
      checkSurface: () => [issue(1, "i")],
      async *complete({ messages }) {
        seen.push(messages.at(-1)!.content);
        if (seen.length === 1) yield { type: "tool_call", call: { id: "1", name: "render_surface", input: { messages: [message] } } };
        yield { type: "done" };
      },
    });
    const drawn: unknown[] = [];
    for await (const { event } of agent.send({ input: { case: "text", value: "draw" } })) if (event.case === "surface") drawn.push(event.value);
    expect(drawn).toHaveLength(1);
    expect(JSON.stringify(drawn)).not.toContain("trash");
    const result = JSON.parse(seen[1]!) as Record<string, unknown>;
    expect(result.drawn).toBe(1);
    expect(result.left_out).toEqual([{ index: 0, path: "/updateComponents/components/1/name", message: "There is no icon." }]);
    expect(result.refused).toBeUndefined();
  });
});

describe("withInstead and a reply contract that cannot be read", () => {
  const created = { version: "1.0", createSurface: { surfaceId: "s", catalogId: "c", components: [], metadata: { extensions: { surfaces_expects: { approve: { bad: true }, other: { type: "object" } } } } } };

  it("draws the page without that one contract", () => {
    const drawn = withInstead(created, [{ path: "/createSurface/metadata/extensions/surfaces_expects/approve", message: "Not a usable JSON Schema", dropped: true }])!;
    expect(drawn.createSurface.metadata.extensions.surfaces_expects).toEqual({ other: { type: "object" } });
    expect(created.createSurface.metadata.extensions.surfaces_expects.approve).toBeDefined();
  });

  it("still refuses a message with a problem that is neither", () => {
    expect(withInstead(created, [{ path: "/createSurface/catalogId", message: "No." }])).toBeUndefined();
  });
});

describe("withInstead and a theme request with something wrong in it", () => {
  const created = (theme: unknown) => ({ version: "1.0", createSurface: { surfaceId: "s", catalogId: "c", components: [], metadata: { extensions: { surfaces_theme: theme } } } });
  const issue = (instead: Record<string, unknown>) => [{ path: "/createSurface/metadata/extensions/surfaces_theme", message: "The layout must be one of dashboard, editorial, landing.", dropped: true, instead }];

  it("draws the page with the part of the request that can be applied", () => {
    const drawn = withInstead(created({ preset: "Ink", layout: "wide" }), issue({ preset: "Ink" }))!;
    expect(drawn.createSurface.metadata.extensions.surfaces_theme).toEqual({ preset: "Ink" });
  });

  it("draws it with no theme when none of it can be", () => {
    const drawn = withInstead(created("dark"), issue({}))!;
    expect(drawn.createSurface.metadata.extensions).toEqual({});
  });
});

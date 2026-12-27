// @vitest-environment jsdom
import { type SendInit, agentEvent, extractSurfaces, scriptedAgent, turnText } from "@surfaces-ui/agent";
import { A2UI_VERSION, analyticsCatalog } from "@surfaces-ui/spec";
import { act, renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { useChat } from "./index.js";

const v = A2UI_VERSION;
const create = { version: v, createSurface: { surfaceId: "main", catalogId: analyticsCatalog.id } };
const root = (component: Record<string, unknown>) => ({ version: v, updateComponents: { surfaceId: "main", components: [{ id: "root", ...component }] } });
const goodRoot = (text: string) => root({ component: "Text", text });
const badRoot = root({ component: "Text", variant: "banner" });

describe("useChat asks again once by default", () => {
  const drawn = (result: { current: ReturnType<typeof useChat> }) => Object.values(result.current.thread.surfaces).map((s) => s.components.root?.text);

  it("draws only the corrected reply, keeps what happened on the message, and sends the problems verbatim", async () => {
    const seen: SendInit[] = [];
    const agent = scriptedAgent((request, turn) => {
      seen.push(request);
      return turn === 0
        ? [agentEvent.text("Here it is."), agentEvent.surface(create), agentEvent.surface(badRoot as never), agentEvent.done("s1", "m")]
        : [agentEvent.surface(create), agentEvent.surface(goodRoot("Fixed") as never), agentEvent.done("s1", "m")];
    });
    const { result } = renderHook(() => useChat(agent, { catalog: analyticsCatalog }));
    act(() => result.current.send("show it"));
    await waitFor(() => expect(result.current.thread.status).toBe("idle"));
    expect(drawn(result)).toEqual(["Fixed"]);
    expect(seen).toHaveLength(2);
    expect(seen[1]!.surfaceErrors?.[0]).toMatchObject({ surfaceId: "main", code: "VALIDATION_FAILED" });
    expect(seen[1]!.surfaceErrors?.[0]!.message).toMatch(/Expected text/);
    const reply = result.current.thread.messages.at(-1)!;
    expect(reply.repairs?.map((r) => r.kind)).toEqual(["retry", "retried"]);
    expect(reply.repairs![1]!.cleared.length).toBeGreaterThan(0);
    expect(reply.repairs![1]!.notes).toEqual([]);
    expect(reply.parts.filter((p) => p.kind === "error")).toEqual([]);
    // One surface in the reply: the corrected one stands where the failed one was.
    expect(reply.parts.filter((p) => p.kind === "surface")).toHaveLength(1);
  });

  it("draws a surface while the agent is still writing it,", async () => {
    let release = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    const agent = {
      async *send(_request: SendInit) {
        yield agentEvent.surface(create);
        yield agentEvent.surface(goodRoot("Streaming") as never);
        await gate;
        yield agentEvent.done("s1", "m");
      },
    };
    const { result } = renderHook(() => useChat(agent as never, { catalog: analyticsCatalog }));
    act(() => result.current.send("show it"));
    await waitFor(() => expect(drawn(result)).toEqual(["Streaming"]));
    expect(result.current.thread.status).toBe("streaming");
    release();
    await waitFor(() => expect(result.current.thread.status).toBe("idle"));
    expect(drawn(result)).toEqual(["Streaming"]);
  });

  it("maxRepairs: 0 turns it off: the first reply is drawn as it was, problems and all", async () => {
    const seen: SendInit[] = [];
    const agent = scriptedAgent((request) => (seen.push(request), [agentEvent.surface(create), agentEvent.surface(badRoot as never), agentEvent.done("s1", "m")]));
    const { result } = renderHook(() => useChat(agent, { catalog: analyticsCatalog, maxRepairs: 0 }));
    act(() => result.current.send("show it"));
    await waitFor(() => expect(result.current.thread.status).toBe("idle"));
    expect(seen).toHaveLength(1);
    expect(result.current.thread.messages.at(-1)!.repairs).toBeUndefined();
    expect(Object.keys(result.current.thread.surfaces)).toHaveLength(1);
  });

  it("tells the agent on the next turn how a reply it wrote was repaired to be read, under its own heading, once", async () => {
    const seen: SendInit[] = [];
    const fenced = `\`\`\`a2ui\n${JSON.stringify(create)}\n${JSON.stringify(goodRoot("Hello"))}}\n\`\`\`\n`;
    const agent = scriptedAgent((request, turn) => {
      seen.push(request);
      return extractSurfaces(
        (async function* () {
          yield agentEvent.text(turn === 0 ? fenced : "Ok.");
          yield agentEvent.done("s1", "m");
        })(),
      ) as never;
    });
    const { result } = renderHook(() => useChat(agent, { catalog: analyticsCatalog }));
    act(() => result.current.send("show it"));
    await waitFor(() => expect(result.current.thread.status).toBe("idle"));
    expect(seen).toHaveLength(1);
    expect(drawn(result)).toEqual(["Hello"]);
    expect(result.current.thread.messages.at(-1)!.repairs?.map((r) => r.kind)).toEqual(["read"]);
    act(() => result.current.send("and now?"));
    await waitFor(() => expect(seen).toHaveLength(2));
    await waitFor(() => expect(result.current.thread.status).toBe("idle"));
    const text = turnText(seen[1]!);
    expect(text).toContain("Your last reply was repaired (it was read as below; write it correctly next time):");
    expect(text).toMatch(/- A closing } with nothing open to close was left out/);
    act(() => result.current.send("third"));
    await waitFor(() => expect(seen).toHaveLength(3));
    expect(turnText(seen[2]!)).not.toContain("was repaired");
  });
});

describe("usePageStudio asks again once by default", () => {
  const page = { id: "p", title: "P", catalogId: analyticsCatalog.id, components: [{ id: "root", component: "Column", children: [] }] };
  const edit = (components: Record<string, unknown>[]) => agentEvent.surface({ version: v, updateComponents: { surfaceId: "p", components } } as never);

  it("applies only the corrected reply and marks the change as corrected", async () => {
    const { usePageStudio } = await import("./index.js");
    const seen: SendInit[] = [];
    const agent = scriptedAgent((request, turn) => {
      seen.push(request);
      return turn === 0
        ? [edit([{ id: "root", component: "Column", children: ["n"] }, { id: "n", component: "Text" }]), agentEvent.done("s", "m")]
        : [edit([{ id: "root", component: "Column", children: ["n"] }, { id: "n", component: "Text", text: "Hello" }]), agentEvent.done("s", "m")];
    });
    const { result } = renderHook(() => usePageStudio(agent as never, page));
    await act(() => result.current.instruct("add a note"));
    expect(seen).toHaveLength(2);
    expect(result.current.page.components).toContainEqual({ id: "n", component: "Text", text: "Hello" });
    expect(result.current.changes).toHaveLength(1);
    expect(result.current.changes[0]).toMatchObject({ applied: 2, rejected: [], corrected: true });
  });

  it("does not ask again with maxRepairs 0", async () => {
    const { usePageStudio } = await import("./index.js");
    let calls = 0;
    const agent = scriptedAgent(() => (calls++, [edit([{ id: "root", component: "Column", children: ["n"] }, { id: "n", component: "Text" }]), agentEvent.done("s", "m")]));
    const { result } = renderHook(() => usePageStudio(agent as never, page, analyticsCatalog, { maxRepairs: 0 }));
    await act(() => result.current.instruct("add a note"));
    expect(calls).toBe(1);
    expect(result.current.changes[0]!.corrected).toBeUndefined();
  });
});

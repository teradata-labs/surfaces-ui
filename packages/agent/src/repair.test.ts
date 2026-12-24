import { describe, expect, it } from "vitest";
import { type AgentEvent, type SendInit, agentEvent, extractSurfaces, scriptedAgent, toolCallingAgent, turnText, withRepair } from "./index.js";
import { UNREAD_SURFACE } from "./fences.js";
import { REPAIR_REQUEST, replyProblems } from "./repair.js";

/** A catalog that knows one component and one rule: Text needs `text`. */
const catalog = {
  validateMessage(message: unknown) {
    const components = ((message as { updateComponents?: { components?: { component?: string; text?: unknown }[] } }).updateComponents?.components ?? []) as { component?: string; text?: unknown }[];
    return components.flatMap((c, i) => (c.component !== "Text" || c.text === undefined ? [{ path: `/updateComponents/components/${i}/text`, message: "text is required." }] : []));
  },
};
const good = (text = "Orders") => ({ version: "1.0", updateComponents: { surfaceId: "main", components: [{ id: "root", component: "Text", text }] } });
const bad = { version: "1.0", updateComponents: { surfaceId: "main", components: [{ id: "root", component: "Text" }] } };
const say = (text: string, ...surfaces: object[]) => [agentEvent.text(text), ...surfaces.map((s) => agentEvent.surface(s as never)), agentEvent.usage({ inputTokens: 100n, outputTokens: 10n, costUsd: 0.01 }), agentEvent.done("s1", "model-x")];
const ask = (text = "show orders"): SendInit => ({ input: { case: "text", value: text } });

async function collect(stream: AsyncIterable<AgentEvent>) {
  const out: AgentEvent[] = [];
  for await (const next of stream) out.push(next);
  return out;
}
const names = (events: AgentEvent[]) => events.map((e) => (e.event.case === "repair" ? `repair:${e.event.value.kind}` : e.event.case === "surface" ? `surface:${(e.event.value as { updateComponents?: { components: { text?: string }[] } }).updateComponents?.components[0]?.text ?? "none"}` : (e.event.case ?? "?")));

describe("withRepair", () => {
  it("passes a reply that is fine straight through, with one call", async () => {
    const seen: SendInit[] = [];
    const agent = withRepair(scriptedAgent((request) => (seen.push(request), say("Here.", good()))), { catalog });
    expect(names(await collect(agent.send(ask())))).toEqual(["text", "surface:Orders", "usage", "done"]);
    expect(seen).toHaveLength(1);
  });

  it("asks once more with the problems, draws the failed one as it streams, then the corrected one, and sums usage", async () => {
    const seen: SendInit[] = [];
    const agent = withRepair(
      scriptedAgent((request, turn) => {
        seen.push(request);
        return turn === 0 ? say("Here is the page.", bad) : say("Fixed it.", good("Fixed"));
      }),
      { catalog },
    );
    const events = await collect(agent.send({ ...ask(), sessionId: "s1", agentId: "analyst" }));
    // One visible reply: the surface streams as it arrives, the repair call's corrected one follows it, its own words are dropped, and the turn ends once.
    expect(names(events)).toEqual(["text", "surface:none", "usage", "repair:retry", "surface:Fixed", "usage", "repair:retried", "done"]);
    expect(events.filter((e) => e.event.case === "text").map((e) => (e.event.value as { delta: string }).delta)).toEqual(["Here is the page."]);
    // The second call is the same conversation with the problems as the surface errors turnText writes, verbatim.
    expect(seen).toHaveLength(2);
    expect(seen[1]).toMatchObject({ sessionId: "s1", agentId: "analyst", input: { case: "text", value: REPAIR_REQUEST } });
    expect(seen[1]!.surfaceErrors).toEqual([{ surfaceId: "main", code: "VALIDATION_FAILED", path: "/updateComponents/components/0/text", message: "text is required." }]);
    const told = turnText(seen[1]!);
    expect(told).toContain("Problems with surfaces you drew (fix them with a new message):");
    expect(told).toContain('- VALIDATION_FAILED on "main" at /updateComponents/components/0/text: text is required.');
    // The events say what was sent and what changed.
    const retry = events.find((e) => e.event.case === "repair" && e.event.value.kind === "retry")!.event.value as { attempt: number; notes: { code: string; message: string; where: string }[] };
    expect(retry.attempt).toBe(1);
    expect(retry.notes[0]).toMatchObject({ code: "VALIDATION_FAILED", message: "text is required." });
    const retried = events.find((e) => e.event.case === "repair" && e.event.value.kind === "retried")!.event.value as { notes: unknown[]; cleared: { message: string }[] };
    expect(retried.notes).toEqual([]);
    expect(retried.cleared.map((c) => c.message)).toEqual(["text is required."]);
    // Usage counts both calls.
    const usage = events.filter((e) => e.event.case === "usage").map((e) => e.event.value as { inputTokens: bigint; outputTokens: bigint; costUsd?: number });
    expect(usage.map((u) => [u.inputTokens, u.outputTokens])).toEqual([[100n, 10n], [200n, 20n]]);
    expect(usage[1]!.costUsd).toBeCloseTo(0.02);
    expect(events.at(-1)!.event.case).toBe("done");
  });

  it("stops after the last repair call and lets what it made go the way it always did, with a repair event for what still stands", async () => {
    const seen: SendInit[] = [];
    const agent = withRepair(scriptedAgent((request) => (seen.push(request), say("Trying.", bad))), { catalog });
    const events = await collect(agent.send(ask()));
    expect(seen).toHaveLength(2);
    expect(names(events)).toEqual(["text", "surface:none", "usage", "repair:retry", "surface:none", "usage", "repair:retried", "done"]);
    const retried = events.find((e) => e.event.case === "repair" && e.event.value.kind === "retried")!.event.value as { notes: { message: string }[]; cleared: unknown[] };
    expect(retried.notes.map((n) => n.message)).toEqual(["text is required."]);
    expect(retried.cleared).toEqual([]);
  });

  it("maxRepairs sets the number of repair calls: 0 is off, and it never exceeds 3", async () => {
    const make = (maxRepairs: number) => {
      let calls = 0;
      const agent = withRepair(scriptedAgent(() => (calls++, say("x", bad))), { catalog, maxRepairs });
      return { agent, calls: () => calls };
    };
    const off = make(0);
    await collect(off.agent.send(ask()));
    expect(off.calls()).toBe(1);
    const base = scriptedAgent(() => say("x", bad));
    expect(withRepair(base, { catalog, maxRepairs: 0 })).toBe(base);
    const two = make(2);
    await collect(two.agent.send(ask()));
    expect(two.calls()).toBe(3);
    const lots = make(50);
    await collect(lots.agent.send(ask()));
    expect(lots.calls()).toBe(4);
  });

  it("does not ask again when the turn was stopped, failed or is waiting on a person", async () => {
    const run = async (script: (n: number) => AgentEvent[], signal?: AbortSignal) => {
      let calls = 0;
      const agent = withRepair(scriptedAgent(() => script(calls++)), { catalog });
      await collect(agent.send(ask(), signal ? { signal } : undefined));
      return calls;
    };
    expect(await run(() => [agentEvent.surface(bad as never), agentEvent.error("UNAVAILABLE", "down"), agentEvent.done("s", "m")])).toBe(1);
    expect(await run(() => [agentEvent.surface(bad as never), agentEvent.approval({ id: "a", title: "Run?" } as never), agentEvent.done("s", "m")])).toBe(1);
    const controller = new AbortController();
    controller.abort();
    expect(await run(() => say("x", bad), controller.signal)).toBe(1);
    // A reply that never ended is not judged.
    expect(await run(() => [agentEvent.surface(bad as never)])).toBe(1);
  });

  it("gives the failed attempt's surfaces back when the repair call itself fails", async () => {
    const agent = withRepair(scriptedAgent((_, turn) => (turn === 0 ? say("Here.", bad) : [agentEvent.error("UNAVAILABLE", "down")])), { catalog });
    expect(names(await collect(agent.send(ask())))).toEqual(["text", "surface:none", "usage", "repair:retry", "error", "done"]);
  });

  it("keeps the session of a first turn for the repair call, and a repair call that writes first has its words used", async () => {
    const seen: SendInit[] = [];
    const agent = withRepair(scriptedAgent((request, turn) => (seen.push(request), turn === 0 ? [agentEvent.surface(bad as never), agentEvent.done("new-session", "m")] : say("Here is the page.", good()))), { catalog });
    const events = await collect(agent.send(ask()));
    expect(seen[1]!.sessionId).toBe("new-session");
    expect(events.filter((e) => e.event.case === "text")).toHaveLength(1);
  });

  it("answers describeAgents when the agent does", async () => {
    const base = Object.assign(scriptedAgent(() => say("x", good())), { describeAgents: async () => ({ agents: [] }) as never });
    expect(await withRepair(base, { catalog }).describeAgents()).toEqual({ agents: [] });
  });
});

describe("withRepair keeps surfaces streaming", () => {
  const create = (text?: string, id = "main") => ({ version: "1.0", createSurface: { surfaceId: id, catalogId: "urn:test", components: [text === undefined ? { id: "root", component: "Text" } : { id: "root", component: "Text", text }] } });
  const validateCreate = {
    validateMessage(message: unknown) {
      const components = ((message as { createSurface?: { components?: { component?: string; text?: unknown }[] } }).createSurface?.components ?? []) as { text?: unknown }[];
      return components.flatMap((c, i) => (c.text === undefined ? [{ path: `/createSurface/components/${i}/text`, message: "text is required." }] : []));
    },
  };
  const kinds = (events: AgentEvent[]) => events.filter((e) => e.event.case === "surface").map((e) => Object.keys(e.event.value as object).filter((k) => k !== "version")[0]);

  it("passes every surface through the moment it arrives, before the turn is done", async () => {
    const log: string[] = [];
    const agent = withRepair(
      {
        async *send(_request?: unknown) {
          yield agentEvent.surface(create("A") as never);
          log.push("sent first");
          yield agentEvent.surface(create("B", "second") as never);
          log.push("sent second");
          yield agentEvent.done("s", "m");
        },
      },
      { catalog: validateCreate },
    );
    for await (const next of agent.send(ask())) if (next.event.case === "surface") log.push("saw surface");
    expect(log).toEqual(["saw surface", "sent first", "saw surface", "sent second"]);
  });

  it("clears the surface the failed attempt created before drawing the corrected one, once, and leaves other surfaces alone", async () => {
    const agent = withRepair(scriptedAgent((_, turn) => (turn === 0 ? say("x", create(undefined), create("Kept", "other")) : say("y", create("Fixed")))), { catalog: validateCreate });
    const events = await collect(agent.send(ask()));
    expect(kinds(events)).toEqual(["createSurface", "createSurface", "deleteSurface", "createSurface"]);
    const surfaces = events.filter((e) => e.event.case === "surface").map((e) => e.event.value as { deleteSurface?: { surfaceId: string } });
    expect(surfaces[2]!.deleteSurface).toEqual({ surfaceId: "main" });
  });

  it("sends no delete when the repair call only resends components, or draws a surface the first did not", async () => {
    const update = { version: "1.0", updateComponents: { surfaceId: "main", components: [{ id: "root", component: "Text", text: "Fixed" }] } };
    const first = withRepair(scriptedAgent((_, turn) => (turn === 0 ? say("x", create(undefined)) : say("y", update))), { catalog: validateCreate });
    expect(kinds(await collect(first.send(ask())))).toEqual(["createSurface", "updateComponents"]);
    const other = withRepair(scriptedAgent((_, turn) => (turn === 0 ? say("x", create(undefined)) : say("y", create("Fixed", "elsewhere")))), { catalog: validateCreate });
    expect(kinds(await collect(other.send(ask())))).toEqual(["createSurface", "createSurface"]);
  });

  it("holds an error about an unreadable block until the last attempt, and drops it when the correction came", async () => {
    const unread = () => agentEvent.error(UNREAD_SURFACE, "A block could not be read.");
    const fixed = withRepair(scriptedAgent((_, turn) => (turn === 0 ? [agentEvent.text("x"), unread(), agentEvent.done("s", "m")] : say("y", create("Fixed")))), { catalog: validateCreate });
    expect((await collect(fixed.send(ask()))).filter((e) => e.event.case === "error")).toHaveLength(0);
    const still = withRepair(scriptedAgent((_, turn) => [agentEvent.text("x"), unread(), agentEvent.done("s", "m" + turn)]), { catalog: validateCreate });
    expect((await collect(still.send(ask()))).filter((e) => e.event.case === "error")).toHaveLength(1);
  });
});

describe("what is read and forgiven needs no second call, but is told on the next turn", () => {
  const fence = (lines: string) => `Here.\n\`\`\`a2ui\n${lines}\n\`\`\`\n`;
  const textAgent = (replies: string[], seen: SendInit[] = []) =>
    scriptedAgent((request, turn) => {
      seen.push(request);
      return extractSurfaces(
        (async function* () {
          yield agentEvent.text(replies[Math.min(turn, replies.length - 1)]!);
          yield agentEvent.done("s", "m");
        })(),
      ) as never;
    });

  it("a stray closing brace is repaired as it is read: one call, the surface drawn, a read event, and a note for the next turn", async () => {
    const agent = withRepair(textAgent([fence(JSON.stringify(good()) + "}")]), { catalog });
    const events = await collect(agent.send(ask()));
    expect(names(events)).toEqual(["text", "surface:Orders", "repair:read", "done"]);
    const read = events.find((e) => e.event.case === "repair")!.event.value as { notes: { code: string; message: string; where: string }[] };
    expect(read.notes.map((n) => n.code)).toEqual(["stray_closer"]);
    // The next turn tells the agent, under its own heading, one line each.
    const next = turnText({ input: { case: "text", value: "go on" }, surfaces: [{ surfaceId: "main", activity: read.notes.map((n) => ({ componentId: n.where, kind: `repair.${n.code}`, summary: n.message, at: "" })) }] });
    expect(next).toContain("Your last reply was repaired (it was read as below; write it correctly next time):");
    expect(next).toMatch(/- A closing } with nothing open to close was left out/);
    expect(next).not.toContain("Since your last reply the person did");
  });

  it("an unreadable block is a problem the agent is asked about once, and the second reply stands for the first", async () => {
    const seen: SendInit[] = [];
    const broken = fence(JSON.stringify(good()).slice(0, -1));
    const agent = withRepair(textAgent([broken, fence(JSON.stringify(good("Second")))], seen), { catalog });
    const events = await collect(agent.send(ask()));
    expect(names(events)).toEqual(["text", "repair:retry", "surface:Second", "repair:retried", "done"]);
    expect(seen).toHaveLength(2);
    expect(turnText(seen[1]!)).toMatch(/never closed/);
  });

  it("a reply with a repair and a refusal tells the repair call what was repaired too", async () => {
    const seen: SendInit[] = [];
    const first = fence(JSON.stringify(bad) + "}");
    const agent = withRepair(textAgent([first, fence(JSON.stringify(good()))], seen), { catalog });
    await collect(agent.send(ask()));
    const told = turnText(seen[1]!);
    expect(told).toContain("Your last reply was repaired");
    expect(told).toContain("text is required.");
  });
});

describe("the tool-calling path", () => {
  const complete = (calls: { messages: unknown[] }[], seen: { content: string; role: string }[][] = []) => {
    let step = 0;
    return async function* ({ messages }: { messages: { content: string; role: string }[] }) {
      seen.push(messages.map((m) => ({ role: m.role, content: m.content })));
      const call = calls[Math.min(step++, calls.length - 1)]!;
      yield { type: "tool_call" as const, call: { id: `c${step}`, name: "render_surface", input: call } };
      yield { type: "done" as const };
    };
  };
  const text = async function* () {
    yield { type: "text" as const, delta: "Done." };
    yield { type: "done" as const };
  };

  it("with checkSurface the model is corrected inside the turn, so nothing is left to repair", async () => {
    let step = 0;
    const agent = toolCallingAgent({
      system: "s",
      checkSurface: (m) => catalog.validateMessage(m),
      async *complete(request) {
        step++;
        if (step === 1) yield { type: "tool_call", call: { id: "1", name: "render_surface", input: { messages: [bad] } } };
        else if (step === 2) yield { type: "tool_call", call: { id: "2", name: "render_surface", input: { messages: [good()] } } };
        else yield* text();
        yield { type: "done" };
        void request;
      },
    });
    const events = await collect(withRepair(agent, { catalog }).send(ask()));
    // The tool path corrects in the turn, so nothing refused reaches the wrapper.
    expect(names(events)).toEqual(["surface:Orders", "text", "done"]);
    expect(step).toBe(3);
  });

  it("without it, the surfaces the model sent are checked after the turn and the model is asked once more in the same session", async () => {
    const seen: { content: string; role: string }[][] = [];
    const sent = [{ messages: [bad] }, { messages: [good("Second")] }];
    let round = 0;
    const agent = toolCallingAgent({
      system: "s",
      async *complete(request) {
        const messages = request.messages as { content: string; role: string }[];
        seen.push(messages.map((m) => ({ role: m.role, content: m.content })));
        const last = messages.at(-1)!;
        // A tool result closes a step; a user message begins one.
        if (last.role === "user") yield { type: "tool_call", call: { id: `c${round}`, name: "render_surface", input: sent[Math.min(round++, 1)] } };
        else yield* text();
        yield { type: "done" };
      },
    });
    const events = await collect(withRepair(agent, { catalog }).send(ask()));
    expect(names(events)).toContain("repair:retry");
    expect(names(events).filter((n) => n.startsWith("surface:"))).toEqual(["surface:none", "surface:Second"]);
    const users = seen.flat().filter((m) => m.role === "user").map((m) => m.content);
    expect(users.at(-1)).toContain(REPAIR_REQUEST);
    expect(users.at(-1)).toContain("text is required.");
  });
});

describe("replyProblems", () => {
  it("leaves out a problem that carries what to draw instead, which the host draws and reports", () => {
    const issues = { validateMessage: () => [{ path: "/updateComponents/components/0/icon", message: "no such icon", instead: { id: "x", component: "Text", text: "" } }] };
    expect(replyProblems([good()], [], issues)).toEqual([]);
  });
});

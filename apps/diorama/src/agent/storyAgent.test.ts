import { type AgentEvent, type ModelChunk, type ToolCallingAgentOptions } from "@surfaces-ui/agent";
import { describe, expect, it } from "vitest";
import { directStory } from "../story/director.js";
import type { Story } from "../story/schema.js";
import { type StoryStore, modelDirector, scriptedDirector } from "./storyAgent.js";

function memoryStore(initial?: Story): StoryStore & { notes: string[] } {
  let story = initial;
  const notes: string[] = [];
  return { notes, get: () => story, set: (next, note) => { story = next; notes.push(note); } };
}

async function turn(agent: { send: (r: { input: { case: "text"; value: string } }) => AsyncIterable<AgentEvent> }, text: string) {
  const events: AgentEvent[] = [];
  for await (const e of agent.send({ input: { case: "text", value: text } })) events.push(e);
  return events;
}

describe("the scripted director", () => {
  it("writes a story on the first message, edits on later ones, and says it is scripted", async () => {
    const store = memoryStore();
    const agent = scriptedDirector(store);
    const first = await turn(agent, "a bear and a fox go camping in the forest, low poly");
    expect(store.get()?.style.look).toBe("lowpoly");
    expect(first.at(-1)?.event).toMatchObject({ case: "done", value: { generatedBy: "Scripted director (no model)" } });
    await turn(agent, "make it claymation and slower");
    expect(store.get()?.style.look).toBe("clay");
    expect(store.get()?.characters[0]?.name).toBe("Bruno");
    expect(store.notes).toHaveLength(2);
    await turn(agent, "make Rue taller");
    expect(store.get()?.characters.find((c) => c.name === "Rue")?.body.height).toBeGreaterThan(1);
    expect(store.notes).toHaveLength(3);
    const lost = await turn(agent, "what is the meaning of life");
    expect(store.notes).toHaveLength(3);
    await turn(agent, "a robot on the moon");
    expect(store.get()?.characters[0]?.name).toBe("Bolt");
    expect(lost.some((e) => e.event.case === "text" && /scripted director/.test(e.event.value.delta))).toBe(true);
  });
});

describe("a model director", () => {
  it("edits through tools, and a refused edit changes nothing and goes back to the model", async () => {
    const store = memoryStore(directStory("a frog on the seaside"));
    const calls: { tools: string[] }[] = [];
    let step = 0;
    const complete: ToolCallingAgentOptions["complete"] = async function* ({ tools, messages }): AsyncIterable<ModelChunk> {
      calls.push({ tools: tools.map((t) => t.name) });
      step++;
      if (step === 1) yield { type: "tool_call", call: { id: "a", name: "edit_story", input: { edits: [{ op: "set", path: "/characters/0/body/height", value: 99 }] } } };
      else if (step === 2) {
        expect(messages.at(-1)).toMatchObject({ role: "tool", isError: true });
        yield { type: "tool_call", call: { id: "b", name: "edit_story", input: { note: "Taller frog", edits: [{ op: "set", path: "/characters/0/body/height", value: 1.5 }] } } };
      } else if (step === 3) yield { type: "tool_call", call: { id: "c", name: "check_story", input: {} } };
      else yield { type: "text", delta: "Made Ribbit taller." };
      yield { type: "done", model: "test" };
    };
    const agent = modelDirector({ complete, store, generatedBy: "test" });
    await turn(agent, "make the frog taller");
    expect(store.get()!.characters[0]!.body.height).toBe(1.5);
    expect(store.notes).toEqual(["Taller frog"]);
    expect(calls[0]!.tools).toEqual(expect.arrayContaining(["read_story", "write_story", "edit_story", "check_story"]));
  });
});

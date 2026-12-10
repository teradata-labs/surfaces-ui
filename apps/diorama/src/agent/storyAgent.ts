import { type AgentBackend, type RunnableTool, type ToolCallingAgentOptions, agentEvent, scriptedAgent, toolCallingAgent } from "@surfaces-ui/agent";
import { StepStatus } from "@surfaces-ui/proto";
import { castNamed, directEdit, directStory } from "../story/director.js";
import { type StoryEdit, applyEdits } from "../story/edit.js";
import { LOOK_INFO, THEME_INFO } from "../story/presets.js";
import { ACTIONS, FRAMINGS, MOVES, type Story, parseStory, storyDuration, storyJsonSchema } from "../story/schema.js";
import { verifyStory } from "../story/verify.js";

/**
 * Where the agent reads and writes the story. The app keeps the story (with undo); the agent only ever changes it
 * through these two calls, so a change by the agent is one step a person can undo like any other.
 */
export interface StoryStore {
  get(): Story | undefined;
  set(story: Story, note: string): void;
}

/** Optional: printability of one character, for `check_print`. */
export type PrintChecker = (characterId: string) => Promise<{ level: string; message: string }[]>;

export const STORY_TOOLS = ["read_story", "write_story", "edit_story", "check_story", "check_print"] as const;

/** The tools a model directs with. They run where the agent runs (in the page), against the store. */
export function storyTools(store: StoryStore, checkPrint?: PrintChecker): RunnableTool[] {
  const summary = (story: Story) => ({
    title: story.title,
    shots: story.shots.length,
    seconds: Math.round(storyDuration(story) * 10) / 10,
    checks: verifyStory(story).filter((c) => c.level !== "ok"),
  });
  const tools: RunnableTool[] = [
    {
      name: "read_story",
      description: "Read the story as it stands now, including any changes the person made by hand since your last turn. Read it before editing.",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      async run() {
        return store.get() ?? { empty: "No story yet: write one with write_story." };
      },
    },
    {
      name: "write_story",
      description: "Replace the whole story with a new one. Use it for a new story or a rewrite; use edit_story for changes. Returns the story's checks.",
      inputSchema: { type: "object", properties: { story: storyJsonSchema() }, required: ["story"], additionalProperties: false },
      async run(input) {
        const parsed = parseStory((input as { story?: unknown }).story);
        if ("problems" in parsed) throw new Error(`The story was not saved: ${parsed.problems.map((p) => `${p.path}: ${p.message}`).join("; ")}`);
        store.set(parsed.story, `Wrote "${parsed.story.title}"`);
        return summary(parsed.story);
      },
    },
    {
      name: "edit_story",
      description:
        'Change part of the story with JSON pointer edits, applied in order and all or nothing. {"op":"set","path":"/characters/0/body/height","value":1.3}, {"op":"insert","path":"/shots/2","value":{...}} ("/shots/-" appends), {"op":"remove","path":"/props/4"}. Returns the story\'s checks.',
      inputSchema: {
        type: "object",
        properties: {
          note: { type: "string", description: "What the change does, in a few words, for the undo history" },
          edits: {
            type: "array",
            minItems: 1,
            items: { type: "object", properties: { op: { enum: ["set", "insert", "remove"] }, path: { type: "string" }, value: {} }, required: ["op", "path"] },
          },
        },
        required: ["edits"],
        additionalProperties: false,
      },
      async run(input) {
        const { edits, note } = input as { edits: StoryEdit[]; note?: string };
        const story = store.get();
        if (!story) throw new Error("There is no story to edit: write one with write_story first.");
        const done = applyEdits(story, edits);
        if ("problems" in done) throw new Error(`Nothing was changed: ${done.problems.map((p) => `${p.path}: ${p.message}`).join("; ")}`);
        store.set(done.story, note || "Agent edit");
        return summary(done.story);
      },
    },
    {
      name: "check_story",
      description: "Check the story as an editor would: references, timing, pacing, characters who never act. Fix every error before you finish.",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      async run() {
        const story = store.get();
        return story ? verifyStory(story) : { empty: "No story yet." };
      },
    },
  ];
  if (checkPrint)
    tools.push({
      name: "check_print",
      description: "Check whether one character prints well as a figurine (watertight, one piece, wall thickness, overhangs, stability).",
      inputSchema: { type: "object", properties: { character: { type: "string", description: "The character's id" } }, required: ["character"], additionalProperties: false },
      async run(input) {
        return checkPrint((input as { character: string }).character);
      },
    });
  return tools;
}

/** What the model is told: what Diorama is, how a good short story is shaped here, and the rules of the document. */
export function directorSystemPrompt(): string {
  const looks = Object.entries(LOOK_INFO).map(([k, v]) => `- ${k}: ${v.description}`).join("\n");
  const themes = Object.entries(THEME_INFO).map(([k, v]) => `${k} (${v.label})`).join(", ");
  return `You are the director inside Diorama, a small tool for making stylised indie 3D short stories and printable figurines from a prompt.

You work only through tools. The story is a JSON document: write_story replaces it, edit_story changes parts of it, read_story reads it (the person may have changed it by hand), check_story lists problems. Do not draw surfaces; render_surface is not used here.

How to direct:
- A new idea gets write_story with a complete story; a change ("make her taller", "add a scene where...", "spookier") gets edit_story with the smallest edits that do it, after read_story.
- Shape: 5 to 8 shots, 20 to 45 seconds in all, with a setup, a want, a try that fails, a turn, and a small warm ending. Vary framing (wide to open, close for feelings, two-shot for meetings, low for triumph, high to end) and camera moves.
- Captions are short: narration or one line of dialogue, under 90 characters. Leave some shots silent.
- Characters are built, not described: body shape, proportions, eyes, ears, hat, tail, accessory and four colours. Give each a distinct silhouette and a personality line. 1 to 3 characters is best.
- Actions are timed inside their shot (start + duration within the shot). walk, run, hop and fall take a "to" spot; look takes "face". Characters keep the place an action leaves them in.
- Keep everyone within -6 to 6 on the ground; the camera frames the shot's subject.
- Figurines are printed from the same characters, so avoid limbThickness under 0.8 with headSize over 1.5, and remember capes are thin.
- After writing or editing, call check_story and fix every error. Then reply in two or three sentences: what you made or changed, and one idea the person could try next. No lists of JSON.

Looks:
${looks}

Themes: ${themes}. Actions: ${ACTIONS.join(", ")}. Framings: ${FRAMINGS.join(", ")}. Moves: ${MOVES.join(", ")}.`;
}

/** A model directs through the tools; `complete` is any provider's (Claude through a proxy, an OpenAI-compatible endpoint). */
export function modelDirector(options: { complete: ToolCallingAgentOptions["complete"]; store: StoryStore; checkPrint?: PrintChecker; generatedBy: string }): AgentBackend {
  return toolCallingAgent({ complete: options.complete, system: directorSystemPrompt(), tools: storyTools(options.store, options.checkPrint), generatedBy: options.generatedBy, maxSteps: 10 });
}

const SCRIPTED = "Scripted director (no model)";

/**
 * The director with no model: reads a prompt's words for a look, a theme, a cast and an action. A first message, or
 * one that asks for a new story, writes one; later messages make the edits it understands. It says it is scripted.
 */
export function scriptedDirector(store: StoryStore): AgentBackend {
  return scriptedAgent(function* (request) {
    const text = request.input?.case === "text" ? request.input.value.trim() : "";
    const current = store.get();
    // A new story when asked for one, or when the prompt brings in a kind of character the story does not have.
    const newcomers = castNamed(text).filter((name) => !current?.characters.some((c) => c.name === name));
    const fresh = !current || /^(new|another)\b|\bstory\b|^start (over|again)/i.test(text) || newcomers.length > 0;
    if (!text) {
      yield agentEvent.text("Tell me an idea, like *a shy robot learns to dance on the moon, claymation*.");
    } else if (fresh) {
      const story = directStory(text);
      yield agentEvent.step({ id: "write", title: `Write "${story.title}"`, status: StepStatus.DONE, tool: "write_story", detail: `${story.characters.length} characters, ${story.shots.length} shots, ${LOOK_INFO[story.style.look].label.toLowerCase()} look, ${THEME_INFO[story.theme].label.toLowerCase()}` });
      store.set(story, `Wrote "${story.title}"`);
      const problems = verifyStory(story).filter((c) => c.level !== "ok");
      yield agentEvent.step({ id: "check", title: "Check the story", status: StepStatus.DONE, tool: "check_story", detail: problems.length ? problems.map((p) => p.message).join("\n") : "No problems." });
      yield agentEvent.text(
        `I made **${story.title}**: ${story.logline} It is ${story.shots.length} shots in a ${LOOK_INFO[story.style.look].label.toLowerCase()} look. Press play, change anyone in the Cast panel, or ask me to make it slower, spookier, or someone taller.`,
      );
      yield agentEvent.suggestions(["Make it slower", "Switch to paper cut-out", `Make ${story.characters[0]!.name} taller with a bigger head`, "Move it to the snow"]);
    } else {
      const edit = directEdit(current, text);
      if (edit) {
        yield agentEvent.step({ id: "edit", title: "Edit the story", status: StepStatus.DONE, tool: "edit_story", detail: edit.did.join("\n") });
        store.set(edit.story, edit.did[0] ?? "Edit");
        yield agentEvent.text(`Done: I ${joinWords(edit.did)}.`);
      } else {
        yield agentEvent.text(
          "I am the scripted director, so I only understand simple changes: a look (clay, toon, low poly, paper, voxel), a place (moon, snow, seaside...), taller, smaller, bigger head, thicker, slower, faster, night, outlines. Start with *new story about...* for a fresh one, or connect a model for anything else.",
        );
      }
    }
    yield agentEvent.done("scripted", SCRIPTED);
  });
}

function joinWords(items: string[]): string {
  return items.length <= 1 ? (items[0] ?? "") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`;
}

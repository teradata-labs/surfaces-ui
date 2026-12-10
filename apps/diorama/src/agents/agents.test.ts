import { agentTurn, createRecorder } from "@surfaces-ui/trace";
import { describe, expect, it } from "vitest";
import { parseStory } from "../story/schema.js";
import { CREW_NAMES, DEFAULT_WORLD, runCrew, type WorldSettings } from "./crew.js";
import { parseTraceFile, placeFor, readTrace, worldStory } from "./traceStory.js";

const run = async (world: Partial<WorldSettings>, answer = { allow: true }) => {
  const recorder = createRecorder({ limit: 2000 });
  const asked: string[] = [];
  const crew = runCrew(recorder, { ...DEFAULT_WORLD, pace: 0, ...world }, async (a) => {
    asked.push(a.title);
    return answer;
  });
  await crew.done;
  recorder.flush();
  return { events: recorder.get().events, asked };
};

describe("the crew, read back from its trace", () => {
  it("is four agents, four buildings and you, with every interaction a beat", async () => {
    const { events, asked } = await run({});
    expect(asked).toEqual(["Send the brief to the sales team (14 people)?"]);
    expect(readTrace(events).actors.filter((a) => a.kind === "agent").map((a) => a.name)).toEqual(["Planner", "Researcher", "Analyst", "Writer"]);
    const world = readTrace(events, { names: CREW_NAMES });
    expect(world.actors.filter((a) => a.kind === "agent").map((a) => a.name)).toEqual(["Mae", "Scout", "Abacus", "Quill"]);
    if (process.env.SHOW_BEATS) for (const b of world.beats) console.log(`${b.kind.padEnd(8)} ${b.status.padEnd(7)} ${b.caption}`);
    expect(world.actors.filter((a) => a.kind === "service").map((a) => a.name).sort()).toEqual(["Docs", "Forecast", "Mail", "Warehouse"]);
    const kinds = world.beats.map((b) => b.kind);
    expect(kinds[0]).toBe("ask");
    expect(kinds).toContain("handoff");
    expect(kinds).toContain("approval");
    expect(kinds).toContain("answer");
    expect(world.beats.filter((b) => b.kind === "visit")).toHaveLength(4);
    expect(world.task).toMatch(/sales brief/);
    // Every beat points at events that exist.
    const ids = new Set(events.map((e) => e.id));
    for (const b of world.beats) for (const id of b.eventIds) expect(ids.has(id)).toBe(true);
  });

  it("becomes a valid story, one shot per beat", async () => {
    const { events } = await run({});
    const world = readTrace(events);
    const { story, links } = worldStory(world);
    expect("story" in parseStory(story)).toBe(true);
    expect(story.shots).toHaveLength(Math.min(24, world.beats.length));
    expect(links.map((l) => l.shotIndex)).toEqual(story.shots.map((_, i) => i));
    expect(story.characters.map((c) => c.id)).toContain("you");
  });

  it("shows a closed service as a fall, and the crew stopping", async () => {
    const { events, asked } = await run({ open: { ...DEFAULT_WORLD.open, Warehouse: false } });
    expect(asked).toHaveLength(0);
    const world = readTrace(events);
    const visit = world.beats.find((b) => b.kind === "visit")!;
    expect(visit.status).toBe("error");
    expect(visit.caption).toMatch(/Warehouse is closed/);
    const { story } = worldStory(world);
    const shot = story.shots[world.beats.indexOf(visit)]!;
    expect(shot.actions.some((a) => a.action === "fall")).toBe(true);
    expect(world.beats.some((b) => b.kind === "problem")).toBe(true);
    // Scout tells Mae, and Mae tells you: nobody else asked.
    expect(world.beats.filter((b) => b.kind === "ask")).toHaveLength(1);
    expect(world.beats.some((b) => b.kind === "handoff" && b.actor === "researcher" && b.other === "planner")).toBe(true);
  });

  it("follows the person's answer and standing rules", async () => {
    const no = await run({}, { allow: false });
    const world = readTrace(no.events);
    expect(world.beats.find((b) => b.kind === "answer")?.status).toBe("warning");
    expect(world.beats.some((b) => b.kind === "visit" && b.caption.includes("Mail"))).toBe(false);
    const standing = await run({ sending: "allow" });
    expect(standing.asked).toHaveLength(0);
    expect(readTrace(standing.events).beats.some((b) => b.kind === "visit" && b.caption.includes("Mail"))).toBe(true);
  });

  it("reads a saved trace file, as an array or a recorder's log", async () => {
    const { events } = await run({ sending: "deny" });
    expect(parseTraceFile(JSON.stringify(events))).toHaveLength(events.length);
    expect(parseTraceFile(JSON.stringify({ events, dropped: 0 }))).toHaveLength(events.length);
    expect(() => parseTraceFile("{}")).toThrow(/not a trace/);
  });
});

describe("what matters in a run", () => {
  it("makes a scene of a failure, a wait and the finish, and keeps routine visits short", async () => {
    const ok = readTrace((await run({})).events);
    const finish = ok.beats.at(-1)!;
    expect(finish.moment).toBe("finish");
    const { story } = worldStory(ok);
    const last = story.shots.at(-1)!;
    expect(last.effects?.map((e) => e.kind)).toContain("confetti");
    expect(story.style.labels).toBe(true);
    expect(story.props.filter((p) => p.label).map((p) => p.label).sort()).toEqual(["Docs", "Forecast", "Mail", "Warehouse"]);

    const broken = readTrace((await run({ open: { ...DEFAULT_WORLD.open, Warehouse: false } })).events);
    const failed = broken.beats.find((b) => b.kind === "visit")!;
    expect(failed.weight).toBe(3);
    const shot = worldStory(broken).story.shots[broken.beats.indexOf(failed)]!;
    expect(shot.effects?.map((e) => e.kind)).toEqual(expect.arrayContaining(["sparks", "alarm", "shake", "banner"]));
    expect(broken.totals.errors).toBeGreaterThan(0);
  });

  it("reads tool calls reported only as steps of a turn as visits, and folds repeats", () => {
    const recorder = createRecorder({ limit: 100 });
    const turn = agentTurn(recorder, { agentId: "coder", input: { case: "text", value: { text: "Fix the build" } } });
    const step = (id: string, tool: string, status = 2) => turn.event({ event: { case: "step", value: { id, title: tool, tool, status, durationMs: 40 } } });
    step("1", "Grep");
    step("2", "Read");
    step("3", "Read");
    step("4", "Read");
    step("5", "Bash", 3);
    step("6", "mcp__github__create_issue");
    turn.event({ event: { case: "usage", value: { inputTokens: 1200, outputTokens: 300, costUsd: 0.01 } } });
    turn.event({ event: { case: "text", value: { delta: "Fixed." } } });
    turn.end();
    recorder.flush();
    const world = readTrace(recorder.get().events);
    const visits = world.beats.filter((b) => b.kind === "visit");
    expect(visits.map((b) => b.title)).toEqual(["Coder → Search", "Coder → Files ×3", "Coder → Terminal", "Coder → Github"]);
    expect(visits[2]!.status).toBe("error");
    expect(world.totals).toMatchObject({ calls: 6, errors: 1, tokens: 1500, costUsd: 0.01 });
    expect("story" in parseStory(worldStory(world).story)).toBe(true);
  });

  it("puts tool names in the same few places whatever the harness", () => {
    expect(["Bash", "Read", "Edit", "Grep", "WebFetch", "mcp__claude-artifacts__publish", "run_sql", "todo_write"].map(placeFor)).toEqual([
      "Terminal", "Files", "Files", "Search", "Web", "Claude artifacts", "Warehouse", "Planning board",
    ]);
  });
});

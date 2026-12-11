import { agentTurn, createRecorder } from "@surfaces-ui/trace";
import { describe, expect, it } from "vitest";
import { parseStory } from "../story/schema.js";
import { CREW_NAMES, DEFAULT_WORLD, runCrew, type WorldSettings } from "./crew.js";
import { LEVELS, type Progress, countBeats, emptyProgress, mergeProgress, parseProgress, progressJson, rankOf, teamPoints, towardNext } from "./progress.js";
import { propGrowth } from "../story/timeline.js";
import { BUILDS, buildsAt, repairsIn, townAt } from "./town.js";
import { parseTraceFile, placeFor, readTrace, venueFor, worldStory } from "./traceStory.js";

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
    expect(story.props.filter((p) => p.label).map((p) => p.label).sort()).toEqual(["Docs", "Forecast", "Lunch", "Mail", "Warehouse"]);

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

describe("town life", () => {
  it("turns each service into an everyday place", async () => {
    expect(venueFor("Warehouse")).toMatchObject({ kind: "pond", travel: "row" });
    expect(venueFor("Docs")).toMatchObject({ kind: "garden", action: "garden" });
    expect(venueFor("Mail")).toMatchObject({ kind: "house", travel: "drive" });
    expect(venueFor("Forecast")).toMatchObject({ kind: "gym", action: "exercise" });
    expect(venueFor("Terminal")).toMatchObject({ kind: "desk", action: "work" });
    expect(venueFor("github")).toMatchObject({ kind: "stall", travel: "shop" });

    const world = readTrace((await run({})).events, { names: CREW_NAMES });
    const life = worldStory(world).story;
    const work = worldStory(world, { mode: "work" }).story;
    expect(life.props.map((p) => p.kind)).toEqual(expect.arrayContaining(["pond", "garden", "house", "gym", "table"]));
    expect(work.props.map((p) => p.kind)).not.toContain("table");
    const used = new Set(life.shots.flatMap((s) => s.actions.map((a) => a.action)));
    for (const a of ["row", "drive", "garden", "exercise", "eat"]) expect(used).toContain(a);
    // The finish is lunch together, and everyone is home again at the end of it.
    const last = life.shots.at(-1)!;
    expect(last.actions.filter((a) => a.action === "eat").length).toBe(life.characters.length);
    expect("story" in parseStory(life)).toBe(true);
  });

  it("dresses the ranks and celebrates on the beat a rank was reached", async () => {
    const world = readTrace((await run({})).events, { names: CREW_NAMES });
    const first = world.actors.find((a) => a.kind === "agent")!;
    const beat = world.beats.find((b) => b.kind === "visit")!;
    const { story, links } = worldStory(world, { ranks: { [first.id]: 5 }, banners: { [beat.id]: "Ada is now Helper" } });
    expect(story.characters.find((c) => c.id === first.id)!.body).toMatchObject({ hat: "crown", accessory: "cape" });
    const shot = story.shots[links.find((l) => l.beat.id === beat.id)!.shotIndex]!;
    expect(shot.effects?.filter((e) => e.kind === "banner").map((e) => e.text)).toEqual(["Ada is now Helper"]);
    expect(shot.effects?.map((e) => e.kind)).toContain("confetti");
  });
});

describe("points, ranks and badges", () => {
  it("only go up, count each beat once, and reward getting going again", async () => {
    const broken = readTrace((await run({ open: { ...DEFAULT_WORLD.open, Warehouse: false } })).events, { names: CREW_NAMES });
    const first = countBeats(emptyProgress(), broken);
    expect(first.progress.members.you!.points).toBeGreaterThan(0);
    const total = (p: Progress) => Object.values(p.members).reduce((n, m) => n + m.points, 0);
    expect(total(first.progress)).toBeGreaterThan(0);
    // Read again: nothing new, nothing counted twice.
    const again = countBeats(first.progress, broken);
    expect(total(again.progress)).toBe(total(first.progress));
    expect(again.awards).toEqual([]);
    expect(Object.values(first.progress.members).some((m) => m.badges.includes("first-task"))).toBe(true);

    const ok = readTrace((await run({})).events, { names: CREW_NAMES });
    const more = countBeats(first.progress, ok);
    for (const [key, m] of Object.entries(first.progress.members)) expect(more.progress.members[key]!.points).toBeGreaterThanOrEqual(m.points);
  });

  it("names the ranks by points", () => {
    expect(LEVELS.map((l) => l.name)).toEqual(["Newcomer", "Helper", "Regular", "Pro", "Expert", "Legend"]);
    expect(rankOf(0)).toBe(0);
    expect(rankOf(49)).toBe(0);
    expect(rankOf(50)).toBe(1);
    expect(rankOf(99999)).toBe(5);
    expect(towardNext(100)).toMatchObject({ rank: 1, share: 0.5 });
    expect(towardNext(3000).share).toBe(1);
  });
});

describe("a town that grows, with things to fix", () => {
  it("builds as points come in, in the shot that paid for it", async () => {
    expect(buildsAt(0)).toBe(0);
    expect(buildsAt(20)).toBe(1);
    expect(buildsAt(100000)).toBe(BUILDS.length);
    expect(townAt(0)).toMatchObject({ level: "A campsite", next: { name: "a flower bed", points: 20 } });
    expect(townAt(100000)).toMatchObject({ level: "A city", share: 1 });

    const world = readTrace((await run({})).events, { names: CREW_NAMES });
    const { gains } = countBeats(emptyProgress(), world);
    const { story } = worldStory(world, { town: { points: 0, gains } });
    const grown = story.props.filter((p) => p.from !== undefined && p.kind !== "roadwork");
    expect(grown.length).toBe(buildsAt(Object.values(gains).reduce((a, b) => a + b, 0)));
    expect(grown.length).toBeGreaterThan(0);
    const first = grown[0]!;
    expect(story.shots[first.from!]!.effects?.some((e) => e.kind === "banner" && /New in town/.test(e.text ?? ""))).toBe(true);
    // A town built before the run is there from the start.
    const big = worldStory(world, { town: { points: 5000, gains: {} } }).story;
    expect(big.props.length).toBeLessThanOrEqual(40);
    expect(big.props.filter((p) => p.kind === "fountain" && p.from === undefined)).toHaveLength(1);
  });

  it("puts roadworks where a call failed, until it works again", async () => {
    const broken = readTrace((await run({ open: { ...DEFAULT_WORLD.open, Warehouse: false } })).events, { names: CREW_NAMES });
    const repairs = repairsIn(broken.beats);
    expect(repairs.length).toBeGreaterThan(0);
    const { story } = worldStory(broken);
    const road = story.props.filter((p) => p.kind === "roadwork");
    expect(road[0]!.from).toBe(repairs[0]!.brokeAt);
    expect(propGrowth(road[0]!, repairs[0]!.brokeAt - 1, 0, 3)).toBe(0);
    expect(propGrowth(road[0]!, repairs[0]!.brokeAt, 2, 3)).toBe(1);
    if (repairs[0]!.fixedAt !== undefined) {
      expect(road[0]!.until).toBe(repairs[0]!.fixedAt);
      expect(story.shots[repairs[0]!.fixedAt]!.effects?.some((e) => /Fixed/.test(e.text ?? ""))).toBe(true);
    }
    // Fixing earns points: a broken place carried over, then a run where it works.
    const ok = readTrace((await run({})).events, { names: CREW_NAMES });
    const after = countBeats({ ...emptyProgress(), broken: ["Warehouse"] }, ok);
    expect(Object.values(after.progress.members).some((m) => m.badges.includes("fixer"))).toBe(true);
    expect(after.progress.broken).not.toContain("Warehouse");
  });
});

describe("progress across runs", () => {
  it("keeps a place broken from an earlier run until a later run gets it working", async () => {
    const ok = readTrace((await run({})).events, { names: CREW_NAMES });
    const warehouse = ok.actors.find((a) => a.kind === "service" && a.source === "Warehouse")!;
    const repairs = repairsIn(ok.beats, [warehouse.id]);
    expect(repairs[0]).toMatchObject({ place: warehouse.id, brokeAt: -1 });
    expect(repairs[0]!.fixedAt).toBeDefined();
    const { story } = worldStory(ok, { brokenBefore: [warehouse.id] });
    const road = story.props.find((p) => p.kind === "roadwork")!;
    expect(road.from).toBeUndefined();
    expect(road.until).toBe(repairs[0]!.fixedAt);
    expect(propGrowth(road, 0, 1, 3)).toBe(1);
    // A place never visited stays broken through the whole run.
    expect(repairsIn([], ["x"])).toEqual([{ place: "x", brokeAt: -1, what: "it failed in an earlier run" }]);
  });
});

describe("progress on more than one device", () => {
  it("round-trips through the AgentProgress contract", async () => {
    const world = readTrace((await run({ open: { ...DEFAULT_WORLD.open, Warehouse: false } })).events, { names: CREW_NAMES });
    const { progress } = countBeats(emptyProgress("laptop"), world);
    const back = parseProgress(progressJson(progress), "laptop");
    expect(back.members).toEqual(progress.members);
    expect(back.counted).toEqual(progress.counted);
    expect(back.broken).toEqual(progress.broken);
    expect(() => parseProgress("{\"devices\": 3}")).toThrow(/not Diorama progress/);
  });

  it("adds two devices together, and merging again changes nothing", async () => {
    const a = readTrace((await run({})).events, { names: CREW_NAMES });
    const b = readTrace((await run({})).events, { names: CREW_NAMES });
    const laptop = countBeats(emptyProgress("laptop"), a).progress;
    const phone = countBeats(emptyProgress("phone"), b).progress;
    const merged = mergeProgress(laptop, phone);
    expect(teamPoints(merged)).toBe(teamPoints(laptop) + teamPoints(phone));
    expect(merged.device).toBe("laptop");
    expect(mergeProgress(merged, phone)).toEqual(merged);
    expect(teamPoints(mergeProgress(merged, laptop))).toBe(teamPoints(merged));
    // The phone carries on and is merged again: only what is new is added.
    const later = countBeats(parseProgress(progressJson(merged), "phone"), readTrace((await run({})).events, { names: CREW_NAMES })).progress;
    const again = mergeProgress(merged, later);
    expect(teamPoints(again)).toBe(teamPoints(later));
    expect(teamPoints(again)).toBeGreaterThan(teamPoints(merged));
  });
});

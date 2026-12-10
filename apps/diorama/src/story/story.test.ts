import { describe, expect, it } from "vitest";
import { directEdit, directStory } from "./director.js";
import { applyEdits } from "./edit.js";
import { REST_POSE, figureParts, standingHeight } from "./figure.js";
import { apply } from "./math.js";
import { parseStory, storyDuration, storyJsonSchema } from "./schema.js";
import { frameAt, steppedTime } from "./timeline.js";
import { verifyStory } from "./verify.js";

describe("the scripted director", () => {
  it("reads look, theme and cast from a prompt", () => {
    const story = directStory("A shy robot learns to dance on the moon, claymation");
    expect(story.style.look).toBe("clay");
    expect(story.style.stepFps).toBe(12);
    expect(story.theme).toBe("moon");
    expect(story.characters[0]!.name).toBe("Bolt");
    expect(story.characters[0]!.body.eyes).toBe("visor");
    expect(story.shots.length).toBeGreaterThanOrEqual(5);
    expect(story.title).toBe("A shy robot learns to dance on the moon");
  });

  it("leaves the request out of the title", () => {
    expect(directStory("New story: a lonely ghost wants a friend in a haunted town").title).toBe("A lonely ghost wants a friend in a haunted town");
    expect(directStory("a lonely ghost wants a friend in a haunted town").logline).toContain("haunted town");
  });

  it("gives the same story for the same prompt", () => {
    expect(directStory("a fox and a bear race through the forest")).toEqual(directStory("a fox and a bear race through the forest"));
  });

  it("writes stories that pass their own checks without errors", () => {
    for (const prompt of ["a ghost wants a friend", "two penguins in the snow, paper cut-out", "a wizard cat in a tiny city, voxel", "anything at all"]) {
      const errors = verifyStory(directStory(prompt)).filter((c) => c.level === "error");
      expect(errors, prompt).toEqual([]);
    }
  });

  it("follows up with edits it understands and says when it does not", () => {
    const story = directStory("a bunny in a meadow");
    const edited = directEdit(story, "make Pip taller with a bigger head, in paper style");
    expect(edited?.story.style.look).toBe("paper");
    expect(edited!.story.characters[0]!.body.height).toBeGreaterThan(story.characters[0]!.body.height);
    expect(edited!.story.characters[0]!.body.headSize).toBeGreaterThan(story.characters[0]!.body.headSize);
    expect(directEdit(story, "hmm")).toBeUndefined();
  });
});

describe("edits", () => {
  it("applies set, insert and remove, and refuses an invalid result", () => {
    const story = directStory("a frog");
    const done = applyEdits(story, [
      { op: "set", path: "/characters/0/body/height", value: 1.4 },
      { op: "insert", path: "/shots/-", value: { id: "coda", title: "Coda", caption: "And then?" } },
      { op: "remove", path: "/shots/0" },
    ]);
    expect("story" in done && done.story.characters[0]!.body.height).toBe(1.4);
    expect("story" in done && done.story.shots.at(-1)!.duration).toBe(4);
    expect(applyEdits(story, [{ op: "set", path: "/characters/0/body/height", value: 9 }])).toHaveProperty("problems");
    expect(applyEdits(story, [{ op: "remove", path: "/nope/3" }])).toHaveProperty("problems");
  });
});

describe("the timeline", () => {
  const story = directStory("a fox and a bear race through the forest");

  it("moves characters to where their actions end and keeps them there", () => {
    const end = frameAt(story, storyDuration(story));
    const fox = end.poses.get("rue")!;
    expect(fox.x).toBeCloseTo(0.2, 1);
    expect(fox.z).toBeCloseTo(2.2, 1);
    expect(end.shotIndex).toBe(story.shots.length - 1);
  });

  it("is the same for the same time and puts the camera above ground", () => {
    for (let t = 0; t < storyDuration(story); t += 0.37) {
      const a = frameAt(story, t);
      expect(a).toEqual(frameAt(story, t));
      expect(a.camera.position[1]).toBeGreaterThan(0);
    }
  });

  it("steps time for stop-motion looks", () => {
    expect(steppedTime(1.07, 12)).toBeCloseTo(1 + 0 / 12, 5);
    expect(steppedTime(1.09, 12)).toBeCloseTo(13 / 12, 5);
    expect(steppedTime(1.09, 0)).toBe(1.09);
  });
});

describe("figures", () => {
  it("stand on the ground and are as tall as they say", () => {
    const story = directStory("a robot");
    const robot = story.characters[0]!;
    const parts = figureParts(robot, REST_POSE, "toon");
    const ys = parts.flatMap((p) => [apply(p.matrix, [0, -1, 0])[1], apply(p.matrix, [0, 1, 0])[1]]);
    expect(Math.min(...ys)).toBeGreaterThan(-0.15);
    expect(Math.max(...ys)).toBeGreaterThan(standingHeight(robot) * 0.8);
  });

  it("are all blocks in the voxel look", () => {
    const story = directStory("a cat");
    expect(new Set(figureParts(story.characters[0]!, REST_POSE, "voxel").map((p) => p.primitive))).toEqual(new Set(["cube"]));
  });
});

it("describes itself as JSON Schema and refuses what does not fit", () => {
  expect(storyJsonSchema()).toHaveProperty("properties.characters");
  expect(parseStory({ title: "x" })).toHaveProperty("problems");
});

import { fromJson } from "@bufbuild/protobuf";
import { SceneBakeSchema, ScenePrimitive } from "@surfaces-ui/proto";
import { describe, expect, it } from "vitest";
import { directStory } from "../story/director.js";
import { figureParts } from "../story/figure.js";
import { relook } from "../story/presets.js";
import { storyDuration } from "../story/schema.js";
import { frameAt } from "../story/timeline.js";
import { bakeJson, bakeStory, captionsSrt } from "./bake.js";

describe("bakeStory", () => {
  const story = directStory("A shy robot learns to dance on the moon, toon");

  it("writes a frame of every moving part for every frame, and the camera for each", () => {
    const bake = bakeStory(story, { fps: 12 });
    expect(bake.frameCount).toBe(Math.round(storyDuration(story) * 12));
    expect(bake.camera).toHaveLength(bake.frameCount);
    for (const o of bake.objects) {
      if (o.frames.length) expect(o.frames.length).toBe(bake.frameCount * 16);
      else expect(o.matrix).toHaveLength(16);
      expect(o.primitive).not.toBe(ScenePrimitive.UNSPECIFIED);
    }
    expect(bake.lights[0]?.frame).toBe(0);
    expect(bake.captions.length).toBeGreaterThan(0);
  });

  it("matches the stage: the first frame of each part is the part figureParts gives", () => {
    const bake = bakeStory(story, { fps: 24 });
    const hero = story.characters[0]!;
    const parts = figureParts(hero, frameAt(story, 0).poses.get(hero.id)!, story.style.look);
    const objects = bake.objects.filter((o) => o.group === hero.id);
    expect(objects).toHaveLength(parts.length);
    objects.forEach((o, i) => {
      const first = o.frames.length ? o.frames.slice(0, 16) : o.matrix;
      first.forEach((v, j) => expect(v).toBeCloseTo(parts[i]!.matrix[j]!, 3));
    });
  });

  it("holds poses in a stop-motion look", () => {
    const bake = bakeStory(relook(story, "clay"), { fps: 24 });
    const moving = bake.objects.find((o) => o.frames.length)!;
    // Clay moves 12 times a second, so frames come in identical pairs.
    expect(moving.frames.slice(32, 48)).toEqual(moving.frames.slice(48, 64));
  });

  it("is the JSON form of the contract, and captions become subtitles", () => {
    const bake = bakeStory(story, { fps: 6, to: 3 });
    const back = fromJson(SceneBakeSchema, JSON.parse(bakeJson(bake)));
    expect(back.objects.length).toBe(bake.objects.length);
    expect(back.frameCount).toBe(18);
    expect(captionsSrt(bake)).toMatch(/^1\n00:00:00,000 --> 00:00:0\d,\d{3}\n/);
  });
});

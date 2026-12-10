// Writes a story's Blender bake from the command line, without the page:
//   pnpm --filter @surfaces-ui/diorama bake "A fox and a frog at the seaside, clay" out.json [fps]
// A prompt goes through the scripted director; a path ending in .json that holds a story is read as one.
import { readFileSync, writeFileSync } from "node:fs";
import { createServer } from "vite";

const [input, out = "diorama-bake.json", fps = "24"] = process.argv.slice(2);
if (!input) {
  console.error('Usage: bake.mjs "<prompt>" | story.json [out.json] [fps]');
  process.exit(2);
}
const vite = await createServer({ server: { middlewareMode: true }, appType: "custom", logLevel: "error" });
try {
  const { bakeStory, bakeJson, captionsSrt } = await vite.ssrLoadModule("/src/render/bake.ts");
  const { directStory } = await vite.ssrLoadModule("/src/story/director.ts");
  const { parseStory } = await vite.ssrLoadModule("/src/story/schema.ts");
  let story;
  if (input.endsWith(".json")) {
    const parsed = parseStory(JSON.parse(readFileSync(input, "utf8")));
    if (!("story" in parsed)) throw new Error(parsed.problems.map((p) => `${p.path}: ${p.message}`).join("\n"));
    story = parsed.story;
  } else story = directStory(input);
  const bake = bakeStory(story, { fps: Number(fps) });
  writeFileSync(out, bakeJson(bake));
  writeFileSync(out.replace(/\.json$/, "") + ".srt", captionsSrt(bake));
  console.log(`${story.title}: ${bake.frameCount} frames at ${bake.fps} fps, ${bake.objects.length} objects -> ${out}`);
} finally {
  await vite.close();
}

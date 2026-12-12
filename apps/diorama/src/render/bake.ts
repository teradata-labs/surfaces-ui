import { create, toJson } from "@bufbuild/protobuf";
import { type SceneBake, SceneBakeSchema, SceneCameraKeySchema, SceneCaptionSchema, SceneLightKeySchema, type SceneObject, SceneObjectSchema, ScenePrimitive } from "@surfaces-ui/proto";
import { type Primitive, figureParts } from "../story/figure.js";
import { type Mat4, chain, normalize, rotateY, scale, translate } from "../story/math.js";
import { LIGHT_INFO, THEME_INFO } from "../story/presets.js";
import { RIDES, type Story, storyDuration } from "../story/schema.js";
import { propParts, rideParts, voxelFix } from "../story/setParts.js";
import { boilAt, frameAt, steppedTime } from "../story/timeline.js";

/**
 * A story written out frame by frame as a `SceneBake` (proto/surfaces/v1/scene.proto), for Blender to render with
 * `public/blender/diorama_render.py`. It holds every matrix of every frame, so the renderer does no animation of its
 * own and draws exactly what the stage draws: the same `frameAt`, `figureParts`, `propParts`, stepping and boil.
 */
export interface BakeOptions {
  /** Frames per second; 24 by default. */
  fps?: number;
  /** Only part of the story, in seconds. */
  from?: number;
  to?: number;
}

const PRIMITIVE: Record<Primitive, ScenePrimitive> = {
  sphere: ScenePrimitive.SPHERE,
  cylinder: ScenePrimitive.CYLINDER,
  cone: ScenePrimitive.CONE,
  cube: ScenePrimitive.CUBE,
};

/** Four decimals: a tenth of a millimetre at scene scale, and a file a third the size. */
const r = (v: number) => Math.round(v * 1e4) / 1e4;
const mat = (m: Mat4) => m.map(r);

export function bakeStory(story: Story, options: BakeOptions = {}): SceneBake {
  const fps = options.fps ?? 24;
  const total = storyDuration(story);
  const from = Math.max(0, options.from ?? 0);
  const to = Math.min(total, options.to ?? total);
  const frameCount = Math.max(1, Math.round((to - from) * fps));
  const look = story.style.look;
  const theme = THEME_INFO[story.theme];
  const objects: SceneObject[] = [];

  // The ground: the stage's 11 m disc, 0.4 m thick, its top at y = 0.
  objects.push(object({ id: "ground", group: "set", name: "ground", primitive: ScenePrimitive.CYLINDER, color: theme.ground, noOutline: true, matrix: mat(chain(translate([0, -0.4, 0]), scale([11.2, 0.4, 11.2]))) }));

  // A prop that comes or goes during the story is keyed every frame, scaled about its foot as the stage does.
  const growing: { index: number; at: [number, number]; parts: { matrix: Mat4; object: SceneObject }[] }[] = [];
  story.props.forEach((prop, i) => {
    const comes = prop.from !== undefined || prop.until !== undefined;
    const parts: { matrix: Mat4; object: SceneObject }[] = [];
    propParts(prop, story.style.palette, i).forEach((part, j) => {
      const primitive: Primitive = look === "voxel" ? "cube" : part.primitive;
      const matrix = voxelFix(part.primitive, look, part.matrix);
      const o = object({ id: `prop-${i}-${j}`, group: "set", name: prop.kind, primitive: PRIMITIVE[primitive], color: part.color, glow: part.glow ?? false, ...(comes ? {} : { matrix: mat(matrix) }) });
      objects.push(o);
      parts.push({ matrix, object: o });
    });
    if (comes) growing.push({ index: i, at: prop.at, parts });
  });

  // Every frame once, each character's parts appended to their objects as it goes.
  const cast = new Map<string, SceneObject[]>();
  // Cars and boats, as the stage draws them: shrunk to nothing while no ride is under way.
  const rides = story.characters.flatMap((c) =>
    [...new Set(story.shots.flatMap((s) => s.actions.filter((a) => a.character === c.id && a.action in RIDES).map((a) => RIDES[a.action as keyof typeof RIDES])))].map((kind) => {
      const parts = rideParts(kind, c.colors.accent);
      const list = parts.map((part, j) => object({ id: `${c.id}-${kind}-${j}`, group: c.id, name: kind, primitive: PRIMITIVE[look === "voxel" ? "cube" : part.primitive], color: part.color, glow: part.glow ?? false }));
      objects.push(...list);
      cast.set(`${c.id}:${kind}`, list);
      return { character: c.id, kind, parts, list };
    }),
  );
  const camera: SceneBake["camera"] = [];
  const lights: SceneBake["lights"] = [];
  const captions: SceneBake["captions"] = [];
  let lastLight = "";
  for (let f = 0; f < frameCount; f++) {
    const time = steppedTime(from + f / fps, story.style.stepFps);
    const frame = frameAt(story, time);
    const step = story.style.stepFps > 0 ? Math.floor(time * story.style.stepFps) : -1;
    for (const character of story.characters) {
      const pose = frame.poses.get(character.id);
      if (!pose) continue;
      const parts = figureParts(character, pose, look);
      let list = cast.get(character.id);
      if (!list) {
        list = parts.map((part, j) =>
          object({ id: `${character.id}-${j}`, group: character.id, name: part.name, primitive: PRIMITIVE[part.primitive], color: character.colors[part.paint], shiny: part.paint === "eyes", noOutline: part.paint === "eyes" }),
        );
        cast.set(character.id, list);
        objects.push(...list);
      }
      const boil = boilAt(character.id, step);
      parts.forEach((part, j) => list[j]!.frames.push(...mat(chain(boil, part.matrix))));
    }
    for (const prop of growing) {
      const g = Math.max(1e-4, frame.props[prop.index] ?? 1);
      const place = chain(translate([prop.at[0], 0, prop.at[1]]), scale([g, g, g]), translate([-prop.at[0], 0, -prop.at[1]]));
      for (const part of prop.parts) part.object.frames.push(...mat(chain(place, part.matrix)));
    }
    for (const ride of rides) {
      const now = frame.rides.find((x) => x.character === ride.character && x.kind === ride.kind);
      const place = now ? chain(translate([now.x, now.bob, now.z]), rotateY(now.yaw), scale([Math.max(1e-4, now.grow), Math.max(1e-4, now.grow), Math.max(1e-4, now.grow)])) : scale([1e-4, 1e-4, 1e-4]);
      ride.parts.forEach((part, j) => ride.list[j]!.frames.push(...mat(chain(place, voxelFix(part.primitive, look, part.matrix)))));
    }
    const { position, target, fov } = frame.camera;
    camera.push(create(SceneCameraKeySchema, { position: position.map(r), target: target.map(r), fov: r(fov) }));
    if (frame.light !== lastLight) {
      const light = LIGHT_INFO[frame.light];
      lights.push(
        create(SceneLightKeySchema, {
          frame: f,
        sunColor: light.sun,
        ambientColor: light.ambient,
        intensity: light.intensity,
          sunDirection: normalize([Math.cos(light.elevation) * 8, Math.sin(light.elevation) * 12 + 1, 6]).map(r),
        }),
      );
      lastLight = frame.light;
    }
    const last = captions.at(-1);
    if (last && last.text === frame.caption) last.endFrame = f + 1;
    else if (frame.caption) captions.push(create(SceneCaptionSchema, { text: frame.caption, startFrame: f, endFrame: f + 1 }));
  }
  // A part that never moved does not need a frame each.
  for (const list of cast.values())
    for (const o of list) {
      if (o.frames.every((v, i) => v === o.frames[i % 16])) {
        o.matrix = o.frames.slice(0, 16);
        o.frames = [];
      }
    }

  return create(SceneBakeSchema, {
    version: 1,
    title: story.title,
    fps,
    frameCount,
    look,
    outline: story.style.outline,
    stepFps: story.style.stepFps,
    world: { skyTop: theme.sky[0], skyHorizon: theme.sky[1], fog: story.style.fog ?? theme.fog, groundColor: theme.ground },
    objects,
    camera,
    lights,
    captions,
  });
}

function object(init: Partial<Omit<SceneObject, "$typeName">> & Pick<SceneObject, "id" | "group" | "name" | "primitive" | "color">): SceneObject {
  return create(SceneObjectSchema, init);
}

/** The bake as the JSON the render script reads (the proto3 JSON form: camelCase names). */
export function bakeJson(bake: SceneBake): string {
  return JSON.stringify(toJson(SceneBakeSchema, bake));
}

/** Captions as SubRip subtitles, for a video player or an editor to lay over the render. */
export function captionsSrt(bake: SceneBake): string {
  const stamp = (frame: number) => {
    const ms = Math.round((frame / bake.fps) * 1000);
    const pad = (n: number, w = 2) => String(n).padStart(w, "0");
    return `${pad(Math.floor(ms / 3600000))}:${pad(Math.floor(ms / 60000) % 60)}:${pad(Math.floor(ms / 1000) % 60)},${pad(ms % 1000, 3)}`;
  };
  return bake.captions.map((c, i) => `${i + 1}\n${stamp(c.startFrame)} --> ${stamp(c.endFrame)}\n${c.text}\n`).join("\n");
}

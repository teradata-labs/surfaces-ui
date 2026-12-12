import { z } from "zod";

/**
 * The story document: everything Diorama draws, animates and prints comes from this one value. The agent writes it,
 * the panels edit it, and the stage, the checks and the print step only read it. Lengths are in scene units (one unit
 * is roughly one character's height); times are in seconds.
 */

export const LOOKS = ["clay", "toon", "lowpoly", "paper", "voxel"] as const;
export const THEMES = ["meadow", "moon", "spooky", "seaside", "desert", "snow", "city", "forest"] as const;
export const BODY_SHAPES = ["bean", "round", "pear", "block"] as const;
export const HEAD_SHAPES = ["round", "egg", "square"] as const;
export const EYE_STYLES = ["dot", "round", "sleepy", "visor"] as const;
export const EARS = ["none", "cat", "bunny", "bear", "pointy", "antenna"] as const;
export const HATS = ["none", "beanie", "wizard", "crown", "cap", "helmet", "bow"] as const;
export const TAILS = ["none", "short", "long"] as const;
export const ACCESSORIES = ["none", "scarf", "cape", "backpack"] as const;
export const ROLES = ["hero", "friend", "rival", "mentor", "extra"] as const;
export const ACTIONS = [
  "idle", "walk", "run", "hop", "wave", "dance", "look", "sit", "spin", "cheer", "shiver", "fall",
  // Everyday life: gardening, a workout, lunch, rowing a boat, driving a car, shopping with a bag, work at a desk.
  "garden", "exercise", "eat", "row", "drive", "shop", "work",
] as const;
export const FRAMINGS = ["wide", "medium", "close", "low", "high", "two-shot", "aerial"] as const;
export const MOVES = ["static", "push-in", "pull-out", "orbit", "pan"] as const;
export const LIGHTS = ["day", "golden", "dusk", "night", "overcast"] as const;
export const PROPS = [
  "tree", "pine", "rock", "house", "lamp", "mushroom", "cactus", "crystal", "cloud", "fence", "tent", "campfire",
  "planet", "coral", "pumpkin", "crate", "flower", "snowman", "tower", "boat",
  // Places for everyday life.
  "garden", "table", "stall", "desk", "gym", "pond", "car",
  // A growing town: a fountain for the square, and roadworks where something is broken.
  "fountain", "roadwork",
  // A town's streets: a main street across the set with pavements, a side street and a square behind (one prop).
  "roads",
] as const;
/** Actions that carry their character in something that moves with them. */
export const RIDES = { drive: "car", row: "boat" } as const;

const colour = z.string().regex(/^#[0-9a-fA-F]{6}$/, "a colour as #rrggbb");
const unit = (min: number, max: number) => z.number().min(min).max(max);
const id = z.string().regex(/^[a-z][a-z0-9-]{0,31}$/, "lower case letters, digits and -, starting with a letter");
const spot = z.tuple([unit(-8, 8), unit(-8, 8)]).describe("[x, z] on the ground; the set spans -8 to 8");

export const BodySchema = z.object({
  shape: z.enum(BODY_SHAPES).default("bean"),
  height: unit(0.5, 2).default(1).describe("1 is an average character"),
  width: unit(0.5, 1.6).default(1),
  headSize: unit(0.5, 1.8).default(1),
  headShape: z.enum(HEAD_SHAPES).default("round"),
  limbLength: unit(0.5, 1.6).default(1),
  limbThickness: unit(0.6, 1.6).default(1),
  eyes: z.enum(EYE_STYLES).default("round"),
  eyeSize: unit(0.5, 1.8).default(1),
  ears: z.enum(EARS).default("none"),
  hat: z.enum(HATS).default("none"),
  tail: z.enum(TAILS).default("none"),
  accessory: z.enum(ACCESSORIES).default("none"),
});

export const CharacterSchema = z.object({
  id,
  name: z.string().min(1).max(40),
  role: z.enum(ROLES).default("hero"),
  personality: z.string().max(200).default(""),
  body: BodySchema.default(BodySchema.parse({})),
  colors: z
    .object({ body: colour, head: colour, accent: colour, eyes: colour })
    .default({ body: "#e8a87c", head: "#f3c9a8", accent: "#41b3a3", eyes: "#2b2d42" }),
  home: spot.default([0, 0]).describe("where the character stands before any action moves them"),
});

export const PropSchema = z.object({
  kind: z.enum(PROPS),
  at: spot,
  scale: unit(0.2, 4).default(1),
  color: colour.optional(),
  label: z.string().max(24).optional().describe("a name shown above it, for a place that matters"),
  from: z.number().int().min(0).max(199).optional().describe("the shot it appears in, popping up early in it; absent: there from the start"),
  until: z.number().int().min(0).max(199).optional().describe("the shot it goes in, shrinking away late in it; absent: it stays"),
});

export const EFFECTS = ["sparks", "smoke", "confetti", "beam", "alarm", "spotlight", "glow", "thinking", "shake", "banner"] as const;
export const TONES = ["good", "bad", "alert", "info"] as const;

/** Something that happens on top of the action: a burst, a light, a beam, a shake, a banner. */
export const EffectSchema = z.object({
  kind: z.enum(EFFECTS),
  /** Where: on a character, or at a prop (its index in props). Neither is the middle of the set. */
  character: id.optional(),
  prop: z.number().int().min(0).max(39).optional(),
  /** For a beam: it runs between the character and the prop. */
  start: unit(0, 60).default(0).describe("seconds from the start of the shot"),
  duration: unit(0.2, 60).default(1.5),
  tone: z.enum(TONES).default("info"),
  /** For a banner: the words, short. */
  text: z.string().max(60).optional(),
});

export const ActionSchema = z.object({
  character: id,
  action: z.enum(ACTIONS),
  start: unit(0, 60).default(0).describe("seconds from the start of the shot"),
  duration: unit(0.2, 60).default(2),
  to: spot.optional().describe("for walk, run, hop, fall, drive, row and shop: where the character ends up"),
  face: id.optional().describe("for look: the character to turn towards"),
});

export const ShotSchema = z.object({
  id,
  title: z.string().min(1).max(60),
  duration: unit(0.5, 30).default(4),
  framing: z.enum(FRAMINGS).default("wide"),
  subject: id.optional().describe("the character the camera frames; the set's middle when missing"),
  move: z.enum(MOVES).default("static"),
  light: z.enum(LIGHTS).optional().describe("changes the light for this shot only"),
  caption: z.string().max(200).default("").describe("narration or a line of dialogue shown under the shot"),
  actions: z.array(ActionSchema).max(24).default([]),
  effects: z.array(EffectSchema).max(12).optional().describe("bursts, lights, beams and banners for moments that matter"),
});

export const StyleSchema = z.object({
  look: z.enum(LOOKS).default("toon"),
  outline: z.boolean().default(true),
  /** Stop-motion stepping: 12 draws on twos like hand-animated clay; 0 is smooth. */
  stepFps: z.union([z.literal(0), z.literal(8), z.literal(12), z.literal(24)]).default(0),
  palette: z.array(colour).min(3).max(6).default(["#f6d6ad", "#e07a5f", "#3d405b", "#81b29a", "#f2cc8f"]),
  light: z.enum(LIGHTS).default("day"),
  /** Names over characters' heads and labelled props. */
  labels: z.boolean().optional(),
  /** How thick the air is (three.js FogExp2 density); absent, the theme's own. A wide town reads better with less. */
  fog: z.number().min(0).max(0.1).optional(),
});

export const StorySchema = z.object({
  version: z.literal(1).default(1),
  title: z.string().min(1).max(80),
  logline: z.string().max(280).default(""),
  theme: z.enum(THEMES).default("meadow"),
  style: StyleSchema.default(StyleSchema.parse({})),
  characters: z.array(CharacterSchema).min(1).max(6),
  props: z.array(PropSchema).max(40).default([]),
  shots: z.array(ShotSchema).min(1).max(24),
});

export type Body = z.infer<typeof BodySchema>;
export type Character = z.infer<typeof CharacterSchema>;
export type Prop = z.infer<typeof PropSchema>;
export type Action = z.infer<typeof ActionSchema>;
export type Effect = z.infer<typeof EffectSchema>;
export type EffectKind = (typeof EFFECTS)[number];
export type Shot = z.infer<typeof ShotSchema>;
export type Style = z.infer<typeof StyleSchema>;
export type Story = z.infer<typeof StorySchema>;
export type Look = (typeof LOOKS)[number];
export type Theme = (typeof THEMES)[number];
export type Light = (typeof LIGHTS)[number];

export interface StoryProblem {
  path: string;
  message: string;
}

/** Reads a story from anything (a model's tool input, a saved file), filling defaults; never throws. */
export function parseStory(value: unknown): { story: Story } | { problems: StoryProblem[] } {
  const result = StorySchema.safeParse(value);
  if (result.success) return { story: result.data };
  return { problems: result.error.issues.map((issue) => ({ path: issue.path.join("/") || "/", message: issue.message })) };
}

/** JSON Schema of the story, for the agent's tool. */
export function storyJsonSchema(): Record<string, unknown> {
  return z.toJSONSchema(StorySchema, { io: "input", unrepresentable: "any" }) as Record<string, unknown>;
}

export function storyDuration(story: Story): number {
  return story.shots.reduce((sum, shot) => sum + shot.duration, 0);
}

/** Where each shot starts on the whole story's clock. */
export function shotStarts(story: Story): number[] {
  const starts: number[] = [];
  let at = 0;
  for (const shot of story.shots) {
    starts.push(at);
    at += shot.duration;
  }
  return starts;
}

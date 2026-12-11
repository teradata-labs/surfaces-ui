import { LOOK_INFO, THEME_INFO, dressSet, relook, retheme } from "./presets.js";
import type { Body, Character, Look, Shot, Story, Theme } from "./schema.js";
import { StorySchema } from "./schema.js";
import { hash } from "./math.js";

/**
 * The scripted director: builds a story from a prompt with no model, by reading its words for a look, a theme, a cast
 * and what happens. It is what Diorama uses when no model is connected, and it says so. A model writes far better
 * stories through the same tools; this one keeps the tool useful (and testable) without one.
 */

const LOOK_WORDS: [RegExp, Look][] = [
  [/\b(clay|claymation|plasticine|stop[- ]?motion)\b/i, "clay"],
  [/\b(paper|cut-?out|papercraft|card(board)?)\b/i, "paper"],
  [/\b(voxel|blocky|blocks?|cubes?)\b/i, "voxel"],
  [/\b(low[- ]?poly|retro|faceted|ps1)\b/i, "lowpoly"],
  [/\b(toon|cartoon|cel|anime|comic)\b/i, "toon"],
];

const THEME_WORDS: [RegExp, Theme][] = [
  [/\b(moon|space|stars?|planet|astronaut|galaxy|rocket)\b/i, "moon"],
  [/\b(ghost|spooky|halloween|haunted|witch|night ?mare|creepy)\b/i, "spooky"],
  [/\b(beach|sea|ocean|island|seaside|shore|boat|sail)/i, "seaside"],
  [/\b(desert|cactus|dunes?|sand)\b/i, "desert"],
  [/\b(snow|winter|ice|icy|frozen|cold|penguin)/i, "snow"],
  [/\b(city|town|street|rooftop|downtown)\b/i, "city"],
  [/\b(forest|woods|woodland|camp(ing|fire)?)\b/i, "forest"],
  [/\b(meadow|garden|field|farm|spring)\b/i, "meadow"],
];

interface Archetype {
  words: RegExp;
  name: string;
  body: Partial<Body>;
  colors: Character["colors"];
  personality: string;
}

const ARCHETYPES: Archetype[] = [
  { words: /\brobot|android|bot\b/i, name: "Bolt", body: { shape: "block", headShape: "square", eyes: "visor", ears: "antenna", limbThickness: 1.1 }, colors: { body: "#9aa5b1", head: "#cfd8dc", accent: "#ff6f59", eyes: "#2ec4b6" }, personality: "curious and literal, beeps when nervous" },
  { words: /\bcats?|kitten\b/i, name: "Miso", body: { shape: "bean", ears: "cat", tail: "long", eyes: "sleepy" }, colors: { body: "#f4a259", head: "#f6bd60", accent: "#bc4b51", eyes: "#2b2d42" }, personality: "proud, secretly kind" },
  { words: /\b(bunny|rabbit|hare)s?\b/i, name: "Pip", body: { shape: "pear", ears: "bunny", tail: "short", headSize: 1.15 }, colors: { body: "#f1e3d3", head: "#fffaf0", accent: "#f28482", eyes: "#2b2d42" }, personality: "jumpy and brave when it counts" },
  { words: /\bbears?\b/i, name: "Bruno", body: { shape: "round", ears: "bear", width: 1.35, height: 1.2 }, colors: { body: "#8d6346", head: "#a47551", accent: "#d4a373", eyes: "#1b1b1b" }, personality: "gentle, slow, loves snacks" },
  { words: /\bfox(es)?\b/i, name: "Rue", body: { shape: "bean", ears: "pointy", tail: "long", headShape: "egg" }, colors: { body: "#e76f51", head: "#f4a261", accent: "#fefae0", eyes: "#2b2d42" }, personality: "quick talker with a plan for everything" },
  { words: /\b(wizard|witch|mage|sorcer)/i, name: "Elda", body: { shape: "pear", hat: "wizard", accessory: "cape", height: 1.15 }, colors: { body: "#5e548e", head: "#f3c9a8", accent: "#9f86c0", eyes: "#231942" }, personality: "absent-minded, powerful by accident" },
  { words: /\bghosts?\b/i, name: "Boo", body: { shape: "round", headSize: 1.2, limbLength: 0.7, eyes: "round" }, colors: { body: "#f8f9fa", head: "#ffffff", accent: "#ced4da", eyes: "#212529" }, personality: "shy, wants a friend more than a fright" },
  { words: /\bfrogs?|toads?\b/i, name: "Ribbit", body: { shape: "round", headShape: "egg", eyeSize: 1.5, width: 1.2, height: 0.85 }, colors: { body: "#6a994e", head: "#a7c957", accent: "#f2e8cf", eyes: "#1b1b1b" }, personality: "laid back, sings off key" },
  { words: /\b(astronaut|spaceman|cosmonaut)/i, name: "Nova", body: { shape: "bean", hat: "helmet", accessory: "backpack", width: 1.15 }, colors: { body: "#f1faee", head: "#f3c9a8", accent: "#e63946", eyes: "#1d3557" }, personality: "brave, a little homesick" },
  { words: /\b(knight|hero|warrior)/i, name: "Sir Tumble", body: { shape: "block", hat: "helmet", accessory: "cape" }, colors: { body: "#8d99ae", head: "#f3c9a8", accent: "#d90429", eyes: "#2b2d42" }, personality: "honourable, trips over everything" },
  { words: /\b(aliens?|martian)/i, name: "Zib", body: { shape: "pear", headShape: "egg", headSize: 1.4, ears: "antenna", eyes: "round", eyeSize: 1.4 }, colors: { body: "#70e000", head: "#9ef01a", accent: "#7400b8", eyes: "#10002b" }, personality: "friendly, misunderstands everything" },
  { words: /\bpenguins?\b/i, name: "Waddle", body: { shape: "round", limbLength: 0.7, height: 0.9 }, colors: { body: "#22223b", head: "#22223b", accent: "#f2a65a", eyes: "#ffffff" }, personality: "dignified until it slides" },
  { words: /\b(kid|girl|boy|child|princess|prince)/i, name: "June", body: { shape: "bean", hat: "bow", height: 0.9, headSize: 1.2 }, colors: { body: "#ffafcc", head: "#f3c9a8", accent: "#a2d2ff", eyes: "#2b2d42" }, personality: "loud, fearless, asks why" },
  { words: /\b(snowman|snow ?person)/i, name: "Flurry", body: { shape: "round", hat: "beanie", accessory: "scarf" }, colors: { body: "#f8f9fa", head: "#ffffff", accent: "#d62828", eyes: "#1b1b1b" }, personality: "afraid of summer" },
  { words: /\b(dragon|dino(saur)?|monster)/i, name: "Ember", body: { shape: "pear", tail: "long", ears: "pointy", width: 1.25 }, colors: { body: "#2a9d8f", head: "#52b69a", accent: "#f4a261", eyes: "#1b1b1b" }, personality: "big, soft-hearted, sneezes sparks" },
];

const FALLBACK: Archetype[] = [
  { words: /$^/, name: "Tilly", body: { shape: "bean", hat: "beanie", accessory: "scarf" }, colors: { body: "#e07a5f", head: "#f3c9a8", accent: "#3d405b", eyes: "#2b2d42" }, personality: "hopeful and a bit clumsy" },
  { words: /$^/, name: "Gus", body: { shape: "round", hat: "cap", width: 1.2 }, colors: { body: "#81b29a", head: "#f2cc8f", accent: "#3d405b", eyes: "#2b2d42" }, personality: "steady, says little, always there" },
];

const VERBS: [RegExp, Shot["actions"][number]["action"], string][] = [
  [/\bdanc/i, "dance", "dances"],
  [/\b(race|run|chase|escape)/i, "run", "runs for it"],
  [/\b(jump|hop|leap|bounce)/i, "hop", "jumps"],
  [/\b(fly|float|soar)/i, "hop", "tries to fly"],
  [/\b(lost|search|find|look(ing)? for)/i, "look", "searches"],
  [/\b(spin|twirl)/i, "spin", "spins"],
  [/\b(cold|freez|shiver)/i, "shiver", "shivers"],
  [/\b(sing|celebrat|party|win)/i, "cheer", "celebrates"],
  [/\b(garden|plant|grow|seed)/i, "garden", "gardens"],
  [/\b(exercis|train|work ?out|gym|fit)/i, "exercise", "works out"],
  [/\b(lunch|picnic|eat|dinner|breakfast|snack)/i, "eat", "has lunch"],
  [/\b(row|boat|lake|sail|fish)/i, "row", "rows across the water"],
  [/\b(drive|driv|car\b|road trip)/i, "drive", "drives around town"],
  [/\b(shop|market|buy)/i, "shop", "goes shopping"],
  [/\b(work|office|job|cod(e|ing))/i, "work", "works"],
];

/** Where a verb happens, when it needs a place: a bed to dig, a table to eat at, water to row on. */
const VERB_PLACE: Partial<Record<Shot["actions"][number]["action"], Story["props"][number]>> = {
  garden: { kind: "garden", at: [1.2, 1.4], scale: 1 },
  exercise: { kind: "gym", at: [1.2, 1.2], scale: 1 },
  eat: { kind: "table", at: [1.2, 1.9], scale: 1 },
  row: { kind: "pond", at: [0.8, 1.8], scale: 1.4 },
  shop: { kind: "stall", at: [1.8, -0.6], scale: 1 },
  work: { kind: "desk", at: [1.2, 1.9], scale: 1 },
};
/** Verbs that take the character somewhere. */
const travels = (action: string) => action === "run" || action === "hop" || action === "drive" || action === "row" || action === "shop";

function pickLook(prompt: string, seed: string): Look {
  for (const [re, look] of LOOK_WORDS) if (re.test(prompt)) return look;
  const looks = Object.keys(LOOK_INFO) as Look[];
  return looks[Math.floor(hash(seed, 7) * looks.length)]!;
}

function pickTheme(prompt: string): Theme {
  for (const [re, theme] of THEME_WORDS) if (re.test(prompt)) return theme;
  return "meadow";
}

function castFrom(prompt: string): Archetype[] {
  const found = ARCHETYPES.map((a) => ({ a, at: prompt.search(a.words) })).filter((x) => x.at >= 0).sort((x, y) => x.at - y.at).map((x) => x.a);
  const cast = found.slice(0, 3);
  for (const extra of FALLBACK) if (cast.length < 2) cast.push(extra);
  return cast;
}

const slug = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 32) || "someone";

function titleFrom(prompt: string, hero: string): string {
  const cleaned = prompt
    .replace(/^\s*(new|another) story\s*(about|where)?\s*:?\s*/i, "")
    .replace(/\b(in|as|with)?\s*(a\s+)?(claymation|clay|stop[- ]?motion|paper cut-?out|paper|voxel|low[- ]?poly|toon|cartoon)\s*(style|look)?\b/gi, "")
    .replace(/[—–-]\s*$/, "")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/[.!?,;:]+$/, "");
  if (cleaned.length >= 6 && cleaned.length <= 60) return cleaned[0]!.toUpperCase() + cleaned.slice(1);
  return `The tale of ${hero}`;
}

/** The kinds of character a prompt names (robot, fox...), by the name the director gives them. */
export function castNamed(prompt: string): string[] {
  return ARCHETYPES.filter((a) => a.words.test(prompt)).map((a) => a.name);
}

/** A whole story from a prompt. The same prompt always gives the same story. */
export function directStory(prompt: string): Story {
  const seed = prompt.trim().toLowerCase();
  const look = pickLook(prompt, seed);
  const theme = pickTheme(prompt);
  const cast = castFrom(prompt);
  const verb = VERBS.find(([re]) => re.test(prompt)) ?? [/./, "dance", "dances"] as const;
  const used = new Set<string>();
  const characters: Character[] = cast.map((a, i) => {
    let id = slug(a.name);
    while (used.has(id)) id = `${id}-2`;
    used.add(id);
    const x = i === 0 ? -1.6 : i === 1 ? 1.8 : 0.2;
    return { id, name: a.name, role: i === 0 ? "hero" : i === 1 ? "friend" : "extra", personality: a.personality, body: { ...DEFAULT_BODY, ...a.body }, colors: a.colors, home: [x, i === 2 ? -1.5 : 0] };
  });
  const hero = characters[0]!;
  const friend = characters[1]!;
  const place = THEME_INFO[theme].place;
  const doing = verb[2];
  const shots: Shot[] = [
    { id: "opening", title: "Opening", duration: 4, framing: "wide", move: "push-in", caption: `In a quiet corner of the ${place}, ${hero.name} wanted one thing.`, actions: [{ character: hero.id, action: "idle", start: 0, duration: 4 }] },
    { id: "wish", title: "The wish", duration: 3.5, framing: "close", subject: hero.id, move: "static", caption: `"${wishLine(verb[1])}"`, actions: [{ character: hero.id, action: "look", start: 0, duration: 2, face: friend.id }, { character: hero.id, action: "shiver", start: 2, duration: 1.5 }] },
    { id: "meeting", title: "A friend", duration: 4, framing: "two-shot", subject: hero.id, move: "orbit", caption: `${friend.name} had an idea.`, actions: [{ character: hero.id, action: "walk", start: 0, duration: 2.2, to: [-0.6, 0.3] }, { character: friend.id, action: "wave", start: 0.6, duration: 2.4 }, { character: hero.id, action: "look", start: 2.3, duration: 1.7, face: friend.id }] },
    { id: "try", title: "The attempt", duration: 4.5, framing: "medium", subject: hero.id, move: "pan", caption: `So ${hero.name} ${doing}... and tumbles.`, actions: [{ character: hero.id, action: verb[1], start: 0, duration: 2.6, ...(travels(verb[1]) ? { to: [1.2, 1.2] as [number, number] } : {}), ...(verb[1] === "look" ? { face: friend.id } : {}) }, { character: hero.id, action: "fall", start: 2.8, duration: 1 }] },
    { id: "again", title: "Again, together", duration: 5, framing: "low", subject: hero.id, move: "push-in", light: theme === "moon" ? "night" : "golden", caption: `Together, they ${doing.replace(/s\b/, "")} until the ${place} ${theme === "moon" ? "glows" : "glows gold"}.`, actions: [{ character: hero.id, action: verb[1] === "look" ? "cheer" : verb[1], start: 0, duration: 4, ...(travels(verb[1]) ? { to: [0.2, 2.2] as [number, number] } : {}) }, { character: friend.id, action: "dance", start: 0.4, duration: 4.2 }] },
    { id: "ending", title: "Ending", duration: 4, framing: "high", move: "pull-out", caption: "The end.", actions: characters.map((c) => ({ character: c.id, action: "cheer" as const, start: 0, duration: 3 })) },
  ];
  if (characters[2]) shots[2]!.actions.push({ character: characters[2].id, action: "hop", start: 1, duration: 2, to: [0.6, -0.8] });
  return StorySchema.parse({
    title: titleFrom(prompt, hero.name),
    logline: `${hero.name}, ${hero.personality}, ${doing} in the ${place} with help from ${friend.name}.`,
    theme,
    style: { look, outline: LOOK_INFO[look].outline, stepFps: LOOK_INFO[look].stepFps, palette: THEME_INFO[theme].palette, light: THEME_INFO[theme].light },
    characters,
    props: [...dressSet(theme, seed), ...(VERB_PLACE[verb[1]] ? [VERB_PLACE[verb[1]]!] : [])].slice(0, 40),
    shots,
  });
}

const DEFAULT_BODY: Body = { shape: "bean", height: 1, width: 1, headSize: 1, headShape: "round", limbLength: 1, limbThickness: 1, eyes: "round", eyeSize: 1, ears: "none", hat: "none", tail: "none", accessory: "none" };

function wishLine(action: string): string {
  switch (action) {
    case "dance": return "If only I could dance.";
    case "run": return "I have to be fast enough.";
    case "hop": return "Just once, I want to get off the ground.";
    case "look": return "It has to be here somewhere.";
    case "shiver": return "Will it ever be warm again?";
    case "garden": return "This year, the garden will grow.";
    case "exercise": return "Stronger every day.";
    case "eat": return "Is it lunchtime yet?";
    case "row": return "I wonder what is on the other side.";
    case "drive": return "Where does this road go?";
    case "shop": return "Just a few things.";
    case "work": return "One more thing, then lunch.";
    default: return "Today is the day.";
  }
}

/**
 * A follow-up instruction to the scripted director: a look, a theme, a body change, the pace. Returns the new story
 * and what was done, or nothing when it does not understand (the caller then says so).
 */
export function directEdit(story: Story, prompt: string): { story: Story; did: string[] } | undefined {
  let next = structuredClone(story);
  const did: string[] = [];
  for (const [re, look] of LOOK_WORDS)
    if (re.test(prompt) && look !== next.style.look) {
      next = relook(next, look);
      did.push(`changed the look to ${LOOK_INFO[look].label.toLowerCase()}`);
      break;
    }
  for (const [re, theme] of THEME_WORDS)
    if (re.test(prompt) && theme !== next.theme) {
      next = retheme(next, theme);
      did.push(`moved the story to the ${THEME_INFO[theme].label.toLowerCase()}`);
      break;
    }
  const target = next.characters.find((c) => new RegExp(`\\b${c.name}\\b`, "i").test(prompt)) ?? next.characters[0]!;
  const body = target.body;
  const bump = (key: keyof Body, by: number, min: number, max: number, words: string) => {
    (body[key] as number) = Math.round(Math.min(max, Math.max(min, (body[key] as number) + by)) * 100) / 100;
    did.push(`${words} ${target.name}`);
  };
  if (/\b(taller|grow)\b/i.test(prompt)) bump("height", 0.25, 0.5, 2, "made taller:");
  if (/\b(shorter|smaller|tiny)\b/i.test(prompt)) bump("height", -0.2, 0.5, 2, "made smaller:");
  if (/\bbig(ger)? head\b/i.test(prompt)) bump("headSize", 0.25, 0.5, 1.8, "gave a bigger head to");
  if (/\bsmall(er)? head\b/i.test(prompt)) bump("headSize", -0.2, 0.5, 1.8, "gave a smaller head to");
  if (/\b(thick(er)?|sturd(y|ier)|chunk(y|ier))\b/i.test(prompt)) bump("limbThickness", 0.3, 0.6, 1.6, "thickened the arms and legs of");
  if (/\b(long(er)? (legs|arms|limbs))\b/i.test(prompt)) bump("limbLength", 0.25, 0.5, 1.6, "lengthened the limbs of");
  if (/\b(wider|rounder|chubb)/i.test(prompt)) bump("width", 0.25, 0.5, 1.6, "made rounder:");
  if (/\b(slower|calmer)\b/i.test(prompt)) {
    next.shots = next.shots.map((s) => ({ ...s, duration: Math.min(30, s.duration * 1.3), actions: s.actions.map((a) => ({ ...a, start: a.start * 1.3, duration: Math.min(60, a.duration * 1.3) })) }));
    did.push("slowed every shot down");
  }
  if (/\b(faster|snappier|quicker)\b/i.test(prompt)) {
    next.shots = next.shots.map((s) => ({ ...s, duration: Math.max(0.5, s.duration * 0.75), actions: s.actions.map((a) => ({ ...a, start: a.start * 0.75, duration: Math.max(0.2, a.duration * 0.75) })) }));
    did.push("tightened every shot");
  }
  if (/\b(no|without|remove) outlines?\b/i.test(prompt)) {
    next.style.outline = false;
    did.push("removed the outlines");
  } else if (/\boutlines?\b/i.test(prompt)) {
    next.style.outline = true;
    did.push("added outlines");
  }
  if (/\b(night|dark)\b/i.test(prompt)) {
    next.style.light = "night";
    did.push("made it night");
  } else if (/\b(sunset|golden)\b/i.test(prompt)) {
    next.style.light = "golden";
    did.push("set it at golden hour");
  }
  if (did.length === 0) return undefined;
  return { story: StorySchema.parse(next), did };
}

/**
 * A character of the kind a word names ("robot", "fox", "wizard"), for anything that builds a cast without a prompt.
 * `fallback` picks one of the plain characters when the word names no kind.
 */
export function characterLike(word: string, fallback = 0): Pick<Character, "body" | "colors" | "personality"> & { name: string } {
  const a = ARCHETYPES.find((x) => x.words.test(word)) ?? FALLBACK[fallback % FALLBACK.length]!;
  return { name: a.name, body: { ...DEFAULT_BODY, ...a.body }, colors: a.colors, personality: a.personality };
}

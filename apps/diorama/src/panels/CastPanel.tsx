import { Button, ChipGroup, Notice, Select, TextField } from "@surfaces-ui/components";
import { useState } from "react";
import type { StoryEdit } from "../story/edit.js";
import { hash } from "../story/math.js";
import { ACCESSORIES, BODY_SHAPES, type Body, type Character, EARS, EYE_STYLES, HATS, HEAD_SHAPES, ROLES, type Story, TAILS } from "../story/schema.js";
import { ColorField, Slider, optionsOf } from "./controls.js";

type Edit = (edits: StoryEdit[], note: string, mergeKey?: string) => string | undefined;

const SLIDERS: { key: keyof Body; label: string; min: number; max: number }[] = [
  { key: "height", label: "Height", min: 0.5, max: 2 },
  { key: "width", label: "Build", min: 0.5, max: 1.6 },
  { key: "headSize", label: "Head", min: 0.5, max: 1.8 },
  { key: "limbLength", label: "Limb length", min: 0.5, max: 1.6 },
  { key: "limbThickness", label: "Limb thickness", min: 0.6, max: 1.6 },
  { key: "eyeSize", label: "Eyes", min: 0.5, max: 1.8 },
];

const PICKS: { key: keyof Body; label: string; values: readonly string[] }[] = [
  { key: "shape", label: "Body", values: BODY_SHAPES },
  { key: "headShape", label: "Head shape", values: HEAD_SHAPES },
  { key: "eyes", label: "Eye style", values: EYE_STYLES },
  { key: "ears", label: "Ears", values: EARS },
  { key: "hat", label: "Hat", values: HATS },
  { key: "tail", label: "Tail", values: TAILS },
  { key: "accessory", label: "Accessory", values: ACCESSORIES },
];

/** The character builder: pick someone, then change their body, face, outfit, colours and personality. */
export function CastPanel({ story, edit }: { story: Story; edit: Edit }) {
  const [selected, setSelected] = useState(story.characters[0]?.id ?? "");
  const [problem, setProblem] = useState<string | undefined>();
  const index = Math.max(0, story.characters.findIndex((c) => c.id === selected));
  const character = story.characters[index]!;
  const at = `/characters/${index}`;
  const run = (edits: StoryEdit[], note: string, mergeKey?: string) => setProblem(edit(edits, note, mergeKey));

  const add = () => {
    const n = story.characters.length;
    const id = uniqueId(story, "newcomer");
    const palette = story.style.palette;
    const fresh: Character = {
      id,
      name: "Newcomer",
      role: "extra",
      personality: "",
      body: { shape: "bean", height: 0.9, width: 1, headSize: 1.1, headShape: "round", limbLength: 1, limbThickness: 1, eyes: "round", eyeSize: 1, ears: "none", hat: "none", tail: "none", accessory: "none" },
      colors: { body: palette[n % palette.length]!, head: "#f3c9a8", accent: palette[(n + 2) % palette.length]!, eyes: "#2b2d42" },
      home: [n % 2 ? 2.5 : -2.5, -1],
    };
    run([{ op: "insert", path: "/characters/-", value: fresh }], "Add a character");
    setSelected(id);
  };

  const remove = () => {
    // Actions and framings that name them go too, so the story stays valid.
    const shots = story.shots.map((s) => ({ ...s, subject: s.subject === character.id ? undefined : s.subject, actions: s.actions.filter((a) => a.character !== character.id && a.face !== character.id) }));
    const message = edit([{ op: "set", path: "/shots", value: shots }, { op: "remove", path: at }], `Remove ${character.name}`);
    setProblem(message);
    if (!message) setSelected(story.characters.find((c) => c.id !== character.id)?.id ?? "");
  };

  const shuffle = () => {
    const seed = `${character.id}${Date.now()}`;
    const pick = <T,>(values: readonly T[], i: number) => values[Math.floor(hash(seed, i) * values.length)]!;
    const body: Body = {
      ...character.body,
      shape: pick(BODY_SHAPES, 1), headShape: pick(HEAD_SHAPES, 2), eyes: pick(EYE_STYLES, 3), ears: pick(EARS, 4), hat: pick(HATS, 5), tail: pick(TAILS, 6), accessory: pick(ACCESSORIES, 7),
      height: round(0.8 + hash(seed, 8) * 0.5), width: round(0.8 + hash(seed, 9) * 0.5), headSize: round(0.9 + hash(seed, 10) * 0.5),
    };
    run([{ op: "set", path: `${at}/body`, value: body }], `Shuffle ${character.name}`);
  };

  return (
    <div className="dio-form">
      <div className="dio-row">
        <ChipGroup label="Cast" options={story.characters.map((c) => ({ value: c.id, label: c.name }))} value={character.id} onChange={setSelected} />
      </div>
      <div className="dio-row dio-actions">
        <Button size="sm" onClick={add} disabled={story.characters.length >= 6}>Add character</Button>
        <Button size="sm" variant="quiet" onClick={shuffle}>Shuffle look</Button>
        <Button size="sm" variant="quiet" onClick={remove} disabled={story.characters.length <= 1}>Remove</Button>
      </div>
      {problem ? <Notice tone="warning" onDismiss={() => setProblem(undefined)}>{problem}</Notice> : null}
      <div className="dio-grid2">
        <TextField label="Name" value={character.name} onChange={(v) => run([{ op: "set", path: `${at}/name`, value: v || " " }], "Rename", `${at}/name`)} />
        <Select label="Role" value={character.role} options={optionsOf(ROLES)} onChange={(v) => run([{ op: "set", path: `${at}/role`, value: v }], "Change role")} />
      </div>
      <TextField label="Personality" value={character.personality} help="The agent writes them this way." onChange={(v) => run([{ op: "set", path: `${at}/personality`, value: v }], "Personality", `${at}/personality`)} />
      <fieldset>
        <legend>Proportions</legend>
        {SLIDERS.map((s) => (
          <Slider key={s.key} label={s.label} min={s.min} max={s.max} value={character.body[s.key] as number} format={(v) => `${Math.round(v * 100)}%`} onChange={(v) => run([{ op: "set", path: `${at}/body/${s.key}`, value: v }], `${s.label} of ${character.name}`, `${at}/body/${s.key}`)} />
        ))}
      </fieldset>
      <fieldset>
        <legend>Shape and outfit</legend>
        <div className="dio-grid2">
          {PICKS.map((p) => (
            <Select key={p.key} label={p.label} value={character.body[p.key] as string} options={optionsOf(p.values)} onChange={(v) => run([{ op: "set", path: `${at}/body/${p.key}`, value: v }], `${p.label} of ${character.name}`)} />
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend>Colours</legend>
        <div className="dio-colors">
          {(["body", "head", "accent", "eyes"] as const).map((k) => (
            <ColorField key={k} label={k === "head" ? "Skin and hands" : k === "accent" ? "Accent" : k === "eyes" ? "Eyes" : "Body"} value={character.colors[k]} onChange={(v) => run([{ op: "set", path: `${at}/colors/${k}`, value: v }], `Colour of ${character.name}`, `${at}/colors/${k}`)} />
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend>Starting spot</legend>
        <Slider label="Left to right" min={-6} max={6} step={0.1} value={character.home[0]} onChange={(v) => run([{ op: "set", path: `${at}/home/0`, value: v }], `Move ${character.name}`, `${at}/home`)} />
        <Slider label="Back to front" min={-6} max={6} step={0.1} value={character.home[1]} onChange={(v) => run([{ op: "set", path: `${at}/home/1`, value: v }], `Move ${character.name}`, `${at}/home`)} />
      </fieldset>
    </div>
  );
}

const round = (v: number) => Math.round(v * 100) / 100;

export function uniqueId(story: Story, base: string): string {
  const taken = new Set([...story.characters.map((c) => c.id), ...story.shots.map((s) => s.id)]);
  let id = base;
  for (let i = 2; taken.has(id); i++) id = `${base}-${i}`;
  return id;
}

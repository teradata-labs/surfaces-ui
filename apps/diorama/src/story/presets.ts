import { hash } from "./math.js";
import type { Light, Look, Prop, Story, Theme } from "./schema.js";

/** What each look is, in a person's words, and what it sets. */
export const LOOK_INFO: Record<Look, { label: string; description: string; outline: boolean; stepFps: 0 | 8 | 12 | 24 }> = {
  clay: { label: "Claymation", description: "Soft clay, thumb-pressed, animated on twos like stop motion", outline: false, stepFps: 12 },
  toon: { label: "Toon", description: "Flat cel shading with ink outlines", outline: true, stepFps: 0 },
  lowpoly: { label: "Low poly", description: "Faceted shapes and flat colour, like an early 3D game", outline: false, stepFps: 0 },
  paper: { label: "Paper cut-out", description: "Flattened card figures with bold outlines, moved a step at a time", outline: true, stepFps: 8 },
  voxel: { label: "Voxel", description: "Everything built from blocks", outline: false, stepFps: 0 },
};

export interface ThemeInfo {
  label: string;
  /** Where it is, as a story says it: "the haunted town". */
  place: string;
  ground: string;
  sky: [string, string];
  fog: number;
  palette: string[];
  props: Prop["kind"][];
  light: Light;
}

export const THEME_INFO: Record<Theme, ThemeInfo> = {
  meadow: { label: "Meadow", place: "meadow", ground: "#9cc46b", sky: ["#bfe3f5", "#f7f3e3"], fog: 0.02, palette: ["#f6d6ad", "#e07a5f", "#3d405b", "#81b29a", "#f2cc8f"], props: ["tree", "flower", "rock", "mushroom", "fence"], light: "day" },
  moon: { label: "Moon", place: "moon", ground: "#c9c6d9", sky: ["#0d1030", "#2b2f66"], fog: 0.01, palette: ["#d9d7f1", "#7f7bd6", "#f2b880", "#4ecdc4", "#2b2d42"], props: ["crystal", "rock", "planet", "tower"], light: "night" },
  spooky: { label: "Spooky", place: "haunted town", ground: "#4a4458", sky: ["#2d1e3e", "#6b4e71"], fog: 0.06, palette: ["#ff9f1c", "#6a4c93", "#c5d86d", "#2e294e", "#f4f1de"], props: ["pumpkin", "pine", "lamp", "rock", "house"], light: "dusk" },
  seaside: { label: "Seaside", place: "seaside", ground: "#f0d9a7", sky: ["#8fd3fe", "#fdf6e3"], fog: 0.015, palette: ["#ffb4a2", "#6cc3d5", "#ffd166", "#06d6a0", "#118ab2"], props: ["boat", "coral", "rock", "tent"], light: "golden" },
  desert: { label: "Desert", place: "desert", ground: "#e3b57a", sky: ["#f9c784", "#fcefd9"], fog: 0.02, palette: ["#e76f51", "#f4a261", "#2a9d8f", "#264653", "#e9c46a"], props: ["cactus", "rock", "tent", "crate"], light: "golden" },
  snow: { label: "Snow", place: "snowfields", ground: "#eef4f8", sky: ["#c8dcec", "#f5f9fc"], fog: 0.04, palette: ["#d62828", "#a8dadc", "#457b9d", "#1d3557", "#f1faee"], props: ["pine", "snowman", "rock", "house"], light: "overcast" },
  city: { label: "Tiny city", place: "tiny city", ground: "#a7a9ac", sky: ["#ffcdb2", "#ffe8d6"], fog: 0.03, palette: ["#ef476f", "#ffd166", "#06d6a0", "#118ab2", "#073b4c"], props: ["house", "lamp", "tower", "crate", "tree"], light: "dusk" },
  forest: { label: "Deep forest", place: "deep forest", ground: "#5b7f4a", sky: ["#a3c9a8", "#e9f5db"], fog: 0.05, palette: ["#bc6c25", "#dda15e", "#606c38", "#283618", "#fefae0"], props: ["pine", "tree", "mushroom", "campfire", "rock"], light: "day" },
};

export const LIGHT_INFO: Record<Light, { sun: string; ambient: string; intensity: number; elevation: number }> = {
  day: { sun: "#fff6e5", ambient: "#bcd6ff", intensity: 2.2, elevation: 1.1 },
  golden: { sun: "#ffc27a", ambient: "#ffd9b0", intensity: 2.0, elevation: 0.35 },
  dusk: { sun: "#ffa07a", ambient: "#9a88c4", intensity: 1.8, elevation: 0.3 },
  night: { sun: "#c4d0ff", ambient: "#6f78c4", intensity: 1.5, elevation: 0.9 },
  overcast: { sun: "#eef2f5", ambient: "#d5dde5", intensity: 1.3, elevation: 1.2 },
};

/** Set dressing for a theme, placed in a ring around the action so nothing stands where the characters walk. */
export function dressSet(theme: Theme, seed: string, count = 9): Prop[] {
  const info = THEME_INFO[theme];
  const props: Prop[] = [];
  for (let i = 0; i < count; i++) {
    const angle = (i / count) * Math.PI * 2 + hash(seed, i) * 0.5;
    const radius = 4.2 + hash(seed, i + 100) * 3;
    const kind = info.props[Math.floor(hash(seed, i + 200) * info.props.length)]!;
    props.push({ kind, at: [round(Math.sin(angle) * radius), round(-Math.abs(Math.cos(angle)) * radius * 0.9 - 0.5)], scale: round(0.8 + hash(seed, i + 300) * 0.7) });
  }
  return props;
}

const round = (v: number) => Math.round(v * 100) / 100;

/** Moves a story to another theme: the set, palette and light follow, characters and shots stay. */
export function retheme(story: Story, theme: Theme): Story {
  const info = THEME_INFO[theme];
  return { ...story, theme, props: dressSet(theme, story.title), style: { ...story.style, palette: info.palette, light: info.light } };
}

/** Moves a story to another look, with the outline and stepping that look is known for. */
export function relook(story: Story, look: Look): Story {
  const info = LOOK_INFO[look];
  return { ...story, style: { ...story.style, look, outline: info.outline, stepFps: info.stepFps } };
}

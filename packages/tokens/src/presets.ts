import { type ChartTone, type SeriesOrderName, chartColors, chartColorsFrom } from "./charts.js";
import type { Theme } from "./theme.js";

const charts = (order: SeriesOrderName): Theme["charts"] => ({ light: chartColors(order, "light"), dark: chartColors(order, "dark") });

/**
 * Built-in themes. `defaultTheme` is the first.
 *
 * The chrome is deliberately quiet: near-neutral surfaces with a slight tint
 * of the accent's family and one accent, so that the colour on a page is the
 * data. Each preset's charts open with the hue of its accent and then follow
 * an order tested for telling neighbours apart, so a page and its charts read
 * as one design.
 */
export const presets: readonly Theme[] = [
  {
    // Cool ink type on near-neutral greys with a trace of blue, one indigo accent.
    name: "Ink",
    light: { background: "#FBFBFC", surface: "#F0F0F2", text: "#141633", muted: "#565A78", accent: "#5B4FE0", onAccent: "#FFFFFF" },
    dark: { background: "#0C0C0F", surface: "#17181B", text: "#ECEDFB", muted: "#9EA2C2", accent: "#909AFE", onAccent: "#0C0C0F" },
    radius: 10,
    font: "system",
    density: "comfortable",
    charts: charts("Ink"),
  },
  {
    // The demo theme: deep blue-green surfaces in the dark and a bright teal accent, so charts carry the colour.
    name: "Aurora",
    light: { background: "#FAFCFC", surface: "#EFF3F3", text: "#0E2226", muted: "#4E6468", accent: "#07796F", onAccent: "#FFFFFF" },
    dark: { background: "#070B0C", surface: "#111517", text: "#E6F4F5", muted: "#93ABAF", accent: "#2FD3B5", onAccent: "#050B0D" },
    radius: 12,
    font: "system",
    density: "comfortable",
    charts: charts("Aurora"),
  },
  {
    // Natural greys with a warm yellow tint, like paper and sand, and a burnt orange accent with some brown in it.
    name: "Sand",
    light: { background: "#F9F9F6", surface: "#EFEEE9", text: "#201D11", muted: "#666046", accent: "#A55200", onAccent: "#FFFFFF" },
    dark: { background: "#13120F", surface: "#1D1D1A", text: "#F5F2E5", muted: "#B0A98E", accent: "#F99532", onAccent: "#14120A" },
    radius: 10,
    font: "system",
    density: "comfortable",
    charts: charts("Sand"),
  },
  {
    // A deep pink-purple accent on plum-tinted greys; in the dark the greys turn warm, toward wine.
    name: "Berry",
    light: { background: "#FBFAFB", surface: "#F1F0F1", text: "#261725", muted: "#695767", accent: "#9F2294", onAccent: "#FFFFFF" },
    dark: { background: "#100E0F", surface: "#1B191A", text: "#F7EDF2", muted: "#BCA2B0", accent: "#E375D6", onAccent: "#130C10" },
    radius: 14,
    font: "rounded",
    density: "comfortable",
    charts: charts("Berry"),
  },
  {
    // Cool slate greys and a clear blue accent, for the many brands that are blue.
    name: "Harbor",
    light: { background: "#FAFBFC", surface: "#EEF1F3", text: "#0F1F33", muted: "#4F5F74", accent: "#0066D6", onAccent: "#FFFFFF" },
    dark: { background: "#0A0C0F", surface: "#15181B", text: "#EAF1F8", muted: "#98AABD", accent: "#52A9FE", onAccent: "#090C11" },
    radius: 10,
    font: "system",
    density: "comfortable",
    charts: charts("Classic"),
  },
  {
    // Greys with a slight green tint, like moss on stone, and a green accent.
    name: "Moss",
    light: { background: "#F9FBFA", surface: "#EDF2EE", text: "#131C15", muted: "#506254", accent: "#15803D", onAccent: "#FFFFFF" },
    dark: { background: "#0C0E0B", surface: "#171916", text: "#EDF0E6", muted: "#A0A893", accent: "#7FD85E", onAccent: "#0C0E09" },
    radius: 12,
    font: "system",
    density: "comfortable",
    charts: charts("Moss"),
  },
  {
    // Black, white and greys only. The chrome has no hue at all: the accent is near-black
    // (near-white in dark) and magnitude is a grey ramp. Series keep the Classic hues, since greys cannot keep
    // eight series apart.
    name: "Mono",
    light: { background: "#FFFFFF", surface: "#EDEDED", text: "#000000", muted: "#2E2E2E", accent: "#1F1F1F", onAccent: "#FFFFFF" },
    dark: { background: "#000000", surface: "#1A1A1A", text: "#FFFFFF", muted: "#D6D6D6", accent: "#EDEDED", onAccent: "#000000" },
    radius: 6,
    font: "system",
    density: "compact",
    charts: {
      light: { ...chartColors("Classic", "light"), sequential: "#3D3D3D" },
      dark: { ...chartColors("Classic", "dark"), sequential: "#C2C2C2" },
    },
  },
  {
    // For people who need more contrast, whatever their system says: pure black and white, every edge drawn,
    // quieter labels darker, glass solid. The chrome has no colour at all (the accent is black, or white in the dark),
    // so the only colour on screen is the data.
    name: "High contrast",
    light: { background: "#FFFFFF", surface: "#F2F2F2", text: "#000000", muted: "#262626", accent: "#000000", onAccent: "#FFFFFF" },
    dark: { background: "#000000", surface: "#121212", text: "#FFFFFF", muted: "#E6E6E6", accent: "#FFFFFF", onAccent: "#000000" },
    radius: 8,
    font: "system",
    density: "comfortable",
    charts: {
      light: { ...chartColors("Classic", "light"), sequential: "#333333" },
      dark: { ...chartColors("Classic", "dark"), sequential: "#CCCCCC" },
    },
    contrast: "more",
  },
];

/** A look: its charts lead with its own accent, with the colours beside it in the tone the look calls for. */
const look = (theme: Omit<Theme, "charts">, tone: ChartTone): Theme => ({ ...theme, charts: chartColorsFrom(theme, tone) });

/**
 * Looks: themes that make a page read as a kind of printed thing, not a dashboard. Each sets a display face and
 * draws its data views with lines or outlines, and its charts are its accent beside quiet colours. A look is chosen
 * by name like any preset. The masthead and section headings that go with one are a page's own to write
 * (docs/looks.md); a theme cannot carry them.
 */
export const lookPresets: readonly Theme[] = [
  // A newspaper's front page: warm newsprint, a didone for headlines, one oxblood red.
  look(
    {
      name: "Broadsheet",
      light: { background: "#F4EFE4", surface: "#F0EADC", text: "#16130F", muted: "#514B42", accent: "#9E1B1B", onAccent: "#FFFFFF" },
      dark: { background: "#141311", surface: "#1E1C19", text: "#ECE6D8", muted: "#A9A294", accent: "#E5847A", onAccent: "#1B0B09" },
      radius: 0,
      font: "serif",
      density: "comfortable",
      display: "didone",
      chrome: "rules",
    },
    "muted",
  ),
  // A poster: white, black and one red, a bold grotesque, charts in ink.
  look(
    {
      name: "Swiss",
      light: { background: "#FFFFFF", surface: "#F4F4F4", text: "#000000", muted: "#5A5A5A", accent: "#E30613", onAccent: "#FFFFFF" },
      dark: { background: "#000000", surface: "#141414", text: "#FFFFFF", muted: "#A6A6A6", accent: "#FF3B30", onAccent: "#000000" },
      radius: 0,
      font: "system",
      density: "comfortable",
      display: "grotesque",
      chrome: "rules",
    },
    "ink",
  ),
  // A photocopied trade zine: typewriter text on manila, condensed block capitals, a hot orange.
  look(
    {
      name: "Zine",
      light: { background: "#F2EAD7", surface: "#E9DFC8", text: "#14110C", muted: "#4A4336", accent: "#C8360C", onAccent: "#FFFFFF" },
      dark: { background: "#15120D", surface: "#211C14", text: "#F2EAD7", muted: "#B5AA93", accent: "#FF6A3D", onAccent: "#15120D" },
      radius: 0,
      font: "mono",
      density: "comfortable",
      display: "condensed",
      chrome: "rules",
    },
    "full",
  ),
  // A night atlas: brass on blue-black (cream paper in the light), an old-style serif.
  look(
    {
      name: "Atlas",
      light: { background: "#F6F1E4", surface: "#EDE6D3", text: "#1B2230", muted: "#5A6070", accent: "#8A6A1F", onAccent: "#FFFFFF" },
      dark: { background: "#0B111C", surface: "#121A28", text: "#EDE6D6", muted: "#9BA3B2", accent: "#CDAE6B", onAccent: "#14100A" },
      radius: 2,
      font: "serif",
      density: "comfortable",
      display: "old-style",
      chrome: "rules",
    },
    "muted",
  ),
  // A log sheet: mono through figures, tables and axes, every figure in a hairline cell, a dark-room red.
  look(
    {
      name: "Logbook",
      light: { background: "#F2F0E9", surface: "#EDEAE1", text: "#1B1716", muted: "#514B46", accent: "#B3261E", onAccent: "#FFFFFF" },
      dark: { background: "#0C0909", surface: "#161010", text: "#E9DCD5", muted: "#A39089", accent: "#E2553F", onAccent: "#1A0705" },
      radius: 0,
      font: "system",
      density: "compact",
      display: "mono",
      dataFace: "display",
      chrome: "outlines",
    },
    "ink",
  ),
];

/** Every built-in theme a request may name: the presets, then the looks. */
export const builtInThemes: readonly Theme[] = [...presets, ...lookPresets];

export const defaultTheme: Theme = presets[0]!;

/**
 * A theme by name, ignoring case: a built-in preset, or one of the host's own
 * `themes` (a company's brand themes, say). A built-in name always means the
 * built-in theme, so a host theme cannot change what "Ink" looks like.
 */
export function presetByName(name: string, themes: readonly Theme[] = []): Theme | undefined {
  const wanted = name.toLowerCase();
  return builtInThemes.find((p) => p.name.toLowerCase() === wanted) ?? themes.find((t) => t.name.toLowerCase() === wanted);
}

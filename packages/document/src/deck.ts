import { z } from "zod";
import type { Catalog, ValidationIssue } from "./catalog.js";
import { A2UI_VERSION } from "./dynamic.js";
import { type CanvasDocument, upgradeCanvas, validateCanvas } from "./canvas.js";
import type { ThemeRequest } from "@surfaces-ui/tokens";
import type { SurfaceComponent } from "./surface.js";
import { type DocumentThemeOptions, checkedTheme } from "./documentTheme.js";

/*
 * A deck: slides shown one at a time. Five layouts are fixed, so whoever writes a slide (a person or an agent)
 * gives its words, its picture, its figures or its one chart and nothing about where they go; the sixth holds a
 * canvas, where anything of the catalog is put wherever it is wanted. `title`, `media`, `split` and `stats` are
 * plain text and one picture each, so they can be written out as a slide of another program, editable there;
 * `figure` holds one component of the catalog, placed and sized by the layout.
 */

/** The shape of every slide: wide (the default) or the older four by three. */
export type DeckAspect = "16:9" | "4:3";

/** The layouts a slide can have, in the order to offer them. */
/** A slide set apart from the rest by its colours. */
/** How a slide's points are drawn when not as cards: a plain list with bullets, or with numbers. */
export const DECK_LISTS = ["bullets", "numbered"] as const;
export type DeckList = (typeof DECK_LISTS)[number];

export const DECK_TONES = ["accent"] as const;
export type DeckTone = (typeof DECK_TONES)[number];

export const DECK_LAYOUTS = ["title", "media", "split", "stats", "figure", "free"] as const;
export type DeckLayout = (typeof DECK_LAYOUTS)[number];

/** A slide's picture. */
export interface DeckMedia {
  /** The name of the image, as the host gave it: resolved the way an `Image`'s is, never loaded as written. */
  src: string;
  /** What the picture shows, for someone who cannot see it. */
  alt: string;
  /** `contain` (the default) shows all of it; `cover` fills its place and crops. */
  fit?: "contain" | "cover";
}

/** One short point: a few words, and a sentence about them. */
export interface DeckPoint {
  title: string;
  text?: string;
}

interface DeckSlideBase {
  /** Unique in the deck; letters, digits, `-` and `_`. It is the slide's address (`#<id>`). */
  id: string;
  /** The part of the deck the slide belongs to ("Understand"), shown small above its title. */
  section?: string;
  /** What to say while it is shown. Never drawn on the slide. */
  notes?: string;
  /**
   * `accent` draws the slide on the theme's accent colour, its words in the colour that reads on it: for the slide a
   * deck opens with and the one it closes with. Left out, the slide is drawn as every other.
   */
  tone?: DeckTone;
}

/** A headline, a sentence or two, and up to six points under them: how a deck opens and closes. */
export interface DeckTitleSlide extends DeckSlideBase {
  layout: "title";
  title: string;
  text?: string;
  points?: DeckPoint[];
  /** The points as one plain list, with bullets or numbers, in place of a card each. Numbers where the order matters. */
  list?: DeckList;
  /** The points come one at a time while the deck is shown, each on the next step forward. */
  build?: boolean;
}

/** A headline and a sentence above one picture, as large as the slide allows. */
export interface DeckMediaSlide extends DeckSlideBase {
  layout: "media";
  title: string;
  text?: string;
  media: DeckMedia;
}

/** Words on one side and a picture on the other. */
export interface DeckSplitSlide extends DeckSlideBase {
  layout: "split";
  title: string;
  text?: string;
  points?: DeckPoint[];
  /** The points as one plain list, with bullets or numbers, in place of a card each. Numbers where the order matters. */
  list?: DeckList;
  /** The points come one at a time while the deck is shown, each on the next step forward. */
  build?: boolean;
  media: DeckMedia;
  /** Which side the picture is on: `end` (the default) or `start`. */
  mediaSide?: "start" | "end";
}

/** One headline figure: what it measures, the figure as it is to be read ("$7.28M"), and a line under it ("+12% on last year"). */
export interface DeckStat {
  label: string;
  value: string;
  note?: string;
}

/** A headline over a row of figures, each in a tile, sized to fill the slide: the numbers a deck opens its findings with. */
export interface DeckStatsSlide extends DeckSlideBase {
  layout: "stats";
  title: string;
  text?: string;
  /** One to six. Up to four sit in one row; five or six in two. */
  stats: DeckStat[];
}

/**
 * A headline over one component of the catalog (a chart, a table), as large as the slide allows, with what it
 * shows in words beside it when there are any. The layout places and sizes the component; the slide says only what it is.
 */
export interface DeckFigureSlide extends DeckSlideBase {
  layout: "figure";
  title: string;
  /** What the figure shows, in a sentence or two: drawn beside it. */
  text?: string;
  points?: DeckPoint[];
  /** The points as one plain list, with bullets or numbers, in place of a card each. */
  list?: DeckList;
  /** The component drawn, first, and after it any component it holds. None may have the id "root". */
  figure: SurfaceComponent[];
  /** Which side the figure is on when there are words beside it: `start` (the default) or `end`. */
  figureSide?: "start" | "end";
}

/** A slide in a layout that places its own content. */
export type DeckFixedSlide = DeckTitleSlide | DeckMediaSlide | DeckSplitSlide | DeckStatsSlide | DeckFigureSlide;

/** A canvas the size of the slide: catalog components placed freely on it. Nothing else is drawn on the slide. */
export interface DeckFreeSlide extends DeckSlideBase {
  layout: "free";
  /** Shown in the outline and read to assistive technology. Not drawn: a title to be seen is an item on the canvas. */
  title: string;
  /** As large as `deckCanvasSize` says for the deck's aspect. */
  canvas: CanvasDocument;
  /** The items that come one at a time while the deck is shown, in the order they come. The rest are there from the start. */
  build?: string[];
  /** The slide in a fixed layout that this one was arranged from, where it was: what putting the layout back returns to. */
  from?: DeckFixedSlide;
}

export type DeckSlide = DeckFixedSlide | DeckFreeSlide;

/** How one slide gives way to the next while the deck is shown. */
export const DECK_TRANSITIONS = ["none", "fade"] as const;
export type DeckTransition = (typeof DECK_TRANSITIONS)[number];

/** What every slide carries besides its own content: drawn at the foot of each, and written to each when exported. */
export interface DeckLook {
  /** A line at the foot of every slide: who it is for, a date, "Confidential". */
  footer?: string;
  /** Number every slide, at the foot. */
  numbers?: boolean;
  /** A mark in the corner of every slide: the name of an image, resolved as a slide's picture is. */
  logo?: { src: string; alt: string };
}

/** A deck as a document: plain JSON, so it can be saved, versioned, reviewed, sent to an agent and edited by one. */
export interface DeckDocument {
  id: string;
  title: string;
  description?: string;
  /** The catalog the components of its free slides come from. */
  catalogId: string;
  /** The A2UI version its free slides are written in. */
  a2ui?: string;
  /** How every slide looks. */
  theme?: ThemeRequest;
  aspect?: DeckAspect;
  /** How a slide gives way to the next. Left out, at once. */
  transition?: DeckTransition;
  /** What every slide carries: a footer, numbers, a logo. */
  look?: DeckLook;
  slides: DeckSlide[];
}

/**
 * How many steps a slide takes to be shown in full: one for each point or item that comes on its own. None for a
 * slide with nothing to build.
 */
export function deckBuildSteps(slide: DeckSlide): number {
  if (isFreeSlide(slide)) return slide.build?.filter((id) => slide.canvas.items.some((item) => item.id === id)).length ?? 0;
  return "build" in slide && slide.build && slide.points ? slide.points.length : 0;
}

/** The size of a free slide's canvas, in its units, for each shape of slide. */
export const DECK_CANVAS_SIZE: Record<DeckAspect, { width: number; height: number }> = { "16:9": { width: 960, height: 540 }, "4:3": { width: 960, height: 720 } };
export const deckCanvasSize = (deck: Pick<DeckDocument, "aspect">) => DECK_CANVAS_SIZE[deck.aspect ?? "16:9"];

/** Whether a slide holds a canvas. */
export function isFreeSlide(slide: DeckSlide): slide is DeckFreeSlide {
  return slide.layout === "free";
}

/** The most slides a deck holds, points and figures a slide holds, and characters a headline, a sentence, a figure and the notes run to. */
export const DECK_LIMITS = { slides: 200, points: 6, stats: 6, stat: 16, title: 120, text: 600, notes: 4000, footer: 120 } as const;

/**
 * How a `stats` slide sets its figures out: how many tiles to a row, and the size of every figure in hundredths of
 * the slide's width, the largest at which the longest figure still fits its tile on one line. One answer for the
 * page and for a file written from it.
 */
export function deckStatsFit(stats: readonly Pick<DeckStat, "value">[], options: { text?: boolean } = {}): { columns: number; rows: number; size: number } {
  const count = Math.max(1, stats.length);
  const longest = Math.max(1, ...stats.map((stat) => stat.value.length));
  const fit = (columns: number) => {
    const rows = Math.ceil(count / columns);
    // A tile's width inside its padding (0.62 of the figure's size each side): the slide less its margins and the
    // gaps between tiles, shared out. The figure fits when its letters, about 0.62 of its size each, are no wider.
    const across = (92 - 1.6 * (columns - 1)) / columns / (longest * 0.62 + 1.24);
    // A tile is about 3.9 times its figure tall (its label, the figure, the line under it and its padding), and the
    // rows share what a wide slide has under its heading, less a sentence where there is one.
    const down = ((options.text ? 37 : 43) - 1.6 * (rows - 1)) / rows / 3.9;
    return { columns, rows, size: Math.round(Math.max(2.2, Math.min(5.2, across, down)) * 10) / 10 };
  };
  // One row unless two set the figures clearly larger (four long figures).
  // Five or six are always two rows: six tiles across leave no room for a label.
  const one = fit(count <= 4 ? count : Math.ceil(count / 2));
  const two = count === 4 ? fit(2) : one;
  return two.size > one.size * 1.15 ? two : one;
}

/** A box on a slide, in the units of its canvas. */
export interface DeckBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** The most a `figure` slide enlarges its component, so its labels read from the back of a room. */
export const DECK_FIGURE_SCALE = 1.3;

/**
 * Where a `figure` slide puts its heading, its figure and the words beside it, in the units of the deck's canvas.
 * One answer for the page and for a file written from it, so the two agree.
 */
/** A box drawn in by a panel's padding: what a panel holds sits this far inside its edge. */
export const deckPanelInset = (box: DeckBox, deck: Pick<DeckDocument, "aspect">): DeckBox => {
  const pad = (DECK_PANEL_PAD * deckCanvasSize(deck).width) / 100;
  return { x: box.x + pad, y: box.y + pad, w: Math.max(1, box.w - 2 * pad), h: Math.max(1, box.h - 2 * pad) };
};

/** The padding of the panels a `figure` slide sets its figure and its words on, in hundredths of the slide's width. */
export const DECK_PANEL_PAD = 1.6;

export function deckFigureBoxes(slide: Pick<DeckFigureSlide, "title" | "section" | "text" | "points" | "figureSide">, deck: Pick<DeckDocument, "aspect">): { head: DeckBox; figure: DeckBox; words?: DeckBox } {
  const { width, height } = deckCanvasSize(deck);
  const u = width / 100;
  const inner = width - 8 * u;
  // The heading's lines at its size (3.2 units), as many as its words need, and the section's line over them.
  const lines = Math.max(1, Math.ceil((slide.title.length * 3.2 * u * 0.52) / inner));
  const head = { x: 4 * u, y: 3.4 * u, w: inner, h: Math.round((slide.section ? 2.4 * u : 0) + lines * 3.2 * u * 1.2) };
  const top = head.y + head.h + 1.8 * u;
  const room = height - top - 4 * u;
  if (!slide.text && !slide.points?.length) return { head, figure: { x: 4 * u, y: top, w: inner, h: room } };
  const narrow = Math.round(inner * 0.3);
  const wide = inner - narrow - 2 * u;
  const first = slide.figureSide !== "end";
  return { head, figure: { x: first ? 4 * u : 4 * u + narrow + 2 * u, y: top, w: wide, h: room }, words: { x: first ? 4 * u + wide + 2 * u : 4 * u, y: top, w: narrow, h: room } };
}

/**
 * How much larger than its own size a figure is drawn in a box: `DECK_FIGURE_SCALE` where the box is tall enough
 * for what it holds to still be 300 of its own units high (a chart's least height), less where it is not, never
 * smaller than its own size.
 */
export const deckFigureScale = (box: Pick<DeckBox, "h">) => Math.round(Math.max(1, Math.min(DECK_FIGURE_SCALE, box.h / 300)) * 100) / 100;

/** A `figure` slide's component as a canvas of its own, the size of its box: how it is drawn and how it is checked. */
export function deckFigureCanvas(slide: DeckFigureSlide, deck: Pick<DeckDocument, "aspect" | "catalogId">): CanvasDocument {
  // The figure sits on a panel, inside its padding.
  const figure = deckPanelInset(deckFigureBoxes(slide, deck).figure, deck);
  const w = Math.round(figure.w);
  const h = Math.round(figure.h);
  return { id: slide.id, title: slide.title, catalogId: deck.catalogId, a2ui: A2UI_VERSION, width: w, height: h, items: slide.figure[0] ? [{ id: slide.figure[0].id, x: 0, y: 0, w, h, scale: deckFigureScale(figure) }] : [], components: slide.figure };
}

const SLIDE_ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;
const base = {
  id: z.string().regex(SLIDE_ID, "A slide's id is letters, digits, - and _, 64 at most."),
  section: z.string().min(1).max(60).optional(),
  notes: z.string().max(DECK_LIMITS.notes).optional(),
  tone: z.enum(DECK_TONES).optional(),
};
const title = z.string().min(1, "A slide needs a title.").max(DECK_LIMITS.title);
const text = z.string().max(DECK_LIMITS.text).optional();
const media = z.strictObject({
  src: z.string().min(1, "Name the image."),
  alt: z.string().min(1, "Say what the picture shows, for someone who cannot see it."),
  fit: z.enum(["contain", "cover"]).optional(),
});
const points = z
  .array(z.strictObject({ title: z.string().min(1).max(DECK_LIMITS.title), text: z.string().max(DECK_LIMITS.text).optional() }))
  .max(DECK_LIMITS.points)
  .optional();
const listed = z.enum(DECK_LISTS).optional();
const stats = z
  .array(
    z.strictObject({
      label: z.string().min(1).max(60),
      value: z.string().min(1).max(DECK_LIMITS.stat, `A figure is written short, ${DECK_LIMITS.stat} characters at most ("$7.28M", "49.7%").`),
      note: z.string().max(80).optional(),
    }),
  )
  .min(1, "A stats slide needs a figure.")
  .max(DECK_LIMITS.stats);
const figure = z.array(z.looseObject({ id: z.string(), component: z.string() })).min(1, "A figure slide needs its component.").max(40);
const fixedSlides = [
  z.strictObject({ ...base, layout: z.literal("title"), title, text, points, list: z.enum(DECK_LISTS).optional(), build: z.boolean().optional() }),
  z.strictObject({ ...base, layout: z.literal("media"), title, text, media }),
  z.strictObject({ ...base, layout: z.literal("split"), title, text, points, list: z.enum(DECK_LISTS).optional(), build: z.boolean().optional(), media, mediaSide: z.enum(["start", "end"]).optional() }),
  z.strictObject({ ...base, layout: z.literal("stats"), title, text, stats }),
  z.strictObject({ ...base, layout: z.literal("figure"), title, text, points, list: listed, figure, figureSide: z.enum(["start", "end"]).optional() }),
] as const;
const slideSchema = z.discriminatedUnion("layout", [
  ...fixedSlides,
  z.strictObject({
    ...base,
    layout: z.literal("free"),
    title,
    canvas: z.looseObject({ id: z.string(), title: z.string(), catalogId: z.string(), items: z.array(z.looseObject({ id: z.string() })), components: z.array(z.looseObject({ id: z.string(), component: z.string() })) }),
    build: z.array(z.string().min(1)).max(200).optional(),
    from: z.discriminatedUnion("layout", [...fixedSlides]).optional(),
  }),
]);
const deckSchema = z.strictObject({
  id: z.string().min(1),
  title: z.string(),
  description: z.string().optional(),
  catalogId: z.string().min(1),
  a2ui: z.string().optional(),
  theme: z.record(z.string(), z.unknown()).optional(),
  aspect: z.enum(["16:9", "4:3"]).optional(),
  transition: z.enum(DECK_TRANSITIONS).optional(),
  look: z
    .strictObject({
      footer: z.string().max(DECK_LIMITS.footer).optional(),
      numbers: z.boolean().optional(),
      logo: z.strictObject({ src: z.string().min(1, "Name the image."), alt: z.string().min(1, "Say what the logo shows, for someone who cannot see it.") }).optional(),
    })
    .optional(),
  slides: z.array(slideSchema).min(1, "A deck needs a slide.").max(DECK_LIMITS.slides),
});

const shapeIssues = (error: z.ZodError): ValidationIssue[] => error.issues.map((issue) => ({ path: `/${issue.path.join("/")}`, message: issue.message }));

/** Reads a deck from outside (a file, storage, an agent): the document, or every problem with its shape. */
export function parseDeck(input: unknown): { deck: DeckDocument } | { problems: ValidationIssue[] } {
  const parsed = deckSchema.safeParse(input);
  if (!parsed.success) return { problems: shapeIssues(parsed.error) };
  return { deck: upgradeDeck(parsed.data as unknown as DeckDocument) };
}

/** Moves a deck's free slides to the current A2UI version. */
export function upgradeDeck(deck: DeckDocument): DeckDocument {
  if (deck.a2ui === A2UI_VERSION && deck.slides.every((slide) => !isFreeSlide(slide) || slide.canvas.a2ui === A2UI_VERSION)) return deck;
  const figure = (slide: DeckFigureSlide) => upgradeCanvas({ id: slide.id, title: slide.title, catalogId: deck.catalogId, ...(deck.a2ui ? { a2ui: deck.a2ui } : {}), width: 1, height: 1, items: [], components: slide.figure }).components;
  return { ...deck, a2ui: A2UI_VERSION, slides: deck.slides.map((slide) => (isFreeSlide(slide) ? { ...slide, canvas: upgradeCanvas(slide.canvas) } : slide.layout === "figure" ? { ...slide, figure: figure(slide) } : slide)) };
}

/**
 * Every problem in a deck: its shape, two slides with one id, and each free slide's canvas checked against the
 * catalog as any canvas is, with the slide it is in. A deck that passes can be drawn.
 */
export function validateDeck(given: DeckDocument, catalog: Catalog): ValidationIssue[] {
  const shape = deckSchema.safeParse(given);
  if (!shape.success) return shapeIssues(shape.error);
  const deck = upgradeDeck(given);
  const issues: ValidationIssue[] = [];
  if (deck.catalogId !== catalog.id) issues.push({ path: "/catalogId", message: `The deck is for catalog "${deck.catalogId}", not "${catalog.id}".` });
  const seen = new Set<string>();
  for (const [index, slide] of deck.slides.entries()) {
    if (seen.has(slide.id)) issues.push({ path: `/slides/${index}/id`, message: `Two slides have the id "${slide.id}".` });
    seen.add(slide.id);
    if (slide.layout === "figure") {
      // Its one component is checked as a canvas that holds only it.
      for (const issue of validateCanvas(deckFigureCanvas(slide, deck), catalog)) issues.push({ path: `/slides/${index}/figure${issue.path.replace(/^\/components/, "")}`, message: issue.message });
      continue;
    }
    if (!isFreeSlide(slide)) continue;
    const at = `/slides/${index}/canvas`;
    const size = deckCanvasSize(deck);
    if (slide.canvas.catalogId !== deck.catalogId) issues.push({ path: `${at}/catalogId`, message: `The slide's canvas is for catalog "${slide.canvas.catalogId}", not the deck's "${deck.catalogId}".` });
    if (slide.canvas.width !== size.width || slide.canvas.height !== size.height) issues.push({ path: at, message: `A free slide's canvas is ${size.width} by ${size.height} in a ${deck.aspect ?? "16:9"} deck, not ${slide.canvas.width} by ${slide.canvas.height}.` });
    for (const issue of validateCanvas(slide.canvas, catalog)) issues.push({ path: `${at}${issue.path}`, message: issue.message });
    for (const id of slide.build ?? []) if (!slide.canvas.items.some((item) => item.id === id)) issues.push({ path: `/slides/${index}/build`, message: `"${id}" is to come on its own, and is not an item on the slide.` });
  }
  return issues;
}

/** One line of a deck's outline: what a list of its slides shows. */
export interface DeckOutlineItem {
  id: string;
  index: number;
  layout: DeckLayout;
  title: string;
  section?: string;
}

/** The deck's slides as a list to pick from. */
export function deckOutline(deck: Pick<DeckDocument, "slides">): DeckOutlineItem[] {
  return deck.slides.map((slide, index) => ({ id: slide.id, index, layout: slide.layout, title: slide.title, ...(slide.section ? { section: slide.section } : {}) }));
}

/** One change to a deck. An agent or an editor changing a deck answers with a list of these. */
export type DeckEdit =
  /** Adds a slide, or replaces the one with the same id. `index` is where a new one goes; left out, at the end. */
  | { op: "set"; slide: DeckSlide; index?: number }
  /** Removes a slide. */
  | { op: "remove"; id: string }
  /** Moves a slide to a place in the deck. */
  | { op: "move"; id: string; index: number }
  | { op: "title"; title: string }
  | { op: "aspect"; aspect: DeckAspect }
  /** How a slide gives way to the next. */
  | { op: "transition"; transition: DeckTransition }
  /** What every slide carries: the whole of it, replacing what was there. Left out, nothing. */
  | { op: "look"; look?: DeckLook }
  /** How the whole deck looks: the whole request, replacing what was there. Left out or empty, the look of the page around it. One a theme refuses (no such preset, an accent that is no colour) is refused whole; an accent too faint for a background is kept, and drawn in a colour that can be seen, which the deck says where it is drawn. */
  | { op: "theme"; theme?: ThemeRequest };

export interface DeckEditResult {
  deck: DeckDocument;
  /** Edits that were refused, each with why. The deck holds every edit that was not. */
  issues: ValidationIssue[];
}

/**
 * Applies edits in order. One that would leave the deck invalid (an unknown slide, a slide the catalog refuses,
 * the last slide removed) is refused and reported, and the rest still apply, so one mistake does not lose the
 * others.
 */
export function editDeck(given: DeckDocument, edits: DeckEdit[], catalog: Catalog, options: DocumentThemeOptions = {}): DeckEditResult {
  let deck = upgradeDeck(given);
  const issues: ValidationIssue[] = [];
  const place = (index: number | undefined, length: number) => Math.max(0, Math.min(length, index ?? length));
  for (const [n, edit] of edits.entries()) {
    const at = `/${n}`;
    let next: DeckDocument | undefined;
    if (edit.op === "title") next = { ...deck, title: edit.title };
    else if (edit.op === "transition") next = { ...deck, transition: edit.transition };
    else if (edit.op === "look") {
      const { look: _was, ...rest } = deck;
      const look = Object.fromEntries(Object.entries(edit.look ?? {}).filter(([, value]) => value !== undefined && value !== "" && value !== false));
      next = Object.keys(look).length > 0 ? { ...rest, look } : rest;
    }
    else if (edit.op === "theme") {
      const checked = checkedTheme(edit.theme, options.themes);
      if (checked.problems.length > 0) {
        issues.push(...checked.problems.map((message) => ({ path: `${at}/theme`, message })));
        continue;
      }
      const { theme: _was, ...rest } = deck;
      next = checked.theme ? { ...rest, theme: checked.theme } : rest;
    }
    else if (edit.op === "aspect") {
      // Every free slide's canvas takes the new shape with it. One with something that no longer fits is refused below.
      const size = DECK_CANVAS_SIZE[edit.aspect] ?? deckCanvasSize(deck);
      next = { ...deck, aspect: edit.aspect, slides: deck.slides.map((slide) => (isFreeSlide(slide) ? { ...slide, canvas: { ...slide.canvas, ...size } } : slide)) };
    }
    else if (edit.op === "set") {
      const index = deck.slides.findIndex((slide) => slide.id === edit.slide?.id);
      const slides = [...deck.slides];
      if (index >= 0 && edit.index === undefined) slides[index] = edit.slide;
      else {
        if (index >= 0) slides.splice(index, 1);
        slides.splice(place(edit.index, slides.length), 0, edit.slide);
      }
      next = { ...deck, slides };
    } else {
      const index = deck.slides.findIndex((slide) => slide.id === edit.id);
      if (index < 0) {
        issues.push({ path: at, message: `There is no slide "${edit.id}". The deck has: ${deck.slides.map((slide) => slide.id).join(", ")}.` });
        continue;
      }
      const slides = [...deck.slides];
      const [slide] = slides.splice(index, 1);
      if (edit.op === "move") slides.splice(place(edit.index, slides.length), 0, slide!);
      else if (slides.length === 0) {
        issues.push({ path: at, message: "A deck needs a slide: this is its last." });
        continue;
      }
      next = { ...deck, slides };
    }
    const problems = validateDeck(next, catalog);
    if (problems.length > 0) issues.push(...problems.map((problem) => ({ path: `${at}${problem.path}`, message: problem.message })));
    else deck = upgradeDeck(next);
  }
  return { deck, issues };
}

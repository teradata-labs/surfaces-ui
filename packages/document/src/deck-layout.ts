import { type CanvasItem, canvasItemComponents } from "./canvas.js";
import { type DeckDocument, type DeckSlide, isFreeSlide } from "./deck.js";
import type { ReportDocument } from "./report.js";

/*
 * What is wrong with how a document looks, as far as the document alone can say: a deck that passes `validateDeck`
 * can be drawn (and has every item on its slide, which `validateCanvas` holds it to), and may still have words at
 * the very edge, two texts on top of each other or "Lorem ipsum" left in it. These are notes, never refusals: an overlap may be meant, so a document with notes is still drawn,
 * saved and exported. What only a drawn slide can say (words too long for their box) is measured by whoever draws
 * it, and reported in the same shape.
 */

/** What a note is about. */
export type LayoutNoteKind =
  /** A component reads the document's own tables with a query the page does not run, so it shows an error in place of its rows. */
  | "query"
  /** An item whose words take under half of its height: figures or a table small in a tall box. Only a drawn slide can say. */
  | "unfilled"
  /** Words closer to the slide's edge than `LAYOUT_EDGE`. */
  | "near-edge"
  /** Two items with words, one over the other. */
  | "overlap"
  /** Words that stand in for words: "Lorem ipsum", "TODO", "[insert …]". */
  | "placeholder"
  /** Words or a figure too large for the box or the slide they are in, so part is not seen. Measured where the slide is drawn. */
  | "cut-off"
  /** One word or number broken across two lines, because its box is narrower than it. Measured where the slide is drawn. */
  | "split-word";

/** One thing to look at again on one slide of a deck, or one block of a report. */
export interface LayoutNote {
  kind: LayoutNoteKind;
  /** The slide's id, or the block's. */
  part: string;
  /** Its place in the document, from 1: how a person names it. */
  number: number;
  /** The item on a free slide, or the field of a fixed one (`title`, `text`, `points/2`), where the note is about one. */
  item?: string;
  /** What is wrong and what would put it right, in a sentence a person can be told. */
  message: string;
}

/** How near a slide's edge words may come, in the canvas's units (960 to a slide's width): one step of the grid. */
export const LAYOUT_EDGE = 20;
/** How far two boxes may run into each other before it is called an overlap: a border's worth is not one. */
const TOUCH = 8;

// Said of any case, and said only in capitals: "replace" and "todo" are words people write.
const STAND_IN = /\blorem\b|\bipsum\b|\[insert\b|\bclick to add\b|\bx{3,}\b|\byour (?:title|text|name) here\b/i;
const STAND_IN_CAPITALS = /\b(?:TODO|TBD|REPLACE|PLACEHOLDER)\b/;

/** Whether words stand in for the words that were meant to be written. */
export const isStandInText = (text: string) => STAND_IN.test(text) || STAND_IN_CAPITALS.test(text);

const named = (slide: Pick<DeckSlide, "title">, number: number) => `Slide ${number} ("${slide.title}")`;

/** Every text a component says, wherever its props hold one: a string under `text`, `title` or `label`. */
function wordsOf(component: Record<string, unknown>): string[] {
  return ["text", "title", "label"].map((key) => component[key]).filter((value): value is string => typeof value === "string" && value.trim().length > 0);
}

/**
 * What a deck's own numbers and words say is wrong with how it looks. A free slide's items are checked where they
 * are placed: words too near its edge, words over words (an item off the slide is `validateCanvas`'s to refuse). Every slide's words are checked for text
 * that stands in for text. A fixed slide places its own words, so there is nothing to check of it here but those.
 */
export function deckLayoutNotes(deck: Pick<DeckDocument, "slides">): LayoutNote[] {
  const notes: LayoutNote[] = [];
  deck.slides.forEach((slide, index) => {
    const number = index + 1;
    const say = (kind: LayoutNoteKind, message: string, item?: string) => notes.push({ kind, part: slide.id, number, ...(item ? { item } : {}), message: `${named(slide, number)}: ${message}` });
    const standIn = (text: string | undefined, what: string, item: string) => {
      if (text && isStandInText(text)) say("placeholder", `${what} still holds words that stand in for the real ones ("${text.length > 60 ? `${text.slice(0, 57)}…` : text}"). Write what it should say, or take it out.`, item);
    };
    if (!isFreeSlide(slide)) {
      standIn(slide.title, "the title", "title");
      standIn(slide.text, "the text", "text");
      ("points" in slide ? (slide.points ?? []) : []).forEach((point, at) => standIn(`${point.title} ${point.text ?? ""}`.trim(), `point ${at + 1}`, `points/${at}`));
      ("stats" in slide ? slide.stats : []).forEach((stat, at) => standIn(`${stat.label} ${stat.value} ${stat.note ?? ""}`.trim(), `figure ${at + 1}`, `stats/${at}`));
      return;
    }
    const { canvas } = slide;
    const says = new Map<string, string[]>(canvas.items.map((item) => [item.id, canvasItemComponents(canvas, item.id).flatMap((component) => wordsOf(component))]));
    const hasWords = (item: CanvasItem) => (says.get(item.id)?.length ?? 0) > 0;
    for (const item of canvas.items) {
      for (const text of says.get(item.id) ?? []) standIn(text, `"${item.id}"`, item.id);
      const right = item.x + item.w;
      const bottom = item.y + item.h;
      if (!hasWords(item)) continue;
      const near = [item.x < LAYOUT_EDGE ? "left" : "", item.y < LAYOUT_EDGE ? "top" : "", right > canvas.width - LAYOUT_EDGE ? "right" : "", bottom > canvas.height - LAYOUT_EDGE ? "bottom" : ""].filter(Boolean);
      if (near.length > 0) say("near-edge", `"${item.id}" has words closer than ${LAYOUT_EDGE} to the ${near.join(" and ")} edge. Move it in, so nothing is lost where a screen or a printer trims the edge.`, item.id);
    }
    // Words over words. An item with no words under one that has them (a picture, a tinted box) is how a slide is
    // built, and items of one group were put together on purpose.
    const worded = canvas.items.filter(hasWords);
    for (let first = 0; first < worded.length; first += 1)
      for (let second = first + 1; second < worded.length; second += 1) {
        const a = worded[first]!;
        const b = worded[second]!;
        if (a.group && a.group === b.group) continue;
        const across = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
        const down = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
        if (across > TOUCH && down > TOUCH) say("overlap", `"${a.id}" and "${b.id}" both hold words and lie over each other (${Math.round(across)} across, ${Math.round(down)} down). Move or size one, unless it is meant.`, b.id);
      }
  });
  return notes;
}

/** What a report's own words say is wrong with it: text that stands in for text. A report flows, so nothing in it is placed. */
export function reportLayoutNotes(report: Pick<ReportDocument, "blocks">): LayoutNote[] {
  const notes: LayoutNote[] = [];
  report.blocks.forEach((block, index) => {
    const number = index + 1;
    const words = [("text" in block ? block.text : undefined) as unknown, ("caption" in block ? block.caption : undefined) as unknown].filter((value): value is string => typeof value === "string");
    for (const text of words)
      if (isStandInText(text)) notes.push({ kind: "placeholder", part: block.id, number, message: `Block ${number} ("${block.id}") still holds words that stand in for the real ones ("${text.length > 60 ? `${text.slice(0, 57)}…` : text}"). Write what it should say, or take it out.` });
  });
  return notes;
}

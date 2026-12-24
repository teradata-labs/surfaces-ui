import type { Catalog } from "./catalog.js";
import { canvasPromptLines } from "./canvas.js";
import { DECK_LIMITS, type DeckDocument, type DeckEdit } from "./deck.js";
import { A2UI_VERSION } from "./dynamic.js";
import { type CatalogPromptOptions, catalogPrompt } from "./generate.js";

export interface DeckAgentPromptOptions extends CatalogPromptOptions {
  /** The images the agent may name as a slide's picture, each with what it shows. Left out, it is told to ask. */
  images?: readonly { name: string; shows: string }[];
  /** False leaves the catalog out, for an agent that only writes the three fixed layouts. Defaults to true. */
  freeSlides?: boolean;
}

/** A small, valid deck: one slide of each fixed layout. What `deckAgentPrompt` shows. */
export function deckExample(catalogId: string): DeckDocument {
  return {
    id: "quarter-review",
    title: "Quarter in review",
    catalogId,
    a2ui: A2UI_VERSION,
    slides: [
      { id: "open", layout: "title", title: "Quarter in review", text: "What moved, why, and what we do next.", points: [{ title: "Revenue up 8%", text: "Led by renewals." }, { title: "Churn flat" }] },
      { id: "trend", layout: "media", section: "Results", title: "Renewals carried the quarter", text: "New business was level with last year.", media: { src: "revenue-by-month", alt: "Revenue by month, split into renewals and new business." } },
      { id: "next", layout: "split", section: "Next", title: "Three things for next quarter", points: [{ title: "Price the mid tier" }, { title: "Fix onboarding" }, { title: "Hire two" }], media: { src: "roadmap", alt: "The roadmap for next quarter." }, notes: "Leave time for questions here." },
    ],
  };
}

/**
 * What an agent is told so that it can write a deck: the document, the layouts and what each takes, the limits,
 * and an example. The catalog is described only for free slides, since the fixed layouts use none of it.
 */
export function deckAgentPrompt(catalog: Catalog, options: DeckAgentPromptOptions = {}): string {
  const { images, freeSlides = true, ...rest } = options;
  const lines = [
    "# Writing a deck",
    "",
    "A deck is one JSON document: slides shown one at a time. Answer with the whole document.",
    "",
    "```",
    `{ "id", "title", "catalogId": "${catalog.id}", "a2ui": "${A2UI_VERSION}", "aspect"?: "16:9" | "4:3", "slides": [ … ] }`,
    "```",
    "",
    "Every slide has an `id` (unique; letters, digits, - and _), a `layout` and a `title`. It may have a `section` (the part of the deck it belongs to, shown small above the title) and `notes` (what to say; never drawn).",
    "",
    "The deck may also have `transition` (`\"fade\"`: each slide fades in) and `look`: `{ \"footer\"?, \"numbers\"?, \"logo\"? }`, a line, the slide's number and a mark (`{ \"src\", \"alt\" }`, an image's name) at the foot of every slide.",
    "",
    "A `title` or `split` slide with `\"build\": true` brings its points one at a time as the presenter steps forward. Use it where each point is talked to in turn, not on every slide.",
    "",
    "## Layouts",
    "",
    "- `title`: `title`, `text`?, `points`?. How a deck opens and closes.",
    "- `media`: `title`, `text`?, `media`. One picture, as large as the slide allows. Use it whenever the picture is the point.",
    "- `split`: `title`, `text`?, `points`?, `media`, `mediaSide`? (`end`, the default, or `start`). Words beside a picture.",
    ...(freeSlides
      ? [
          "- `free`: `title`, `canvas`. A blank slide: components of this catalog placed freely. Use it for a chart, a table, or an arrangement the three above cannot make. The `title` is not drawn (it names the slide in the outline); put a heading on the canvas if the slide should show one.",
          "",
          "## The canvas of a free slide",
          "",
          ...canvasPromptLines().map((line) => `- ${line}`),
          "- A free slide's canvas is 960 by 540 in a 16:9 deck and 960 by 720 in a 4:3 one, and its `catalogId` is the deck's.",
        ]
      : []),
    "",
    "`media` is `{ \"src\", \"alt\", \"fit\"?: \"contain\" | \"cover\" }`. `alt` says what the picture shows and is required. A point is `{ \"title\", \"text\"? }`.",
    "",
    "## Rules",
    "",
    "- One idea a slide. The title says it as a sentence someone could repeat; `text` is one or two sentences, not a paragraph.",
    `- At most ${DECK_LIMITS.points} points a slide, ${DECK_LIMITS.title} characters a title, ${DECK_LIMITS.text} a text.`,
    "- Text is plain: no Markdown and no HTML.",
    images
      ? images.length > 0
        ? `- A picture's \`src\` is one of these names, and no other:\n${images.map((image) => `  - \`${image.name}\`: ${image.shows}`).join("\n")}`
        : "- There are no pictures to use: write `title` slides only."
      : "- A picture's `src` is a name you were given. Never write an address or invent a name; if you have none, ask.",
    "",
    "## An example",
    "",
    "```json",
    JSON.stringify(deckExample(catalog.id), null, 2),
    "```",
  ];
  if (!freeSlides) return lines.join("\n");
  return `${lines.join("\n")}\n\n## The components of a free slide\n\nA canvas's \`components\` are written as below. Where this says a surface needs a component with the id "root", a canvas does not: no component of a canvas may have that id.\n\n${catalogPrompt(catalog, rest)}`;
}

/**
 * What an agent is told so that it can change a deck a person is editing: everything `deckAgentPrompt` says about a
 * deck, then how to answer with edits and not the whole document. Each turn it is given the deck and the slide in
 * view (`deckEditRequest`), and its answer is read with `parseDeckEdits`.
 */
export function deckEditPrompt(catalog: Catalog, options: DeckAgentPromptOptions = {}): string {
  return [
    deckAgentPrompt(catalog, options).replace("Answer with the whole document.", "Here you change one that exists, with edits (see Editing a deck below)."),
    "",
    "# Editing a deck",
    "",
    "A person is editing this deck and asks you to change it. Each request comes with the deck as it stands and the id of the slide they are looking at; \"this slide\" means that one.",
    "",
    "Answer with one JSON object and nothing else, no code fence and no words around it:",
    "",
    "```",
    '{ "say": "One short sentence on what you changed, or your answer if nothing needed changing.", "edits": [ … ] }',
    "```",
    "",
    "An edit is one of:",
    "",
    '- `{ "op": "set", "slide": { … }, "index"?: number }`: the whole slide, replacing the one with its `id`, or a new slide when no slide has that `id` (put at `index`, counted from 0, or at the end).',
    '- `{ "op": "remove", "id" }`, `{ "op": "move", "id", "index" }`, `{ "op": "title", "title" }` (the deck\'s), `{ "op": "aspect", "aspect": "16:9" | "4:3" }`.',
    "",
    "- Change only what was asked. A slide you set keeps its `id`, and everything on it you were not asked to change, word for word.",
    "- To change a slide's layout, set it again in the new layout with the same `id`.",
    "- A question that needs no change gets `\"edits\": []`.",
    "- If edits are refused you are told why: answer again with all the edits, corrected.",
  ].join("\n");
}

/** One request to an editing agent, as its user message: the deck, the slide in view, and what the person asked. */
export function deckEditRequest(deck: DeckDocument, current: string, request: string): string {
  return `The deck:\n${JSON.stringify(deck)}\n\nThe slide in view: ${current}\n\nThe request: ${request}`;
}

/**
 * Reads an editing agent's answer: `say` and `edits`, from the JSON object in the text (a code fence or words around
 * it are tolerated, since models add them). The edits are not checked here: `editDeck` does that.
 */
export function parseDeckEdits(text: string): { say: string; edits: DeckEdit[] } | { error: string } {
  const from = text.indexOf("{");
  const to = text.lastIndexOf("}");
  if (from < 0 || to <= from) return { error: "The answer held no JSON object." };
  let read: unknown;
  try {
    read = JSON.parse(text.slice(from, to + 1));
  } catch (error) {
    return { error: `The answer was not valid JSON: ${error instanceof Error ? error.message : String(error)}` };
  }
  if (typeof read !== "object" || read === null) return { error: "The answer was not a JSON object." };
  const { say, edits } = read as { say?: unknown; edits?: unknown };
  if (edits !== undefined && !Array.isArray(edits)) return { error: "`edits` was not a list." };
  return { say: typeof say === "string" ? say : "", edits: (edits ?? []) as DeckEdit[] };
}

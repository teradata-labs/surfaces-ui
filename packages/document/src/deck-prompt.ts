import type { Catalog } from "./catalog.js";
import { canvasPromptLines } from "./canvas.js";
import { DECK_LIMITS, type DeckDocument, type DeckEdit } from "./deck.js";
import { type DataEdit, type DocumentData, rowColumns } from "./doc-data.js";
import { A2UI_VERSION } from "./dynamic.js";
import { type CatalogPromptOptions, catalogPrompt } from "./generate.js";

export interface DeckAgentPromptOptions extends CatalogPromptOptions {
  /** The images the agent may name as a slide's picture, each with what it shows. Left out, it is told to ask. */
  images?: readonly { name: string; shows: string }[];
  /** False leaves the catalog out, for an agent that only writes the layouts that need none. Defaults to true. */
  freeSlides?: boolean;
}

/** A small, valid deck: a slide of each layout that needs no catalog. What `deckAgentPrompt` shows. */
export function deckExample(catalogId: string): DeckDocument {
  return {
    id: "quarter-review",
    title: "Quarter in review",
    catalogId,
    a2ui: A2UI_VERSION,
    slides: [
      { id: "open", layout: "title", title: "Quarter in review", text: "What moved, why, and what we do next.", points: [{ title: "Revenue up 8%", text: "Led by renewals." }, { title: "Churn flat" }] },
      { id: "numbers", layout: "stats", section: "Results", title: "Revenue grew while churn held", stats: [{ label: "Revenue", value: "$7.28M", note: "+8% on last quarter" }, { label: "Renewal rate", value: "91.4%" }, { label: "Churn", value: "2.1%", note: "Level with last quarter" }] },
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
    "Every slide has an `id` (unique; letters, digits, - and _), a `layout` and a `title`. It may have a `section` (the part of the deck it belongs to, shown small above the title) and `notes` (what to say; never drawn). `\"tone\": \"accent\"` draws a slide on the theme's accent colour with its words in the colour that reads there: use it for the slide the deck opens with and the one it closes with, and for no slide with a chart.",
    "",
    "The deck may also have `transition` (`\"fade\"`: each slide fades in) and `look`: `{ \"footer\"?, \"numbers\"?, \"logo\"? }`, a line, the slide's number and a mark (`{ \"src\", \"alt\" }`, an image's name) at the foot of every slide.",
    "",
    "A `title` or `split` slide with `\"build\": true` brings its points one at a time as the presenter steps forward. Use it where each point is talked to in turn, not on every slide. Points are drawn as a card each. `\"list\": \"numbered\"` draws them as one plain numbered list, for steps or a ranking, where the order matters, and `\"list\": \"bullets\"` as a plain bulleted list.",
    "",
    "## Layouts",
    "",
    "- `title`: `title`, `text`?, `points`?. How a deck opens and closes.",
    "- `media`: `title`, `text`?, `media`. One picture, as large as the slide allows. Use it whenever the picture is the point.",
    "- `split`: `title`, `text`?, `points`?, `media`, `mediaSide`? (`end`, the default, or `start`). Words beside a picture.",
    `- \`stats\`: \`title\`, \`text\`?, \`stats\`: one to ${DECK_LIMITS.stats} of \`{ "label", "value", "note"? }\`. Headline figures, each in a tile sized to fill the slide. A \`value\` is written as it is read and short (\`"$7.28M"\`, \`"49.7%"\`); \`note\` is a line under it (\`"+12% on last year"\`).`,
    ...(freeSlides
      ? [
          "- `figure`: `title`, `text`?, `points`?, `list`?, `figure`, `figureSide`? (`start`, the default, or `end`). One component of this catalog (a chart, a table) as large as the slide allows, with `text` and `points` beside it when given. `figure` is a list of components written as a canvas's are: the first is drawn, and any after it are ones it holds. Give it no size or place: the layout does that. Use it for every slide that is one chart or one table under a headline.",
          "- `free`: `title`, `canvas`. A blank slide: components of this catalog placed freely. Use it only for an arrangement the layouts above cannot make. The `title` is not drawn (it names the slide in the outline); put a heading on the canvas if the slide should show one.",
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
export function deckEditPrompt(catalog: Catalog, options: DeckAgentPromptOptions & { data?: boolean } = {}): string {
  const { data, ...rest } = options;
  return [
    ...deckEditLines(catalog, rest),
    ...(data
      ? [
          "",
          "# The deck's data",
          "",
          "The deck keeps tables of rows, which a chart or a table on a free slide reads with `\"sourceId\": \"page\"` and a query such as `SELECT * FROM payers`. Each request lists them. To change them, add `\"data\": [ … ]` beside `\"edits\"`; a change is one of:",
          "",
          '- `{ "op": "table", "name", "table": { "rows": [ { "column": value, … }, … ] } }`: adds a table, or replaces the whole of the one with that name. A name is letters, digits and _, and starts with a letter. Every row has the same columns; a number is written as a number.',
          '- `{ "op": "remove", "name" }`: takes a table away. Not one a chart still reads.',
          "",
          "- To change some rows of a table, set the table again with all its rows, the others word for word. A table listed with only its first rows is too long for that: say so and leave it.",
          "- Never make up figures. Rows come from what the person gives you in their request; if they ask for numbers you do not have, say so.",
          "- A new chart for new rows is a `set` edit for its slide in the same answer.",
        ]
      : []),
  ].join("\n");
}

function deckEditLines(catalog: Catalog, options: DeckAgentPromptOptions): string[] {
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
  ];
}

/** How many rows of a table an editing agent is shown, and so may rewrite. */
export const DECK_EDIT_ROWS = 200;

/** One request to an editing agent, as its user message: the deck, the slide in view, and what the person asked. */
export function deckEditRequest(deck: DeckDocument, current: string, request: string, data?: Pick<DocumentData, "tables">): string {
  const tables = Object.entries(data?.tables ?? {}).map(([name, table]) =>
    table.rows.length <= DECK_EDIT_ROWS
      ? { name, rows: table.rows }
      : { name, columns: rowColumns(table.rows), rowCount: table.rows.length, firstRows: table.rows.slice(0, 5), note: "Too long to set again: leave this table as it is." },
  );
  return `The deck:\n${JSON.stringify(deck)}\n\n${data ? `The tables:\n${JSON.stringify(tables)}\n\n` : ""}The slide in view: ${current}\n\nThe request: ${request}`;
}

/**
 * Reads an editing agent's answer: `say` and `edits`, from the JSON object in the text (a code fence or words around
 * it are tolerated, since models add them). The edits are not checked here: `editDeck` does that.
 */
export function parseDeckEdits(text: string): { say: string; edits: DeckEdit[]; data: DataEdit[] } | { error: string } {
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
  const { say, edits, data } = read as { say?: unknown; edits?: unknown; data?: unknown };
  if (edits !== undefined && !Array.isArray(edits)) return { error: "`edits` was not a list." };
  if (data !== undefined && !Array.isArray(data)) return { error: "`data` was not a list." };
  return { say: typeof say === "string" ? say : "", edits: (edits ?? []) as DeckEdit[], data: (data ?? []) as DataEdit[] };
}

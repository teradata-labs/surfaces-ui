import { describe, expect, it } from "vitest";
import { A2UI_VERSION, childList, defineCatalog, dynamicString } from "./index.js";
import { type DeckDocument, deckAgentPrompt, deckOutline, editDeck, parseDeck, validateDeck } from "./index.js";
import { deckExample } from "./deck-prompt.js";

// A catalog with nothing of Surfaces UI's own in it: what a team with its own component library defines.
const catalog = defineCatalog({
  id: "urn:test:own:v1",
  title: "Own",
  description: "A made-up catalog.",
  components: {
    Stack: { description: "A column.", props: { children: childList }, example: { id: "root", component: "Stack", children: ["a"] } },
    Words: { description: "Text.", props: { text: dynamicString }, example: { id: "a", component: "Words", text: "Hello" } },
  },
});

const deck: DeckDocument = {
  id: "walkthrough",
  title: "A walkthrough",
  catalogId: catalog.id,
  a2ui: A2UI_VERSION,
  slides: [
    { id: "open", layout: "title", title: "A workbench", text: "What it is for.", points: [{ title: "Agentic first", text: "Agents build." }] },
    { id: "ask", layout: "media", section: "Brief", title: "Start with the customer's words", media: { src: "workspace", alt: "The workspace page." } },
    { id: "both", layout: "split", title: "Words beside a picture", media: { src: "overview", alt: "The overview." }, mediaSide: "start" },
    {
      id: "numbers",
      layout: "free",
      title: "The numbers",
      canvas: {
        id: "numbers",
        title: "The numbers",
        catalogId: catalog.id,
        a2ui: A2UI_VERSION,
        width: 960,
        height: 540,
        items: [{ id: "stack", x: 40, y: 40, w: 400, h: 200 }],
        components: [
          { id: "stack", component: "Stack", children: ["a"] },
          { id: "a", component: "Words", text: "21.6%" },
        ],
      },
    },
  ],
};

const messages = (issues: { message: string }[]) => issues.map((issue) => issue.message).join(" ");

describe("deck documents", () => {
  it("passes a deck with a slide of each layout", () => {
    expect(validateDeck(deck, catalog)).toEqual([]);
    const read = parseDeck(JSON.parse(JSON.stringify(deck)));
    expect("deck" in read && read.deck.slides.map((slide) => slide.layout)).toEqual(["title", "media", "split", "free"]);
  });

  it("takes a slide set apart on the accent, and refuses a tone it does not know", () => {
    const toned = { ...deck, slides: deck.slides.map((slide, at) => (at === 0 ? { ...slide, tone: "accent" } : slide)) };
    const read = parseDeck(JSON.parse(JSON.stringify(toned)));
    expect("deck" in read && read.deck.slides[0]!.tone).toBe("accent");
    const wrong = parseDeck({ ...deck, slides: [{ ...deck.slides[0], tone: "dark" }] });
    expect("problems" in wrong && wrong.problems[0]!.path).toContain("tone");
  });

  it("takes points as a plain list, numbered or bulleted, and refuses another kind", () => {
    const listed = (list: string) => parseDeck({ ...JSON.parse(JSON.stringify(deck)), slides: [{ id: "next", layout: "title", title: "Next", list, points: [{ title: "One" }, { title: "Two" }] }] });
    for (const list of ["numbered", "bullets"]) {
      const read = listed(list);
      expect("deck" in read && (read.deck.slides[0] as { list?: string }).list).toBe(list);
    }
    expect("problems" in listed("roman")).toBe(true);
  });

  it("lists its slides for an outline", () => {
    expect(deckOutline(deck)[1]).toEqual({ id: "ask", index: 1, layout: "media", title: "Start with the customer's words", section: "Brief" });
  });

  it("says what is wrong with a slide's shape, and where", () => {
    const read = parseDeck({ ...deck, slides: [{ id: "a", layout: "media", title: "No picture" }, { id: "b", layout: "title", title: "T", media: { src: "x", alt: "y" } }, { id: "c", layout: "poster", title: "T" }] });
    expect("problems" in read && read.problems.map((problem) => problem.path)).toEqual(["/slides/0/media", "/slides/1", "/slides/2/layout"]);
  });

  it("refuses a picture nobody can read, and a deck with no slide", () => {
    const blind = parseDeck({ ...deck, slides: [{ id: "a", layout: "media", title: "T", media: { src: "x", alt: "" } }] });
    expect("problems" in blind && messages(blind.problems)).toMatch(/cannot see it/);
    const empty = parseDeck({ ...deck, slides: [] });
    expect("problems" in empty && messages(empty.problems)).toMatch(/needs a slide/);
  });

  it("refuses two slides with one id, and another catalog's deck", () => {
    expect(validateDeck({ ...deck, slides: [deck.slides[0]!, { ...deck.slides[1]!, id: "open" }] }, catalog)).toEqual([{ path: "/slides/1/id", message: 'Two slides have the id "open".' }]);
    expect(messages(validateDeck({ ...deck, catalogId: "urn:other" }, catalog))).toMatch(/not "urn:test:own:v1"/);
  });

  it("checks a free slide's canvas against the catalog, naming the slide", () => {
    const canvas = { id: "f", title: "F", catalogId: catalog.id, a2ui: A2UI_VERSION, width: 960, height: 540, items: [{ id: "c", x: 0, y: 0, w: 100, h: 100 }], components: [{ id: "c", component: "Chart" }] };
    const issues = validateDeck({ ...deck, slides: [{ id: "f", layout: "free", title: "F", canvas }] }, catalog);
    expect(issues[0]!.path).toBe("/slides/0/canvas/components/c/component");
    expect(messages(issues)).toMatch(/Chart/);
    // A canvas of another size than the slide is refused: it would be drawn stretched.
    const wrong = validateDeck({ ...deck, slides: [{ id: "f", layout: "free", title: "F", canvas: { ...canvas, height: 720, components: [{ id: "c", component: "Words", text: "x" }] } }] }, catalog);
    expect(messages(wrong)).toMatch(/960 by 540/);
  });
});

describe("editing a deck", () => {
  it("adds, replaces, moves and removes slides", () => {
    const { deck: edited, issues } = editDeck(
      deck,
      [
        { op: "set", slide: { id: "close", layout: "title", title: "You steer" } },
        { op: "set", slide: { id: "ask", layout: "media", title: "A new headline", media: { src: "workspace", alt: "The workspace page." } } },
        { op: "move", id: "close", index: 0 },
        { op: "remove", id: "both" },
        { op: "title", title: "Renamed" },
        { op: "aspect", aspect: "4:3" },
      ],
      catalog,
    );
    expect(issues).toEqual([]);
    expect(edited.slides.map((slide) => slide.id)).toEqual(["close", "open", "ask", "numbers"]);
    expect(edited.slides[2]!.title).toBe("A new headline");
    expect([edited.title, edited.aspect]).toEqual(["Renamed", "4:3"]);
    // The deck given is left as it was.
    expect(deck.slides).toHaveLength(4);
  });

  it("refuses an edit that cannot be made and keeps the others", () => {
    const { deck: edited, issues } = editDeck(
      deck,
      [
        { op: "remove", id: "nowhere" },
        { op: "set", slide: { id: "bad", layout: "media", title: "No picture" } as never },
        { op: "title", title: "Still applied" },
      ],
      catalog,
    );
    expect(issues.map((issue) => issue.path)).toEqual(["/0", "/1/slides/4/media"]);
    expect(issues[0]!.message).toMatch(/The deck has: open, ask, both, numbers/);
    expect(edited.title).toBe("Still applied");
    expect(edited.slides).toHaveLength(4);
  });

  it("does not remove the last slide", () => {
    const one: DeckDocument = { ...deck, slides: [deck.slides[0]!] };
    const { deck: edited, issues } = editDeck(one, [{ op: "remove", id: "open" }], catalog);
    expect(messages(issues)).toMatch(/its last/);
    expect(edited.slides).toHaveLength(1);
  });
});

describe("deckAgentPrompt", () => {
  it("shows an example that is a valid deck", () => {
    expect(validateDeck(deckExample(catalog.id), catalog)).toEqual([]);
    const prompt = deckAgentPrompt(catalog);
    const shown = JSON.parse(/## An example\n\n```json\n([\s\S]+?)\n```/.exec(prompt)![1]!);
    expect(validateDeck(shown, catalog)).toEqual([]);
  });

  it("describes the catalog only when free slides are wanted", () => {
    expect(deckAgentPrompt(catalog)).toContain("### Words");
    const fixed = deckAgentPrompt(catalog, { freeSlides: false });
    expect(fixed).not.toContain("### Words");
    expect(fixed).not.toContain("`free`");
  });

  it("names the pictures it may use, and no others", () => {
    expect(deckAgentPrompt(catalog, { images: [{ name: "workspace", shows: "The workspace page." }] })).toContain("`workspace`: The workspace page.");
    expect(deckAgentPrompt(catalog, { images: [] })).toMatch(/no pictures to use/);
    expect(deckAgentPrompt(catalog)).toMatch(/if you have none, ask/);
  });
});

describe("editing with an agent", () => {
  it("reads say and edits from an answer, with or without a fence around it", async () => {
    const { parseDeckEdits } = await import("./deck-prompt.js");
    const answer = '{"say":"Shortened.","edits":[{"op":"title","title":"Short"}]}';
    expect(parseDeckEdits(answer)).toEqual({ say: "Shortened.", edits: [{ op: "title", title: "Short" }], data: [] });
    expect(parseDeckEdits(`Here you go:\n\`\`\`json\n${answer}\n\`\`\``)).toEqual({ say: "Shortened.", edits: [{ op: "title", title: "Short" }], data: [] });
    expect(parseDeckEdits('{"say":"Fine as it is."}')).toEqual({ say: "Fine as it is.", edits: [], data: [] });
    expect(parseDeckEdits('{"say":"Added.","data":[{"op":"remove","name":"t"}]}')).toEqual({ say: "Added.", edits: [], data: [{ op: "remove", name: "t" }] });
    expect("error" in parseDeckEdits('{"data": "all"}')).toBe(true);
    expect(parseDeckEdits("I cannot do that.")).toEqual({ error: "The answer held no JSON object." });
    expect("error" in parseDeckEdits('{"edits": "all"}')).toBe(true);
  });
});

describe("what a deck carries beyond its slides", () => {
  it("takes a fade, a look and a slide that builds, and refuses a build of something not on the slide", async () => {
    const { deckBuildSteps } = await import("./index.js");
    const edited = editDeck(deck, [{ op: "transition", transition: "fade" }, { op: "look", look: { footer: "Riverside", numbers: true, logo: { src: "workspace", alt: "The mark." } } }, { op: "set", slide: { ...deck.slides[0]!, build: true } as DeckDocument["slides"][number] }], catalog);
    expect(edited.issues).toEqual([]);
    expect(edited.deck).toMatchObject({ transition: "fade", look: { footer: "Riverside", numbers: true } });
    expect(deckBuildSteps(edited.deck.slides[0]!)).toBe(1);
    expect(deckBuildSteps(edited.deck.slides[1]!)).toBe(0);
    // A look with nothing in it is left out of the document.
    expect(editDeck(edited.deck, [{ op: "look", look: { footer: "", numbers: false } }], catalog).deck.look).toBeUndefined();
    const free = deck.slides[3]! as Extract<DeckDocument["slides"][number], { layout: "free" }>;
    const first = free.canvas.items[0]!.id;
    expect(editDeck(deck, [{ op: "set", slide: { ...free, build: [first] } }], catalog).issues).toEqual([]);
    expect(editDeck(deck, [{ op: "set", slide: { ...free, build: ["nothing"] } }], catalog).issues[0]?.message).toContain("is not an item on the slide");
  });

  it("is packed with its pictures and rows, and read again", async () => {
    const { deckImageNames, deckPackageAddress, deckPackageAsOf, deckPackageTables, parseDeckPackage, refreshDeckPackage, validateDeckPackage } = await import("./index.js");
    const packed = {
      format: "surfaces-deck",
      version: 1,
      deck,
      images: { workspace: { shows: "The workspace page.", type: "image/png", data: "iVBORw0KGgo=" } },
      data: { tables: { factors: { rows: [{ factor: "Age", weight: 2 }], asOf: "2026-12-01T00:00:00.000Z", from: { sourceId: "warehouse", sql: "SELECT * FROM factors" } }, notes: { rows: [], asOf: "2026-11-01T00:00:00.000Z" } } },
    };
    const read = parseDeckPackage(JSON.parse(JSON.stringify(packed)));
    if (!("package" in read)) throw new Error(JSON.stringify(read.problems));
    expect(deckImageNames(read.package.deck).sort()).toEqual(["overview", "workspace"]);
    // One picture a slide names is not in the package: said, by name.
    expect(validateDeckPackage(read.package, catalog).map((issue) => issue.path)).toEqual(["/images/overview"]);
    expect(deckPackageAddress(read.package, "workspace")).toBe("data:image/png;base64,iVBORw0KGgo=");
    expect(deckPackageAddress(read.package, "overview")).toBeUndefined();
    expect(deckPackageTables(read.package).factors).toEqual([{ factor: "Age", weight: 2 }]);
    expect(deckPackageAsOf(read.package)).toBe("2026-11-01T00:00:00.000Z");
    const again = await refreshDeckPackage(read.package, async (source, sql) => (source === "warehouse" && sql.includes("factors") ? [{ factor: "Age", weight: 3 }] : []), new Date("2026-12-24T10:00:00.000Z"));
    expect(again.refreshed).toEqual(["factors"]);
    expect(again.kept).toEqual([{ table: "notes", why: "It does not say where its rows came from." }]);
    expect(again.package.data?.tables.factors).toMatchObject({ rows: [{ factor: "Age", weight: 3 }], asOf: "2026-12-24T10:00:00.000Z" });
    // A reading that fails keeps the rows there were.
    const failed = await refreshDeckPackage(read.package, async () => Promise.reject(new Error("No connection.")));
    expect(failed.package.data?.tables.factors?.rows).toEqual([{ factor: "Age", weight: 2 }]);
    expect(failed.kept[0]).toEqual({ table: "factors", why: "No connection." });
    expect("problems" in parseDeckPackage({ ...packed, images: { bad: { shows: "x", type: "image/svg+xml", data: "" } } })).toBe(true);
  });
});

describe("the layouts that set figures and one chart out themselves", () => {
  const stats = { id: "kpis", layout: "stats", title: "Revenue grew", stats: [{ label: "Revenue", value: "$7.28M", note: "+8%" }, { label: "Margin", value: "49.7%" }] };
  const figure = { id: "by-region", layout: "figure", title: "The South leads", text: "Twice the East.", figure: [{ id: "chart", component: "Stack", children: ["a"] }, { id: "a", component: "Words", text: "A chart" }] };
  const withBoth = { ...deck, slides: [...deck.slides, stats, figure] } as DeckDocument;

  it("passes a stats slide and a figure slide, and checks the figure's component against the catalog", async () => {
    expect(validateDeck(withBoth, catalog)).toEqual([]);
    const read = parseDeck(JSON.parse(JSON.stringify(withBoth)));
    expect("deck" in read && read.deck.slides.slice(-2).map((slide) => slide.layout)).toEqual(["stats", "figure"]);
    const unknown = validateDeck({ ...deck, slides: [{ ...figure, figure: [{ id: "chart", component: "Gauge" }] }] } as DeckDocument, catalog);
    expect(unknown.map((issue) => issue.path)).toEqual(["/slides/0/figure/chart/component"]);
    // A figure too long to read as one, no figures at all, and a figure slide with nothing to draw are refused.
    expect("problems" in parseDeck({ ...deck, slides: [{ ...stats, stats: [{ label: "Revenue", value: "7,280,000.00 dollars" }] }] })).toBe(true);
    expect("problems" in parseDeck({ ...deck, slides: [{ ...stats, stats: [] }] })).toBe(true);
    expect("problems" in parseDeck({ ...deck, slides: [{ ...figure, figure: [] }] })).toBe(true);
  });

  it("sizes every figure of a stats slide to the longest, and puts five or six in two rows", async () => {
    const { deckStatsFit } = await import("./index.js");
    const of = (...values: string[]) => deckStatsFit(values.map((value) => ({ value })));
    expect(of("$7.28M", "49.7%", "1,204")).toMatchObject({ columns: 3, rows: 1, size: 5.2 });
    // Four long figures are larger two to a row than four; four short ones stay in one row. Six go three to a row.
    expect(of("$7,280,000", "49.7%", "1,204", "12")).toMatchObject({ columns: 2, rows: 2 });
    expect(of("$7.3M", "49.7%", "1,204", "12")).toMatchObject({ columns: 4, rows: 1 });
    expect(of("$7,280,000,000", "2", "3").size).toBeLessThan(5.2);
    expect(of("1", "2", "3", "4", "5", "6")).toMatchObject({ columns: 3, rows: 2 });
    expect(deckStatsFit([{ value: "1" }, { value: "2" }, { value: "3" }, { value: "4" }, { value: "5" }], { text: true }).size).toBeLessThan(of("1", "2", "3", "4", "5").size);
  });

  it("gives a figure the whole slide under its heading, or shares it with the words beside it", async () => {
    const { deckFigureBoxes, deckFigureCanvas } = await import("./index.js");
    const alone = deckFigureBoxes({ title: "The South leads" }, {});
    expect(alone.words).toBeUndefined();
    expect(alone.figure.w).toBeCloseTo(883.2);
    expect(alone.figure.y + alone.figure.h).toBeCloseTo(540 - 38.4);
    const beside = deckFigureBoxes({ title: "The South leads", text: "Twice the East." }, {});
    expect(beside.words!.x).toBeGreaterThan(beside.figure.x + beside.figure.w);
    const turned = deckFigureBoxes({ title: "The South leads", text: "Twice the East.", figureSide: "end" }, {});
    expect(turned.words!.x).toBeLessThan(turned.figure.x);
    // A heading of two lines pushes the figure down, never under it.
    const long = deckFigureBoxes({ title: "A heading long enough that it cannot be set on one line of a slide at this size" }, {});
    expect(long.figure.y).toBeGreaterThan(alone.figure.y);
    const canvas = deckFigureCanvas(figure as never, withBoth);
    expect(canvas.items).toEqual([{ id: "chart", x: 0, y: 0, w: canvas.width, h: canvas.height, scale: 1.28 }]);
    // Under a heading of three lines the box is shorter, and the figure is enlarged less so that it still fits.
    const { deckFigureScale } = await import("./index.js");
    expect(deckFigureScale({ h: 330 })).toBe(1.1);
    expect(deckFigureScale({ h: 200 })).toBe(1);
  });

  it("tells an agent about figures always, and about a figure slide only with the catalog", () => {
    expect(deckAgentPrompt(catalog)).toContain("- `figure`:");
    expect(deckAgentPrompt(catalog, { freeSlides: false })).toContain("- `stats`:");
    expect(deckAgentPrompt(catalog, { freeSlides: false })).not.toContain("- `figure`:");
  });
});

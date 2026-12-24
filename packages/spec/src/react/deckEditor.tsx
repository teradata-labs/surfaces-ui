import { Button, Select, TextField, Workspace, type WorkspaceLayout, type WorkspacePanel } from "@surfaces-ui/components";
import { type Catalog, DECK_LAYOUTS, DECK_LIMITS, type DeckDocument, type DeckEdit, type DeckFreeSlide, type DeckLayout, type DeckPoint, type DeckSlide, type SurfaceComponent, deckCanvasSize, deckOutline, editDeck, isFreeSlide } from "@surfaces-ui/document";
import type { ComponentRenderer, DeckFreeSlideProps, ImageResolver } from "@surfaces-ui/runtime";
import { type ReactNode, createContext, useContext, useMemo, useRef, useState } from "react";
import { type AddImage, CanvasPanel, type CanvasTable, PictureChoice } from "./canvasPanel.js";
import { useHistory } from "./history.js";
import { CanvasStage } from "./canvasStage.js";
import { DeckView } from "./deck.js";
import { type DeckAsk, DeckChat } from "./deckChat.js";

/** A picture a slide may use: the name a slide gives as `media.src`, and what it shows. */
export interface DeckImage {
  name: string;
  shows: string;
}

export interface DeckEditorProps {
  deck: DeckDocument;
  /** Called with the whole deck after each change, already checked against the catalog. */
  onChange(deck: DeckDocument): void;
  catalog: Catalog;
  renderers: Record<string, ComponentRenderer>;
  /** The pictures a slide may use. A slide names one; it never gives an address. */
  images?: readonly DeckImage[];
  resolveImage?: ImageResolver;
  /**
   * Lets a person replace a picture with a file from their computer: the host keeps the file and answers with its
   * name, which must then be among `images` and resolve. Left out, pictures are chosen from `images` only.
   */
  onAddImage?: AddImage;
  /** The host's data, where it says what it has: on a free slide, charts and tables can then be added and their columns picked. */
  tables?: readonly CanvasTable[];
  /**
   * A conversation with an agent that edits the deck, for a host that has a model: it is one more panel on the rail.
   * Its answers are `DeckEdit`s, applied with `editDeck` as every control here is. Left out, there is no such panel.
   */
  chat?: ReactNode;
  /**
   * A model, for a host that has one and no conversation of its own: the Chat panel is then a `DeckChat`, which
   * sends what a person asks with the deck and the slide in view, and applies the edits the model answers with.
   */
  ask?: DeckAsk;
  /** More ways out of the deck, drawn beside "Print or save as PDF": saving the document, another format. */
  actions?: ReactNode;
  /** The id of the slide to start on. Left out, the first. */
  defaultCurrent?: string;
  /** Called with a slide's id when a person moves to it. */
  onCurrent?(id: string): void;
  /** A CSS height. Defaults to the Workspace's. */
  height?: string | number;
}

const LAYOUT_NAMES: Record<DeckLayout, string> = { title: "Title", media: "Picture", split: "Words and picture", free: "Free" };

/** A point a line: "Title: a sentence about it", the sentence optional. */
const pointsText = (points: DeckPoint[] | undefined) => (points ?? []).map((point) => (point.text ? `${point.title}: ${point.text}` : point.title)).join("\n");
const pointsOf = (text: string): DeckPoint[] =>
  text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, DECK_LIMITS.points)
    .map((line) => {
      const at = line.indexOf(":");
      const title = (at < 0 ? line : line.slice(0, at)).trim();
      const rest = at < 0 ? "" : line.slice(at + 1).trim();
      return rest ? { title, text: rest } : { title };
    })
    .filter((point) => point.title);

/**
 * A fixed slide as a canvas that looks like it: the same words and picture in the same arrangement, each a thing of
 * its own to move. How a slide is unlocked, and how a free slide starts from a template.
 */
export function slideCanvas(slide: Exclude<DeckSlide, DeckFreeSlide>, deck: DeckDocument, catalog: Catalog): DeckFreeSlide["canvas"] {
  const { width, height } = deckCanvasSize(deck);
  // A fixed slide sets its type by the slide's width. The same sizes on the canvas, as a scale of each component's
  // own: one hundredth of the width is the unit, as in the deck's styles.
  const u = width / 100;
  const has = (name: string) => name in catalog.components;
  const items: DeckFreeSlide["canvas"]["items"] = [];
  const components: SurfaceComponent[] = [];
  const put = (parts: SurfaceComponent[], x: number, y: number, w: number, h: number, scale = 1) => {
    if (!parts.every((part) => has(part.component))) return;
    // Never below the board: what has no room left sits at the foot of it, for a person to move.
    const top = Math.round(Math.min(y, height - 40));
    items.push({ id: parts[0]!.id, x: Math.round(x), y: top, w: Math.round(w), h: Math.round(Math.max(20, Math.min(h, height - top - 12))), ...(Math.abs(scale - 1) > 0.02 ? { scale: Math.round(scale * 100) / 100 } : {}) });
    components.push(...parts);
  };
  /** How tall words of a size come out in a width: lines of about half the size per letter. */
  const tall = (text: string, w: number, size: number, line = 1.4) => Math.max(1, Math.ceil((text.length * size * 0.52) / w)) * size * line + 6;
  // The colours a fixed slide gives its label and its text, where the catalog's Text can say them.
  const tint = (color: "muted" | "accent") => ("color" in ((catalog.components.Text?.props ?? {}) as object) ? { color } : {});
  const BODY = 14;
  const HEAD = 20;
  const text = "text" in slide ? slide.text : undefined;
  const points = "points" in slide && slide.points?.length ? slide.points : [];
  const picture = "media" in slide ? slide.media : undefined;
  const section = (x: number, y: number, w: number) => {
    if (slide.section) put([{ id: "section", component: "Text", text: slide.section, variant: "caption", ...tint("accent") }], x, y, w, 22);
    return slide.section ? y + 26 : y;
  };
  const title = (x: number, y: number, w: number, size: number) => {
    const h = tall(slide.title, w, size, 1.2);
    put([{ id: "title", component: "Text", text: slide.title, variant: "h2" }], x, y, w, h, size / HEAD);
    return y + h + 0.8 * u;
  };
  const words = (x: number, y: number, w: number, size: number) => {
    if (!text) return y;
    const h = tall(text, w, size, 1.5);
    put([{ id: "words", component: "Text", text, ...tint("muted") }], x, y, w, h, size / BODY);
    return y + h + 2 * u;
  };
  /** The points as cards, as a fixed slide draws them: `across` to a row. */
  const cards = (x: number, y: number, w: number, across: number) => {
    if (points.length === 0) return;
    const each = (w - 1.6 * u * (across - 1)) / across;
    const down = Math.ceil(points.length / across);
    const room = height - y - 4 * u;
    /** How tall every card is with type of a size: a card's own padding and border, and its lines, all at the scale. */
    const sized = (size: number) => {
      const rows = (words: string, letter = BODY) => Math.max(1, Math.ceil((words.length * letter * 0.52) / (each / (size / BODY) - 34)));
      // The text under a card's title is a caption: smaller, so more of it to a line.
      return Math.max(...points.map((every) => (36 + rows(every.title) * 21 + (every.text ? 8 + rows(every.text, 12) * 18 : 0)) * (size / BODY))) + 2;
    };
    // The slide's own size where they fit; smaller, a step at a time, where a fixed slide would have cut them off.
    let size = 1.7 * u;
    let gap = 1.6 * u;
    while (size > 1.15 * u && down * sized(size) + (down - 1) * gap > room) {
      size *= 0.92;
      gap = Math.max(0.6 * u, gap * 0.9);
    }
    const h = sized(size);
    points.forEach((point, index) => {
      const id = `point-${index + 1}`;
      put(
        // A card as a fixed slide draws it: its title, and under it its text, smaller and set back. In a catalog
        // without a Column, one piece of Markdown, which cannot be set back.
        has("Column")
          ? [
              { id, component: "Card", child: `${id}-words` },
              { id: `${id}-words`, component: "Column", gap: 2, children: point.text ? [`${id}-title`, `${id}-text`] : [`${id}-title`] },
              { id: `${id}-title`, component: "Text", text: point.title, variant: "h5" },
              ...(point.text ? [{ id: `${id}-text`, component: "Text", text: point.text, variant: "caption", ...tint("muted") }] : []),
            ]
          : [
              { id, component: "Card", child: `${id}-words` },
              { id: `${id}-words`, component: "Markdown", text: `**${point.title}**${point.text ? `\n\n${point.text}` : ""}` },
            ],
        x + (index % across) * (each + 1.6 * u),
        y + Math.floor(index / across) * (h + gap),
        each,
        h,
        size / BODY,
      );
    });
  };
  if (slide.layout === "title") {
    // Words in the middle of the slide, large, as a title slide sets them.
    const w = width - 16 * u;
    let y = section(8 * u, height * (points.length ? 0.2 : 0.3), w);
    y = title(8 * u, y, w, 5 * u);
    y = words(8 * u, y + u, w, 1.7 * u * 1.25);
    // Up to four to a row, so a short list stays one row of readable cards.
    cards(8 * u, y, w, Math.max(1, Math.min(points.length, 4)));
  } else if (slide.layout === "media") {
    // A caption column on the left, a quarter of the slide; the picture fills the rest.
    const side = (width - 4.2 * u - 2.4 * u) * 0.25;
    let y = section(2.6 * u, height * 0.3, side);
    y = title(2.6 * u, y, side, 2.5 * u);
    words(2.6 * u, y, side, 1.7 * u * 0.82);
    const left = 2.6 * u + side + 2.4 * u;
    if (picture) put([{ id: "picture", component: "Image", src: picture.src, alt: picture.alt, fit: "contain" }], left, 1.6 * u, width - left - 1.6 * u, height - 3.2 * u);
  } else {
    // The heading across the top; under it the picture takes three parts of five, and the words and points the rest.
    const inner = width - 8 * u;
    let y = section(4 * u, 4 * u, inner);
    y = title(4 * u, y, inner, 3.2 * u) + 1.7 * u;
    const wide = ((inner - 3 * u) * 3) / 5;
    const narrow = inner - 3 * u - wide;
    if (picture) put([{ id: "picture", component: "Image", src: picture.src, alt: picture.alt, fit: "contain" }], 4 * u, y, wide, height - y - 4 * u);
    cards(4 * u + wide + 3 * u, words(4 * u + wide + 3 * u, y, narrow, 1.7 * u), narrow, 1);
  }
  return { id: slide.id, title: slide.title, catalogId: catalog.id, width, height, items, components };
}

type DeckFixedSlide = Exclude<DeckSlide, DeckFreeSlide>;

/**
 * A fixed slide as the editor shows it: on a canvas, so anything on it can be moved at once. Nothing is saved until
 * something is; it remembers the slide it came from (`from`), which is how the layout is put back.
 */
export function slideOnCanvas(slide: DeckFixedSlide, deck: DeckDocument, catalog: Catalog): DeckFreeSlide {
  return { id: slide.id, layout: "free", title: slide.title, ...(slide.section ? { section: slide.section } : {}), ...(slide.notes ? { notes: slide.notes } : {}), canvas: slideCanvas(slide, deck, catalog), from: slide };
}

/** A fixed slide with the words a canvas made from it now holds: what was typed on the canvas, back in the layout. */
export function slideWithWords(slide: DeckFixedSlide, canvas: DeckFreeSlide["canvas"]): DeckFixedSlide {
  const said = (id: string) => {
    const text = canvas.components.find((component) => component.id === id)?.text;
    return typeof text === "string" && text.trim() ? text.trim() : undefined;
  };
  const { text: _text, section: _section, ...kept } = slide as DeckFixedSlide & { text?: string; section?: string };
  const section = said("section");
  const text = said("words");
  const next = { ...kept, title: (said("title") ?? slide.title).slice(0, DECK_LIMITS.title), ...(section ? { section: section.slice(0, 60) } : {}), ...(text ? { text: text.slice(0, DECK_LIMITS.text) } : {}) } as DeckFixedSlide;
  if (!("points" in next) || !next.points?.length) return next;
  const points = next.points.map((point, index) => {
    const title = said(`point-${index + 1}-title`);
    // A catalog without a Column draws a point as one piece of Markdown: its words stay as they were.
    if (!title) return point;
    const under = said(`point-${index + 1}-text`);
    return under ? { title, text: under } : { title };
  });
  return { ...next, points } as DeckFixedSlide;
}

/** The slide in its fixed layout again: the one it was arranged from, with the words it has now. */
export function slideInItsLayout(slide: DeckFreeSlide): DeckFixedSlide | undefined {
  if (!slide.from) return undefined;
  return slideWithWords({ ...slide.from, id: slide.id, ...(slide.notes ? { notes: slide.notes } : {}) } as DeckFixedSlide, slide.canvas);
}

/** A slide in another layout, keeping every word and the picture that the new layout has a place for. */
function inLayout(given: DeckSlide, layout: DeckLayout, deck: DeckDocument, catalog: Catalog, images: readonly DeckImage[]): DeckSlide {
  const slide = isFreeSlide(given) && layout !== "free" ? (slideInItsLayout(given) ?? given) : given;
  const kept = { id: slide.id, title: slide.title, ...(slide.section ? { section: slide.section } : {}), ...(slide.notes ? { notes: slide.notes } : {}) };
  const text = "text" in slide && slide.text ? { text: slide.text } : {};
  const points = "points" in slide && slide.points?.length ? { points: slide.points } : {};
  const first = images[0];
  const media = "media" in slide ? slide.media : { src: first?.name ?? "picture", alt: first?.shows ?? "A picture." };
  if (layout === "title") return { ...kept, layout, ...text, ...points };
  if (layout === "media") return { ...kept, layout, ...text, media };
  if (layout === "split") return { ...kept, layout, ...text, ...points, media };
  if (isFreeSlide(slide)) return slide;
  return slideOnCanvas(slide, deck, catalog);
}

/** What the stage on a free slide is told by the editor around it: `DeckView` draws the stage, the editor holds its state. */
interface StageState {
  selected: string | undefined;
  select(id: string | undefined): void;
  group: string[];
  setGroup(ids: string[]): void;
  grid: boolean;
  snap: boolean;
  say(status: { text: string; error?: boolean }): void;
  setCanvas(slide: DeckFreeSlide, canvas: DeckFreeSlide["canvas"]): void;
  onAddImage: AddImage | undefined;
}
const Stage = createContext<StageState | undefined>(undefined);

/** A free slide in the editor: its canvas, to arrange. One component for the life of the editor, so a drag in hand survives a redraw. */
function FreeStage({ slide, catalog, renderers, resolveImage, themeScope, imageScope }: DeckFreeSlideProps) {
  const stage = useContext(Stage);
  if (!stage) return null;
  return (
    <CanvasStage
      canvas={slide.canvas}
      onCanvas={(canvas) => stage.setCanvas(slide, canvas)}
      catalog={catalog}
      renderers={renderers}
      resolveImage={resolveImage}
      themeScope={themeScope}
      imageScope={imageScope}
      selected={stage.selected}
      onSelect={stage.select}
      group={stage.group}
      onGroup={stage.setGroup}
      grid={stage.grid}
      snap={stage.snap}
      say={stage.say}
      {...(stage.onAddImage ? { onAddImage: stage.onAddImage } : {})}
    />
  );
}

/** How many steps Undo keeps. */

/** How a slide dragged in the list is named while it is dragged. */
const MOVED_SLIDE = "application/x-surfaces-deck-slide";
/** How copied slides are named on the clipboard, beside their words as plain text. */
const COPIED_SLIDES = "application/x-surfaces-deck-slides";

/**
 * A deck a person edits: the slide in the middle, as it will be shown, and on the rail the list of slides and the
 * current slide's words, picture and notes. A free slide is a canvas arranged in place (`CanvasStage`), with its
 * controls on the rail (`CanvasPanel`). Every change, from any control, is a `DeckEdit` applied with `editDeck`, so
 * a person's change and an agent's are one path, one that the catalog refuses is said and not made, and Undo takes
 * back either.
 */
export function DeckEditor({ deck, onChange: tell, catalog, renderers, images = [], resolveImage, onAddImage, tables, chat: givenChat, ask, actions, defaultCurrent, onCurrent, height }: DeckEditorProps) {
  const [wanted, setWantedId] = useState(defaultCurrent ?? deck.slides[0]!.id);
  const [refused, setRefused] = useState("");
  const [selected, setSelected] = useState<string>();
  const [group, setGroup] = useState<string[]>([]);
  // The slide in the list that a dragged one is over.
  const [over, setOver] = useState<string>();
  const [grid, setGrid] = useState(true);
  const [snap, setSnap] = useState(true);
  const [status, setStatus] = useState<{ text: string; error?: boolean }>();
  const setWanted = (id: string) => {
    setWantedId(id);
    setSelected(undefined);
    setGroup([]);
    onCurrent?.(id);
  };
  const index = Math.max(0, deck.slides.findIndex((slide) => slide.id === wanted));
  const slide = deck.slides[index]!;

  /** Every change goes through here, a person's or a model's, so Undo takes back any of them. */
  const history = useHistory(deck, tell, ".sf-deck-editor");
  const onChange = history.change;
  const apply = (edits: DeckEdit[]) => {
    const result = editDeck(deck, edits, catalog);
    setRefused(result.issues[0]?.message ?? "");
    if (result.issues.length === 0) onChange(result.deck);
    return result.issues.length === 0;
  };
  const set = (next: DeckSlide) => apply([{ op: "set", slide: next }]);
  /** A field of the current slide: an empty one is left out of the document, never kept as "". */
  const field = (name: "section" | "text" | "notes", value: string) => {
    const { [name]: _dropped, ...rest } = slide as DeckSlide & Record<string, unknown>;
    set((value ? { ...rest, [name]: value } : rest) as DeckSlide);
  };
  // The stage is drawn by DeckView, far from here: it reads the latest of these through a context.
  const latestSet = useRef(set);
  latestSet.current = set;
  // Every slide is on a canvas here. One in a fixed layout stays in it while only its words change, and becomes
  // an arranged slide, remembering its layout, the moment something on it is moved, sized, added or taken away.
  const shownDeck = useMemo(() => ({ ...deck, slides: deck.slides.map((each) => (isFreeSlide(each) ? each : slideOnCanvas(each, deck, catalog))) }), [deck, catalog]);
  const shown = shownDeck.slides[index] as DeckFreeSlide;
  const setCanvas = (of: DeckFreeSlide, canvas: DeckFreeSlide["canvas"]) => {
    const real = deck.slides.find((each) => each.id === of.id);
    if (!real || isFreeSlide(real)) return latestSet.current({ ...(real ?? of), canvas } as DeckSlide);
    const placed = (c: DeckFreeSlide["canvas"]) => JSON.stringify([c.items, c.components.map((component) => [component.id, component.component])]);
    const made = slideOnCanvas(real, deck, catalog);
    return latestSet.current(placed(made.canvas) === placed(canvas) ? slideWithWords(real, canvas) : { ...made, canvas });
  };
  const latestCanvas = useRef(setCanvas);
  latestCanvas.current = setCanvas;
  const stage: StageState = { selected, select: setSelected, group, setGroup, grid, snap, say: setStatus, setCanvas: (of, canvas) => latestCanvas.current(of, canvas), onAddImage };

  const addSlide = () => {
    let n = deck.slides.length + 1;
    while (deck.slides.some((s) => s.id === `slide-${n}`)) n++;
    const id = `slide-${n}`;
    if (apply([{ op: "set", slide: { id, layout: "title", title: "New slide" }, index: index + 1 }])) setWanted(id);
  };

  const stageView = (
    <Stage.Provider value={stage}>
      <DeckView
        deck={shownDeck}
        catalog={catalog}
        renderers={renderers}
        fit="box"
        current={slide.id}
        onCurrent={setWanted}
        resolveImage={resolveImage}
        freeSlide={FreeStage}
        onEdit={(of, name, value, at) => {
          if (name === "point-title" || name === "point-text") {
            // A point keeps its title; its text can be emptied away.
            if ((name === "point-title" && !value) || !("points" in of)) return;
            const points = (of.points ?? []).map((point, index) => {
              if (index !== at) return point;
              if (name === "point-title") return { ...point, title: value };
              const { text: _dropped, ...rest } = point;
              return value ? { ...rest, text: value } : rest;
            });
            latestSet.current({ ...of, points } as DeckSlide);
          } else if (name === "title") {
            if (value) latestSet.current({ ...of, title: value });
          } else {
            const { [name]: _dropped, ...rest } = of as DeckSlide & Record<string, unknown>;
            latestSet.current((value ? { ...rest, [name]: value } : rest) as DeckSlide);
          }
        }}
        actions={
          <>
            <Button disabled={!history.canUndo} onClick={history.undo}>
              Undo
            </Button>
            <Button disabled={!history.canRedo} onClick={history.redo}>
              Redo
            </Button>
            {actions}
            <Button onClick={() => window.print()}>Print or save as PDF</Button>
          </>
        }
      />
    </Stage.Provider>
  );

  /** Puts copies of slides after the current one, each under an id the deck does not use, and goes to the last. */
  const pasteSlides = (slides: DeckSlide[]) => {
    const used = new Set(deck.slides.map((each) => each.id));
    let n = deck.slides.length + 1;
    const made = slides.map((each) => {
      while (used.has(`slide-${n}`)) n++;
      used.add(`slide-${n}`);
      return { ...each, id: `slide-${n}` } as DeckSlide;
    });
    if (made.length > 0 && apply(made.map((each, at) => ({ op: "set" as const, slide: each, index: index + 1 + at })))) setWanted(made.at(-1)!.id);
  };
  const outline = (
    // biome-ignore lint/a11y/noStaticElementInteractions: copy and paste reach here from the slide buttons inside.
    <div
      className="sf-deck-editor-list"
      onCopy={(event) => {
        // The current slide, whole: as itself for a deck, and as its words for anywhere else.
        event.preventDefault();
        event.clipboardData.setData(COPIED_SLIDES, JSON.stringify([slide]));
        event.clipboardData.setData("text/plain", [slide.title, "text" in slide ? slide.text : undefined].filter(Boolean).join("\n"));
      }}
      onPaste={(event) => {
        const held = event.clipboardData.getData(COPIED_SLIDES);
        if (!held) return;
        event.preventDefault();
        try {
          pasteSlides(JSON.parse(held) as DeckSlide[]);
        } catch {
          setRefused("What was copied is not a slide.");
        }
      }}
    >
      <ol>
        {deckOutline(deck).map((item) => (
          <li
            key={item.id}
            data-current={item.id === slide.id ? "" : undefined}
            data-over={over === item.id ? "" : undefined}
            // Dragged onto another slide, it takes that slide's place.
            draggable
            onDragStart={(event) => {
              event.dataTransfer.setData(MOVED_SLIDE, item.id);
              event.dataTransfer.effectAllowed = "move";
            }}
            onDragOver={(event) => {
              if (![...event.dataTransfer.types].includes(MOVED_SLIDE)) return;
              event.preventDefault();
              if (over !== item.id) setOver(item.id);
            }}
            onDragLeave={() => setOver((now) => (now === item.id ? undefined : now))}
            onDrop={(event) => {
              const moved = event.dataTransfer.getData(MOVED_SLIDE);
              setOver(undefined);
              if (!moved || moved === item.id) return;
              event.preventDefault();
              apply([{ op: "move", id: moved, index: item.index }]);
            }}
          >
            <button type="button" className="sf-deck-editor-pick" aria-current={item.id === slide.id ? "true" : undefined} onClick={() => setWanted(item.id)}>
              <span>{item.index + 1}</span>
              <span>{item.title}</span>
              <small>{LAYOUT_NAMES[item.layout]}</small>
            </button>
          </li>
        ))}
      </ol>
      <div className="sf-deck-editor-row">
        <Button onClick={addSlide}>Add slide</Button>
        <Button onClick={() => pasteSlides([slide])} aria-label={`Duplicate "${slide.title}"`}>
          Duplicate
        </Button>
        <Button disabled={index === 0} onClick={() => apply([{ op: "move", id: slide.id, index: index - 1 }])} aria-label={`Move "${slide.title}" earlier`}>
          Earlier
        </Button>
        <Button disabled={index === deck.slides.length - 1} onClick={() => apply([{ op: "move", id: slide.id, index: index + 1 }])} aria-label={`Move "${slide.title}" later`}>
          Later
        </Button>
        <Button
          variant="danger"
          disabled={deck.slides.length === 1}
          onClick={() => {
            const next = deck.slides[index + 1] ?? deck.slides[index - 1];
            if (apply([{ op: "remove", id: slide.id }]) && next) setWanted(next.id);
          }}
          aria-label={`Remove "${slide.title}"`}
        >
          Remove
        </Button>
      </div>
    </div>
  );

  const hasMedia = slide.layout === "media" || slide.layout === "split";
  const hasPoints = slide.layout === "title" || slide.layout === "split";
  const content = (
    <div className="sf-deck-editor-fields">
      {/* A free slide's own controls first: what to add, and the item in hand. The slide's settings follow. */}
      <CanvasPanel canvas={shown.canvas} onCanvas={(canvas) => setCanvas(shown, canvas)} catalog={catalog} images={images} {...(onAddImage ? { onAddImage } : {})} {...(tables ? { tables } : {})} selected={selected} onSelect={setSelected} group={group} onGroup={setGroup} grid={grid} onGrid={setGrid} snap={snap} onSnap={setSnap} status={status} say={setStatus} />
      {isFreeSlide(slide) && slide.from ? (
        <div className="sf-canvas-tools">
          <span className="sf-deck-editor-label">Arranged by hand</span>
          <p className="sf-deck-editor-hint">This slide started as “{LAYOUT_NAMES[slide.from.layout]}” and has been rearranged. Putting the layout back keeps its words and picture, and lets go of what was moved or added.</p>
          <Button size="sm" onClick={() => { const back = slideInItsLayout(slide); if (back) set(back); }}>
            Put the layout back
          </Button>
        </div>
      ) : null}
      {isFreeSlide(slide) ? (
        slide.canvas.items.length === 0 ? (
          <div className="sf-canvas-tools">
            <span className="sf-deck-editor-label">Start from a template</span>
            <p className="sf-deck-editor-hint">Fills the slide with a layout to change as you like. Nothing in it is fixed.</p>
            <div className="sf-deck-editor-add">
              {(["title", "media", "split"] as const).map((layout) => (
                <Button
                  key={layout}
                  size="sm"
                  onClick={() => {
                    const first = images[0];
                    const sample = {
                      id: slide.id,
                      layout,
                      title: slide.title || "A heading",
                      text: "A sentence or two that says what this slide is for.",
                      ...(layout === "media" ? {} : { points: [{ title: "First point" }, { title: "Second point" }] }),
                      ...(layout === "title" ? {} : { media: { src: first?.name ?? "picture", alt: first?.shows ?? "A picture." } }),
                    } as Exclude<DeckSlide, DeckFreeSlide>;
                    set({ ...slide, canvas: slideCanvas(sample, deck, catalog) });
                  }}
                >
                  {LAYOUT_NAMES[layout]}
                </Button>
              ))}
            </div>
          </div>
        ) : null
      ) : null}
      <Select label="Layout" value={slide.layout} onChange={(layout) => set(inLayout(slide, layout as DeckLayout, deck, catalog, images))} options={DECK_LAYOUTS.map((layout) => ({ value: layout, label: LAYOUT_NAMES[layout] }))} />
      <TextField label="Section" value={slide.section ?? ""} onChange={(value) => field("section", value)} />
      <TextField label="Title" {...(isFreeSlide(slide) ? { help: "Names the slide in the list. It is not drawn: add a Heading to show one." } : {})} value={slide.title} onChange={(value) => set({ ...slide, title: value })} />
      {isFreeSlide(slide) ? null : <TextField label="Text" rows={3} value={slide.text ?? ""} onChange={(value) => field("text", value)} />}
      {hasPoints && !isFreeSlide(slide) ? (
        <TextField
          label="Points"
          help={`One a line, ${DECK_LIMITS.points} at most. "Title: a sentence about it".`}
          rows={4}
          value={pointsText((slide as { points?: DeckPoint[] }).points)}
          onChange={(value) => {
            const { points: _dropped, ...rest } = slide as DeckSlide & { points?: DeckPoint[] };
            const points = pointsOf(value);
            set((points.length > 0 ? { ...rest, points } : rest) as DeckSlide);
          }}
        />
      ) : null}
      {hasMedia && (slide.layout === "media" || slide.layout === "split") ? (
        <>
          <PictureChoice value={slide.media.src} images={images} {...(onAddImage ? { onAddImage } : {})} onChoose={(image) => set({ ...slide, media: { ...slide.media, src: image.name, alt: image.shows } })} />
          <TextField label="What the picture shows" value={slide.media.alt} onChange={(value) => set({ ...slide, media: { ...slide.media, alt: value } })} />
          {slide.layout === "split" ? (
            <Select
              label="Picture on the"
              value={slide.mediaSide ?? "end"}
              onChange={(side) => set({ ...slide, mediaSide: side as "start" | "end" })}
              options={[
                { value: "end", label: "Right" },
                { value: "start", label: "Left" },
              ]}
            />
          ) : null}
        </>
      ) : null}
      <TextField label="Notes" help="What to say while it is shown. Never drawn on the slide." rows={3} value={slide.notes ?? ""} onChange={(value) => field("notes", value)} />
      <p className="sf-deck-editor-refused" role="status" data-error="">
        {refused}
      </p>
    </div>
  );

  const chat = givenChat ?? (ask ? <DeckChat deck={deck} current={slide.id} catalog={catalog} images={images} ask={ask} onChange={onChange} /> : undefined);
  const panels: WorkspacePanel[] = [
    { id: "slide", title: "Slide", icon: "surface", fill: true, content: <div className="sf-deck-editor-stage">{stageView}</div> },
    { id: "slides", title: "Slides", icon: "grid", content: outline },
    { id: "content", title: "Content", icon: "note", content },
    ...(chat ? [{ id: "chat", title: "Chat", icon: "agent" as const, fill: true, content: chat }] : []),
  ];
  // With a chat, the fields keep the most room: a free slide's canvas controls are there.
  const layout: WorkspaceLayout = chat
    ? { columns: [["slide"], ["slides", "content", "chat"]], columnWidths: [0.68, 0.32], rowHeights: [[1], [0.16, 0.6, 0.24]] }
    : { columns: [["slide"], ["slides", "content"]], columnWidths: [0.74, 0.26], rowHeights: [[1], [0.38, 0.62]] };
  return <Workspace label={`Editing ${deck.title}`} panels={panels} defaultLayout={layout} rail="right" {...(height !== undefined ? { height } : {})} className="sf-deck-editor" />;
}

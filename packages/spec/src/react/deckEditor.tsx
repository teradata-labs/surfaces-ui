import { Button, Select, Switch, TextField, Workspace, type WorkspaceLayout, type WorkspacePanel, type WorkspaceRailToggle, useOptionalTheme } from "@surfaces-ui/components";
import { type Catalog, DECK_LAYOUTS, DECK_LIMITS, DECK_TRANSITIONS, type DataRow, type DeckDocument, type DocumentData, type DeckLook, type DeckTransition, type DeckEdit, type DeckFreeSlide, type DeckLayout, type DeckPoint, type DeckSlide, deckOutline, editDeck, isFreeSlide, tableReaders } from "@surfaces-ui/document";
import type { ComponentRenderer, DeckFreeSlideProps, ImageResolver } from "@surfaces-ui/runtime";
import { type ReactNode, createContext, memo, useContext, useEffect, useMemo, useRef, useState } from "react";
import { type AddImage, CanvasPanel, type CanvasTable, PictureChoice } from "./canvasPanel.js";
import { DataPanel, type DataPanelSource, dataTables } from "./dataPanel.js";
import { useHistory } from "./history.js";
import { CanvasStage } from "./canvasStage.js";
import { ComponentLibrary } from "./componentLibrary.js";
import { DeckView } from "./deck.js";
import { type DeckAsk, DeckChat } from "./deckChat.js";
import { DocumentTheme } from "./documentTheme.js";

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
   * The rows kept with the document, for a host that keeps them so: a Data panel then manages them (files given,
   * queries on the host's sources, the steps that shape each table), and charts and tables can be added over them
   * with no `tables` given.
   */
  data?: DocumentData;
  /** Called with the data after each change in the Data panel. */
  onData?(data: DocumentData): void;
  /** The host's sources a table can be read from, and its way of running a query on one. */
  sources?: readonly DataPanelSource[];
  runQuery?(sourceId: string, sql: string): Promise<DataRow[]>;
  /** Said in the Data panel where no source can be read: how a person gets a database connected. */
  noSource?: string;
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
  /** When the deck's numbers were read, as an ISO date: said at the foot of every slide, as it is when the deck is shown. */
  dataAsOf?: string;
  /** Whether "Print or save as PDF" is offered. Left out, it is; `false` for a host whose pages cannot print (a Claude artifact). */
  print?: boolean;
  /** More ways out of the deck, drawn beside "Print or save as PDF": saving the document, another format. */
  actions?: ReactNode;
  /** The id of the slide to start on. Left out, the first. */
  defaultCurrent?: string;
  /** Called with a slide's id when a person moves to it. */
  onCurrent?(id: string): void;
  /** Things outside the editor that its rail shows and hides beside its panels: a host's own bar above it. */
  railToggles?: WorkspaceRailToggle[];
  /** A CSS height. Defaults to the Workspace's. */
  height?: string | number;
}

const LAYOUT_NAMES: Record<DeckLayout, string> = { title: "Title", media: "Picture", split: "Words and picture", stats: "Figures", figure: "Chart or table", free: "Free" };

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

export { slideBuild, slideCanvas } from "../slideCanvas.js";
import { slideBuild, slideCanvas } from "../slideCanvas.js";

type DeckFixedSlide = Exclude<DeckSlide, DeckFreeSlide>;

/**
 * A fixed slide as the editor shows it: on a canvas, so anything on it can be moved at once. Nothing is saved until
 * something is; it remembers the slide it came from (`from`), which is how the layout is put back.
 */
export function slideOnCanvas(slide: DeckFixedSlide, deck: DeckDocument, catalog: Catalog): DeckFreeSlide {
  return { id: slide.id, layout: "free", title: slide.title, ...(slide.section ? { section: slide.section } : {}), ...(slide.notes ? { notes: slide.notes } : {}), ...(slide.tone ? { tone: slide.tone } : {}), canvas: slideCanvas(slide, deck, catalog), ...(slideBuild(slide) ? { build: slideBuild(slide)! } : {}), from: slide };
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
  // Figures start from the slide's points, each a label with a figure still to write.
  if (layout === "stats") return { ...kept, layout, ...text, stats: "stats" in slide ? slide.stats : "points" in slide && slide.points?.length ? slide.points.map((point) => ({ label: point.title.slice(0, 60), value: "0" })) : [{ label: "Label", value: "0" }] };
  if (layout === "figure" && "figure" in slide) return { ...kept, layout, ...text, ...points, figure: slide.figure };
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
  tables: readonly CanvasTable[] | undefined;
  images: readonly DeckImage[];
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
      images={stage.images}
      {...(stage.tables ? { tables: stage.tables } : {})}
      {...(stage.onAddImage ? { onAddImage: stage.onAddImage } : {})}
    />
  );
}

/** The width a thumbnail's slide is drawn at before it is scaled down: a slide's own, so its words wrap as they do on the stage. */
const THUMB_WIDTH = 960;

/**
 * One slide drawn whole and still, with no controls, for the list of slides. Drawn again only when the slide or what
 * every slide carries changes, so typing on one slide does not redraw the others.
 */
const SlideThumb = memo(
  function SlideThumb({ deck, slide, catalog, renderers, resolveImage, dataAsOf }: { deck: DeckDocument; slide: DeckSlide; catalog: Catalog; renderers: Record<string, ComponentRenderer>; resolveImage?: ImageResolver; dataAsOf?: string }) {
    // A slide's number is its place in the deck, which a deck of one would get wrong: the list shows it beside the picture.
    const { numbers: _numbers, ...look } = deck.look ?? {};
    const one: DeckDocument = { ...deck, slides: [slide], look };
    return (
      <div className="sf-deck-editor-thumb-slide" inert>
        <DeckView deck={one} catalog={catalog} renderers={renderers} bar="none" still {...(dataAsOf ? { dataAsOf } : {})} {...(resolveImage ? { resolveImage } : {})} />
      </div>
    );
  },
  (before, after) => before.slide === after.slide && before.deck.aspect === after.deck.aspect && before.deck.look === after.deck.look && before.deck.theme === after.deck.theme && before.catalog === after.catalog && before.renderers === after.renderers && before.resolveImage === after.resolveImage && before.dataAsOf === after.dataAsOf,
);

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
export function DeckEditor({ deck, onChange: tell, catalog, renderers, images = [], resolveImage, onAddImage, tables: givenTables, data, onData, sources, runQuery, noSource, chat: givenChat, ask, dataAsOf, actions, print, defaultCurrent, onCurrent, railToggles, height }: DeckEditorProps) {
  const [wanted, setWantedId] = useState(defaultCurrent ?? deck.slides[0]!.id);
  const [refused, setRefused] = useState("");
  const tables = givenTables ?? (data ? dataTables(data) : undefined);
  const [selected, setSelected] = useState<string>();
  const [group, setGroup] = useState<string[]>([]);
  // The slide in the list that a dragged one is over.
  const [over, setOver] = useState<string>();
  // Slides picked together in the list (Shift or Cmd with a press): what Duplicate, Remove, the moves and Copy then act on.
  const [picked, setPicked] = useState<string[]>([]);
  const [grid, setGrid] = useState(true);
  const [snap, setSnap] = useState(true);
  const [status, setStatus] = useState<{ text: string; error?: boolean }>();
  const setWanted = (id: string) => {
    setWantedId(id);
    setSelected(undefined);
    setGroup([]);
    setPicked([]);
    onCurrent?.(id);
  };
  const index = Math.max(0, deck.slides.findIndex((slide) => slide.id === wanted));
  const slide = deck.slides[index]!;

  // The host's own themes (a brand's), which the deck's theme may name.
  const themes = useOptionalTheme()?.themes;
  /** Every change goes through here, a person's or a model's, so Undo takes back any of them. */
  const history = useHistory(deck, tell, ".sf-deck-editor", { now: data, tell: onData });
  const onChange = history.change;
  const apply = (edits: DeckEdit[]) => {
    const result = editDeck(deck, edits, catalog, { themes });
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
    // What comes one at a time is only ever something still on the slide.
    const building = (slide: DeckFreeSlide): DeckFreeSlide => {
      const { build, ...rest } = slide;
      const still = build?.filter((id) => slide.canvas.items.some((item) => item.id === id));
      return still?.length ? { ...rest, build: still } : rest;
    };
    if (!real || isFreeSlide(real)) return latestSet.current(building({ ...(real ?? of), canvas } as DeckFreeSlide));
    const placed = (c: DeckFreeSlide["canvas"]) => JSON.stringify([c.items, c.components.map((component) => [component.id, component.component])]);
    const made = slideOnCanvas(real, deck, catalog);
    return latestSet.current(placed(made.canvas) === placed(canvas) ? slideWithWords(real, canvas) : building({ ...made, canvas }));
  };
  const latestCanvas = useRef(setCanvas);
  latestCanvas.current = setCanvas;
  const stage: StageState = { selected, select: setSelected, group, setGroup, grid, snap, say: setStatus, setCanvas: (of, canvas) => latestCanvas.current(of, canvas), onAddImage, tables, images };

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
        bar="top"
        still
        {...(dataAsOf ? { dataAsOf } : {})}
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
            {print === false ? null : <Button onClick={() => window.print()}>Print or save as PDF</Button>}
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
  // The slides the list's buttons act on: those picked together, in the deck's order, else the one in view.
  const several = picked.length > 1 && picked.includes(slide.id);
  const targets = several ? deck.slides.filter((each) => picked.includes(each.id)) : [slide];
  const pick = (id: string, how: { range: boolean; toggle: boolean }) => {
    if (how.range) {
      const to = deck.slides.findIndex((each) => each.id === id);
      const [from, until] = [Math.min(index, to), Math.max(index, to)];
      return setPicked(deck.slides.slice(from, until + 1).map((each) => each.id));
    }
    if (how.toggle) {
      const now = picked.length > 0 ? picked : [slide.id];
      return setPicked(now.includes(id) ? (now.length > 1 && id !== slide.id ? now.filter((each) => each !== id) : now) : [...now, id]);
    }
    setWanted(id);
  };
  /** Moves the slides the buttons act on one place earlier or later, together. */
  const shift = (by: -1 | 1) => {
    const ids = targets.map((each) => each.id);
    const order = by < 0 ? ids : [...ids].reverse();
    apply(order.map((id) => ({ op: "move" as const, id, index: deck.slides.findIndex((each) => each.id === id) + by })));
  };
  // A thumbnail is the slide drawn at its full size and scaled to the list's width, so it is the slide and not a guess at it.
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = list.current;
    if (!element || typeof ResizeObserver === "undefined") return;
    const fit = () => element.style.setProperty("--sf-deck-thumb-scale", String(Math.max(0.05, (element.querySelector(".sf-deck-editor-thumb")?.clientWidth ?? 0) / THUMB_WIDTH)));
    const watch = new ResizeObserver(fit);
    watch.observe(element);
    fit();
    return () => watch.disconnect();
  }, []);
  const look = deck.look ?? {};
  const setLook = (change: Partial<DeckLook>) => apply([{ op: "look", look: { ...look, ...change } }]);
  const outline = (
    // biome-ignore lint/a11y/noStaticElementInteractions: copy and paste reach here from the slide buttons inside.
    <div
      className="sf-deck-editor-list"
      ref={list}
      onCopy={(event) => {
        // The current slide, whole: as itself for a deck, and as its words for anywhere else.
        event.preventDefault();
        event.clipboardData.setData(COPIED_SLIDES, JSON.stringify(targets));
        event.clipboardData.setData("text/plain", targets.flatMap((each) => [each.title, "text" in each ? each.text : undefined]).filter(Boolean).join("\n"));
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
            data-picked={several && picked.includes(item.id) ? "" : undefined}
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
            <button type="button" className="sf-deck-editor-pick" aria-current={item.id === slide.id ? "true" : undefined} aria-pressed={several ? picked.includes(item.id) : undefined} onClick={(event) => pick(item.id, { range: event.shiftKey, toggle: event.metaKey || event.ctrlKey })}>
              <span>{item.index + 1}</span>
              {/* The picture beside it says the rest to the eye: the name and the layout stay for everyone else. */}
              <span className="sf-visually-hidden">{item.title}</span>
              <small className="sf-visually-hidden">{LAYOUT_NAMES[item.layout]}</small>
            </button>
            {/* The slide as it looks, small: a picture for the eye, so the button above keeps the name and the keys. */}
            {/* biome-ignore lint/a11y/noStaticElementInteractions: the button beside it does the same for a keyboard. */}
            {/* biome-ignore lint/a11y/useKeyWithClickEvents: as above. */}
            <div className="sf-deck-editor-thumb" data-aspect={deck.aspect ?? "16:9"} aria-hidden="true" onClick={(event) => pick(item.id, { range: event.shiftKey, toggle: event.metaKey || event.ctrlKey })}>
              <SlideThumb deck={shownDeck} slide={shownDeck.slides[item.index]!} catalog={catalog} renderers={renderers} resolveImage={resolveImage} {...(dataAsOf ? { dataAsOf } : {})} />
            </div>
          </li>
        ))}
      </ol>
      <div className="sf-deck-editor-row">
        <Button size="sm" onClick={addSlide}>Add slide</Button>
        <Button size="sm" onClick={() => pasteSlides(targets)} aria-label={several ? `Duplicate ${targets.length} slides` : `Duplicate "${slide.title}"`}>
          Duplicate
        </Button>
        <Button size="sm" disabled={targets[0]!.id === deck.slides[0]!.id} onClick={() => shift(-1)} aria-label={several ? `Move ${targets.length} slides earlier` : `Move "${slide.title}" earlier`}>
          Earlier
        </Button>
        <Button size="sm" disabled={targets.at(-1)!.id === deck.slides.at(-1)!.id} onClick={() => shift(1)} aria-label={several ? `Move ${targets.length} slides later` : `Move "${slide.title}" later`}>
          Later
        </Button>
        <Button
          size="sm"
          variant="danger"
          disabled={targets.length >= deck.slides.length}
          onClick={() => {
            const gone = new Set(targets.map((each) => each.id));
            const next = deck.slides.slice(index + 1).find((each) => !gone.has(each.id)) ?? [...deck.slides.slice(0, index)].reverse().find((each) => !gone.has(each.id));
            if (apply(targets.map((each) => ({ op: "remove" as const, id: each.id }))) && next) setWanted(next.id);
          }}
          aria-label={several ? `Remove ${targets.length} slides` : `Remove "${slide.title}"`}
        >
          Remove
        </Button>
      </div>
      <p className="sf-deck-editor-hint">{several ? `${targets.length} slides picked. The buttons and Copy act on all of them.` : "Hold Shift or Cmd and press slides to pick several."}</p>
    </div>
  );
  const everySlide = (
    <div className="sf-deck-editor-fields">
      <fieldset className="sf-deck-editor-parts">
        <legend>Every slide</legend>
        <Select
          label="Between slides"
          value={deck.transition ?? "none"}
          onChange={(transition) => apply([{ op: "transition", transition: transition as DeckTransition }])}
          options={DECK_TRANSITIONS.map((transition) => ({ value: transition, label: transition === "none" ? "No effect" : "Fade" }))}
        />
        <Switch label="Number the slides" description="Each slide's number, at its foot." checked={look.numbers === true} onChange={(numbers) => setLook({ numbers })} />
        <TextField label="Footer" help="A line at the foot of every slide." value={look.footer ?? ""} onChange={(footer) => setLook({ footer })} />
        {images.length > 0 || onAddImage ? (
          <>
            <PictureChoice value={look.logo?.src ?? ""} images={look.logo ? images : [{ name: "", shows: "No logo" }, ...images]} {...(onAddImage ? { onAddImage } : {})} onChoose={(image) => setLook({ logo: image.name ? { src: image.name, alt: image.shows } : undefined })} />
            {look.logo ? (
              <Button size="sm" onClick={() => setLook({ logo: undefined })}>
                Take the logo off
              </Button>
            ) : null}
          </>
        ) : null}
      </fieldset>
      <DocumentTheme theme={deck.theme} themes={themes} onChange={(theme) => apply([{ op: "theme", ...(theme ? { theme } : {}) }])} />
    </div>
  );

  const hasMedia = slide.layout === "media" || slide.layout === "split";
  const hasPoints = slide.layout === "title" || slide.layout === "split" || slide.layout === "figure";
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
      <Select label="Layout" value={slide.layout} onChange={(layout) => set(inLayout(slide, layout as DeckLayout, deck, catalog, images))} options={DECK_LAYOUTS.filter((layout) => layout !== "figure" || slide.layout === "figure" || (isFreeSlide(slide) && slide.from?.layout === "figure")).map((layout) => ({ value: layout, label: LAYOUT_NAMES[layout] }))} />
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
      {hasPoints && !isFreeSlide(slide) && (slide as { points?: DeckPoint[] }).points?.length ? (
        <Switch
          label="Bring the points in one at a time"
          description="While the deck is shown, each point comes on the next step forward."
          checked={(slide as { build?: boolean }).build === true}
          onChange={(build) => {
            const { build: _was, ...rest } = slide as DeckSlide & { build?: boolean };
            set((build ? { ...rest, build } : rest) as DeckSlide);
          }}
        />
      ) : null}
      {isFreeSlide(slide) && selected && slide.canvas.items.some((item) => item.id === selected) ? (
        (() => {
          const ids = group.includes(selected) ? group : [selected];
          const all = ids.every((id) => slide.build?.includes(id));
          return (
            <Switch
              label={ids.length > 1 ? "These come in on a step" : "Comes in on a step"}
              description={all ? `Step ${(slide.build ?? []).indexOf(ids[0]!) + 1} of ${slide.build?.length ?? 0} while the deck is shown. Switch off and on to make it the last.` : "While the deck is shown, it is not there until the presenter steps forward."}
              checked={all}
              onChange={(on) => {
                const { build: was = [], ...rest } = slide;
                const build = on ? [...was.filter((id) => !ids.includes(id)), ...ids] : was.filter((id) => !ids.includes(id));
                set(build.length > 0 ? { ...rest, build } : rest);
              }}
            />
          );
        })()
      ) : null}
      <TextField label="Notes" help="What to say while it is shown. Never drawn on the slide." rows={3} value={slide.notes ?? ""} onChange={(value) => field("notes", value)} />
      <p className="sf-deck-editor-refused" role="status" data-error="">
        {refused}
      </p>
    </div>
  );

  const chat = givenChat ?? (ask ? <DeckChat deck={deck} current={slide.id} catalog={catalog} images={images} ask={ask} onChange={onChange} {...(data && onData ? { data, onData: history.changeAlso } : {})} /> : undefined);
  const panels: WorkspacePanel[] = [
    { id: "slide", title: "Slide", icon: "surface", fill: true, content: <div className="sf-deck-editor-stage">{stageView}</div> },
    { id: "slides", title: "Slides", icon: "grid", content: outline },
    { id: "content", title: "Content", icon: "note", content },
    { id: "deck", title: "Every slide", shortTitle: "Deck", icon: "settings", content: everySlide },
    {
      id: "components",
      title: "Components",
      icon: "components",
      content: <ComponentLibrary canvas={shown.canvas} onCanvas={(canvas) => setCanvas(shown, canvas)} catalog={catalog} images={images} {...(tables ? { tables } : {})} onSelect={setSelected} say={setStatus} />,
    },
    ...(data && onData
      ? [
          {
            id: "data",
            title: "Data",
            icon: "table" as const,
            content: <DataPanel data={data} onData={history.changeAlso} {...(sources ? { sources } : {})} {...(runQuery ? { run: runQuery } : {})} {...(noSource ? { noSource } : {})} readers={(table) => deck.slides.reduce((total, slide) => total + (isFreeSlide(slide) ? tableReaders(slide.canvas.components, data, table).length : 0), 0)} />,
          },
        ]
      : []),
    ...(chat ? [{ id: "chat", title: "Chat", icon: "agent" as const, fill: true, content: chat }] : []),
  ];
  // The slides down the left as pictures, the slide in the middle, and what changes it on the right, one panel at a
  // time with the fields in front: several stacked leave each a few lines in a narrow pane.
  const layout: WorkspaceLayout = {
    columns: [["slides"], ["slide"], ["content", "components", "deck", ...(data && onData ? ["data"] : []), ...(chat ? ["chat"] : [])]],
    columnWidths: [0.16, 0.56, 0.28],
    oneAtATime: true,
  };
  return <Workspace label={`Editing ${deck.title}`} panels={panels} defaultLayout={layout} rail="right" {...(railToggles ? { railToggles } : {})} {...(height !== undefined ? { height } : {})} className="sf-deck-editor" />;
}

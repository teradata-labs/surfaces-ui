import { type Catalog, type DeckBox, type DeckDocument, type DeckFreeSlide, type DeckMedia, type DeckList,
  type DeckPoint, type DeckSlide, deckBuildSteps, deckCanvasSize, deckFigureBoxes, deckFigureCanvas, deckStatsFit, isFreeSlide, upgradeDeck } from "@surfaces-ui/document";
import { type CSSProperties, type ComponentType, type FocusEvent, type KeyboardEvent, type ReactNode, useEffect, useId, useMemo, useRef, useState } from "react";
import { CanvasView } from "./canvas.js";
import { type ComponentRenderer, ImageResolverScope, type SurfaceViewProps, useImageResolver } from "./Surface.js";

/** What a host's picture is given: the slide's media, as the document holds it. The name is never an address. */
export type DeckMediaProps = DeckMedia;

/** What a host that draws a free slide itself is given: the slide, and everything `DeckView` would have drawn it with. */
export interface DeckFreeSlideProps extends Pick<SurfaceViewProps, "catalog" | "renderers" | "themeScope" | "imageScope" | "resolveImage" | "onAction"> {
  slide: DeckFreeSlide;
}

export interface DeckViewProps extends Pick<SurfaceViewProps, "themeScope" | "imageScope" | "resolveImage" | "onAction"> {
  deck: DeckDocument;
  /** The catalog of its free slides. */
  catalog: Catalog;
  /** How each component of a free slide is drawn. */
  renderers: Record<string, ComponentRenderer>;
  /** The id of the slide on show. Left out, the deck keeps its own place and opens on the first slide. */
  current?: string;
  /** Called with the slide a person moved to. */
  onCurrent?(id: string): void;
  /**
   * Draws a slide's picture. With none, the picture is an `img` at the address `resolveImage` gives its name, and
   * its description where there is no address; a host with an image component of its own passes it here.
   */
  media?: ComponentType<DeckMediaProps>;
  /**
   * Draws a free slide's canvas. With none, a `CanvasView` of it. A host passes one to do more with the canvas than
   * show it: let a person arrange it, say.
   */
  freeSlide?: ComponentType<DeckFreeSlideProps>;
  /**
   * Given, the title, the section and the text of a fixed slide can be typed over on the slide itself: called with
   * the slide, which of them, and the words when a person leaves it changed. For an editor; a deck being shown
   * passes none.
   */
  onEdit?(slide: DeckSlide, field: DeckField, value: string, point?: number): void;
  /**
   * Everything on every slide at once and no slide fading in: for an editor, where a person must see and reach all
   * of a slide. A deck being shown passes none, and a slide that builds brings its points one at a time.
   */
  still?: boolean;
  /** When the deck's numbers were read, as an ISO date: said at the foot of every slide ("Data as of 3 Dec 2026"). */
  dataAsOf?: string;
  /**
   * Where Previous, Next and the host's controls are drawn: under the slides (the default), above them as a toolbar
   * (an editor's), or not at all (a slide drawn small, as a picture of itself).
   */
  bar?: "bottom" | "top" | "none";
  /** Shown at the end of that bar: a host's own controls, such as one that prints or exports. */
  actions?: ReactNode;
  /**
   * `width` (the default): a slide is as wide as the deck and as tall as its shape makes it. `box`: the host gives
   * the deck a height, and a slide is as large as fits both ways.
   */
  fit?: "width" | "box";
  /**
   * The deck is being shown to a room and has the page to itself. It takes focus when drawn and its keys work
   * wherever focus is, with no click first; Space and the up and down arrows step as well; and a Notes button, and
   * the N key, show the slide's `notes` under it. The notes start closed, so a room looking at a shared screen sees
   * them only when the presenter asks. One deck on a page at most.
   */
  presenting?: boolean;
  /** Called when a person presses Escape while the deck is `presenting`: the host goes back to where it was. */
  onExit?(): void;
  /**
   * The presenter's own view of a deck being presented, for a second window or screen that the room does not see:
   * the notes are always open and take half the height, with what comes next and the time since it began. The N key
   * and the Notes button are not there, since the notes never close.
   */
  presenter?: boolean;
  /**
   * How much of the slide on show has come, where the host keeps it (with `current`), so that two views of one deck
   * can be held on the same step: 0 is none of what builds. Left out, the deck keeps it.
   */
  step?: number;
  /** Called with the step a person moved to, on the slide `onCurrent` names or the one on show. */
  onStep?(step: number): void;
  className?: string;
}

/** Keys that move through a deck are left alone while a person is typing or choosing in a free slide. */
function isTyping(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName);
}

/** What Space presses by itself, so it is left to it: a button, a link, a tab and the like. */
function pressedBySpace(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest('button,a[href],summary,[role="button"],[role="tab"],[role="checkbox"],[role="switch"],[role="radio"],[role="option"],[role="menuitem"]') !== null;
}

/** What a key is read from: React's event on the deck, or the browser's own on the page while presenting. */
type DeckKey = Pick<globalThis.KeyboardEvent, "key" | "shiftKey" | "altKey" | "ctrlKey" | "metaKey" | "defaultPrevented" | "target" | "preventDefault">;

function PlainMedia({ src, alt, fit }: DeckMediaProps) {
  const resolve = useImageResolver();
  let address: string | undefined;
  try {
    address = resolve?.(src);
  } catch {
    address = undefined;
  }
  return address ? <img src={address} alt={alt} data-fit={fit ?? "contain"} /> : <p className="sf-deck-media-missing">{alt}</p>;
}

/** The time since the presenting began, as minutes and seconds: a presenter's clock. Not read out as it ticks. */
function Elapsed() {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const began = Date.now();
    const timer = setInterval(() => setSeconds(Math.floor((Date.now() - began) / 1000)), 1000);
    return () => clearInterval(timer);
  }, []);
  return <time className="sf-deck-elapsed" role="timer" aria-live="off" aria-label="Time since presenting began">{`${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`}</time>;
}

/** The words of a slide that can be typed over: its own, and (with the point's place) a point's title and text. */
export type DeckField = "title" | "section" | "text" | "point-title" | "point-text";

/** What marks something that comes on its own: `in` once it has, `out` (and out of reach) until then. Nothing where the slide does not build. */
const built = (at: number, shown: number | undefined) => (shown === undefined ? {} : at < shown ? { "data-build": "in" } : { "data-build": "out", "aria-hidden": true });

function Points({ points, typed, shown, list }: { points: DeckPoint[] | undefined; typed?: (field: DeckField, value: string, point: number) => object; shown?: number; list?: DeckList }) {
  if (!points || points.length === 0) return null;
  // Cards by default. A slide's `list` makes them one plain list: an `ol` whose numbers the stylesheet draws, or a `ul`.
  const List = list === "numbered" ? "ol" : "ul";
  return (
    <List className="sf-deck-points" data-list={list}>
      {points.map((point, index) => (
        <li key={index} {...built(index, shown)}>
          <strong {...typed?.("point-title", point.title, index)}>{point.title}</strong>
          {point.text ? <span {...typed?.("point-text", point.text, index)}>{point.text}</span> : null}
        </li>
      ))}
    </List>
  );
}

/**
 * Draws a deck, one slide at a time: Previous and Next, the arrow keys, Page Up and Page Down, Home and End. While
 * `presenting` the keys work wherever focus is, Space and the up and down arrows step too, N shows the slide's notes
 * and Escape calls `onExit`. The three fixed layouts are drawn here in plain elements; a free slide is a `CanvasView` of its canvas. When the page
 * is printed every slide is drawn, one to a sheet, which is how a deck becomes a PDF with no server.
 *
 * It writes class names and no CSS: the styles are in `@surfaces-ui/components/styles.css`.
 */
export function DeckView({ deck: given, catalog, renderers, current, onCurrent, media: Media = PlainMedia, freeSlide: FreeSlide, onEdit, still, dataAsOf, actions, bar = "bottom", fit = "width", presenting, onExit, presenter, step: heldStep, onStep, className, themeScope: ThemeScope, imageScope, resolveImage, onAction }: DeckViewProps) {
  const deck = useMemo(() => upgradeDeck(given), [given]);
  const [own, setOwn] = useState(deck.slides[0]!.id);
  const wanted = current ?? own;
  // A slide that is no longer in the deck (removed by an edit) falls back to the first.
  const index = Math.max(0, deck.slides.findIndex((slide) => slide.id === wanted));
  const [printing, setPrinting] = useState(false);
  const label = useId();

  useEffect(() => {
    const before = () => setPrinting(true);
    const after = () => setPrinting(false);
    window.addEventListener("beforeprint", before);
    window.addEventListener("afterprint", after);
    return () => {
      window.removeEventListener("beforeprint", before);
      window.removeEventListener("afterprint", after);
    };
  }, []);

  // How much of the slide on show has come: a slide that builds starts with none of its points and gains one a step.
  const [progress, setProgress] = useState<{ id: string; step: number }>();
  const here = deck.slides[index]!;
  const steps = still || printing ? 0 : deckBuildSteps(here);
  const step = Math.max(0, Math.min(heldStep ?? (progress?.id === here.id ? progress.step : 0), steps));
  const stepTo = (id: string, to: number) => {
    setProgress({ id, step: to });
    onStep?.(to);
  };

  const go = (to: number) => {
    // One step forward or back is first a step of the slide's own build, where it has one left.
    if (to === index + 1 && step < steps) return stepTo(here.id, step + 1);
    if (to === index - 1 && step > 0) return stepTo(here.id, step - 1);
    const next = deck.slides[Math.max(0, Math.min(deck.slides.length - 1, to))]!;
    if (next.id === here.id) return;
    // Come to from the slide after it, a slide is whole: going back never hides what was already shown.
    stepTo(next.id, to === index - 1 ? deckBuildSteps(next) : 0);
    if (current === undefined) setOwn(next.id);
    onCurrent?.(next.id);
  };

  // The slide's notes, for the presenter: closed until asked for, and closed again each time the deck is presented.
  const [asked, setNoted] = useState(false);
  const noted = asked || !!presenter;
  const box = useRef<HTMLElement>(null);

  const keyed = (event: DeckKey) => {
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || isTyping(event.target)) return;
    const key = event.key;
    let to: number | undefined = { ArrowRight: index + 1, PageDown: index + 1, ArrowLeft: index - 1, PageUp: index - 1, Home: 0, End: deck.slides.length - 1 }[key];
    if (presenting) {
      if (key === "Escape" && onExit) {
        event.preventDefault();
        return onExit();
      }
      if ((key === "n" || key === "N") && !presenter) {
        event.preventDefault();
        return setNoted(!noted);
      }
      if (key === "ArrowDown") to = index + 1;
      if (key === "ArrowUp") to = index - 1;
      // Space on a button presses the button, as anywhere.
      if (key === " " && !pressedBySpace(event.target)) to = event.shiftKey ? index - 1 : index + 1;
      // In the notes, the keys that scroll them scroll them; left and right still step.
      if (key !== "ArrowRight" && key !== "ArrowLeft" && event.target instanceof Element && event.target.closest(".sf-deck-notes")) return;
    }
    if (to === undefined) return;
    event.preventDefault();
    go(to);
  };
  const keys = useRef(keyed);
  keys.current = keyed;

  // Presenting, the deck has the page: it takes focus, and reads its keys from the page, so they work at once and
  // still work after a press somewhere that holds no focus.
  useEffect(() => {
    if (!presenting) return;
    const page = box.current?.ownerDocument ?? document;
    box.current?.focus({ preventScroll: true });
    const pressed = (event: globalThis.KeyboardEvent) => keys.current(event);
    page.addEventListener("keydown", pressed);
    return () => page.removeEventListener("keydown", pressed);
  }, [presenting]);

  // Previous or Next goes dead at an end of the deck while it holds focus, and a dead button gets no keys.
  useEffect(() => {
    const held = box.current?.ownerDocument.activeElement;
    if (presenting && held instanceof HTMLButtonElement && held.disabled && box.current?.contains(held)) box.current.focus({ preventScroll: true });
  });

  /** What makes a slide's words something to type over, where the host takes edits: plain text, kept when left. */
  const typed = (slide: DeckSlide, field: DeckField, value: string, point?: number) =>
    onEdit
      ? {
          contentEditable: "plaintext-only" as const,
          suppressContentEditableWarning: true,
          spellCheck: true,
          "data-editable": "",
          // A new element when the words change from outside, so what is shown is never left stale.
          key: `${field}:${point ?? ""}:${value}`,
          onBlur: (event: FocusEvent<HTMLElement>) => {
            const now = (event.currentTarget.textContent ?? "").replace(/\s+/g, " ").trim();
            if (now !== value) onEdit(slide, field, now, point);
            // Left empty where words are needed: what was there comes back.
            if (!now && (field === "title" || field === "point-title")) event.currentTarget.textContent = value;
          },
          onKeyDown: (event: KeyboardEvent<HTMLElement>) => {
            if (event.key === "Enter" || event.key === "Escape") {
              if (event.key === "Escape") event.currentTarget.textContent = value;
              event.preventDefault();
              event.currentTarget.blur();
            }
            event.stopPropagation();
          },
        }
      : {};

  const size = deckCanvasSize(deck);
  /** A box of the slide's canvas as a place on the slide drawn at any size: shares of its width and height. */
  const placed = (box: DeckBox): CSSProperties => ({ left: `${(box.x / size.width) * 100}%`, top: `${(box.y / size.height) * 100}%`, width: `${(box.w / size.width) * 100}%`, height: `${(box.h / size.height) * 100}%` });

  const body = (slide: DeckSlide): ReactNode => {
    if (slide.layout === "stats") {
      const fit = deckStatsFit(slide.stats, { text: Boolean(slide.text) });
      return (
        <div className="sf-deck-words">
          {slide.text ? (
            <p className="sf-deck-text" {...typed(slide, "text", slide.text)}>
              {slide.text}
            </p>
          ) : null}
          <ul className="sf-deck-stats" style={{ "--sf-deck-stat-columns": fit.columns, "--sf-deck-stat-size": fit.size } as CSSProperties}>
            {slide.stats.map((stat, at) => (
              <li key={at}>
                <span className="sf-deck-stat-label">{stat.label}</span>
                <strong className="sf-deck-stat-value">{stat.value}</strong>
                {stat.note ? <span className="sf-deck-stat-note">{stat.note}</span> : null}
              </li>
            ))}
          </ul>
        </div>
      );
    }
    if (slide.layout === "figure") {
      // The layout's own boxes, the ones a file is written from: the figure is a canvas the size of its box.
      const boxes = deckFigureBoxes(slide, deck);
      return (
        <>
          {boxes.words ? (
            <div className="sf-deck-words" style={placed(boxes.words)}>
              {slide.text ? (
                <p className="sf-deck-text" {...typed(slide, "text", slide.text)}>
                  {slide.text}
                </p>
              ) : null}
              <Points points={slide.points} list={slide.list ?? "bullets"} typed={(field, value, point) => typed(slide, field, value, point)} />
            </div>
          ) : null}
          <div className="sf-deck-figure" style={placed(boxes.figure)}>
            <CanvasView canvas={deckFigureCanvas(slide, deck)} catalog={catalog} renderers={renderers} onAction={onAction} resolveImage={resolveImage} themeScope={ThemeScope} imageScope={imageScope} />
          </div>
        </>
      );
    }
    if (isFreeSlide(slide)) {
      return (
        <div className="sf-deck-canvas">
          {FreeSlide ? (
            <FreeSlide slide={slide} catalog={catalog} renderers={renderers} onAction={onAction} resolveImage={resolveImage} themeScope={ThemeScope} imageScope={imageScope} />
          ) : (
            <CanvasView
              canvas={slide.canvas}
              catalog={catalog}
              renderers={renderers}
              onAction={onAction}
              resolveImage={resolveImage}
              themeScope={ThemeScope}
              imageScope={imageScope}
              {...(slide.id === here.id && steps > 0 ? { itemProps: (item) => (slide.build?.includes(item.id) ? built(slide.build.indexOf(item.id), step) : {}) as Record<`data-${string}`, string | undefined> } : {})}
            />
          )}
        </div>
      );
    }
    const words = (
      <div className="sf-deck-words">
        {slide.text ? (
          <p className="sf-deck-text" {...typed(slide, "text", slide.text)}>
            {slide.text}
          </p>
        ) : null}
        {slide.layout === "media" ? null : <Points points={slide.points} {...(slide.list ? { list: slide.list } : {})} typed={(field, value, point) => typed(slide, field, value, point)} {...(slide.id === here.id && steps > 0 ? { shown: step } : {})} />}
      </div>
    );
    if (slide.layout === "title") return words;
    return (
      <>
        {slide.text || (slide.layout === "split" && slide.points?.length) ? words : null}
        <figure className="sf-deck-media">
          <Media {...slide.media} />
        </figure>
      </>
    );
  };

  const count = deck.slides.length;
  const look = deck.look;
  const asOf = dataAsOf && !Number.isNaN(Date.parse(dataAsOf)) ? `Data as of ${new Date(dataAsOf).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })}` : undefined;
  const said = [look?.footer, asOf].filter(Boolean).join(" · ");
  /** What every slide carries at its foot: the logo, the footer and when the numbers were read, and the slide's number. */
  const foot = (at: number): ReactNode =>
    look?.logo || said || look?.numbers ? (
      <footer className="sf-deck-foot">
        {look?.logo ? (
          <span className="sf-deck-logo">
            <PlainMedia src={look.logo.src} alt={look.logo.alt} />
          </span>
        ) : null}
        {said ? <span className="sf-deck-footer">{said}</span> : null}
        {look?.numbers ? <span className="sf-deck-number" aria-hidden="true">{at + 1}</span> : null}
      </footer>
    ) : null;
  const slides = (
    <div className="sf-deck-slides">
      {deck.slides.map((slide, at) => {
        const shown = at === index;
        // A free slide and a figure run their queries when drawn, so they are drawn only on show, or for the printer.
        const filled = shown || printing || !(isFreeSlide(slide) || slide.layout === "figure");
        return (
          <section
            key={slide.id}
            id={`${label}-${slide.id}`}
            className="sf-deck-slide"
            data-slide={slide.id}
            data-layout={slide.layout}
            data-tone={slide.tone}
            data-media-side={slide.layout === "split" ? (slide.mediaSide ?? "end") : undefined}
            data-current={shown ? "" : undefined}
            aria-roledescription="slide"
            aria-label={`${at + 1} of ${count}: ${slide.title}`}
            aria-hidden={shown ? undefined : true}
          >
            <header className="sf-deck-head" {...(slide.layout === "figure" ? { style: placed(deckFigureBoxes(slide, deck).head) } : {})}>
              {slide.section ? (
                <p className="sf-deck-section" {...typed(slide, "section", slide.section)}>
                  {slide.section}
                </p>
              ) : null}
              <h2 className="sf-deck-title" {...(isFreeSlide(slide) ? {} : typed(slide, "title", slide.title))}>
                {slide.title}
              </h2>
            </header>
            {filled ? body(slide) : null}
            {foot(at)}
          </section>
        );
      })}
    </div>
  );

  const stepBar = (
    <nav className="sf-deck-bar" aria-label="Slides">
      <button type="button" className="sf-deck-step" onClick={() => go(index - 1)} disabled={index === 0 && step === 0}>
        Previous
      </button>
      <p className="sf-deck-count" aria-live="polite">{`${index + 1} of ${count}`}</p>
      <button type="button" className="sf-deck-step" onClick={() => go(index + 1)} disabled={index === count - 1 && step >= steps}>
        Next
      </button>
      {presenting && !presenter ? (
        <button type="button" className="sf-deck-step" aria-expanded={noted} aria-controls={noted ? `${label}-notes` : undefined} aria-keyshortcuts="N" title="Show or hide this slide's notes (N)" onClick={() => setNoted(!noted)}>
          Notes
        </button>
      ) : null}
      {actions ? <div className="sf-deck-actions">{actions}</div> : null}
    </nav>
  );

  // Plain text, as written: its line breaks kept. It can be scrolled from the keyboard, so it takes focus.
  const notes =
    presenting && noted ? (
      <aside id={`${label}-notes`} className="sf-deck-notes" aria-label="Speaker notes" tabIndex={0}>
        {presenter ? (
          <p className="sf-deck-next">
            <span>{step < steps ? "Next: more of this slide" : index < count - 1 ? `Next: ${deck.slides[index + 1]!.title}` : "This is the last slide"}</span>
            <Elapsed />
          </p>
        ) : null}
        {here.notes?.trim() ? <p>{here.notes.trim()}</p> : <p data-empty="">This slide has no notes.</p>}
      </aside>
    ) : null;

  const drawn = (
    <section
      className={className ? `sf-deck ${className}` : "sf-deck"}
      data-aspect={deck.aspect ?? "16:9"}
      data-fit={fit}
      data-bar={bar === "bottom" ? undefined : bar}
      data-transition={still ? undefined : deck.transition && deck.transition !== "none" ? deck.transition : undefined}
      aria-roledescription="carousel"
      aria-label={deck.title}
      data-presenting={presenting ? "" : undefined}
      data-presenter={presenting && presenter ? "" : undefined}
      tabIndex={-1}
      ref={box}
      {...(presenting ? {} : { onKeyDown: keyed })}
    >
      {bar === "top" ? stepBar : null}
      <DeckImages resolve={resolveImage} scope={imageScope}>
        {slides}
      </DeckImages>
      {notes}
      {bar === "bottom" ? stepBar : null}
    </section>
  );
  // The deck's own look holds for every slide; a free slide's canvas may still ask for one of its own.
  return ThemeScope && deck.theme ? <ThemeScope request={deck.theme}>{drawn}</ThemeScope> : drawn;
}


/**
 * Hands the deck's resolver to the fixed layouts' pictures, which are drawn outside any `SurfaceView`: to
 * `useImageResolver`, and to a component library's own provider through `imageScope`. A resolver a host gave higher
 * up still holds when the deck is given none.
 */
function DeckImages({ resolve, scope: Scope, children }: { resolve: DeckViewProps["resolveImage"]; scope: DeckViewProps["imageScope"]; children: ReactNode }) {
  const above = useImageResolver();
  const picked = resolve ?? above;
  return <ImageResolverScope resolve={picked}>{Scope && picked ? <Scope resolve={picked}>{children}</Scope> : children}</ImageResolverScope>;
}

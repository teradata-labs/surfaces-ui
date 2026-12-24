import { type Catalog, type DeckDocument, type DeckFreeSlide, type DeckMedia, type DeckPoint, type DeckSlide, isFreeSlide, upgradeDeck } from "@surfaces-ui/document";
import { type ComponentType, type FocusEvent, type KeyboardEvent, type ReactNode, useEffect, useId, useMemo, useState } from "react";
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
  /** Shown at the end of the bar under the slides: a host's own controls, such as one that prints or exports. */
  actions?: ReactNode;
  /**
   * `width` (the default): a slide is as wide as the deck and as tall as its shape makes it. `box`: the host gives
   * the deck a height, and a slide is as large as fits both ways.
   */
  fit?: "width" | "box";
  className?: string;
}

/** Keys that move through a deck are left alone while a person is typing or choosing in a free slide. */
function isTyping(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName);
}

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

/** The words of a slide that can be typed over: its own, and (with the point's place) a point's title and text. */
export type DeckField = "title" | "section" | "text" | "point-title" | "point-text";

function Points({ points, typed }: { points: DeckPoint[] | undefined; typed?: (field: DeckField, value: string, point: number) => object }) {
  if (!points || points.length === 0) return null;
  return (
    <ul className="sf-deck-points">
      {points.map((point, index) => (
        <li key={index}>
          <strong {...typed?.("point-title", point.title, index)}>{point.title}</strong>
          {point.text ? <span {...typed?.("point-text", point.text, index)}>{point.text}</span> : null}
        </li>
      ))}
    </ul>
  );
}

/**
 * Draws a deck, one slide at a time: Previous and Next, the arrow keys, Page Up and Page Down, Home and End. The
 * three fixed layouts are drawn here in plain elements; a free slide is a `CanvasView` of its canvas. When the page
 * is printed every slide is drawn, one to a sheet, which is how a deck becomes a PDF with no server.
 *
 * It writes class names and no CSS: the styles are in `@surfaces-ui/components/styles.css`.
 */
export function DeckView({ deck: given, catalog, renderers, current, onCurrent, media: Media = PlainMedia, freeSlide: FreeSlide, onEdit, actions, fit = "width", className, themeScope: ThemeScope, imageScope, resolveImage, onAction }: DeckViewProps) {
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

  const go = (to: number) => {
    const next = deck.slides[Math.max(0, Math.min(deck.slides.length - 1, to))]!;
    if (next.id === deck.slides[index]!.id) return;
    if (current === undefined) setOwn(next.id);
    onCurrent?.(next.id);
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || isTyping(event.target)) return;
    const to = { ArrowRight: index + 1, PageDown: index + 1, ArrowLeft: index - 1, PageUp: index - 1, Home: 0, End: deck.slides.length - 1 }[event.key];
    if (to === undefined) return;
    event.preventDefault();
    go(to);
  };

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

  const body = (slide: DeckSlide): ReactNode => {
    if (isFreeSlide(slide)) {
      return (
        <div className="sf-deck-canvas">
          {FreeSlide ? (
            <FreeSlide slide={slide} catalog={catalog} renderers={renderers} onAction={onAction} resolveImage={resolveImage} themeScope={ThemeScope} imageScope={imageScope} />
          ) : (
            <CanvasView canvas={slide.canvas} catalog={catalog} renderers={renderers} onAction={onAction} resolveImage={resolveImage} themeScope={ThemeScope} imageScope={imageScope} />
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
        {slide.layout === "media" ? null : <Points points={slide.points} typed={(field, value, point) => typed(slide, field, value, point)} />}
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
  const slides = (
    <div className="sf-deck-slides">
      {deck.slides.map((slide, at) => {
        const shown = at === index;
        // A free slide runs its queries when drawn, so it is drawn only on show, or for the printer.
        const filled = shown || printing || !isFreeSlide(slide);
        return (
          <section
            key={slide.id}
            id={`${label}-${slide.id}`}
            className="sf-deck-slide"
            data-layout={slide.layout}
            data-media-side={slide.layout === "split" ? (slide.mediaSide ?? "end") : undefined}
            data-current={shown ? "" : undefined}
            aria-roledescription="slide"
            aria-label={`${at + 1} of ${count}: ${slide.title}`}
            aria-hidden={shown ? undefined : true}
          >
            <header className="sf-deck-head">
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
          </section>
        );
      })}
    </div>
  );

  const drawn = (
    <section
      className={className ? `sf-deck ${className}` : "sf-deck"}
      data-aspect={deck.aspect ?? "16:9"}
      data-fit={fit}
      aria-roledescription="carousel"
      aria-label={deck.title}
      tabIndex={-1}
      onKeyDown={onKeyDown}
    >
      <DeckImages resolve={resolveImage} scope={imageScope}>
        {slides}
      </DeckImages>
      <nav className="sf-deck-bar" aria-label="Slides">
        <button type="button" className="sf-deck-step" onClick={() => go(index - 1)} disabled={index === 0}>
          Previous
        </button>
        <p className="sf-deck-count" aria-live="polite">{`${index + 1} of ${count}`}</p>
        <button type="button" className="sf-deck-step" onClick={() => go(index + 1)} disabled={index === count - 1}>
          Next
        </button>
        {actions ? <div className="sf-deck-actions">{actions}</div> : null}
      </nav>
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

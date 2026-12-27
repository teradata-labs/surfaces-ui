import { type Catalog, type DeckDocument, type DeckFreeSlide, type DeckSlide, type SurfaceComponent, deckCanvasSize, deckFigureBoxes, deckFigureScale, deckPanelInset, deckStatsFit } from "@surfaces-ui/document";

/** The items of a fixed slide's canvas that come one at a time, where the slide builds: its points, in order. */
export function slideBuild(slide: Exclude<DeckSlide, DeckFreeSlide>): string[] | undefined {
  return "build" in slide && slide.build && slide.points?.length ? slide.points.map((_, index) => `point-${index + 1}`) : undefined;
}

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
  const listed = "list" in slide ? slide.list : undefined;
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
  const cards = (x: number, y: number, w: number, across: number, list = listed, foot = height - 4 * u) => {
    if (points.length === 0) return;
    if (list) {
      // One plain list, as the slide's `list` asks: Markdown, so it is a real numbered or bulleted list in a file too.
      const lines = points.map((point, index) => `${list === "numbered" ? `${index + 1}.` : "-"} **${point.title}**${point.text ? `${/[.!?:;]$/.test(point.title.trim()) ? "" : ":"} ${point.text}` : ""}`);
      const room = foot - y;
      const sized = (size: number) => lines.reduce((sum, line) => sum + Math.max(1, Math.ceil((line.length * BODY * 0.52) / (w / (size / BODY) - 28))) * BODY * 1.5 * (size / BODY) + 6 * (size / BODY), 8);
      let size = 1.9 * u;
      while (size > 1.15 * u && sized(size) > room) size *= 0.92;
      put([{ id: "points", component: "Markdown", text: lines.join("\n") }], x, y, w, Math.min(room, sized(size)), size / BODY);
      return;
    }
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
  if (slide.layout === "stats") {
    // The heading, then a row of tiles in the middle of the room under it, every figure the size the layout gives.
    const inner = width - 8 * u;
    let y = section(4 * u, 4 * u, inner);
    y = title(4 * u, y, inner, 3.2 * u) + 1.7 * u;
    y = words(4 * u, y, inner, 1.7 * u);
    const fit = deckStatsFit(slide.stats, { text: Boolean(text) });
    const room = height - y - 4 * u;
    // A tile's own figure is 26 at a scale of one: its label and the line under it follow at the same scale.
    let scale = (fit.size * u) / 26;
    const noted = slide.stats.some((stat) => stat.note);
    const high = (at: number) => (12 * 1.4 + 2 + 26 * 1.2 + (noted ? 2 + 12 * 1.4 : 0) + 36) * at;
    const gap = 1.6 * u;
    while (scale > 0.9 && fit.rows * high(scale) + (fit.rows - 1) * gap > room) scale *= 0.94;
    const each = (inner - gap * (fit.columns - 1)) / fit.columns;
    const top = y + Math.max(0, (room - fit.rows * high(scale) - (fit.rows - 1) * gap) / 2);
    slide.stats.forEach((stat, index) => {
      const id = `stat-${index + 1}`;
      put(
        has("Stat")
          ? [{ id, component: "Stat", label: stat.label, value: stat.value, ...(stat.note ? { delta: stat.note } : {}) }]
          : [
              { id, component: "Card", child: `${id}-words` },
              { id: `${id}-words`, component: "Markdown", text: `${stat.label}\n\n**${stat.value}**${stat.note ? `\n\n${stat.note}` : ""}` },
            ],
        4 * u + (index % fit.columns) * (each + gap),
        top + Math.floor(index / fit.columns) * (high(scale) + gap),
        each,
        high(scale),
        scale,
      );
    });
  } else if (slide.layout === "figure") {
    // The layout's own boxes, as the page draws them: the heading, the figure, and the words beside it.
    const boxes = deckFigureBoxes(slide, deck);
    title(boxes.head.x, section(boxes.head.x, boxes.head.y, boxes.head.w), boxes.head.w, 3.2 * u);
    // The figure and the words each sit on a panel, inside its padding: a slide of two blocks, not a chart and a gap.
    const panel = (id: string, box: { x: number; y: number; w: number; h: number }) => put([{ id, component: "Card", child: `${id}-ground` }, { id: `${id}-ground`, component: "Text", text: " " }], box.x, box.y, box.w, box.h);
    const plot = deckPanelInset(boxes.figure, deck);
    panel("figure-panel", boxes.figure);
    put(slide.figure, plot.x, plot.y, plot.w, plot.h, deckFigureScale(plot));
    if (boxes.words) {
      const within = deckPanelInset(boxes.words, deck);
      panel("words-panel", boxes.words);
      cards(within.x, words(within.x, within.y, within.w, 1.7 * u), within.w, 1, listed ?? "bullets", within.y + within.h);
    }
  } else if (slide.layout === "title") {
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

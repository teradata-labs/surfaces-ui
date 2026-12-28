import { A2UI_VERSION, DECK_LIMITS, type DeckDocument, type DeckPoint, type DeckSlide, type DeckStat, type PageDocument, type ReportDocument, type SurfaceComponent } from "@surfaces-ui/document";

/**
 * A report or a dashboard as a deck: the adaptor behind "make slides of this". Headings become slide titles, a row
 * of headline numbers a `stats` slide, every other component a `figure` slide with the words written beside it, and
 * words with no figure a slide of points. Nothing is queried and nothing is drawn: the same components, set out as
 * slides, so the deck stays editable and its charts stay charts in a PowerPoint file.
 */
export interface ToDeckOptions {
  /** The components that are one headline number, written out (a label and a value). Default: `Stat`. */
  stats?: readonly string[];
  /** The components that are words: a `text` that is a heading by its `variant`, or prose. Default: `Text`, `Markdown`. */
  words?: readonly string[];
  /** The id the deck takes. Default: the document's, with `-deck`. */
  id?: string;
}

type Piece = { kind: "heading"; text: string; level: number } | { kind: "words"; text: string } | { kind: "stats"; stats: DeckStat[] } | { kind: "figure"; component: string; caption?: string };

const clip = (text: string, most: number) => {
  const flat = text.replace(/\s+/g, " ").trim();
  if (flat.length <= most) return flat;
  const cut = flat.slice(0, most - 1);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(" "), most / 2)).replace(/[\s,;:]+$/, "")}…`;
};
/**
 * Links and pictures as the words they show: `[words](address)` and `![words](address)` become `words`. Read in one
 * pass with no pattern, so text with many brackets costs no more than its length.
 */
function unlinked(text: string): string {
  let out = "";
  let at = 0;
  while (at < text.length) {
    const open = text.indexOf("[", at);
    if (open < 0) break;
    const close = text.indexOf("](", open);
    const end = close < 0 ? -1 : text.indexOf(")", close);
    // No link after this bracket, or another bracket opens before it closes: the bracket is itself.
    const again = text.indexOf("[", open + 1);
    if (close < 0 || end < 0 || (again >= 0 && again < close)) {
      out += text.slice(at, open + 1);
      at = open + 1;
      continue;
    }
    out += text.slice(at, open > at && text[open - 1] === "!" ? open - 1 : open) + text.slice(open + 1, close);
    at = end + 1;
  }
  return out + text.slice(at);
}

/** Markdown as the plain words a fixed slide holds. */
const plain = (text: string) =>
  unlinked(text)
    .replace(/[*_`]{1,3}([^*_`]+)[*_`]{1,3}/g, "$1")
    .replace(/^#{1,6}\s+/gm, "")
    .trim();
const said = (value: unknown): string | undefined => (typeof value === "string" && value.trim() ? value.trim() : typeof value === "number" ? String(value) : undefined);

/** One headline number as a tile, where its label and value are written out and the value is short enough. */
function statOf(part: SurfaceComponent): DeckStat | undefined {
  const label = said(part.label);
  const value = said(part.value);
  if (!label || !value || value.length > DECK_LIMITS.stat) return undefined;
  const note = said(part.delta);
  return { label: clip(label, 60), value, ...(note ? { note: clip(note, 80) } : {}) };
}

/** Words as a slide holds them: the first paragraph as its text, and the lines of a list as its points. */
function wordsOf(texts: string[], mostPoints: number): { text?: string; points?: DeckPoint[]; list?: "bullets" | "numbered" } {
  const lines = texts.join("\n\n").split(/\n/);
  const listed = lines.filter((line) => /^\s*(?:[-*+]|\d+[.)])\s+/.test(line)).map((line) => plain(line.replace(/^\s*(?:[-*+]|\d+[.)])\s+/, "")));
  const prose = plain(
    lines
      .filter((line) => !/^\s*(?:[-*+]|\d+[.)])\s+/.test(line))
      .join("\n")
      .split(/\n\s*\n/)
      .find((paragraph) => paragraph.trim()) ?? "",
  );
  const points = listed.slice(0, mostPoints).map((line): DeckPoint => {
    // "Title: the rest" where the line is written that way, the whole line as the title where it is short.
    const at = line.indexOf(": ");
    if (at > 0 && at <= 60) return { title: clip(line.slice(0, at), DECK_LIMITS.title), text: clip(line.slice(at + 2), 200) };
    return line.length <= 90 ? { title: line } : { title: clip(line, 60), text: clip(line, 200) };
  });
  // Steps written "1." stay numbered; the points are one plain list either way, as a report set them.
  const numbered = lines.some((line) => /^\s*\d+[.)]\s+/.test(line)) && !lines.some((line) => /^\s*[-*+]\s+/.test(line));
  return { ...(prose ? { text: clip(prose, points.length ? 220 : DECK_LIMITS.text) } : {}), ...(points.length ? { points, list: numbered ? ("numbered" as const) : ("bullets" as const) } : {}) };
}

/** A component and everything it holds, itself first. */
function withHeld(id: string, byId: ReadonlyMap<string, SurfaceComponent>): SurfaceComponent[] {
  const out: SurfaceComponent[] = [];
  const seen = new Set<string>();
  const walk = (each: string) => {
    const part = byId.get(each);
    if (!part || seen.has(each)) return;
    seen.add(each);
    out.push(part);
    for (const value of Object.values(part)) {
      if (typeof value === "string" && byId.has(value) && value !== each) walk(value);
      else if (Array.isArray(value)) for (const one of value) if (typeof one === "string" && byId.has(one)) walk(one);
    }
  };
  walk(id);
  return out;
}

function build(source: { id: string; title: string; lead?: string; catalogId: string; theme?: DeckDocument["theme"] }, pieces: Piece[], components: SurfaceComponent[], options: ToDeckOptions): DeckDocument {
  const byId = new Map(components.map((part) => [part.id, part]));
  const slides: DeckSlide[] = [];
  const taken = new Set<string>();
  const idOf = (stem: string) => {
    // Letters and digits, with one dash wherever anything else ran.
    const base =
      (stem.slice(0, 200).toLowerCase().match(/[a-z0-9]+/g) ?? [])
        .join("-")
        .slice(0, 40) || "slide";
    let id = base;
    for (let n = 2; taken.has(id); n++) id = `${base}-${n}`;
    taken.add(id);
    return id;
  };
  slides.push({ id: idOf("title"), layout: "title", tone: "accent", title: clip(source.title, DECK_LIMITS.title), ...(source.lead ? { text: clip(source.lead, DECK_LIMITS.text) } : {}) });

  let section: string | undefined;
  let heading: string | undefined;
  let words: string[] = [];
  const titled = (fallback: string) => clip(heading ?? fallback, DECK_LIMITS.title);
  const labelled = () => (section && section !== heading ? { section: clip(section, 60) } : {});
  /** Words under a heading that no figure took: a slide of their own. */
  const flush = () => {
    if (heading && words.length > 0) {
      const { text, points, list } = wordsOf(words, DECK_LIMITS.points);
      if (text || points) slides.push({ id: idOf(heading), layout: "title", title: titled(heading), ...labelled(), ...(text ? { text } : {}), ...(points ? { points, list } : {}) });
    }
    words = [];
  };
  for (const piece of pieces) {
    if (piece.kind === "heading") {
      flush();
      if (piece.level <= 1) section = piece.text;
      heading = piece.text;
    } else if (piece.kind === "words") {
      words.push(piece.text);
    } else if (piece.kind === "stats") {
      const { text } = wordsOf(words, 0);
      for (let at = 0; at < piece.stats.length; at += DECK_LIMITS.stats) {
        slides.push({ id: idOf(heading ?? "numbers"), layout: "stats", title: titled(source.title), ...labelled(), ...(text && at === 0 ? { text: clip(text, 220) } : {}), stats: piece.stats.slice(at, at + DECK_LIMITS.stats) });
      }
      words = [];
    } else {
      const figure = withHeld(piece.component, byId);
      if (figure.length === 0) continue;
      const { text, points, list } = wordsOf(words, 3);
      const title = clip(heading ?? piece.caption ?? figure.map((part) => said(part.title) ?? said(part.label)).find(Boolean) ?? source.title, DECK_LIMITS.title);
      slides.push({ id: idOf(title), layout: "figure", title, ...labelled(), ...(text ? { text: clip(text, 220) } : {}), ...(points ? { points, list } : {}), figure });
      words = [];
      // A second figure under the same heading takes its own caption or label, not the heading again.
      heading = undefined;
    }
  }
  flush();
  return { id: options.id ?? `${source.id}-deck`, title: source.title, catalogId: source.catalogId, a2ui: A2UI_VERSION, ...(source.theme ? { theme: source.theme } : {}), slides: slides.slice(0, DECK_LIMITS.slides) };
}

const HEADINGS: Record<string, number> = { h1: 1, h2: 2, h3: 3, h4: 3, h5: 3 };

/** A component of a page or a figure as pieces: what it holds in order where it only lays things out, itself where it shows something. */
function piecesOf(id: string, byId: ReadonlyMap<string, SurfaceComponent>, options: ToDeckOptions, into: Piece[], caption?: string) {
  const part = byId.get(id);
  if (!part) return;
  const stats = options.stats ?? ["Stat"];
  const wordy = options.words ?? ["Text", "Markdown"];
  if (wordy.includes(part.component)) {
    const text = said(part.text);
    if (!text) return;
    const level = typeof part.variant === "string" ? HEADINGS[part.variant] : undefined;
    into.push(level ? { kind: "heading", text: plain(text), level } : { kind: "words", text });
    return;
  }
  const held = Array.isArray(part.children) ? part.children.filter((each): each is string => typeof each === "string" && byId.has(each)) : typeof part.child === "string" && byId.has(part.child) ? [part.child] : [];
  const tiles = (held.length > 0 ? held : [id]).map((each) => byId.get(each)!).map((each) => (stats.includes(each.component) ? statOf(each) : undefined));
  if (tiles.every(Boolean)) {
    // Numbers that follow numbers join them: a dashboard's two rows of tiles are one slide of up to six.
    const last = into.at(-1);
    if (last?.kind === "stats") last.stats.push(...(tiles as DeckStat[]));
    else into.push({ kind: "stats", stats: tiles as DeckStat[] });
    return;
  }
  // What only lays other things out is opened; what holds nothing, or names what it holds some other way, is a figure.
  if (held.length > 0 && (Array.isArray(part.children) || held.some((each) => wordy.includes(byId.get(each)!.component)))) {
    for (const each of held) piecesOf(each, byId, options, into);
    return;
  }
  into.push({ kind: "figure", component: id, ...(caption ? { caption } : {}) });
}

/** A report as a deck: its title on an opening slide, then a slide for each figure and for each part that is only words. */
export function deckFromReport(report: ReportDocument, options: ToDeckOptions = {}): DeckDocument {
  const byId = new Map(report.components.map((part) => [part.id, part]));
  const pieces: Piece[] = [];
  for (const block of report.blocks) {
    if (block.kind === "heading") pieces.push({ kind: "heading", text: plain(block.text), level: block.level ?? 1 });
    else if (block.kind === "text") pieces.push({ kind: "words", text: block.text });
    else if (block.kind === "figure") piecesOf(block.component, byId, options, pieces, block.caption ? plain(block.caption) : undefined);
  }
  const lead = [report.subtitle, [report.author, report.date].filter(Boolean).join(", ")].filter(Boolean).join(" ");
  return build({ id: report.id, title: report.title, ...(lead ? { lead } : {}), catalogId: report.catalogId, ...(report.theme ? { theme: report.theme } : {}) }, pieces, report.components, options);
}

/** A dashboard or any page as a deck: read from its `root` in the order it is laid out. */
export function deckFromPage(page: PageDocument, options: ToDeckOptions = {}): DeckDocument {
  const byId = new Map(page.components.map((part) => [part.id, part]));
  const pieces: Piece[] = [];
  piecesOf("root", byId, options, pieces);
  // A page that opens with its own title as a heading says it once: on the opening slide.
  if (pieces[0]?.kind === "heading" && pieces[0].text.trim().toLowerCase() === page.title.trim().toLowerCase()) pieces.shift();
  return build({ id: page.id, title: page.title, ...(page.description ? { lead: page.description } : {}), catalogId: page.catalogId, ...(page.theme ? { theme: page.theme } : {}) }, pieces, page.components.filter((part) => part.id !== "root"), options);
}

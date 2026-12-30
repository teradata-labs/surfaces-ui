import { type Catalog, type DeckDocument, type DeckFreeSlide, type SurfaceComponent, deckCanvasSize, isFreeSlide } from "@surfaces-ui/document";
import { type FontChoice, type Theme, type ThemeRequest, type ThemeRequestOptions, applyThemeRequest, themeVars } from "@surfaces-ui/tokens";
import { marks } from "./marks.js";
import { OFFICE_CHART_SERIES, OFFICE_CHART_TYPE, OFFICE_WORKBOOK_TYPE, type OfficeChartData, officeChartData, officeChartWorkbook, officeChartXml } from "./officeChart.js";
import { slideBuild, slideCanvas } from "./slideCanvas.js";

/*
 * A deck as a PowerPoint file. Every slide is written from its canvas (a slide in a fixed layout from the canvas
 * the editor draws it on), so each thing on it is a shape of its own at the place it has here: words are text a
 * person can go on editing in PowerPoint, a picture is a picture. What PowerPoint has no shape for (a chart, a
 * table) is a picture the host takes of it, or a labelled outline where the host takes none.
 *
 * Nothing here needs a server or another package: the file is a zip written without compression, which every
 * program that opens a .pptx reads.
 */

/** A picture to put in the file. */
export interface PptxPicture {
  bytes: Uint8Array;
  type: "png" | "jpeg" | "gif";
  /** Its own size, in any unit: with it a picture keeps its shape in the room it has. Without, it fills the room. */
  width?: number;
  height?: number;
}

/** The colours of the slides, each six hexadecimal digits ("1F2937"). */
/** Two colours as PowerPoint writes them (six hex digits, no "#"), the second mixed into the first by a share. */
function mixHex(base: string, over: string, share: number): string {
  const channel = (hex: string, at: number) => Number.parseInt(hex.replace("#", "").slice(at, at + 2), 16);
  return [0, 2, 4].map((at) => Math.round(channel(base, at) * (1 - share) + channel(over, at) * share).toString(16).padStart(2, "0")).join("").toUpperCase();
}

export interface PptxColors {
  background: string;
  text: string;
  muted: string;
  accent: string;
  /** What a slide set apart is drawn on (`tone: "accent"`), and its words. Left out, `accent` and `background`. */
  accentFill?: string;
  onAccent?: string;
  /** A card's fill and its edge. */
  surface: string;
  border: string;
  /** The colours a chart's series take, in order. Left out, a set told apart without red against green. */
  series?: readonly string[];
}

export interface PptxOptions {
  /** The bytes of a picture a slide names. Left out, or answering nothing, the picture is an outline with what it shows. */
  image?(name: string): Promise<PptxPicture | undefined> | PptxPicture | undefined;
  /** A picture of something that has no shape in PowerPoint (a chart, a table), as it is drawn here. */
  snapshot?(slide: DeckFreeSlide, itemId: string): Promise<PptxPicture | undefined> | PptxPicture | undefined;
  /**
   * The rows a table on a slide reads, from the host's data. With it a table is a table in PowerPoint, to edit
   * there, holding as many rows as its place on the slide has room for. Left out, a table is pictured or outlined.
   */
  rows?(sourceId: string, sql: string): Promise<Record<string, unknown>[] | undefined> | Record<string, unknown>[] | undefined;
  /**
   * How a chart is written where `rows` answers with its rows. "editable" (the default): a bar, line, area or pie
   * chart on one scale is a chart of PowerPoint's own, with its numbers in a workbook inside the file, to restyle
   * and change there; it is drawn by PowerPoint, so it does not look exactly as it does here. "pictures": every
   * chart is a picture of itself. A chart with no editable form is a picture either way.
   */
  charts?: "editable" | "pictures";
  /** When the deck's numbers were read, as an ISO date: written at the foot of every slide, as the deck shows it. */
  dataAsOf?: string;
  colors?: Partial<PptxColors>;
  /** The typeface of every word. "Arial" where none is named: every computer has it. */
  font?: string;
}

/** Something on a slide that the file holds only an outline of, and why. */
export interface PptxLeftOut {
  slide: string;
  item: string;
  component: string;
  why: string;
}

export interface PptxResult {
  /** The .pptx file. */
  file: Uint8Array;
  /** What is in the file as a picture of itself: it looks right there and cannot be edited. */
  pictured: { slide: string; item: string; component: string }[];
  /** What is in the file as a chart of PowerPoint's own, to edit there. */
  charted: { slide: string; item: string; component: string }[];
  /** What is in the file as a table of its own, with how many of its rows there was room for. */
  tabled: { slide: string; item: string; component: string; rows: number; of: number }[];
  /** What is in the file as an outline only. */
  leftOut: PptxLeftOut[];
}

export const PPTX_TYPE = "application/vnd.openxmlformats-officedocument.presentationml.presentation";

const LIGHT: PptxColors = { background: "FFFFFF", text: "111827", muted: "6B7280", accent: "2563EB", surface: "F9FAFB", border: "E5E7EB" };

/**
 * The typeface an office file names for each of a theme's fonts. A theme's own stacks name faces a device has, which
 * the reader's PowerPoint or Word may not: these four come with Office on Windows and on a Mac. A theme's display
 * face (its headings) has no such counterpart and is not carried: every word of the file is in this one face.
 */
export const OFFICE_FONTS: Record<FontChoice, string> = { system: "Arial", rounded: "Calibri", serif: "Cambria", mono: "Courier New" };

/** How a document looks in an office file: its colours, and the typeface of its words. */
export interface OfficeLook {
  colors: PptxColors & { series: readonly string[] };
  font: string;
  /** The theme the look was read from: the document's own request over the host's, for whatever else is drawn for the file (a picture of a chart). */
  theme: Theme;
  /** What the document's theme asked for and was refused or adjusted (a faint accent and the colour used in its place), in words a person can read. */
  problems: string[];
}

const sixDigits = (value: string | undefined, otherwise: string) => {
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})(?:[0-9a-f]{2})?$/i.exec(value?.trim() ?? "")?.[1];
  if (!hex) return otherwise;
  return (hex.length === 3 ? [...hex].map((digit) => digit + digit).join("") : hex).toUpperCase();
};

/**
 * The look of a document for its office file, from its own theme: what `deckToPptx` takes as `colors` and `font`,
 * and `reportToDocx` as `seriesColors` and `font`. `request` is the document's `theme` (none: the host's theme as
 * it is), `host` the theme the page around it is drawn in, and `mode` the one to write: the mode a person is
 * looking at for slides, and always "light" for a report, which is written on white paper. Nothing here reads the
 * page, so the file is the document's and not whatever is around it on screen.
 */
export function officeLook(request: ThemeRequest | undefined, host: Theme, mode: "light" | "dark", options: ThemeRequestOptions = {}): OfficeLook {
  const asked = request ? applyThemeRequest(request, host, options) : { theme: host, problems: [] };
  const vars = themeVars(asked.theme, mode);
  const read = (name: string, otherwise: string) => sixDigits(vars[`--sf-${name}`], otherwise);
  const series: string[] = [];
  for (let at = 1; vars[`--sf-series-${at}`]; at += 1) series.push(sixDigits(vars[`--sf-series-${at}`], OFFICE_CHART_SERIES[(at - 1) % OFFICE_CHART_SERIES.length]!));
  return {
    colors: {
      background: read("color-bg", LIGHT.background),
      text: read("color-text", LIGHT.text),
      muted: read("color-muted", LIGHT.muted),
      accent: read("color-accent-text", LIGHT.accent),
      accentFill: read("color-accent", LIGHT.accent),
      onAccent: read("color-on-accent", LIGHT.background),
      surface: read("color-surface", LIGHT.surface),
      border: read("color-border", LIGHT.border),
      series: series.length > 0 ? series : [...OFFICE_CHART_SERIES],
    },
    font: OFFICE_FONTS[asked.theme.font] ?? "Arial",
    theme: asked.theme,
    problems: asked.problems,
  };
}

const mixed = (over: string, under: string, share: number) =>
  [0, 2, 4]
    .map((at) =>
      Math.round(parseInt(over.slice(at, at + 2), 16) * share + parseInt(under.slice(at, at + 2), 16) * (1 - share))
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")
    .toUpperCase();
/** The colours of a slide set apart (`tone: "accent"`): the accent under everything, and what reads on it, as the page draws it. */
export function accentSlideColors(colors: PptxColors): PptxColors {
  const fill = colors.accentFill ?? colors.accent;
  const on = colors.onAccent ?? colors.background;
  return { ...colors, background: fill, text: on, muted: on, accent: on, surface: mixed(on, fill, 0.1), border: mixed(on, fill, 0.35) };
}

/** One unit of a canvas is a point in PowerPoint: a 960 wide slide is the 13.33 inches of a wide one. */
const EMU = 12700;
const emu = (units: number) => Math.round(units * EMU);

export const xmlText = (text: string) =>
  text
    // What XML cannot hold at all.
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

/** A run of words within a line, and how it is marked. */
export interface MarkdownRun {
  text: string;
  bold?: boolean;
  italic?: boolean;
}
/** A run in a slide's text: one may have a colour of its own, as a value beside its muted label has. */
type Run = MarkdownRun & { color?: keyof PptxColors };
const esc = (text: string) => xmlText(text);
const inline = (text: string) => markdownRuns(text);
interface Para {
  runs: Run[];
  /** In canvas units, before the item's scale. */
  size: number;
  color: keyof PptxColors;
  bold?: boolean;
  bullet?: boolean;
  /** A numbered item's number, as written: the item is numbered in place of a bullet. */
  number?: number;
  /** Room above, in canvas units before the scale. */
  above?: number;
  /** Line height as a share of the type's size. */
  line?: number;
  /** Set to the right or the middle of its box. Left out, to the left. */
  align?: "r" | "ctr";
  /** A label and its value on one line: what follows the tab in it is set against the box's right edge. */
  split?: boolean;
}

const BODY = 14;
const SIZES: Record<string, { size: number; bold?: boolean; line?: number }> = {
  h1: { size: BODY + 10, bold: true, line: 1.2 },
  h2: { size: BODY + 6, bold: true, line: 1.2 },
  h3: { size: BODY + 3, bold: true },
  h4: { size: BODY, bold: true },
  h5: { size: BODY, bold: true },
  caption: { size: BODY - 2 },
  body: { size: BODY },
};

/** Words with `**bold**` and `*italic*` in them, as runs. */
export function markdownRuns(text: string): MarkdownRun[] {
  const runs: MarkdownRun[] = marks(text, { emphasis: true }).map((mark) => (mark.kind === "bold" ? { text: mark.text, bold: true } : mark.kind === "italic" ? { text: mark.text, italic: true } : { text: mark.text }));
  // A link as its words.
  return runs.map((run) => ({ ...run, text: marks(run.text, { links: true }).map((mark) => mark.text).join("") }));
}

/** Markdown as paragraphs: headings, lists and plain lines. Anything richer is read as plain lines. */
function markdown(text: string): Para[] {
  const out: Para[] = [];
  let gap = false;
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    if (!line) {
      gap = out.length > 0;
      continue;
    }
    const above = gap ? 8 : out.length ? 2 : 0;
    gap = false;
    const heading = /^(#{1,6})\s(.*)$/.exec(line);
    const item = /^(?:[-*+]|\d{1,9}[.)])\s(.*)$/.exec(line);
    if (heading) {
      const size = SIZES[`h${Math.min(5, heading[1]!.length)}`]!;
      out.push({ runs: inline(heading[2]!.trimStart()), size: size.size, bold: true, color: "text", above: out.length ? 10 : 0, line: 1.25 });
    } else if (item) {
      const number = /^(\d{1,9})[.)]\s/.exec(line);
      out.push({ runs: inline(item[1]!.trimStart()), size: BODY, color: "text", bullet: true, ...(number ? { number: Number(number[1]) } : {}), above: out.length ? 3 : 0, line: 1.4 });
    }
    else out.push({ runs: inline(line), size: BODY, color: "text", above, line: 1.5 });
  }
  return out;
}

const said = (value: unknown) => (typeof value === "string" ? value : typeof value === "number" ? String(value) : "");

/**
 * The rows a table was written with (a `Table`'s own `columns` and `rows`, no query), as rows by column name: what
 * a file shows of it needs no host and no picture.
 */
export function writtenRows(part: SurfaceComponent): { columns: string[]; rows: Record<string, unknown>[] } | undefined {
  if (typeof part.sql === "string" || !Array.isArray(part.columns) || !Array.isArray(part.rows)) return undefined;
  const columns = (part.columns as unknown[]).map((column) => said(column));
  if (columns.length === 0 || columns.some((column) => column === "") || new Set(columns).size !== columns.length) return undefined;
  const rows = (part.rows as unknown[]).filter((row): row is unknown[] => Array.isArray(row)).map((row) => Object.fromEntries(columns.map((column, at) => [column, row[at]])));
  return { columns, rows };
}

/** What a component says, as paragraphs, where it and everything in it is words; nothing where something is not. */
/** A row's children as words with each one's share of the width, or nothing where a child is not words. */
function rowWords(row: SurfaceComponent, parts: Map<string, SurfaceComponent>): { share: number; words: Para[] }[] | undefined {
  const children = (Array.isArray(row.children) ? row.children : []).filter((each): each is string => typeof each === "string");
  if (children.length === 0 || children.length !== (Array.isArray(row.children) ? row.children.length : 0)) return undefined;
  const widths = Array.isArray(row.widths) ? row.widths : [];
  const out: { share: number; words: Para[] }[] = [];
  for (const [at, child] of children.entries()) {
    const words = wordsOf(child, parts, 1);
    if (!words) return undefined;
    const share = widths[at];
    out.push({ share: typeof share === "number" && share > 0 ? share : 1, words });
  }
  return out;
}

function wordsOf(id: string, parts: Map<string, SurfaceComponent>, depth = 0): Para[] | undefined {
  const part = parts.get(id);
  if (!part || depth > 8) return undefined;
  if (part.component === "Text") {
    const variant = SIZES[said(part.variant)] ? said(part.variant) : "body";
    const size = SIZES[variant]!;
    const color: keyof PptxColors = part.color === "accent" ? "accent" : part.color === "muted" ? "muted" : part.color === "default" ? "text" : variant === "caption" ? "muted" : "text";
    return said(part.text)
      .split("\n")
      .map((line, index) => ({ runs: [{ text: line }], size: size.size, bold: size.bold || part.color === "accent", color, line: size.line ?? 1.5, above: index ? 4 : 0 }));
  }
  if (part.component === "Markdown") return markdown(said(part.text));
  if (part.component === "Stat")
    return [
      { runs: [{ text: said(part.label) }], size: BODY - 2, color: "muted", line: 1.4 },
      { runs: [{ text: said(part.value) }], size: 26, bold: true, color: "text", line: 1.2, above: 2 },
      ...(part.delta != null ? [{ runs: [{ text: said(part.delta) }], size: BODY - 2, color: "muted" as const, line: 1.4, above: 2 }] : []),
    ];
  // A link as its words, in the accent colour: the address where it has no words.
  if (part.component === "Link") {
    const words = said(part.text) || said(part.url);
    return words ? [{ runs: [{ text: words }], size: BODY, color: "accent", line: 1.5 }] : undefined;
  }
  // Facts, one to a line as the page draws them: the label muted at the left, its value at the right.
  if (part.component === "KeyValue") {
    const items = (Array.isArray(part.items) ? part.items : []) as { label?: unknown; value?: unknown }[];
    return items.map((item, index) => ({
      runs: [{ text: said(item?.label), color: "muted" as const }, { text: `\t${said(item?.value)}` }],
      size: BODY,
      color: "text" as const,
      line: 1.4,
      above: index ? 8 : 0,
      split: true,
    }));
  }
  if (part.component === "Column") {
    const gap = typeof part.gap === "number" ? part.gap * 4 : 12;
    const out: Para[] = [];
    for (const child of (Array.isArray(part.children) ? part.children : []) as string[]) {
      const more = wordsOf(child, parts, depth + 1);
      if (!more) return undefined;
      more.forEach((para, index) => out.push(index === 0 && out.length ? { ...para, above: (para.above ?? 0) + gap } : para));
    }
    return out;
  }
  return undefined;
}

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** The parts of one slide, as they are gathered: its shapes, and the pictures they point at. */
interface SlideParts {
  shapes: string[];
  pictures: { rel: string; file: string }[];
  charts: { rel: string; file: string }[];
}

class Writer {
  private next = 2;
  private media = new Map<Uint8Array, string>();
  readonly files: [string, Uint8Array | string][] = [];
  constructor(
    public colors: PptxColors,
    readonly font: string,
  ) {}

  id() {
    return this.next++;
  }

  /** The id the next shape will take: the shapes written between two readings are the ones with the ids between. */
  peek() {
    return this.next;
  }

  /** Rows of a table, as a table: a heading row, then as many rows as fit the box. Numbers are set to the right. */
  table(box: Box, name: string, columns: string[], rows: Record<string, unknown>[], scale: number, asWritten = false, labels: Record<string, string> = {}, shares: Record<string, number> = {}) {
    const rowHeight = 24 * scale;
    const size = Math.round(11 * scale * 100);
    const shown = (value: unknown) => (value == null ? "" : typeof value === "number" ? value.toLocaleString("en-US", { maximumFractionDigits: 2 }) : value instanceof Date ? value.toISOString().slice(0, 10) : String(value));
    // A column is as wide as its longest words ask, within the box: equal columns broke product names over two lines.
    const longest = columns.map((column) => Math.min(40, Math.max(6, column.length, ...rows.map((row) => shown(row[column]).length))) + 3);
    // Widths the grid was given win: a column takes the share of the box its width is of all the widths, and one with
    // no width takes the mean of those given. With none given, the longest words decide.
    const given = columns.flatMap((column) => (shares[column]! > 0 ? [shares[column]!] : []));
    const mean = given.length > 0 ? given.reduce((sum, each) => sum + each, 0) / given.length : 1;
    const share = given.length > 0 ? columns.map((column) => (shares[column]! > 0 ? shares[column]! : mean)) : longest;
    const whole = share.reduce((sum, each) => sum + each, 0);
    const widths = share.map((each) => Math.max(1, Math.floor((emu(box.w) * each) / whole)));
    // A number column holds a number: one that is empty all the way down is set to the left like words.
    const numeric = columns.map((column) => rows.some((row) => typeof row[column] === "number") && rows.every((row) => row[column] == null || typeof row[column] === "number"));
    const line = (side: string, color?: string) => `<a:${side} w="${color ? 9525 : 0}">${color ? `<a:solidFill><a:srgbClr val="${color}"/></a:solidFill>` : "<a:noFill/>"}</a:${side}>`;
    const cell = (text: string, head: boolean, right: boolean) =>
      `<a:tc><a:txBody><a:bodyPr/><a:lstStyle/><a:p><a:pPr${right ? ' algn="r"' : ""}/><a:r><a:rPr lang="en-US" sz="${size}"${head ? ' b="1"' : ""} dirty="0"><a:solidFill><a:srgbClr val="${head ? this.colors.muted : this.colors.text}"/></a:solidFill><a:latin typeface="${esc(this.font)}"/><a:cs typeface="${esc(this.font)}"/></a:rPr><a:t>${esc(text)}</a:t></a:r></a:p></a:txBody><a:tcPr marL="${emu(8 * scale)}" marR="${emu(8 * scale)}" marT="${emu(3 * scale)}" marB="${emu(3 * scale)}" anchor="ctr">${line("lnL")}${line("lnR")}${line("lnT")}${line("lnB", this.colors.border)}${
        head ? `<a:solidFill><a:srgbClr val="${this.colors.surface}"/></a:solidFill>` : "<a:noFill/>"
      }</a:tcPr></a:tc>`;
    const row = (cells: string) => `<a:tr h="${emu(rowHeight)}">${cells}</a:tr>`;
    const words = (text: string) => (asWritten ? text : text.replace(/_/g, " ").replace(/^./, (first) => first.toUpperCase()));
    return `<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="${this.id()}" name="${esc(name)}"/><p:cNvGraphicFramePr><a:graphicFrameLocks noGrp="1"/></p:cNvGraphicFramePr><p:nvPr/></p:nvGraphicFramePr><p:xfrm><a:off x="${emu(box.x)}" y="${emu(box.y)}"/><a:ext cx="${widths.reduce((sum, one) => sum + one, 0)}" cy="${emu(rowHeight * (rows.length + 1))}"/></p:xfrm><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/table"><a:tbl><a:tblPr firstRow="1"/><a:tblGrid>${columns
      .map((_, at) => `<a:gridCol w="${widths[at]}"/>`)
      .join("")}</a:tblGrid>${row(columns.map((column, at) => cell(labels[column] || words(column), true, numeric[at]!)).join(""))}${rows.map((each) => row(columns.map((column, at) => cell(shown(each[column]), false, numeric[at]!)).join(""))).join("")}</a:tbl></a:graphicData></a:graphic></p:graphicFrame>`;
  }

  /** How many charts the file holds. */
  charts = 0;

  /** A chart of PowerPoint's own in a box, with the workbook that holds its numbers. */
  chart(box: Box, name: string, data: OfficeChartData, scale: number, into: SlideParts) {
    const n = ++this.charts;
    this.files.push([`ppt/charts/chart${n}.xml`, officeChartXml(data, { text: this.colors.text, muted: this.colors.muted, border: this.colors.border, series: this.colors.series ?? OFFICE_CHART_SERIES, font: this.font }, "rId1", Math.max(6, 11 * scale))]);
    this.files.push([`ppt/charts/_rels/chart${n}.xml.rels`, rels([["rId1", "package", `../embeddings/Microsoft_Excel_Sheet${n}.xlsx`]])]);
    this.files.push([`ppt/embeddings/Microsoft_Excel_Sheet${n}.xlsx`, zip(officeChartWorkbook(data))]);
    const rel = `rIdChart${into.charts.length + 1}`;
    into.charts.push({ rel, file: `chart${n}.xml` });
    return `<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="${this.id()}" name="${esc(name)}"${data.title ? ` descr="${esc(data.title)}"` : ""}/><p:cNvGraphicFramePr/><p:nvPr/></p:nvGraphicFramePr><p:xfrm><a:off x="${emu(box.x)}" y="${emu(box.y)}"/><a:ext cx="${Math.max(1, emu(box.w))}" cy="${Math.max(1, emu(box.h))}"/></p:xfrm><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/chart"><c:chart xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" r:id="${rel}"/></a:graphicData></a:graphic></p:graphicFrame>`;
  }

  private place(box: Box) {
    return `<a:xfrm><a:off x="${emu(box.x)}" y="${emu(box.y)}"/><a:ext cx="${Math.max(1, emu(box.w))}" cy="${Math.max(1, emu(box.h))}"/></a:xfrm>`;
  }

  /** A thin line down or across a box: a divider. Down, it stands at the box's start; across, at its middle. */
  rule(box: Box, name: string, vertical: boolean) {
    const line: Box = vertical ? { x: box.x, y: box.y, w: 0, h: box.h } : { x: box.x, y: box.y + box.h / 2, w: box.w, h: 0 };
    return `<p:cxnSp><p:nvCxnSpPr><p:cNvPr id="${this.id()}" name="${esc(name)}"/><p:cNvCxnSpPr/><p:nvPr/></p:nvCxnSpPr><p:spPr>${this.place(line)}<a:prstGeom prst="line"><a:avLst/></a:prstGeom><a:ln w="9525"><a:solidFill><a:srgbClr val="${this.colors.border}"/></a:solidFill></a:ln></p:spPr></p:cxnSp>`;
  }

  /** A box with a fill and an edge: a card. */
  card(box: Box, name: string, scale: number, dashed = false, tone?: unknown) {
    // A card set apart by its fill: the page mixes the accent, or the text colour, into the ground, and so does the file.
    const fill = tone === "accent" ? mixHex(this.colors.surface, this.colors.accent, 0.14) : tone === "quiet" ? mixHex(this.colors.surface, this.colors.text, 0.06) : this.colors.surface;
    const radius = Math.min(50000, Math.round(((8 * scale) / Math.max(1, Math.min(box.w, box.h))) * 100000));
    return `<p:sp><p:nvSpPr><p:cNvPr id="${this.id()}" name="${esc(name)}"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr>${this.place(box)}<a:prstGeom prst="roundRect"><a:avLst><a:gd name="adj" fmla="val ${radius}"/></a:avLst></a:prstGeom>${
      dashed ? "<a:noFill/>" : `<a:solidFill><a:srgbClr val="${fill}"/></a:solidFill>`
    }<a:ln w="9525"><a:solidFill><a:srgbClr val="${dashed ? this.colors.muted : this.colors.border}"/></a:solidFill>${dashed ? '<a:prstDash val="dash"/>' : ""}</a:ln></p:spPr><p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:endParaRPr lang="en-US"/></a:p></p:txBody></p:sp>`;
  }

  /** Words in a box, to be edited in PowerPoint. */
  words(box: Box, name: string, paras: Para[], scale: number, middle = false) {
    const body = paras
      .map((para) => {
        const size = Math.max(100, Math.round(para.size * scale * 100));
        // PowerPoint's single spacing is about 1.2 of the type's size.
        const spacing = Math.round(((para.line ?? 1.5) / 1.2) * 100000);
        const indent = Math.round(para.size * scale * 1.1 * EMU);
        const runs = (para.runs.length ? para.runs : [{ text: "" }])
          .map(
            (run) =>
              `<a:r><a:rPr lang="en-US" sz="${size}"${para.bold || run.bold ? ' b="1"' : ""}${run.italic ? ' i="1"' : ""} dirty="0"><a:solidFill><a:srgbClr val="${this.colors[run.color ?? para.color]}"/></a:solidFill><a:latin typeface="${esc(this.font)}"/><a:cs typeface="${esc(this.font)}"/></a:rPr><a:t>${esc(run.text)}</a:t></a:r>`,
          )
          .join("");
        return `<a:p><a:pPr${para.bullet ? ` marL="${indent}" indent="-${indent}"` : ""}${para.align ? ` algn="${para.align}"` : ""}><a:lnSpc><a:spcPct val="${spacing}"/></a:lnSpc><a:spcBef><a:spcPts val="${Math.round((para.above ?? 0) * scale * 100)}"/></a:spcBef>${
          para.bullet
            ? `<a:buClr><a:srgbClr val="${this.colors.muted}"/></a:buClr><a:buFont typeface="${para.number === undefined ? "Arial" : esc(this.font)}"/>${para.number === undefined ? '<a:buChar char="&#8226;"/>' : `<a:buAutoNum type="arabicPeriod" startAt="${Math.max(1, Math.min(32767, para.number))}"/>`}`
            : "<a:buNone/>"
        }${para.split ? `<a:tabLst><a:tab pos="${Math.max(1, emu(box.w))}" algn="r"/></a:tabLst>` : ""}</a:pPr>${runs}</a:p>`;
      })
      .join("");
    return `<p:sp><p:nvSpPr><p:cNvPr id="${this.id()}" name="${esc(name)}"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr><p:spPr>${this.place(box)}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/></p:spPr><p:txBody><a:bodyPr wrap="square" lIns="0" tIns="0" rIns="0" bIns="0" rtlCol="0" anchor="${middle ? "ctr" : "t"}"><a:noAutofit/></a:bodyPr><a:lstStyle/>${body || '<a:p><a:endParaRPr lang="en-US"/></a:p>'}</p:txBody></p:sp>`;
  }

  /** A picture in a box: all of it (`contain`), or filling the box and cropped (`cover`). */
  picture(box: Box, name: string, shows: string, picture: PptxPicture, fit: "contain" | "cover" | "fill", into: SlideParts) {
    let file = this.media.get(picture.bytes);
    if (!file) {
      file = `image${this.media.size + 1}.${picture.type === "jpeg" ? "jpg" : picture.type}`;
      this.media.set(picture.bytes, file);
      this.files.push([`ppt/media/${file}`, picture.bytes]);
    }
    let rel = into.pictures.find((each) => each.file === file)?.rel;
    if (!rel) {
      rel = `rId${into.pictures.length + 10}`;
      into.pictures.push({ rel, file });
    }
    let at = box;
    let crop = "";
    const own = picture.width && picture.height ? picture.width / picture.height : undefined;
    if (own && box.w > 0 && box.h > 0) {
      const room = box.w / box.h;
      if (fit === "contain") {
        const w = own > room ? box.w : box.h * own;
        const h = own > room ? box.w / own : box.h;
        at = { x: box.x + (box.w - w) / 2, y: box.y + (box.h - h) / 2, w, h };
      } else if (fit === "cover") {
        // What is cut from each side, in thousandths of a percent of the picture.
        const across = own > room ? Math.round(((1 - room / own) / 2) * 100000) : 0;
        const down = own > room ? 0 : Math.round(((1 - own / room) / 2) * 100000);
        crop = `<a:srcRect l="${across}" t="${down}" r="${across}" b="${down}"/>`;
      }
    }
    return `<p:pic><p:nvPicPr><p:cNvPr id="${this.id()}" name="${esc(name)}" descr="${esc(shows)}"/><p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="${rel}"/>${crop}<a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr>${this.place(at)}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic>`;
  }
}

const NS = 'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"';
const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const TREE = '<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>';
const MAP = '<p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/>';
const REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const rels = (list: [id: string, type: string, target: string][]) =>
  `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${list.map(([id, type, target]) => `<Relationship Id="${id}" Type="${REL}/${type}" Target="${target}"/>`).join("")}</Relationships>`;

const theme = (colors: PptxColors, font: string, name: string) =>
  `${HEAD}<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="${name}"><a:themeElements><a:clrScheme name="${name}"><a:dk1><a:srgbClr val="${colors.text}"/></a:dk1><a:lt1><a:srgbClr val="${colors.background}"/></a:lt1><a:dk2><a:srgbClr val="${colors.muted}"/></a:dk2><a:lt2><a:srgbClr val="${colors.surface}"/></a:lt2><a:accent1><a:srgbClr val="${colors.accent}"/></a:accent1>${["ED7D31", "A5A5A5", "FFC000", "5B9BD5", "70AD47"].map((stock, at) => `<a:accent${at + 2}><a:srgbClr val="${colors.series?.[at + 1] ?? stock}"/></a:accent${at + 2}>`).join("")}<a:hlink><a:srgbClr val="${colors.accent}"/></a:hlink><a:folHlink><a:srgbClr val="${colors.muted}"/></a:folHlink></a:clrScheme><a:fontScheme name="${name}"><a:majorFont><a:latin typeface="${esc(font)}"/><a:ea typeface=""/><a:cs typeface=""/></a:majorFont><a:minorFont><a:latin typeface="${esc(font)}"/><a:ea typeface=""/><a:cs typeface=""/></a:minorFont></a:fontScheme><a:fmtScheme name="${name}"><a:fillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:fillStyleLst><a:lnStyleLst><a:ln w="6350"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="12700"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="19050"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln></a:lnStyleLst><a:effectStyleLst><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle></a:effectStyleLst><a:bgFillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:bgFillStyleLst></a:fmtScheme></a:themeElements></a:theme>`;

/**
 * What makes shapes come one step at a time in a slide show: each step a click, on which its shapes appear
 * together. Nothing for a slide with no steps.
 */
function timing(steps: number[][]): string {
  if (steps.length === 0) return "";
  let id = 3;
  const appear = (shape: number, first: boolean) =>
    `<p:par><p:cTn id="${id++}" presetID="1" presetClass="entr" presetSubtype="0" fill="hold" nodeType="${first ? "clickEffect" : "withEffect"}"><p:stCondLst><p:cond delay="0"/></p:stCondLst><p:childTnLst><p:set><p:cBhvr><p:cTn id="${id++}" dur="1" fill="hold"><p:stCondLst><p:cond delay="0"/></p:stCondLst></p:cTn><p:tgtEl><p:spTgt spid="${shape}"/></p:tgtEl><p:attrNameLst><p:attrName>style.visibility</p:attrName></p:attrNameLst></p:cBhvr><p:to><p:strVal val="visible"/></p:to></p:set></p:childTnLst></p:cTn></p:par>`;
  const clicks = steps
    .map((shapes) => {
      const outer = id++;
      const inner = id++;
      return `<p:par><p:cTn id="${outer}" fill="hold"><p:stCondLst><p:cond delay="indefinite"/></p:stCondLst><p:childTnLst><p:par><p:cTn id="${inner}" fill="hold"><p:stCondLst><p:cond delay="0"/></p:stCondLst><p:childTnLst>${shapes.map((shape, at) => appear(shape, at === 0)).join("")}</p:childTnLst></p:cTn></p:par></p:childTnLst></p:cTn></p:par>`;
    })
    .join("");
  return `<p:timing><p:tnLst><p:par><p:cTn id="1" dur="indefinite" restart="never" nodeType="tmRoot"><p:childTnLst><p:seq concurrent="1" nextAc="seek"><p:cTn id="2" dur="indefinite" nodeType="mainSeq"><p:childTnLst>${clicks}</p:childTnLst></p:cTn><p:prevCondLst><p:cond evt="onPrev" delay="0"><p:tgtEl><p:sldTgt/></p:tgtEl></p:cond></p:prevCondLst><p:nextCondLst><p:cond evt="onNext" delay="0"><p:tgtEl><p:sldTgt/></p:tgtEl></p:cond></p:nextCondLst></p:seq></p:childTnLst></p:cTn></p:par></p:tnLst></p:timing>`;
}

/** The names of the things a person reads in the file's selection pane. */
const NAMES: Record<string, string> = { title: "Title", words: "Text", section: "Section", picture: "Picture" };

/**
 * Writes a deck as a PowerPoint file. A slide in a fixed layout is written as the editor draws it; a free slide as
 * it is arranged. The answer says what is in the file as a picture of itself and what only as an outline.
 */
export async function deckToPptx(deck: DeckDocument, catalog: Catalog, options: PptxOptions = {}): Promise<PptxResult> {
  const colors = { ...LIGHT, ...options.colors };
  const writer = new Writer(colors, options.font ?? "Arial");
  const size = deckCanvasSize(deck);
  const pictured: PptxResult["pictured"] = [];
  const tabled: PptxResult["tabled"] = [];
  const charted: PptxResult["charted"] = [];
  const u = size.width / 100;
  const asOf = options.dataAsOf && !Number.isNaN(Date.parse(options.dataAsOf)) ? `Data as of ${new Date(options.dataAsOf).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}` : undefined;
  const footer = [deck.look?.footer, asOf].filter(Boolean).join(" \u00B7 ");
  const leftOut: PptxLeftOut[] = [];
  const loaded = new Map<string, Promise<PptxPicture | undefined>>();
  const image = (name: string) => {
    if (!loaded.has(name)) loaded.set(name, Promise.resolve(options.image?.(name)).catch(() => undefined));
    return loaded.get(name)!;
  };

  const slides: { xml: string; pictures: SlideParts["pictures"]; charts: SlideParts["charts"]; notes?: string }[] = [];
  for (const given of deck.slides) {
    const slide: DeckFreeSlide = isFreeSlide(given) ? given : { id: given.id, layout: "free", title: given.title, canvas: slideCanvas(given, deck, catalog), ...(slideBuild(given) ? { build: slideBuild(given)! } : {}) };
    // The shapes each item is written as, by their ids: what comes on a step is named by them.
    const shapesOf = new Map<string, number[]>();
    const parts = new Map(slide.canvas.components.map((part) => [part.id, part]));
    const into: SlideParts = { shapes: [], pictures: [], charts: [] };
    // A slide set apart is written in its own colours, with its own background.
    writer.colors = given.tone === "accent" ? accentSlideColors(colors) : colors;
    for (const item of slide.canvas.items) {
      const part = parts.get(item.id);
      if (!part) continue;
      const first = writer.peek();
      const written = () => shapesOf.set(item.id, Array.from({ length: writer.peek() - first }, (_, at) => first + at));
      const scale = item.scale ?? 1;
      const box: Box = { x: item.x, y: item.y, w: item.w, h: item.h };
      const name = NAMES[item.id] ?? `${part.component} ${item.id}`;
      const outline = (why: string, label: string) => {
        leftOut.push({ slide: slide.id, item: item.id, component: part.component, why });
        into.shapes.push(writer.card(box, name, 1, true), writer.words({ x: box.x + 12, y: box.y + 8, w: Math.max(1, box.w - 24), h: Math.max(1, box.h - 16) }, `${name} (not exported)`, [{ runs: [{ text: label }], size: 12, color: "muted" }], 1));
      };
      if (part.component === "Image") {
        const shows = said(part.alt);
        const found = await image(said(part.src));
        if (found) into.shapes.push(writer.picture(box, name, shows, found, part.fit === "cover" ? "cover" : "contain", into));
        else outline("The host gave no bytes for this picture.", shows || `Picture: ${said(part.src)}`);
        written();
        continue;
      }
      // A line between things.
      if (part.component === "Divider") {
        into.shapes.push(writer.rule(box, name, part.axis === "vertical"));
        written();
        continue;
      }
      // Words side by side (a row, or a card that holds one): each child's words in its share of the width, as the
      // page sets them out. Only where every child is words; anything else in the row leaves it to the outline below.
      const row = part.component === "Card" && typeof part.child === "string" ? parts.get(part.child) : part;
      const across = row?.component === "Row" ? rowWords(row, parts) : undefined;
      if (across) {
        const carded = part.component === "Card";
        const pad = carded ? 16 * scale : 0;
        const gap = (typeof row!.gap === "number" ? row!.gap * 4 : row!.gap === "none" ? 0 : 16) * scale;
        if (carded) into.shapes.push(writer.card(box, name, scale, false, part.tone));
        const room = Math.max(1, box.w - 2 * pad - gap * (across.length - 1));
        const whole = across.reduce((sum, each) => sum + each.share, 0);
        let x = box.x + pad;
        across.forEach((each, at) => {
          const w = (room * each.share) / whole;
          into.shapes.push(writer.words({ x, y: box.y + pad, w: Math.max(1, w), h: Math.max(1, box.h - 2 * pad) }, `${name} text ${at + 1}`, each.words, scale, row!.align === "center"));
          x += w + gap;
        });
        written();
        continue;
      }
      // A card or a number tile: its box, and its words inside its padding.
      const boxed = part.component === "Card" || part.component === "Stat";
      const words = part.component === "Card" ? (typeof part.child === "string" ? wordsOf(part.child, parts) : undefined) : wordsOf(item.id, parts);
      if (words) {
        const pad = boxed ? 16 * scale : 0;
        if (boxed) into.shapes.push(writer.card(box, name, scale, false, part.component === "Card" ? part.tone : undefined));
        // A tile's figure is one number, and PowerPoint's fonts are wider than the page's: where it would not fit
        // on a line it is set smaller, never broken ("$7.28" over "M").
        if (part.component === "Stat" && words[1]) {
          const fits = Math.floor((box.w - 2 * pad) / (Math.max(1, said(part.value).length) * 0.66 * scale));
          words[1] = { ...words[1], size: Math.max(12, Math.min(words[1].size, fits)) };
        }
        into.shapes.push(writer.words({ x: box.x + pad, y: box.y + pad, w: Math.max(1, box.w - 2 * pad), h: Math.max(1, box.h - 2 * pad) }, boxed ? `${name} text` : name, words, scale));
        written();
        continue;
      }
      // A table written with its rows: a table in PowerPoint, with as many rows as its box holds.
      const own = /Table/.test(part.component) ? writtenRows(part) : undefined;
      if (own && own.rows.length > 0) {
        const columns = own.columns.slice(0, 8);
        const room = Math.max(1, Math.floor(box.h / (24 * scale)) - 1);
        into.shapes.push(writer.table(box, name, columns, own.rows.slice(0, room), scale, true));
        tabled.push({ slide: slide.id, item: item.id, component: part.component, rows: Math.min(own.rows.length, room), of: own.rows.length });
        written();
        continue;
      }
      // A table of the host's data, where the host answers with its rows: a table in PowerPoint.
      if (options.rows && typeof part.sql === "string" && typeof part.sourceId === "string" && /Grid|Table/.test(part.component) && !Array.isArray(part.y)) {
        const rows = await Promise.resolve(options.rows(part.sourceId, part.sql)).catch(() => undefined);
        if (rows && rows.length > 0) {
          const named = Array.isArray(part.columns) ? (part.columns as unknown[]).flatMap((each) => (typeof each === "string" ? [each] : each && typeof each === "object" && typeof (each as { column?: unknown }).column === "string" ? [(each as { column: string }).column] : [])) : [];
          // A grid's own columns: the order it asks for, then the rest as the query gives them, without the hidden.
          const asked = part.columns && typeof part.columns === "object" && !Array.isArray(part.columns) ? (part.columns as { order?: unknown; hidden?: unknown; labels?: unknown; widths?: unknown }) : {};
          const strings = (value: unknown) => (Array.isArray(value) ? value.filter((each): each is string => typeof each === "string") : []);
          const record = <T,>(value: unknown, is: (each: unknown) => each is T) => Object.fromEntries(Object.entries(value && typeof value === "object" ? value : {}).filter((entry): entry is [string, T] => is(entry[1])));
          const all = Object.keys(rows[0]!);
          const hidden = new Set(strings(asked.hidden));
          const ordered = [...new Set([...strings(asked.order).filter((column) => all.includes(column)), ...all])].filter((column) => !hidden.has(column));
          const columns = (named.length > 0 ? named.filter((column) => column in rows[0]!) : ordered).slice(0, 8);
          const room = Math.max(1, Math.floor(box.h / (24 * scale)) - 1);
          if (columns.length > 0) {
            into.shapes.push(writer.table(
                box,
                name,
                columns,
                rows.slice(0, room),
                scale,
                false,
                record(asked.labels, (each): each is string => typeof each === "string"),
                record(asked.widths, (each): each is number => typeof each === "number"),
              ),
            );
            tabled.push({ slide: slide.id, item: item.id, component: part.component, rows: Math.min(rows.length, room), of: rows.length });
            written();
            continue;
          }
        }
      }
      // A chart of the host's data, where it has a plain form: a chart in PowerPoint, with its numbers.
      if (options.rows && options.charts !== "pictures" && part.component === "Chart" && typeof part.sql === "string" && typeof part.sourceId === "string") {
        const rows = await Promise.resolve(options.rows(part.sourceId, part.sql)).catch(() => undefined);
        const data = rows ? officeChartData(part, rows) : undefined;
        if (data && !("why" in data)) {
          into.shapes.push(writer.chart(box, name, data, scale, into));
          charted.push({ slide: slide.id, item: item.id, component: part.component });
          written();
          continue;
        }
      }
      const shot = await Promise.resolve(options.snapshot?.(slide, item.id)).catch(() => undefined);
      if (shot) {
        pictured.push({ slide: slide.id, item: item.id, component: part.component });
        into.shapes.push(writer.picture(box, name, said(part.title) || name, shot, "contain", into));
      } else outline(options.snapshot ? "No picture of it could be taken." : "It has no shape in PowerPoint, and the host takes no pictures.", `${part.component}${said(part.title) ? `: ${said(part.title)}` : ""} (not exported)`);
      written();
    }
    // What every slide carries at its foot, where the deck draws it: the logo, the footer, the slide's number.
    const footY = size.height - 0.5 * u;
    let footX = 2.6 * u;
    if (deck.look?.logo) {
      const logo = await image(deck.look.logo.src);
      if (logo) {
        const h = 2.2 * u;
        const w = logo.width && logo.height ? (h * logo.width) / logo.height : h;
        into.shapes.push(writer.picture({ x: footX, y: footY - h, w, h }, "Logo", deck.look.logo.alt, logo, "fill", into));
        footX += w + 1.2 * u;
      }
    }
    const footSize = Math.max(8, 1.05 * u);
    if (footer) into.shapes.push(writer.words({ x: footX, y: footY - footSize * 1.5, w: Math.max(1, size.width - footX - 8 * u), h: footSize * 1.5 }, "Footer", [{ runs: [{ text: footer }], size: footSize, color: "muted", line: 1.4 }], 1));
    if (deck.look?.numbers) into.shapes.push(writer.words({ x: size.width - 8 * u, y: footY - footSize * 1.5, w: 5.4 * u, h: footSize * 1.5 }, "Slide number", [{ runs: [{ text: String(slides.length + 1) }], size: footSize, color: "muted", line: 1.4, align: "r" }], 1));
    const steps = (slide.build ?? []).map((id) => shapesOf.get(id) ?? []).filter((ids) => ids.length > 0);
    slides.push({
      xml: `${HEAD}<p:sld ${NS}><p:cSld name="${esc(slide.title)}">${given.tone === "accent" ? `<p:bg><p:bgPr><a:solidFill><a:srgbClr val="${writer.colors.background}"/></a:solidFill><a:effectLst/></p:bgPr></p:bg>` : ""}<p:spTree>${TREE}${into.shapes.join("")}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr>${deck.transition === "fade" ? '<p:transition spd="med"><p:fade/></p:transition>' : ""}${timing(steps)}</p:sld>`,
      pictures: into.pictures,
      charts: into.charts,
      ...(given.notes ? { notes: given.notes } : {}),
    });
  }

  const files = writer.files;
  const add = (name: string, text: string) => files.push([name, text]);
  const noted = slides.some((slide) => slide.notes);
  add(
    "[Content_Types].xml",
    `${HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="jpg" ContentType="image/jpeg"/><Default Extension="gif" ContentType="image/gif"/><Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/><Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideMaster+xml"/><Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideLayout+xml"/><Override PartName="/ppt/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/>${
      noted ? '<Override PartName="/ppt/notesMasters/notesMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.notesMaster+xml"/><Override PartName="/ppt/theme/theme2.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/>' : ""
    }${slides
      .map(
        (slide, index) =>
          `<Override PartName="/ppt/slides/slide${index + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>${slide.notes ? `<Override PartName="/ppt/notesSlides/notesSlide${index + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.notesSlide+xml"/>` : ""}`,
      )
      .join("")}${
      writer.charts > 0 ? `<Default Extension="xlsx" ContentType="${OFFICE_WORKBOOK_TYPE}"/>${Array.from({ length: writer.charts }, (_, at) => `<Override PartName="/ppt/charts/chart${at + 1}.xml" ContentType="${OFFICE_CHART_TYPE}"/>`).join("")}` : ""
    }<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>`,
  );
  add("_rels/.rels", `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="ppt/presentation.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`);
  add("docProps/core.xml", `${HEAD}<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>${esc(deck.title)}</dc:title></cp:coreProperties>`);
  add(
    "ppt/presentation.xml",
    `${HEAD}<p:presentation ${NS}><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst>${noted ? '<p:notesMasterIdLst><p:notesMasterId r:id="rId3"/></p:notesMasterIdLst>' : ""}<p:sldIdLst>${slides.map((_, index) => `<p:sldId id="${256 + index}" r:id="rId${index + 10}"/>`).join("")}</p:sldIdLst><p:sldSz cx="${emu(size.width)}" cy="${emu(size.height)}"/><p:notesSz cx="6858000" cy="9144000"/></p:presentation>`,
  );
  add(
    "ppt/_rels/presentation.xml.rels",
    rels([["rId1", "slideMaster", "slideMasters/slideMaster1.xml"], ["rId2", "theme", "theme/theme1.xml"], ...(noted ? [["rId3", "notesMaster", "notesMasters/notesMaster1.xml"] as [string, string, string]] : []), ...slides.map((_, index): [string, string, string] => [`rId${index + 10}`, "slide", `slides/slide${index + 1}.xml`])]),
  );
  add("ppt/theme/theme1.xml", theme(colors, writer.font, "Surfaces"));
  add(
    "ppt/slideMasters/slideMaster1.xml",
    `${HEAD}<p:sldMaster ${NS}><p:cSld><p:bg><p:bgPr><a:solidFill><a:srgbClr val="${colors.background}"/></a:solidFill><a:effectLst/></p:bgPr></p:bg><p:spTree>${TREE}</p:spTree></p:cSld>${MAP}<p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst><p:txStyles><p:titleStyle/><p:bodyStyle/><p:otherStyle/></p:txStyles></p:sldMaster>`,
  );
  add("ppt/slideMasters/_rels/slideMaster1.xml.rels", rels([["rId1", "slideLayout", "../slideLayouts/slideLayout1.xml"], ["rId2", "theme", "../theme/theme1.xml"]]));
  add("ppt/slideLayouts/slideLayout1.xml", `${HEAD}<p:sldLayout ${NS} type="blank" preserve="1"><p:cSld name="Blank"><p:spTree>${TREE}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>`);
  add("ppt/slideLayouts/_rels/slideLayout1.xml.rels", rels([["rId1", "slideMaster", "../slideMasters/slideMaster1.xml"]]));
  if (noted) {
    add("ppt/theme/theme2.xml", theme(LIGHT, writer.font, "Notes"));
    add("ppt/notesMasters/notesMaster1.xml", `${HEAD}<p:notesMaster ${NS}><p:cSld><p:bg><p:bgPr><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill><a:effectLst/></p:bgPr></p:bg><p:spTree>${TREE}</p:spTree></p:cSld>${MAP}</p:notesMaster>`);
    add("ppt/notesMasters/_rels/notesMaster1.xml.rels", rels([["rId1", "theme", "../theme/theme2.xml"]]));
  }
  slides.forEach((slide, index) => {
    const n = index + 1;
    add(`ppt/slides/slide${n}.xml`, slide.xml);
    add(`ppt/slides/_rels/slide${n}.xml.rels`, rels([["rId1", "slideLayout", "../slideLayouts/slideLayout1.xml"], ...(slide.notes ? [["rId2", "notesSlide", `../notesSlides/notesSlide${n}.xml`] as [string, string, string]] : []), ...slide.charts.map(({ rel, file }): [string, string, string] => [rel, "chart", `../charts/${file}`]), ...slide.pictures.map(({ rel, file }): [string, string, string] => [rel, "image", `../media/${file}`])]));
    if (!slide.notes) return;
    const said = slide.notes
      .split("\n")
      .map((line) => `<a:p><a:r><a:rPr lang="en-US" dirty="0"/><a:t>${esc(line)}</a:t></a:r></a:p>`)
      .join("");
    add(
      `ppt/notesSlides/notesSlide${n}.xml`,
      `${HEAD}<p:notes ${NS}><p:cSld><p:spTree>${TREE}<p:sp><p:nvSpPr><p:cNvPr id="2" name="Slide Image"/><p:cNvSpPr><a:spLocks noGrp="1" noRot="1" noChangeAspect="1"/></p:cNvSpPr><p:nvPr><p:ph type="sldImg"/></p:nvPr></p:nvSpPr><p:spPr><a:xfrm><a:off x="685800" y="1143000"/><a:ext cx="5486400" cy="3086100"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:sp><p:sp><p:nvSpPr><p:cNvPr id="3" name="Notes"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph type="body" idx="1"/></p:nvPr></p:nvSpPr><p:spPr><a:xfrm><a:off x="685800" y="4400550"/><a:ext cx="5486400" cy="3600450"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr><p:txBody><a:bodyPr/><a:lstStyle/>${said}</p:txBody></p:sp></p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:notes>`,
    );
    add(`ppt/notesSlides/_rels/notesSlide${n}.xml.rels`, rels([["rId1", "notesMaster", "../notesMasters/notesMaster1.xml"], ["rId2", "slide", `../slides/slide${n}.xml`]]));
  });
  // The list of what is in the file comes first, as programs that read one expect.
  files.sort(([a], [b]) => Number(b === "[Content_Types].xml") - Number(a === "[Content_Types].xml"));
  return { file: zip(files), pictured, charted, tabled, leftOut };
}

const CRC = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();
function crc32(bytes: Uint8Array) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC[(c ^ bytes[i]!) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** A zip of files as they are, none compressed: pictures already are, and the rest is small. */
export function zip(files: readonly [name: string, content: Uint8Array | string][]): Uint8Array {
  const encoder = new TextEncoder();
  const entries = files.map(([name, content]) => ({ name: encoder.encode(name), bytes: typeof content === "string" ? encoder.encode(content) : content }));
  const total = entries.reduce((sum, entry) => sum + 30 + 46 + 2 * entry.name.length + entry.bytes.length, 22);
  const out = new Uint8Array(total);
  const view = new DataView(out.buffer);
  let at = 0;
  const central: { offset: number; crc: number; entry: (typeof entries)[number] }[] = [];
  // 1 January 2024, so the same deck is the same file whenever it is written.
  const DATE = ((2024 - 1980) << 9) | (1 << 5) | 1;
  for (const entry of entries) {
    const crc = crc32(entry.bytes);
    central.push({ offset: at, crc, entry });
    view.setUint32(at, 0x04034b50, true);
    view.setUint16(at + 4, 20, true);
    view.setUint16(at + 6, 0x0800, true);
    view.setUint16(at + 8, 0, true);
    view.setUint16(at + 10, 0, true);
    view.setUint16(at + 12, DATE, true);
    view.setUint32(at + 14, crc, true);
    view.setUint32(at + 18, entry.bytes.length, true);
    view.setUint32(at + 22, entry.bytes.length, true);
    view.setUint16(at + 26, entry.name.length, true);
    view.setUint16(at + 28, 0, true);
    out.set(entry.name, at + 30);
    out.set(entry.bytes, at + 30 + entry.name.length);
    at += 30 + entry.name.length + entry.bytes.length;
  }
  const start = at;
  for (const { offset, crc, entry } of central) {
    view.setUint32(at, 0x02014b50, true);
    view.setUint16(at + 4, 20, true);
    view.setUint16(at + 6, 20, true);
    view.setUint16(at + 8, 0x0800, true);
    view.setUint16(at + 10, 0, true);
    view.setUint16(at + 12, 0, true);
    view.setUint16(at + 14, DATE, true);
    view.setUint32(at + 16, crc, true);
    view.setUint32(at + 20, entry.bytes.length, true);
    view.setUint32(at + 24, entry.bytes.length, true);
    view.setUint16(at + 28, entry.name.length, true);
    view.setUint32(at + 42, offset, true);
    out.set(entry.name, at + 46);
    at += 46 + entry.name.length;
  }
  view.setUint32(at, 0x06054b50, true);
  view.setUint16(at + 8, entries.length, true);
  view.setUint16(at + 10, entries.length, true);
  view.setUint32(at + 12, at - start, true);
  view.setUint32(at + 16, start, true);
  return out;
}

/*
 * For a host in a browser. Nothing above needs these; a host elsewhere reads its pictures its own way.
 */

/** A picture at an address this page can fetch (a `data:` one too), ready for the file. What PowerPoint cannot read (WebP, SVG) is redrawn as PNG. */
export async function pptxPictureFrom(address: string): Promise<PptxPicture | undefined> {
  const answer = await fetch(address);
  if (!answer.ok) return undefined;
  const blob = await answer.blob();
  const bitmap = await createImageBitmap(blob);
  const { width, height } = bitmap;
  const type = blob.type === "image/png" ? "png" : blob.type === "image/jpeg" ? "jpeg" : blob.type === "image/gif" ? "gif" : undefined;
  if (type) return { bytes: new Uint8Array(await blob.arrayBuffer()), type, width, height };
  const canvas = Object.assign(document.createElement("canvas"), { width, height });
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0);
  return pptxPictureOf(canvas);
}

/** What a `<canvas>` shows, as a PNG for the file. */
export async function pptxPictureOf(canvas: HTMLCanvasElement): Promise<PptxPicture | undefined> {
  if (!canvas.width || !canvas.height) return undefined;
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/png"));
  return blob ? { bytes: new Uint8Array(await blob.arrayBuffer()), type: "png", width: canvas.width, height: canvas.height } : undefined;
}

/** The colours an element is drawn in here, for the file: the theme and the mode a person is looking at. */
export function pptxColorsOf(element: Element): PptxColors {
  const style = getComputedStyle(element);
  const canvas = Object.assign(document.createElement("canvas"), { width: 1, height: 1 });
  const paint = canvas.getContext("2d", { willReadFrequently: true })!;
  const hex = (name: string, otherwise: string) => {
    const value = style.getPropertyValue(name).trim();
    if (!value) return otherwise;
    // Whatever way the colour is written, the browser paints it and says what it painted.
    paint.clearRect(0, 0, 1, 1);
    paint.fillStyle = "#000";
    paint.fillStyle = value;
    paint.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = paint.getImageData(0, 0, 1, 1).data;
    return a ? [r, g, b].map((part) => part!.toString(16).padStart(2, "0")).join("").toUpperCase() : otherwise;
  };
  return {
    background: hex("--sf-color-bg", LIGHT.background),
    text: hex("--sf-color-text", LIGHT.text),
    muted: hex("--sf-color-muted", LIGHT.muted),
    accent: hex("--sf-color-accent-text", LIGHT.accent),
    accentFill: hex("--sf-color-accent", LIGHT.accent),
    onAccent: hex("--sf-color-on-accent", LIGHT.background),
    surface: hex("--sf-color-surface", LIGHT.surface),
    border: hex("--sf-color-border", LIGHT.border),
  };
}

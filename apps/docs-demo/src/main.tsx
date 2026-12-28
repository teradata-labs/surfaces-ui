import "@surfaces-ui/components/styles.css";
import { Button, DataSourceProvider, SurfacesText, ThemeProvider } from "@surfaces-ui/components";
import { collect, memoryDataSource, pageDataSource, toRows } from "@surfaces-ui/data";
import { type CanvasDocument, DECK_PACKAGE_FORMAT, DECK_PACKAGE_VERSION, type DeckDocument, type DeckPackage, type DocumentData, type PageDocument, documentDataAsOf, documentTables, parseDocumentData, analyticsCatalog, canvasFromPage, canvasItemSurface, deckImageNames, deckPackageAddress, emptyCanvas, pageSurface, parseCanvas, parseDeck, parseDeckPackage, parseReport, parseReportPackage, REPORT_PACKAGE_FORMAT, REPORT_PACKAGE_VERSION, type ReportDocument, type ReportPackage, reportImageNames, reportPackageAddress, validateCanvas, validateDeck, validatePage, validateReport } from "@surfaces-ui/spec";
import { CanvasEditor, type DeckAsk, DeckEditor, DeckView, ReportEditor, ReportView, SurfaceView, analyticsRenderers, slideCanvas, snapshotCanvasItem, snapshotReportFigure } from "@surfaces-ui/spec/react";
import { DOCX_TYPE, reportToDocx } from "@surfaces-ui/spec/docx";
import { HTML_TYPE, reportToHtml } from "@surfaces-ui/spec/html";
import { MARKDOWN_TYPE, reportToMarkdown } from "@surfaces-ui/spec/markdown";
import { PPTX_TYPE, deckToPptx, pptxColorsOf, pptxPictureFrom, zip } from "@surfaces-ui/spec/pptx";
import { defaultTheme } from "@surfaces-ui/tokens";
import { type ReactNode, StrictMode, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";

interface Story {
  deck: DeckDocument;
  images: Record<string, { address: string; shows: string }>;
  tables: Record<string, unknown>;
  /** When the tables' rows were saved. */
  asOf?: string;
  /** The rows kept with the documents, each table with where it came from and the steps that shape it. `tables` and `asOf` are read from it. */
  data?: DocumentData;
}
const DATA = "docs-demo-data-v1";
/** The tables the file of the story came with: what the stand-in warehouse answers with. */
let FILE_TABLES: Record<string, Record<string, unknown>[]> = {};
/** A story reading some data: its tables are the data's, shaped by their steps. */
function withData(story: Story, data: DocumentData): Story {
  const asOf = documentDataAsOf(data);
  const { asOf: _was, ...rest } = story;
  return { ...rest, data, tables: documentTables(data), ...(asOf ? { asOf } : {}) };
}
/** The story as it starts: the data kept in this browser, or the file's own tables, each said to come from the stand-in warehouse. */
function startStory(story: Story): Story {
  FILE_TABLES = story.tables as Record<string, Record<string, unknown>[]>;
  try {
    const kept = parseDocumentData(JSON.parse(localStorage.getItem(DATA) ?? "null"));
    if ("data" in kept && Object.keys(story.tables).every((name) => kept.data.tables[name])) return withData(story, kept.data);
  } catch {
    /* Start from the file's tables. */
  }
  return withData(story, { tables: Object.fromEntries(Object.entries(story.tables).map(([name, rows]) => [name, { rows: rows as Record<string, unknown>[], ...(story.asOf ? { asOf: story.asOf } : {}), from: { sourceId: "warehouse", sql: `SELECT * FROM ${name}` } }])) });
}
function keepData(data: DocumentData) {
  try {
    localStorage.setItem(DATA, JSON.stringify(data));
  } catch {
    /* Too large for this browser to keep: it lasts while the page is open. */
  }
}

/**
 * A stand-in for a warehouse, so that reading from a source and refreshing can be tried with no database: sample
 * rows held in this page. `factors` is the story's own table; `stays_by_payer` is made-up, to total and work out.
 */
const SOURCES = [{ id: "warehouse", label: "Stand-in warehouse (sample rows)" }];
const SAMPLE_STAYS = [
  { payer: "Medicare", ward: "Cardiology", stays: 1840, readmitted: 331 },
  { payer: "Medicare", ward: "General medicine", stays: 2610, readmitted: 548 },
  { payer: "Medicaid", ward: "Cardiology", stays: 720, readmitted: 229 },
  { payer: "Medicaid", ward: "General medicine", stays: 1310, readmitted: 429 },
  { payer: "Commercial", ward: "Cardiology", stays: 980, readmitted: 137 },
  { payer: "Commercial", ward: "General medicine", stays: 1450, readmitted: 218 },
  { payer: "Uninsured", ward: "General medicine", stays: 410, readmitted: 124 },
];
function standIn() {
  const warehouse = memoryDataSource({ sourceId: "warehouse", tables: { ...FILE_TABLES, stays_by_payer: SAMPLE_STAYS } });
  return async (sourceId: string, sql: string) => {
    if (sourceId !== "warehouse") throw new Error(`This page has no source "${sourceId}".`);
    const rows = toRows((await collect(warehouse.execute({ query: { baseSql: sql }, sourceId } as never))).table);
    // What a browser can keep: a large whole number as a number, a date as text.
    return rows.map((row) => Object.fromEntries(Object.entries(row).map(([name, value]) => [name, typeof value === "bigint" ? Number(value) : value instanceof Date ? value.toISOString() : value])));
  };
}
/** What an editor needs to manage the story's data. */
const dataProps = (story: Story, onData: (data: DocumentData) => void) => ({ data: story.data ?? { tables: {} }, onData, sources: SOURCES, runQuery: standIn() });

/** Holds the story's data for a page that edits it, and gives what is drawn inside a source over it. */
function Held({ story: given, children }: { story: Story; children(story: Story, onData: (data: DocumentData) => void): ReactNode }) {
  const [story, setStory] = useState(given);
  const source = useRef<ReturnType<typeof pageDataSource>>(undefined);
  const sourceFor = useRef<unknown>(undefined);
  if (sourceFor.current !== story.tables) {
    sourceFor.current = story.tables;
    source.current = pageDataSource({ tables: story.tables });
  }
  const onData = (data: DocumentData) => {
    keepData(data);
    setStory((now) => withData(now, data));
  };
  return <DataSourceProvider dataSource={source.current!}>{children(story, onData)}</DataSourceProvider>;
}
/** The story's tables as the editor's panel needs them: where each is, its name, and its columns from its first row. */
const tablesOf = (story: Story) =>
  Object.entries(story.tables).map(([name, rows]) => ({
    source: "page",
    name,
    columns: [...new Set((Array.isArray(rows) ? (rows as Record<string, unknown>[]) : []).flatMap((row) => Object.keys(row)))].map((column) => ({ name: column, numeric: (rows as Record<string, unknown>[]).every((row) => row[column] == null || typeof row[column] === "number") })),
  }));
const KEY = "docs-demo-deck-v2";
const PICTURES = "docs-demo-deck-pictures-v1";
type Pictures = Record<string, { address: string; shows: string }>;

/** A picture from a file as an address this page can keep: drawn no larger than 1920 across, so a screenshot is a few hundred kilobytes. */
async function shrink(file: File): Promise<{ address: string; width: number; height: number }> {
  if (!/^image\/(png|jpeg|webp|gif)$/.test(file.type)) throw new Error("Choose a PNG, JPEG, WebP or GIF picture.");
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 1920 / Math.max(bitmap.width, bitmap.height));
  const canvas = Object.assign(document.createElement("canvas"), { width: Math.round(bitmap.width * scale), height: Math.round(bitmap.height * scale) });
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return { address: canvas.toDataURL(file.type === "image/png" ? "image/png" : "image/jpeg", 0.88), width: canvas.width, height: canvas.height };
}

const SAMPLE: PageDocument = {
  id: "readmissions",
  title: "Readmissions, as a page",
  catalogId: analyticsCatalog.id,
  components: [
    { id: "root", component: "Column", children: ["title", "numbers", "main"] },
    { id: "title", component: "Text", text: "30-day diabetic readmissions", variant: "h2" },
    { id: "numbers", component: "Grid", columns: 4, children: ["s1", "s2", "s3", "s4"] },
    { id: "s1", component: "Stat", label: "30-day readmission rate", value: "21.6%" },
    { id: "s2", component: "Stat", label: "Stays with a full 30-day window", value: "24,220" },
    { id: "s3", component: "Stat", label: "Readmissions", value: "5,223" },
    { id: "s4", component: "Stat", label: "Stays with a 7-day follow-up", value: "47.9%" },
    { id: "main", component: "Row", widths: [2, 1], children: ["chart", "why"] },
    { id: "chart", component: "Chart", sourceId: "page", sql: "SELECT * FROM factors", type: "bar", x: "factor", y: [{ column: "rate", aggregate: "sum", label: "Readmitted within 30 days (%)" }], height: 260 },
    { id: "why", component: "Markdown", text: "**What raises the odds most**\n\n- Leaving against medical advice: 4.15 times\n- Cannot afford diabetes medication: 2.03 times\n- Medicaid: 1.75 times" },
  ],
};

/** A page and a canvas of the same thing, each made from the other: the conversions, to try by hand. */
/**
 * An exploration, not part of the library: a canvas drawn on a grid of columns that collapses, to see whether free
 * placement can reflow without a person arranging each width. Items become cells of a 12-column grid from where
 * they sit; cells that share a band and overlap across are stacked in one cell. At 6 columns a quarter becomes a
 * half and anything wider takes the row; at 1 everything does. Heights are the content's own.
 */
const WIDTHS = [
  { name: "Desktop", px: 1200, cols: 12 },
  { name: "Tablet", px: 768, cols: 6 },
  { name: "Phone", px: 390, cols: 1 },
] as const;

function reflowCells(canvas: CanvasDocument) {
  const items = [...canvas.items].sort((a, b) => a.y - b.y || a.x - b.x);
  // Bands: items whose heights overlap by more than half of the shorter one read as one row.
  const bands: { top: number; bottom: number; items: typeof items }[] = [];
  for (const item of items) {
    const band = bands.at(-1);
    const overlap = band ? Math.min(band.bottom, item.y + item.h) - Math.max(band.top, item.y) : 0;
    if (band && overlap > Math.min(item.h, band.bottom - band.top) / 2) {
      band.items.push(item);
      band.bottom = Math.max(band.bottom, item.y + item.h);
    } else bands.push({ top: item.y, bottom: item.y + item.h, items: [item] });
  }
  const used = { left: Math.min(...items.map((item) => item.x)), right: Math.max(...items.map((item) => item.x + item.w)) };
  // Cells: in a band, items that overlap across are one stack.
  return bands.flatMap((band, row) => {
    const cells: { left: number; right: number; items: typeof items }[] = [];
    for (const item of [...band.items].sort((a, b) => a.x - b.x || a.y - b.y)) {
      const cell = cells.find((each) => item.x < each.right && item.x + item.w > each.left);
      if (cell) {
        cell.items.push(item);
        cell.left = Math.min(cell.left, item.x);
        cell.right = Math.max(cell.right, item.x + item.w);
      } else cells.push({ left: item.x, right: item.x + item.w, items: [item] });
    }
    return cells.map((cell) => {
      // Columns are counted across what is used, not the whole board, so its margins are not columns. Both edges
      // are rounded, and the span is what lies between them: neighbours that touch do not overlap.
      const start = Math.min(11, Math.round(((cell.left - used.left) / (used.right - used.left)) * 12));
      const end = Math.max(start + 1, Math.min(12, Math.round(((cell.right - used.left) / (used.right - used.left)) * 12)));
      const span = end - start;
      return { row, start, span, items: cell.items.sort((a, b) => a.y - b.y) };
    });
  });
}

function Reflow({ canvas, cols, px, resolveImage }: { canvas: CanvasDocument; cols: 12 | 6 | 1; px: number; resolveImage?: (name: string) => string | undefined }) {
  const cells = reflowCells(canvas);
  return (
    <div style={{ overflow: "auto", padding: 24, height: "100%", boxSizing: "border-box" }}>
      <div data-reflow={cols} style={{ width: px, maxWidth: "100%", margin: "0 auto", display: "grid", gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`, gap: 16, alignItems: "start", outline: "1px dashed var(--sf-color-border)", outlineOffset: 12 }}>
        {cells.map((cell) => {
          const span = cols === 12 ? cell.span : cols === 6 ? (cell.span <= 3 ? 3 : 6) : 1;
          return (
            <div
              key={cell.items[0]!.id}
              data-cell={cell.items.map((item) => item.id).join(" ")}
              style={{ gridColumn: cols === 12 ? `${cell.start + 1} / span ${span}` : `span ${span}`, ...(cols === 12 ? { gridRow: cell.row + 1 } : {}), display: "flex", flexDirection: "column", gap: 12, minWidth: 0 }}
            >
              {cell.items.map((item) => (
                <div key={item.id} style={item.scale && item.scale !== 1 ? { zoom: item.scale } : undefined}>
                  <SurfaceView surface={canvasItemSurface(canvas, item.id)} catalog={analyticsCatalog} renderers={analyticsRenderers} {...(resolveImage ? { resolveImage } : {})} />
                </div>
              ))}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function Convert({ story: given }: { story: Story }) {
  // The deck as it is saved in this browser, where the editor has changed it; else the one in the file.
  const [story] = useState<Story>(() => {
    try {
      const text = localStorage.getItem(KEY);
      const read = text ? parseDeck(JSON.parse(text)) : undefined;
      return read && "deck" in read && validateDeck(read.deck, analyticsCatalog).length === 0 ? { ...given, deck: read.deck } : given;
    } catch {
      return given;
    }
  });
  const [width, setWidth] = useState<(typeof WIDTHS)[number] | undefined>(() => (new URLSearchParams(location.search).get("slide") ? WIDTHS[0] : undefined));
  const resolveImage = (name: string) => story.images[name]?.address;
  /** A slide of the deck as a canvas: a free slide's own, a fixed slide's as unlocking it would make. */
  const fromSlide = (id: string) => {
    const slide = story.deck.slides.find((each) => each.id === id);
    if (!slide) return setDoc({ page: SAMPLE });
    const canvas = slide.layout === "free" ? slide.canvas : slideCanvas(slide, story.deck, analyticsCatalog);
    if (canvas) setDoc({ canvas: canvas as CanvasDocument });
  };
  // Opened from the deck with a slide named: that slide, as it is saved in this browser, at desktop width.
  const asked = new URLSearchParams(location.search).get("slide") ?? "";
  const first = (() => {
    const slide = story.deck.slides.find((each) => each.id === asked);
    const canvas = slide ? (slide.layout === "free" ? slide.canvas : slideCanvas(slide, story.deck, analyticsCatalog)) : undefined;
    return canvas ? { canvas: canvas as CanvasDocument } : undefined;
  })();
  const [doc, setDoc] = useState<{ page: PageDocument } | { canvas: CanvasDocument }>(first ?? { page: SAMPLE });
  const problems = "page" in doc ? validatePage(doc.page, analyticsCatalog) : validateCanvas(doc.canvas, analyticsCatalog);
  return (
    <div className="demo">
      <header className="demo-bar">
        <strong>{"page" in doc ? "A page: it reflows to the width it has" : width ? `Reflowed on a grid of ${width.cols} column${width.cols === 1 ? "" : "s"}, ${width.px} wide (an exploration)` : "A canvas: everything stays where it is put"}</strong>
        <span className="demo-note" data-problems={problems.length}>{problems.length ? problems.map((p) => p.message).join(" ") : ""}</span>
        <span className="demo-actions">
          <Button size="sm" onClick={() => location.assign(`?edit#${encodeURIComponent(asked)}`)}>
            Back to the deck
          </Button>
          <select aria-label="What to try" defaultValue={first ? asked : ""} onChange={(event) => fromSlide(event.target.value)} style={{ maxWidth: 260 }}>
            <option value="">The sample page</option>
            {story.deck.slides.map((slide, index) => (
              <option key={slide.id} value={slide.id}>
                {index + 1}. {slide.title} ({slide.layout})
              </option>
            ))}
          </select>
          {"page" in doc ? (
            <Button size="sm" variant="primary" onClick={() => setDoc({ canvas: canvasFromPage(doc.page) })}>
              Make a canvas of this
            </Button>
          ) : (
            <>
              <Button size="sm" variant={width ? "default" : "primary"} onClick={() => setWidth(undefined)}>
                Arrange
              </Button>
              {WIDTHS.map((each) => (
                <Button key={each.name} size="sm" variant={width === each ? "primary" : "default"} onClick={() => setWidth(each)}>
                  {each.name}
                </Button>
              ))}
            </>
          )}
        </span>
      </header>
      <main className="demo-main">
        {"page" in doc ? (
          <div className="demo-page" style={{ overflow: "auto", padding: 24 }}>
            <SurfaceView surface={pageSurface(doc.page)} catalog={analyticsCatalog} renderers={analyticsRenderers} />
          </div>
        ) : width ? (
          <Reflow canvas={doc.canvas} cols={width.cols} px={width.px} resolveImage={resolveImage} />
        ) : (
          <CanvasEditor canvas={doc.canvas} onChange={(canvas) => setDoc({ canvas })} catalog={analyticsCatalog} renderers={analyticsRenderers} onPage={(page) => setDoc({ page })} height="100%" tables={tablesOf(story)} resolveImage={resolveImage} images={Object.entries(story.images).map(([name, image]) => ({ name, shows: image.shows }))} />
        )}
      </main>
    </div>
  );
}

/** A blank board and the whole catalog to drag onto it: a place to mock a screen up from real components. Kept in this browser. */
const MOCK = "docs-demo-mock-v1";
function Mock({ story, onData }: { story: Story; onData(data: DocumentData): void }) {
  const [canvas, setCanvas] = useState<CanvasDocument>(() => {
    try {
      const read = parseCanvas(JSON.parse(localStorage.getItem(MOCK) ?? "null"));
      if ("canvas" in read && validateCanvas(read.canvas, analyticsCatalog).length === 0) return read.canvas;
    } catch {
      /* Start blank. */
    }
    return emptyCanvas("mock", "Mock-up", analyticsCatalog.id, { width: 1280, height: 800 });
  });
  useEffect(() => {
    try {
      localStorage.setItem(MOCK, JSON.stringify(canvas));
    } catch {
      /* Kept only while the page is open. */
    }
  }, [canvas]);
  return (
    <div className="demo">
      <header className="demo-bar">
        <strong>Mock-up</strong>
        <span className="demo-note">Drag components from the library onto the board. Kept in this browser.</span>
        <span className="demo-actions">
          <Button size="sm" onClick={() => setCanvas(emptyCanvas("mock", "Mock-up", analyticsCatalog.id, { width: 1280, height: 800 }))}>
            Clear the board
          </Button>
          <Button size="sm" variant="primary" onClick={() => location.assign("?edit")}>
            Back to the deck
          </Button>
        </span>
      </header>
      <main className="demo-main">
        <CanvasEditor canvas={canvas} onChange={setCanvas} catalog={analyticsCatalog} renderers={analyticsRenderers} height="100%" {...dataProps(story, onData)} resolveImage={(name) => story.images[name]?.address} images={Object.entries(story.images).map(([name, image]) => ({ name, shows: image.shows }))} />
      </main>
    </div>
  );
}

/** A report to start from: the project's findings written up to be read, with a chart and a table of the story's own data. */
const REPORT = "docs-demo-report-v1";
const sampleReport = (): ReportDocument => ({
  id: "readmission-findings",
  title: "30-day diabetic readmission risk",
  subtitle: "What the first pass over Riverside Health's stays found, and what to do next",
  author: "Solutions team",
  date: "December 2026",
  catalogId: analyticsCatalog.id,
  paper: "letter",
  look: { header: "Riverside Health · Readmission risk", footer: "Draft for review", numbers: true, contents: true },
  blocks: [
    { id: "summary", kind: "heading", text: "Summary" },
    {
      id: "summary-text",
      kind: "text",
      text: "Readmission within 30 days is **not evenly spread** across diabetic stays. Five factors stand well above the rest, and four of the five are about circumstances around the stay, not the care given during it.\n\n- Leaving against medical advice carries the highest rate, at 54.4%.\n- Not being able to afford medication is second, at 35.7%.\n- Coverage matters: Medicaid (32.4%) and no insurance (30.2%) sit close together.\n- Two or more prior stays (30.7%) is the one factor already on the chart at admission.",
    },
    { id: "factors", kind: "heading", text: "The factors that stand out" },
    { id: "factors-text", kind: "text", text: "The chart ranks the five factors by the share of stays that ended in a readmission within 30 days. Each bar is a group of stays with that factor; a stay can be in more than one group." },
    { id: "factors-chart", kind: "figure", component: "rates", caption: "Share of stays readmitted within 30 days, by factor. Leaving against medical advice is far ahead of the rest." },
    { id: "factors-after", kind: "text", text: "The gap between the first bar and the others is the finding to act on first: it is one group, it is identified at discharge, and no model is needed to find it." },
    { id: "break-1", kind: "break" },
    { id: "numbers", kind: "heading", text: "The numbers", level: 2 },
    { id: "numbers-text", kind: "text", text: "The same five factors as a table, for anyone who wants to quote a figure." },
    { id: "numbers-table", kind: "figure", component: "factor-table", caption: "Readmission rate (%) by factor." },
    { id: "next", kind: "heading", text: "What to do next" },
    {
      id: "next-text",
      kind: "text",
      text: "1. Flag stays that end against medical advice for a follow-up call within 48 hours.\n2. Ask about the cost of medication at discharge, and route a *yes* to the pharmacy assistance team.\n3. Score every discharge with the model, and review the top tenth each morning.\n\nThe model's features, its validation and the tables it reads are in the project's folder.",
    },
  ],
  components: [
    { id: "rates", component: "Chart", sourceId: "page", sql: "SELECT * FROM factors", type: "bar", x: "factor", y: [{ column: "rate", aggregate: "sum", label: "Readmitted (%)" }], height: 320 },
    { id: "factor-table", component: "DataGrid", sourceId: "page", sql: "SELECT * FROM factors", height: 300 },
  ],
});

/** A report written here and read here: the editor, or with `&read` the report alone, which is what is printed. Kept in this browser. */
function Report({ story, onData }: { story: Story; onData(data: DocumentData): void }) {
  const reading = new URLSearchParams(location.search).has("read");
  const [report, setReport] = useState<ReportDocument>(() => {
    try {
      const read = parseReport(JSON.parse(localStorage.getItem(REPORT) ?? "null"));
      if ("report" in read && validateReport(read.report, analyticsCatalog).length === 0) return read.report;
    } catch {
      /* Start from the sample. */
    }
    return sampleReport();
  });
  const [note, setNote] = useState("");
  useEffect(() => {
    try {
      localStorage.setItem(REPORT, JSON.stringify(report));
    } catch {
      /* Kept only while the page is open. */
    }
  }, [report]);
  // The pictures of a report file a person opened, beside the story's own.
  const [opened, setOpened] = useState<Pictures>({});
  const pictures: Pictures = { ...story.images, ...opened };
  const resolve = (name: string) => pictures[name]?.address;
  const images = Object.entries(pictures).map(([name, image]) => ({ name, shows: image.shows }));
  const opener = useRef<HTMLInputElement>(null);
  const download = (content: BlobPart, type: string, name: string) => {
    const link = Object.assign(document.createElement("a"), { href: URL.createObjectURL(new Blob([content], { type })), download: name });
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  };
  /** The report as the library's package: the document, the pictures it names with their bytes, and the rows it reads. */
  const saveFile = async () => {
    try {
      const held: NonNullable<ReportPackage["images"]> = {};
      for (const name of reportImageNames(report)) {
        const picture = pictures[name];
        const bytes = picture ? await packed(picture.address) : undefined;
        if (picture && bytes && /^image\/(png|jpeg|gif|webp)$/.test(bytes.type)) held[name] = { shows: picture.shows, ...bytes } as NonNullable<ReportPackage["images"]>[string];
      }
      const made: ReportPackage = { format: REPORT_PACKAGE_FORMAT, version: REPORT_PACKAGE_VERSION, report, images: held, ...(story.data ? { data: story.data } : {}) };
      (window as unknown as { lastReportPackage?: unknown }).lastReportPackage = made;
      download(JSON.stringify(made), "application/json", `${report.id}.sfreport.json`);
      setNote("Saved the report file.");
    } catch (error) {
      setNote(error instanceof Error ? error.message : String(error));
    }
  };
  const openFile = async (file: File) => {
    try {
      const read = parseReportPackage(JSON.parse(await file.text()));
      if ("problems" in read) throw new Error(read.problems.map((problem) => `${problem.path}: ${problem.message}`).join(" "));
      const problems = validateReport(read.package.report, analyticsCatalog);
      if (problems.length > 0) throw new Error(problems.map((problem) => `${problem.path}: ${problem.message}`).join(" "));
      setOpened(Object.fromEntries(Object.entries(read.package.images ?? {}).map(([name, image]) => [name, { address: reportPackageAddress(read.package, name)!, shows: image.shows }])));
      if (read.package.data) onData(read.package.data);
      setReport(read.package.report);
      setNote(`Opened "${file.name}".`);
    } catch (error) {
      setNote(`Could not open it. ${error instanceof Error ? error.message : String(error)}`);
    }
  };
  const save = async (kind: "word" | "html" | "markdown") => {
    setNote(kind === "word" ? "Writing the Word file…" : kind === "html" ? "Writing the HTML file…" : "Writing the Markdown…");
    try {
      const made = await (kind === "word" ? reportToDocx : kind === "html" ? reportToHtml : reportToMarkdown)(report, analyticsCatalog, {
        image: async (name) => {
          const address = resolve(name);
          return address ? pptxPictureFrom(address) : undefined;
        },
        // A table that reads one of the story's tables whole is a table in the file; any other query is pictured.
        rows: (_source, sql) => {
          const named = /^\s*select\s+\*\s+from\s+([A-Za-z_][\w]*)\s*;?\s*$/i.exec(sql)?.[1];
          return named ? (story.tables[named] as Record<string, unknown>[] | undefined) : undefined;
        },
        snapshot: (doc, component) =>
          snapshotReportFigure(doc, component, {
            catalog: analyticsCatalog,
            renderers: analyticsRenderers,
            resolveImage: resolve,
            wrap: (node) => (
              <SurfacesText>
                <ThemeProvider initialTheme={defaultTheme} initialMode="light" storage={null} scope="scoped">
                  <DataSourceProvider dataSource={pageDataSource({ tables: story.tables })}>{node}</DataSourceProvider>
                </ThemeProvider>
              </SurfacesText>
            ),
          }),
        ...(story.asOf ? { dataAsOf: story.asOf } : {}),
      });
      const charted = "charted" in made ? made.charted : [];
      (window as unknown as { lastDocx?: unknown }).lastDocx = { bytes: made.file.length, pictured: made.pictured, charted, tabled: made.tabled, leftOut: made.leftOut, file: made.file };
      // Markdown with pictures is a folder: the text and its pictures, zipped.
      const beside = (made as { pictures?: { path: string; bytes: Uint8Array }[] }).pictures ?? [];
      if (beside.length > 0) download(zip([[`${report.id}.md`, made.file], ...beside.map((each): [string, Uint8Array] => [each.path, each.bytes])]) as BlobPart, "application/zip", `${report.id}.zip`);
      else download(made.file as BlobPart, kind === "word" ? DOCX_TYPE : kind === "html" ? HTML_TYPE : MARKDOWN_TYPE, `${report.id}.${kind === "word" ? "docx" : kind === "html" ? "html" : "md"}`);
      const kinds = { word: "Word file", html: "HTML file", markdown: "Markdown" };
      setNote(made.leftOut.length > 0 ? `Saved. ${made.leftOut.length} figure(s) are only a line in the file.` : `Saved the ${kinds[kind]}.${charted.length > 0 ? ` ${charted.length} chart(s) can be edited in Word.` : ""}`);
    } catch (error) {
      setNote(error instanceof Error ? error.message : String(error));
    }
  };
  const wordButton = (
    <>
      <Button size="sm" onClick={() => void save("word")}>
        Word
      </Button>
      <Button size="sm" onClick={() => void save("html")}>
        HTML
      </Button>
      <Button size="sm" onClick={() => void save("markdown")}>
        Markdown
      </Button>
    </>
  );
  return (
    <div className="demo" data-report={reading ? "read" : "edit"}>
      <header className="demo-bar">
        <strong>{report.title}</strong>
        <span className="demo-note">{note || (reading ? "As it will be read. Print it to save a PDF." : "Writing. Changes are kept in this browser.")}</span>
        <span className="demo-actions">
          {reading ? (
            <>
              <Button size="sm" onClick={() => location.assign("?report")}>
                Edit
              </Button>
              {wordButton}
              <Button size="sm" variant="primary" onClick={() => window.print()}>
                Print or save as PDF
              </Button>
            </>
          ) : (
            <>
              <input
                ref={opener}
                type="file"
                accept=".json,application/json"
                hidden
                aria-label="A report file"
                onChange={(event) => {
                  const given = event.target.files?.[0];
                  event.target.value = "";
                  if (given) void openFile(given);
                }}
              />
              <Button size="sm" title="One file with the report, its pictures and its data, to open here again or anywhere that reads a Surfaces report." onClick={() => void saveFile()}>
                Save file
              </Button>
              <Button size="sm" onClick={() => opener.current?.click()}>
                Open file
              </Button>
              <Button
                size="sm"
                onClick={() => {
                  if (confirm("Put the sample report back? What is written here is lost.")) setReport(sampleReport());
                }}
              >
                Start again
              </Button>
              <Button size="sm" variant="primary" onClick={() => location.assign("?report&read")}>
                Read and print
              </Button>
            </>
          )}
          <Button size="sm" onClick={() => location.assign("?edit")}>
            Back to the deck
          </Button>
        </span>
      </header>
      <main className="demo-main" style={reading ? { overflow: "auto", display: "block" } : undefined}>
        {reading ? (
          <ReportView report={report} catalog={analyticsCatalog} renderers={analyticsRenderers} resolveImage={resolve} {...(story.asOf ? { dataAsOf: story.asOf } : {})} />
        ) : (
          <ReportEditor report={report} onChange={setReport} catalog={analyticsCatalog} renderers={analyticsRenderers} images={images} resolveImage={resolve} {...dataProps(story, onData)} height="100%" {...(story.asOf ? { dataAsOf: story.asOf } : {})} actions={wordButton} />
        )}
      </main>
    </div>
  );
}

/** The bytes at an address as base64, with their kind: how a picture goes into a deck file. */
async function packed(address: string): Promise<{ type: string; data: string; width: number; height: number } | undefined> {
  const answer = await fetch(address);
  if (!answer.ok) return undefined;
  const blob = await answer.blob();
  const bitmap = await createImageBitmap(blob);
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = "";
  for (let at = 0; at < bytes.length; at += 0x8000) binary += String.fromCharCode(...bytes.subarray(at, at + 0x8000));
  return { type: blob.type, data: btoa(binary), width: bitmap.width, height: bitmap.height };
}

function App({ story }: { story: Story }) {
  // The data the deck reads: the file's own, that of a deck file a person opened, or what the Data panel made of it.
  const [opened, setOpened] = useState(story);
  return (
    <Held key={opened === story ? "own" : JSON.stringify(Object.keys(opened.data?.tables ?? {})) + opened.deck.id} story={opened}>
      {(now, onData) => (
        <Deck
          story={now}
          onData={onData}
          onStory={(next) => {
            if (next.data) keepData(next.data);
            setOpened(next);
          }}
        />
      )}
    </Held>
  );
}

function Deck({ story, onStory, onData }: { story: Story; onStory(story: Story): void; onData(data: DocumentData): void }) {
  const saved = (() => {
    try {
      const text = localStorage.getItem(KEY);
      const read = text ? parseDeck(JSON.parse(text)) : undefined;
      return read && "deck" in read && validateDeck(read.deck, analyticsCatalog).length === 0 ? read.deck : undefined;
    } catch {
      return undefined;
    }
  })();
  const [deck, setDeck] = useState<DeckDocument>(saved ?? story.deck);
  const [editing, setEditing] = useState(new URLSearchParams(location.search).has("edit"));
  const [at, setAt] = useState(() => decodeURIComponent(location.hash.slice(1)) || deck.slides[0]!.id);
  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(deck));
    } catch {
      /* Kept only while the page is open. */
    }
  }, [deck]);
  const go = (id: string) => {
    history.replaceState(null, "", `${location.pathname}${location.search}#${encodeURIComponent(id)}`);
    setAt(id);
  };
  // Pictures a person added from their computer, kept in this browser beside the deck.
  const [added, setAdded] = useState<Pictures>(() => {
    try {
      return JSON.parse(localStorage.getItem(PICTURES) ?? "{}") as Pictures;
    } catch {
      return {};
    }
  });
  const pictures: Pictures = { ...story.images, ...added };
  const resolve = (name: string) => pictures[name]?.address;
  const images = Object.entries(pictures).map(([name, image]) => ({ name, shows: image.shows }));
  const addImage = async (file: File) => {
    const { address, width, height } = await shrink(file);
    const shows = file.name.replace(/\.[^.]+$/, "").replace(/[-_]+/g, " ");
    let name = `added-${Object.keys(added).length + 1}`;
    while (name in pictures) name += "x";
    const next = { ...added, [name]: { address, shows } };
    setAdded(next);
    try {
      localStorage.setItem(PICTURES, JSON.stringify(next));
    } catch {
      // Too large for this browser to keep: it stays until the page is closed.
    }
    return { name, shows, width, height };
  };
  const [filing, setFiling] = useState("");
  const opener = useRef<HTMLInputElement>(null);
  /** The deck as the library's package: the document, the pictures it names with their bytes, and its rows with when they were saved. */
  const pack = async (): Promise<DeckPackage> => {
    const held: NonNullable<DeckPackage["images"]> = {};
    for (const name of deckImageNames(deck)) {
      const picture = pictures[name];
      const bytes = picture ? await packed(picture.address) : undefined;
      if (picture && bytes && /^image\/(png|jpeg|gif|webp)$/.test(bytes.type)) held[name] = { shows: picture.shows, ...bytes } as NonNullable<DeckPackage["images"]>[string];
    }
    return { format: DECK_PACKAGE_FORMAT, version: DECK_PACKAGE_VERSION, deck, images: held, data: { source: "page", tables: story.data?.tables ?? {} } };
  };
  const open = async (file: File) => {
    try {
      const read = parseDeckPackage(JSON.parse(await file.text()));
      if ("problems" in read) throw new Error(read.problems.map((problem) => `${problem.path}: ${problem.message}`).join(" "));
      const problems = validateDeck(read.package.deck, analyticsCatalog);
      if (problems.length > 0) throw new Error(problems.map((problem) => `${problem.path}: ${problem.message}`).join(" "));
      const opened: Pictures = Object.fromEntries(Object.entries(read.package.images ?? {}).map(([name, image]) => [name, { address: deckPackageAddress(read.package, name)!, shows: image.shows }]));
      setAdded(opened);
      onStory(withData({ deck: read.package.deck, images: opened, tables: {} }, read.package.data ?? { tables: {} }));
      setDeck(read.package.deck);
      go(read.package.deck.slides[0]!.id);
      setFiling(`Opened "${file.name}".`);
    } catch (error) {
      setFiling(`Could not open it. ${error instanceof Error ? error.message : String(error)}`);
    }
  };
  const saveFile = (
    <>
      <Button
        size="sm"
        title="One file with the deck, its pictures and its data, to open here again or anywhere that reads a Surfaces deck."
        onClick={async () => {
          try {
            const made = await pack();
            (window as unknown as { lastPackage?: unknown }).lastPackage = made;
            const link = Object.assign(document.createElement("a"), { href: URL.createObjectURL(new Blob([JSON.stringify(made)], { type: "application/json" })), download: "deck.sfdeck.json" });
            link.click();
            URL.revokeObjectURL(link.href);
            setFiling("Saved the deck file.");
          } catch (error) {
            setFiling(error instanceof Error ? error.message : String(error));
          }
        }}
      >
        Save file
      </Button>
      <input
        ref={opener}
        type="file"
        accept="application/json,.json"
        hidden
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) void open(file);
        }}
      />
      <Button size="sm" onClick={() => opener.current?.click()}>
        Open file…
      </Button>
    </>
  );
  (window as unknown as { deckFile?: unknown }).deckFile = { pack, open };
  const [writing, setWriting] = useState<string>();
  const savePptx = (
    <Button
      size="sm"
      disabled={writing === "Writing…"}
      title={writing && writing !== "Writing…" ? writing : "A PowerPoint file: the words stay editable, and so does a plain chart of the deck's own data. Any other chart is a picture."}
      onClick={async () => {
        setWriting("Writing…");
        try {
          const made = await deckToPptx(deck, analyticsCatalog, {
            colors: pptxColorsOf(document.querySelector(".demo") ?? document.body),
            image: (name) => (pictures[name] ? pptxPictureFrom(pictures[name].address) : undefined),
            // A table that reads one of the deck's own tables whole is a table in PowerPoint; any other query is pictured.
            rows: (_source, sql) => {
              const named = /^\s*select\s+\*\s+from\s+"?(\w+)"?\s*;?\s*$/i.exec(sql)?.[1];
              const rows = named ? story.tables[named] : undefined;
              return Array.isArray(rows) ? (rows as Record<string, unknown>[]) : undefined;
            },
            ...(story.asOf ? { dataAsOf: story.asOf } : {}),
            // A chart is drawn apart from the page, so it is given the theme and the data the page has.
            snapshot: (slide, item) =>
              snapshotCanvasItem(slide.canvas, item, {
                catalog: analyticsCatalog,
                renderers: analyticsRenderers,
                resolveImage: resolve,
                wrap: (node) => (
                  <SurfacesText>
                    <ThemeProvider initialTheme={defaultTheme} initialMode="dark" storage={null} scope="scoped">
                      <DataSourceProvider dataSource={pageDataSource({ tables: story.tables })}>{node}</DataSourceProvider>
                    </ThemeProvider>
                  </SurfacesText>
                ),
              }),
          });
          const link = Object.assign(document.createElement("a"), { href: URL.createObjectURL(new Blob([made.file as BlobPart], { type: PPTX_TYPE })), download: "deck.pptx" });
          link.click();
          URL.revokeObjectURL(link.href);
          (window as unknown as { lastPptx?: unknown }).lastPptx = { bytes: made.file.length, pictured: made.pictured, charted: made.charted, tabled: made.tabled, leftOut: made.leftOut, file: made.file };
          setWriting(made.leftOut.length ? `Saved. Left as outlines: ${made.leftOut.map((each) => `${each.component} on "${each.slide}"`).join(", ")}.` : undefined);
        } catch (error) {
          setWriting(error instanceof Error ? error.message : String(error));
        }
      }}
    >
      {writing === "Writing…" ? "Writing…" : "PowerPoint"}
    </Button>
  );
  const [ask, setAsk] = useState<DeckAsk>();
  // Whether the server has been asked if it has a model: the editor is drawn once it is known, so its panels start in their places.
  const [probed, setProbed] = useState(false);
  useEffect(() => {
    // The page's own server says whether it has a model; a plain file server has no such address.
    fetch("api/ask")
      .then((answer) => (answer.ok ? answer.json() : undefined))
      .then((found: { available?: boolean } | undefined) => {
        if (!found?.available) return;
        setAsk(() => async (request: Parameters<DeckAsk>[0]) => {
          const answer = await fetch("api/ask", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(request) });
          const read = (await answer.json()) as { text?: string; error?: string };
          if (!answer.ok || read.text === undefined) throw new Error(read.error ?? `The server answered ${answer.status}.`);
          return read.text;
        });
      })
      .catch(() => undefined)
      .finally(() => setProbed(true));
  }, []);
  const changed = JSON.stringify(deck) !== JSON.stringify(story.deck);
  return (
    <div className="demo">
      <header className="demo-bar">
        <strong>{deck.title}</strong>
        <span className="demo-note">{filing || (editing ? "Editing. Changes are kept in this browser." : "Arrow keys move through the slides.")}</span>
        <span className="demo-actions">
          <Button size="sm" onClick={() => location.assign("?report")}>
            Report
          </Button>
          <Button size="sm" onClick={() => location.assign("?mock")}>
            Mock-up board
          </Button>
          {changed ? (
            <Button size="sm" onClick={() => setDeck(story.deck)}>
              Reset to the original
            </Button>
          ) : null}
          <Button size="sm" variant="primary" onClick={() => setEditing(!editing)}>
            {editing ? "Present" : "Edit"}
          </Button>
        </span>
      </header>
      <main className="demo-main">
        {editing && !probed ? null : editing ? (
          <DeckEditor deck={deck} onChange={setDeck} catalog={analyticsCatalog} renderers={analyticsRenderers} images={images} resolveImage={resolve} height="100%" defaultCurrent={deck.slides.some((slide) => slide.id === at) ? at : undefined} onCurrent={go} onAddImage={addImage} {...dataProps(story, onData)} {...(story.asOf ? { dataAsOf: story.asOf } : {})} actions={<>{saveFile}{savePptx}</>} {...(ask ? { ask } : {})} />
        ) : (
          <DeckView
            deck={deck}
            catalog={analyticsCatalog}
            renderers={analyticsRenderers}
            fit="box"
            presenting
            onExit={() => setEditing(true)}
            resolveImage={resolve}
            {...(story.asOf ? { dataAsOf: story.asOf } : {})}
            current={deck.slides.some((slide) => slide.id === at) ? at : deck.slides[0]!.id}
            onCurrent={go}
            actions={
              <>
                {saveFile}
                <Button size="sm" onClick={() => window.print()}>
                  Print or save as PDF
                </Button>
                {savePptx}
              </>
            }
          />
        )}
      </main>
    </div>
  );
}

const holder = document.getElementById("deck")!;
fetch("deck.json")
  .then((answer) => answer.json())
  .then((story: Story) => {
    const read = parseDeck(story.deck);
    const problems = "problems" in read ? read.problems : validateDeck(read.deck, analyticsCatalog);
    if (problems.length > 0) throw new Error(`The deck has problems:\n${problems.map((p) => `${p.path}: ${p.message}`).join("\n")}`);
    createRoot(holder).render(
      <StrictMode>
        <SurfacesText>
          <ThemeProvider initialTheme={defaultTheme} initialMode={new URLSearchParams(location.search).has("report") ? "light" : "dark"} storage={null} scope="scoped">
            {["canvas", "mock", "report"].some((mode) => new URLSearchParams(location.search).has(mode)) ? (
              <Held story={startStory({ ...story, deck: (read as { deck: DeckDocument }).deck })}>
                {(now, onData) => (new URLSearchParams(location.search).has("report") ? <Report story={now} onData={onData} /> : new URLSearchParams(location.search).has("mock") ? <Mock story={now} onData={onData} /> : <Convert story={now} />)}
              </Held>
            ) : (
              <App story={startStory({ ...story, deck: (read as { deck: DeckDocument }).deck })} />
            )}
          </ThemeProvider>
        </SurfacesText>
      </StrictMode>,
    );
  })
  .catch((error: unknown) => {
    holder.textContent = error instanceof Error ? error.message : String(error);
    holder.style.whiteSpace = "pre-wrap";
  });

import { describe, expect, it } from "vitest";
import { analyticsCatalog } from "./analytics.js";
import type { DeckDocument } from "@surfaces-ui/document";
import { defaultTheme } from "@surfaces-ui/tokens";
import { deckToPptx, officeLook, writtenRows, zip } from "./pptx.js";

/** The files of a zip written without compression, by name. */
function unzip(bytes: Uint8Array): Map<string, string> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const out = new Map<string, string>();
  const decoder = new TextDecoder();
  let at = 0;
  while (view.getUint32(at, true) === 0x04034b50) {
    const size = view.getUint32(at + 18, true);
    const name = view.getUint16(at + 26, true);
    out.set(decoder.decode(bytes.subarray(at + 30, at + 30 + name)), decoder.decode(bytes.subarray(at + 30 + name, at + 30 + name + size)));
    at += 30 + name + size;
  }
  return out;
}

const PNG = new Uint8Array([137, 80, 78, 71, 1, 2, 3]);
const deck: DeckDocument = {
  id: "d",
  title: "A deck & more",
  catalogId: analyticsCatalog.id,
  slides: [
    { id: "open", layout: "title", title: "Hello <world>", section: "Start", text: "Some words.", points: [{ title: "One", text: "First." }, { title: "Two" }], notes: "Say hello.\nThen go on." },
    { id: "shot", layout: "media", title: "A picture", media: { src: "one", alt: "What it shows" } },
    {
      id: "live",
      layout: "free",
      title: "Live",
      canvas: {
        id: "live",
        title: "Live",
        catalogId: analyticsCatalog.id,
        width: 960,
        height: 540,
        items: [
          { id: "s1", x: 40, y: 40, w: 200, h: 80 },
          { id: "why", x: 40, y: 140, w: 300, h: 200 },
          { id: "chart", x: 400, y: 140, w: 500, h: 300 },
          { id: "again", x: 40, y: 360, w: 100, h: 100 },
        ],
        components: [
          { id: "s1", component: "Stat", label: "Rate", value: "21.6%" },
          { id: "why", component: "Markdown", text: "**Why**\n\n- one\n- two *really*" },
          { id: "chart", component: "Chart", sourceId: "page", sql: "SELECT 1", type: "bar", x: "a", y: [{ column: "b", aggregate: "sum" }] },
          { id: "again", component: "Image", src: "one", alt: "Again", fit: "cover" },
        ],
      },
    },
  ],
};

describe("a deck as a PowerPoint file", () => {
  it("writes a slide for each slide, with its words as text and its notes", async () => {
    const { file, leftOut } = await deckToPptx(deck, analyticsCatalog);
    const files = unzip(file);
    expect([...files.keys()][0]).toBe("[Content_Types].xml");
    expect(files.get("ppt/presentation.xml")).toContain('<p:sldSz cx="12192000" cy="6858000"/>');
    expect([...files.keys()].filter((name) => /^ppt\/slides\/slide\d+\.xml$/.test(name))).toHaveLength(3);
    const first = files.get("ppt/slides/slide1.xml")!;
    // What a person typed is escaped, and each thing is a shape of its own.
    expect(first).toContain("<a:t>Hello &lt;world&gt;</a:t>");
    for (const words of ["Start", "Some words.", "One", "First.", "Two"]) expect(first).toContain(`<a:t>${words}</a:t>`);
    expect(first.match(/<p:sp>/g)).toHaveLength(7);
    // A title slide's headline is five hundredths of the slide's width: 48 points.
    expect(first).toContain('sz="4800" b="1"');
    expect(files.get("ppt/notesSlides/notesSlide1.xml")).toContain("<a:t>Say hello.</a:t>");
    expect(files.get("ppt/slides/_rels/slide1.xml.rels")).toContain("notesSlides/notesSlide1.xml");
    expect(files.has("ppt/notesSlides/notesSlide2.xml")).toBe(false);
    // With no pictures from the host, each is an outline that says what it shows; so is the chart.
    expect(leftOut.map((each) => [each.slide, each.item])).toEqual([["shot", "picture"], ["live", "chart"], ["live", "again"]]);
    expect(files.get("ppt/slides/slide2.xml")).toContain("<a:t>What it shows</a:t>");
  });

  it("puts in the host's pictures once, and its pictures of what has no shape", async () => {
    const { file, leftOut, pictured } = await deckToPptx(deck, analyticsCatalog, {
      image: (name) => (name === "one" ? { bytes: PNG, type: "png", width: 200, height: 100 } : undefined),
      snapshot: (_slide, item) => (item === "chart" ? { bytes: new Uint8Array([137, 80, 78, 71, 9]), type: "png", width: 500, height: 300 } : undefined),
      colors: { background: "101418", text: "F5F5F5" },
    });
    const files = unzip(file);
    expect(leftOut).toEqual([]);
    expect(pictured).toEqual([{ slide: "live", item: "chart", component: "Chart" }]);
    expect([...files.keys()].filter((name) => name.startsWith("ppt/media/"))).toEqual(["ppt/media/image1.png", "ppt/media/image2.png"]);
    // All of a picture twice as wide as tall, in the room a picture slide gives it: as wide as the room, in its middle.
    const shot = files.get("ppt/slides/slide2.xml")!;
    const [, cx, cy] = /<p:pic>.*?<a:ext cx="(\d+)" cy="(\d+)"\/>/.exec(shot)!;
    expect(Number(cx) / Number(cy)).toBeCloseTo(2, 2);
    const live = files.get("ppt/slides/slide3.xml")!;
    // A picture that fills a square is cut a quarter from each side.
    expect(live).toContain('<a:srcRect l="25000" t="0" r="25000" b="0"/>');
    expect(live).toContain('<a:t>21.6%</a:t>');
    expect(live).toContain('b="1" dirty="0"><a:solidFill><a:srgbClr val="F5F5F5"/></a:solidFill><a:latin typeface="Arial"/><a:cs typeface="Arial"/></a:rPr><a:t>Why</a:t>');
    expect(live).toContain('i="1"');
    expect(live.match(/<a:buChar/g)).toHaveLength(2);
    expect(files.get("ppt/slideMasters/slideMaster1.xml")).toContain('<a:srgbClr val="101418"/>');
  });

  it("writes a zip any program reads", () => {
    const bytes = zip([["a.txt", "hello"]]);
    const view = new DataView(bytes.buffer);
    expect(view.getUint32(0, true)).toBe(0x04034b50);
    // The checksum of "hello".
    expect(view.getUint32(14, true)).toBe(0x3610a686);
    expect(view.getUint32(bytes.length - 22, true)).toBe(0x06054b50);
  });
});

describe("what a deck carries into the file", () => {
  it("writes the fade, the build, the foot and a table of its own", async () => {
    const { makeCanvasComponent, libraryEntries } = await import("./canvasMake.js");
    const tables = [{ source: "page", name: "factors", columns: [{ name: "factor" }, { name: "weight", numeric: true }] }];
    const board = { id: "t", title: "T", catalogId: analyticsCatalog.id, width: 960, height: 540, items: [], components: [] };
    const grid = makeCanvasComponent("DataGrid", analyticsCatalog, board, { tables });
    if ("problem" in grid) throw new Error(grid.problem);
    expect(grid.components[0]).toMatchObject({ component: "DataGrid", sourceId: "page", sql: "SELECT * FROM factors" });
    // Nothing to draw: said, and nothing made.
    expect(makeCanvasComponent("Chart", analyticsCatalog, board)).toHaveProperty("problem");
    const card = makeCanvasComponent("Card", analyticsCatalog, board);
    if ("problem" in card) throw new Error(card.problem);
    expect(card.components).toHaveLength(2);
    expect(card.components[0]!.child).toBe(card.components[1]!.id);
    expect(libraryEntries(analyticsCatalog).find((entry) => entry.name === "Chart")).toMatchObject({ group: "Charts and data", needsData: true });

    const id = grid.components[0]!.id;
    const built: DeckDocument = {
      ...deck,
      transition: "fade",
      look: { footer: "Riverside Health", numbers: true },
      slides: [{ ...deck.slides[0]!, build: true } as DeckDocument["slides"][number], { id: "table", layout: "free", title: "Table", canvas: { ...board, items: [{ id, x: 40, y: 40, w: 480, h: 100 }], components: grid.components } }],
    };
    const result = await deckToPptx(built, analyticsCatalog, { rows: () => Array.from({ length: 9 }, (_, at) => ({ factor: `F<${at}>`, weight: at * 1000.5 })), dataAsOf: "2026-12-01T12:00:00.000Z" });
    const files = unzip(result.file);
    const first = files.get("ppt/slides/slide1.xml")!;
    expect(first).toContain("<p:transition spd=\"med\"><p:fade/></p:transition>");
    // Two points, so two steps; a point is a card and its words, which come together.
    expect(first.match(/nodeType="clickEffect"/g)).toHaveLength(2);
    expect(first.match(/nodeType="withEffect"/g)).toHaveLength(2);
    for (const [, shape] of first.matchAll(/<p:spTgt spid="(\d+)"\/>/g)) expect(first).toContain(`<p:cNvPr id="${shape}" `);
    expect(first).toContain("Riverside Health \u00B7 Data as of 1 Dec 2026");
    expect(first).toContain('name="Slide number"');
    const second = files.get("ppt/slides/slide2.xml")!;
    expect(second).toContain("<a:tbl>");
    expect(second).toContain("F&lt;0&gt;");
    expect(second).toContain("1,000.5");
    expect(second).not.toContain("<p:timing>");
    // A hundred units high at 24 a row: the heading and three rows of the nine.
    expect(result.tabled).toEqual([{ slide: "table", item: id, component: "DataGrid", rows: 3, of: 9 }]);
    expect(result.leftOut.filter((each) => each.slide === "table")).toEqual([]);
  });

  it("writes facts and links as text, and a grid's columns in its own order, names and widths", async () => {
    const board = { id: "f", title: "F", catalogId: analyticsCatalog.id, width: 960, height: 540 };
    const told: DeckDocument = {
      ...deck,
      slides: [
        {
          id: "facts",
          layout: "free",
          title: "Facts",
          canvas: {
            ...board,
            items: [
              { id: "details", x: 500, y: 140, w: 420, h: 300 },
              { id: "grid", x: 40, y: 220, w: 880, h: 220 },
            ],
            components: [
              { id: "details", component: "Column", gap: 3, children: ["head", "facts", "where"] },
              { id: "head", component: "Text", variant: "h4", text: "The same run" },
              { id: "facts", component: "KeyValue", items: [{ label: "Seconds to build", value: "283 against 1,340" }, { label: "Checks passed", value: 74 }] },
              { id: "where", component: "Link", text: "surfaces-ui.com", url: "https://surfaces-ui.com/" },
              {
                id: "grid",
                component: "DataGrid",
                sourceId: "page",
                sql: "SELECT * FROM timing",
                columns: { order: ["part", "ms"], hidden: ["run"], labels: { ms: "Median milliseconds", part: "Where the time goes" }, widths: { part: 360, ms: 240, status: 280 } },
              },
            ],
          },
        },
      ],
    };
    const result = await deckToPptx(told, analyticsCatalog, { rows: () => [{ ms: null, part: "The database", status: "To be measured", run: 1 }] });
    expect(result.leftOut).toEqual([]);
    const slide = unzip(result.file).get("ppt/slides/slide1.xml")!;
    expect(slide).not.toContain("not exported");
    // A fact is one line: its label, then its value against the right edge of the box (420 units wide).
    expect(slide).toContain(`<a:tabLst><a:tab pos="${420 * 12700}" algn="r"/></a:tabLst>`);
    expect(slide).toContain("<a:t>Seconds to build</a:t>");
    expect(slide).toContain("<a:t>\t283 against 1,340</a:t>");
    expect(slide).toContain("<a:t>\t74</a:t>");
    expect(slide).toContain("<a:t>surfaces-ui.com</a:t>");
    // The grid's own order, then what it did not name; the hidden column is not in the file.
    const heads = [...slide.matchAll(/<a:rPr [^>]*b="1"[^>]*>.*?<a:t>([^<]*)<\/a:t>/g)].map((found) => found[1]);
    expect(heads.slice(-3)).toEqual(["Where the time goes", "Median milliseconds", "Status"]);
    expect(slide).not.toContain("<a:t>Run</a:t>");
    expect([...slide.matchAll(/<a:gridCol w="(\d+)"\/>/g)].map((found) => Number(found[1]))).toEqual([360, 240, 280].map((width) => width * 12700));
    // A column with no number in it is set to the left, like words.
    expect(slide).not.toContain('<a:pPr algn="r"/>');
  });

  it("keeps a numbered list numbered, in Markdown and in a slide's points", async () => {
    const board = { id: "t", title: "T", catalogId: analyticsCatalog.id, width: 960, height: 540 };
    const deck: DeckDocument = {
      id: "d",
      title: "D",
      catalogId: analyticsCatalog.id,
      slides: [
        { id: "steps", layout: "free", title: "Steps", canvas: { ...board, items: [{ id: "m", x: 40, y: 40, w: 600, h: 300 }], components: [{ id: "m", component: "Markdown", text: "3. Third\n4. Fourth\n\n- Plain" }] } },
        { id: "next", layout: "title", title: "Next", list: "numbered", points: [{ title: "Price the mid tier.", text: "Next: test it." }, { title: "Fix onboarding", text: "It loses a third." }] },
      ],
    };
    const files = unzip((await deckToPptx(deck, analyticsCatalog)).file);
    const steps = files.get("ppt/slides/slide1.xml")!;
    expect(steps).toContain('<a:buAutoNum type="arabicPeriod" startAt="3"/>');
    expect(steps).toContain('<a:buAutoNum type="arabicPeriod" startAt="4"/>');
    expect(steps).toContain('<a:buChar char="&#8226;"/>');
    const next = files.get("ppt/slides/slide2.xml")!;
    // One list that stands on its own: numbered paragraphs, and no card around each point.
    expect(next.match(/<a:buAutoNum type="arabicPeriod"/g)).toHaveLength(2);
    expect(next).toContain("Price the mid tier");
    expect(next).not.toContain("1. Price");
    // A title that ends its own sentence is not given a colon as well.
    expect(next).not.toContain(".:");
    expect(next).toContain(": It loses a third.");
  });

  it("sets a tile's figure smaller where it would not fit on one line", async () => {
    const tile = (w: number): DeckDocument => ({
      id: "d",
      title: "D",
      catalogId: analyticsCatalog.id,
      slides: [{ id: "n", layout: "free", title: "N", canvas: { id: "n", title: "N", catalogId: analyticsCatalog.id, width: 960, height: 540, items: [{ id: "s", x: 40, y: 40, w, h: 200, scale: 2 }], components: [{ id: "s", component: "Stat", label: "Revenue", value: "$7.28M" }] } }],
    });
    const sizeOf = async (w: number) => Number(/sz="(\d+)" b="1"/.exec(unzip((await deckToPptx(tile(w), analyticsCatalog)).file).get("ppt/slides/slide1.xml")!)![1]);
    expect(await sizeOf(160)).toBeLessThan(await sizeOf(600));
  });

  it("writes a slide set apart on the accent, with its words in the colour that reads there", async () => {
    const deck: DeckDocument = {
      id: "d",
      title: "D",
      catalogId: analyticsCatalog.id,
      slides: [
        { id: "open", layout: "title", tone: "accent", title: "Year in review", text: "What moved" },
        { id: "mid", layout: "title", title: "A plain slide" },
      ],
    };
    const { file } = await deckToPptx(deck, analyticsCatalog, { colors: { background: "FFFDF8", text: "1B1B1B", accent: "0B6E4F", accentFill: "0B6E4F", onAccent: "FFFFFF" } });
    const files = unzip(file);
    const open = files.get("ppt/slides/slide1.xml")!;
    expect(open).toContain('<p:bg><p:bgPr><a:solidFill><a:srgbClr val="0B6E4F"/>');
    expect(open).toContain('<a:srgbClr val="FFFFFF"/>');
    expect(open).not.toContain('<a:srgbClr val="1B1B1B"/>');
    // The next slide is back in the deck's own colours, on the master's background.
    const mid = files.get("ppt/slides/slide2.xml")!;
    expect(mid).not.toContain("<p:bg>");
    expect(mid).toContain('<a:srgbClr val="1B1B1B"/>');
  });

  it("writes a table that holds its own rows as a table, with no host to ask and no picture", async () => {
    const board = { id: "t", title: "T", catalogId: analyticsCatalog.id, width: 960, height: 540, items: [], components: [] };
    const table = { id: "top", component: "Table", columns: ["Product", "Units sold"], rows: [["Boots & laces", 602], ["Trail shoe", 352], ["Sandal", 12]] };
    const written: DeckDocument = { ...deck, slides: [{ id: "table", layout: "free", title: "Table", canvas: { ...board, items: [{ id: "top", x: 40, y: 40, w: 480, h: 72 }], components: [table] } }] };
    const result = await deckToPptx(written, analyticsCatalog);
    const slide = unzip(result.file).get("ppt/slides/slide1.xml")!;
    expect(slide).toContain("<a:tbl>");
    // Headings as they were written, values escaped, numbers set to the right.
    expect(slide).toContain("<a:t>Units sold</a:t>");
    expect(slide).toContain("Boots &amp; laces");
    expect(slide).toContain('<a:pPr algn="r"/>');
    expect(slide).not.toContain("not exported");
    // Seventy-two high at 24 a row: the heading and two of the three rows.
    expect(result.tabled).toEqual([{ slide: "table", item: "top", component: "Table", rows: 2, of: 3 }]);
    expect(result.leftOut).toEqual([]);
    expect(writtenRows({ id: "q", component: "Table", sourceId: "page", sql: "SELECT 1", columns: ["a"] })).toBeUndefined();
    expect(writtenRows({ id: "d", component: "Table", columns: ["a", "a"], rows: [[1, 2]] })).toBeUndefined();
  });

  it("writes a plain chart as a chart of PowerPoint's own, and pictures one that has no such form", async () => {
    const charts: DeckDocument = {
      id: "c",
      title: "Charts",
      catalogId: analyticsCatalog.id,
      slides: [
        {
          id: "two",
          layout: "free",
          title: "Two charts",
          canvas: {
            width: 1280,
            height: 720,
            items: [
              { id: "plain", x: 40, y: 40, w: 600, h: 400 },
              { id: "odd", x: 660, y: 40, w: 580, h: 400 },
            ],
            components: [
              { id: "plain", component: "Chart", title: "Rates", sourceId: "page", sql: "SELECT * FROM rates", type: "line", x: "month", y: [{ column: "rate", aggregate: "avg" }], splitBy: "payer" },
              { id: "odd", component: "Chart", sourceId: "page", sql: "SELECT * FROM rates", type: "scatter", x: "rate", y: [{ column: "stays" }] },
            ],
          },
        },
      ],
    } as unknown as DeckDocumentDocument;
    const rows = [
      { month: "2026-02", payer: "Medicaid", rate: 30, stays: 4 },
      { month: "2026-01", payer: "Medicaid", rate: 32, stays: 5 },
      { month: "2026-01", payer: "Medicare", rate: 20, stays: 9 },
    ];
    const result = await deckToPptx(charts, analyticsCatalog, { rows: () => rows, snapshot: () => ({ bytes: PNG, type: "png", width: 500, height: 300 }), colors: { series: ["111111", "222222"] } });
    expect(result.charted).toEqual([{ slide: "two", item: "plain", component: "Chart" }]);
    expect(result.pictured).toEqual([{ slide: "two", item: "odd", component: "Chart" }]);
    const files = unzip(result.file);
    const slide = files.get("ppt/slides/slide1.xml")!;
    expect(slide).toContain('<c:chart xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" r:id="rIdChart1"/>');
    expect(files.get("ppt/slides/_rels/slide1.xml.rels")).toContain('Id="rIdChart1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/chart" Target="../charts/chart1.xml"');
    expect(files.get("[Content_Types].xml")).toContain('<Override PartName="/ppt/charts/chart1.xml"');
    const chart = files.get("ppt/charts/chart1.xml")!;
    // Months in their own order, a series for each payer in the colours given, and nothing where a payer has no month.
    expect(chart).toContain("<c:lineChart>");
    expect(chart).toContain('<c:pt idx="0"><c:v>2026-01</c:v></c:pt><c:pt idx="1"><c:v>2026-02</c:v></c:pt>');
    expect(chart).toContain('<c:v>Medicaid</c:v></c:pt></c:strCache></c:strRef></c:tx><c:spPr><a:ln w="22225" cap="rnd"><a:solidFill><a:srgbClr val="111111"/>');
    expect(chart).toContain('<c:f>Sheet1!$C$2:$C$3</c:f><c:numCache><c:formatCode>General</c:formatCode><c:ptCount val="2"/><c:pt idx="0"><c:v>20</c:v></c:pt></c:numCache>');
    expect(chart).toContain("<a:t>Rates</a:t>");
    expect(files.has("ppt/embeddings/Microsoft_Excel_Sheet1.xlsx")).toBe(true);
    // Asked for pictures, every chart is one.
    const pictures = await deckToPptx(charts, analyticsCatalog, { rows: () => rows, snapshot: () => ({ bytes: PNG, type: "png" }), charts: "pictures" });
    expect(pictures.charted).toEqual([]);
    expect(pictures.pictured).toHaveLength(2);
  });
});

describe("the layouts that set figures and one chart out themselves, in a file", () => {
  const deck = {
    id: "d",
    title: "Sales",
    catalogId: analyticsCatalog.id,
    slides: [
      { id: "kpis", layout: "stats", title: "Revenue grew", stats: [{ label: "Revenue", value: "$7.28M", note: "+8% on last year" }, { label: "Margin", value: "49.7%" }, { label: "Orders", value: "1,204" }] },
      { id: "by-region", layout: "figure", title: "The South leads", text: "Twice the East.", figure: [{ id: "chart", component: "Chart", sourceId: "page", sql: "SELECT * FROM sales", type: "bar", x: "region", yFormat: "currency", y: [{ column: "revenue" }, { column: "margin", show: "label", format: "percent" }] }] },
      { id: "table", layout: "figure", title: "Every region", figure: [{ id: "rows", component: "Table", columns: ["Region", "Revenue"], rows: [["South", "$599K"], ["East", "$301K"]] }] },
    ],
  } as unknown as DeckDocumentDocument;
  const rows = [{ region: "South", revenue: 599_000, margin: 0.497 }, { region: "East", revenue: 301_000, margin: 0.412 }];

  it("passes the catalog, and is written as tiles, a chart of PowerPoint's own and a table", async () => {
    const { validateDeck } = await import("@surfaces-ui/document");
    expect(validateDeck(deck, analyticsCatalog)).toEqual([]);
    const result = await deckToPptx(deck, analyticsCatalog, { rows: () => rows });
    expect(result.leftOut).toEqual([]);
    expect(result.charted).toEqual([{ slide: "by-region", item: "chart", component: "Chart" }]);
    expect(result.tabled).toMatchObject([{ slide: "table", item: "rows" }]);
    const files = unzip(result.file);
    const tiles = files.get("ppt/slides/slide1.xml")!;
    for (const said of ["Revenue grew", "$7.28M", "+8% on last year", "49.7%", "1,204"]) expect(tiles).toContain(`<a:t>${said}</a:t>`);
    const figure = files.get("ppt/slides/slide2.xml")!;
    expect(figure).toContain("<a:t>The South leads</a:t>");
    expect(figure).toContain("<a:t>Twice the East.</a:t>");
    expect(files.get("ppt/charts/chart1.xml")).toContain("<a:t>$599K \u00B7 49.7%</a:t>");
    expect(files.get("ppt/slides/slide3.xml")).toContain("<a:tbl>");
  });

  it("puts the tiles in one row across the slide and the figure where the page draws it", async () => {
    const { slideCanvas } = await import("./slideCanvas.js");
    const { deckFigureBoxes, deckPanelInset } = await import("@surfaces-ui/document");
    const tiles = slideCanvas(deck.slides[0] as never, deck, analyticsCatalog);
    const placed = tiles.items.filter((item) => item.id.startsWith("stat-"));
    expect(placed).toHaveLength(3);
    expect(new Set(placed.map((item) => item.y)).size).toBe(1);
    expect(placed[2]!.x + placed[2]!.w).toBeGreaterThan(900);
    expect(placed[0]!.scale).toBeGreaterThan(1.5);
    const figure = slideCanvas(deck.slides[1] as never, deck, analyticsCatalog);
    // The figure and the words each sit on a panel, inside its padding.
    const panel = deckFigureBoxes(deck.slides[1] as never, deck).figure;
    const box = deckPanelInset(panel, deck);
    expect(figure.items.find((item) => item.id === "figure-panel")).toMatchObject({ x: Math.round(panel.x), y: Math.round(panel.y), w: Math.round(panel.w) });
    expect(figure.items.find((item) => item.id === "chart")).toMatchObject({ x: Math.round(box.x), y: Math.round(box.y), w: Math.round(box.w) });
    expect(figure.items.map((item) => item.id)).toEqual(["title", "figure-panel", "chart", "words-panel", "words"]);
  });
});

describe("a document's own theme in its office file", () => {
  it("reads the colours, chart colours and typeface the document asks for, not the host's", () => {
    const plain = officeLook(undefined, defaultTheme, "light");
    const look = officeLook({ preset: "Berry", accent: "#E4572E", font: "serif" }, defaultTheme, "light");
    expect(look.problems).toEqual([]);
    expect(look.font).toBe("Cambria");
    expect(plain.font).toBe("Arial");
    // Six hexadecimal digits each, as the file takes them.
    for (const value of [...Object.values(look.colors).filter((each): each is string => typeof each === "string"), ...look.colors.series]) expect(value).toMatch(/^[0-9A-F]{6}$/);
    expect(look.colors.accent).not.toBe(plain.colors.accent);
    expect(look.colors.series[0]).not.toBe(plain.colors.series[0]);
    expect(look.theme.font).toBe("serif");
  });

  it("writes slides in the mode asked for, and says what a theme asked for and could not have", () => {
    const light = officeLook({ preset: "Berry" }, defaultTheme, "light");
    const dark = officeLook({ preset: "Berry" }, defaultTheme, "dark");
    expect(parseInt(light.colors.background.slice(0, 2), 16)).toBeGreaterThan(200);
    expect(parseInt(dark.colors.background.slice(0, 2), 16)).toBeLessThan(60);
    expect(officeLook({ preset: "No such theme" }, defaultTheme, "light").problems.length).toBeGreaterThan(0);
  });

  it("says when the accent was too faint and which colour the file is written in, and when a chart tone was not used", () => {
    const white = officeLook({ accent: "#FFFFFF" }, defaultTheme, "light");
    expect(white.problems).toEqual(["That accent is too faint against the light background, so #8F8F8F is used in its place there."]);
    expect(white.colors.accentFill).toBe("8F8F8F");
    // Said for both modes whichever is written, since the document is seen in both.
    expect(officeLook({ accent: "#FFFFFF" }, defaultTheme, "dark").problems).toEqual(white.problems);
    expect(officeLook({ preset: "Mono", chartTone: "muted" }, defaultTheme, "light").problems).toEqual([expect.stringContaining("accent is a grey")]);
    // A look's own tone is its own colours in the file: its accent first, not the orange of the nearest tested order.
    expect(officeLook({ preset: "Broadsheet" }, defaultTheme, "light").colors.series[0]).toBe("9E1B1B");
    expect(officeLook({ preset: "Atlas" }, defaultTheme, "dark").colors.series[0]).toBe("CDAE6B");
  });

  it("carries the look into the file: the scheme's colours, the chart's, and the typeface of every word", async () => {
    const look = officeLook({ preset: "Berry", accent: "#E4572E", font: "serif" }, defaultTheme, "light");
    const made = await deckToPptx(deck, analyticsCatalog, { colors: look.colors, font: look.font });
    const files = unzip(made.file);
    const theme = files.get("ppt/theme/theme1.xml")!;
    expect(theme).toContain(`<a:accent1><a:srgbClr val="${look.colors.accent}"/></a:accent1>`);
    // The scheme's other accents are the chart colours after the first, so a chart added in PowerPoint matches.
    expect(theme).toContain(`<a:accent2><a:srgbClr val="${look.colors.series[1]}"/></a:accent2>`);
    expect(theme).toContain('<a:latin typeface="Cambria"/>');
    expect(files.get("ppt/slides/slide1.xml")).not.toContain('typeface="Arial"');
  });
});

describe("a stack of bands on a free slide", () => {
  it("writes a card that holds a row as its fill and each child's words side by side, and a divider as a line", async () => {
    const deck = { a2ui: "1.0", catalogId: analyticsCatalog.id, id: "bands", title: "Bands", slides: [{ id: "stack", layout: "free", title: "Stack", canvas: {"id": "three-layers", "title": "A drawn page is scored on three layers, and they are never added together", "a2ui": "1.0", "catalogId": "urn:surfaces:catalog:analytics:v1", "width": 960, "height": 540, "items": [{"id": "team-line", "x": 180, "y": 100, "w": 20, "h": 100}, {"id": "band2", "x": 220, "y": 220, "w": 700, "h": 100}], "components": [{"id": "team-line", "component": "Divider", "axis": "vertical", "minHeight": 88}, {"id": "band2", "component": "Card", "tone": "accent", "padding": 3, "child": "row2"}, {"id": "row2", "component": "Row", "children": ["name2", "how2", "stat2"], "widths": [3, 4, 3], "wrap": false, "align": "center", "gap": 4}, {"id": "name2", "component": "Text", "variant": "h4", "text": "2. Performance and cost"}, {"id": "how2", "component": "Text", "variant": "body", "text": "Output tokens, seconds, and how often the first reply can be drawn."}, {"id": "stat2", "component": "Stat", "plain": true, "label": "Output tokens a page, estimated", "value": "2,670", "delta": "7,330 as HTML with a design skill"}]} }] } as unknown as DeckDocument;
    const result = await deckToPptx(deck, analyticsCatalog);
    expect(result.leftOut).toEqual([]);
    const slide = unzip(result.file).get("ppt/slides/slide1.xml")!;
    expect(slide).not.toContain("not exported");
    // The three children of the row are three boxes of words, left to right, in the 3 : 4 : 3 the row gives them.
    const boxes = [...slide.matchAll(/name="Card band2 text (\d)"[\s\S]*?<a:off x="(\d+)"[\s\S]*?<a:ext cx="(\d+)"/g)].map((m) => [Number(m[2]), Number(m[3])]);
    expect(boxes).toHaveLength(3);
    expect(boxes[0]![0]).toBeLessThan(boxes[1]![0]);
    expect(boxes[1]![0]).toBeLessThan(boxes[2]![0]);
    expect(boxes[1]![1] / boxes[0]![1]).toBeCloseTo(4 / 3, 1);
    expect(slide).toContain("2. Performance and cost");
    expect(slide).toContain("2,670");
    // The card's accent tone is a fill that is not the plain surface, and the divider is one line shape.
    expect(slide.match(/<p:cxnSp>/g)).toHaveLength(1);
    const plain = unzip((await deckToPptx({ ...deck, slides: [{ ...deck.slides[0]!, canvas: { ...(deck.slides[0] as { canvas: { components: Record<string, unknown>[] } }).canvas, components: (deck.slides[0] as { canvas: { components: Record<string, unknown>[] } }).canvas.components.map(({ tone: _tone, ...rest }) => rest) } }] } as unknown as DeckDocument, analyticsCatalog)).file).get("ppt/slides/slide1.xml")!;
    expect(plain).not.toEqual(slide);
  });
});

import { type Catalog, type ReportDocument, type SurfaceComponent, canvasItemComponents, reportOutline, upgradeReport } from "@surfaces-ui/document";
import { OFFICE_CHART_SERIES, OFFICE_CHART_TYPE, OFFICE_WORKBOOK_TYPE, type OfficeChartData, officeChartData, officeChartWorkbook, officeChartXml } from "./officeChart.js";
import { type MarkdownRun, type PptxPicture, markdownRuns, writtenRows, xmlText, zip } from "./pptx.js";

/*
 * A report as a Word file. Its headings are Word's headings, so the file has an outline and a table of contents
 * can be made of it there; its text is paragraphs and lists to go on editing; a table of the host's data is a
 * table; a picture is a picture. What Word has no shape for (a chart) is a picture the host takes of it, or a
 * labelled line where the host takes none.
 *
 * Nothing here needs a server or another package: the file is the same kind of zip a PowerPoint file is.
 */

export interface DocxOptions {
  /** The bytes of a picture a figure names. Left out, or answering nothing, the figure is a line saying what it shows. */
  image?(name: string): Promise<PptxPicture | undefined> | PptxPicture | undefined;
  /** A picture of a figure that has no shape in Word (a chart), as it is drawn here. Given the id of its component. */
  snapshot?(report: ReportDocument, component: string): Promise<PptxPicture | undefined> | PptxPicture | undefined;
  /** The rows a table reads, from the host's data. With it a table is a table in Word, holding every row up to `maxRows`. */
  rows?(sourceId: string, sql: string): Promise<Record<string, unknown>[] | undefined> | Record<string, unknown>[] | undefined;
  /**
   * How a chart is written where `rows` answers with its rows. "editable" (the default): a bar, line, area or pie
   * chart on one scale is a chart of Word's own, with its numbers in a workbook inside the file, to restyle and
   * change there; it is drawn by Word, so it does not look exactly as it does here. "pictures": every chart is a
   * picture of itself. A chart with no editable form is a picture either way.
   */
  charts?: "editable" | "pictures";
  /** The colours a chart's series take, in order, each six hexadecimal digits. */
  seriesColors?: readonly string[];
  /** The most rows of a table written. 200 where none is given. */
  maxRows?: number;
  /** When the report's numbers were read, as an ISO date: written under its title. */
  dataAsOf?: string;
  /** The typeface of every word. "Arial" where none is named. */
  font?: string;
}

export interface DocxResult {
  /** The .docx file. */
  file: Uint8Array;
  /** Figures in the file as a picture of themselves. */
  pictured: { block: string; component: string }[];
  /** Figures in the file as a chart of Word's own, to edit there. */
  charted: { block: string; component: string }[];
  /** Figures in the file as a table, with how many of its rows were written. */
  tabled: { block: string; component: string; rows: number; of: number }[];
  /** Figures the file holds only a line for, and why. */
  leftOut: { block: string; component: string; why: string }[];
}

export const DOCX_TYPE = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"';
const REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
/** A sheet's size and the width of its text, in twentieths of a point, with margins of 22 mm above and below and 20 mm at the sides. */
const SHEETS = { a4: { w: 11906, h: 16838 }, letter: { w: 12240, h: 15840 } } as const;
const SIDE = 1134;
const ENDS = 1247;
/** A twentieth of a point, in the units a drawing is measured in. */
const TWIP = 635;

const run = (text: string, marks: { bold?: boolean; italic?: boolean; color?: string; size?: number } = {}) =>
  `<w:r><w:rPr>${marks.bold ? "<w:b/>" : ""}${marks.italic ? "<w:i/>" : ""}${marks.color ? `<w:color w:val="${marks.color}"/>` : ""}${marks.size ? `<w:sz w:val="${marks.size}"/>` : ""}</w:rPr><w:t xml:space="preserve">${xmlText(text)}</w:t></w:r>`;
const runs = (parts: MarkdownRun[]) => parts.map((part) => run(part.text, part)).join("");
const para = (inner: string, style?: string, more = "") => `<w:p><w:pPr>${style ? `<w:pStyle w:val="${style}"/>` : ""}${more}</w:pPr>${inner}</w:p>`;
const said = (value: unknown) => (typeof value === "string" ? value : typeof value === "number" ? String(value) : "");

/** Markdown as Word paragraphs: headings (under the report's own), lists, and plain paragraphs, a blank line between them. */
function markdown(text: string): string {
  const out: string[] = [];
  let open: string[] = [];
  const close = () => {
    if (open.length > 0) out.push(para(runs(markdownRuns(open.join(" "))), "Body"));
    open = [];
  };
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    const heading = /^(#{1,6})\s(.*)$/.exec(line);
    const point = /^[-*+]\s(.*)$/.exec(line);
    const numbered = /^\d{1,9}[.)]\s(.*)$/.exec(line);
    if (!line) close();
    else if (heading) {
      close();
      out.push(para(runs(markdownRuns(heading[2]!.trimStart())), "Heading3"));
    } else if (point || numbered) {
      close();
      out.push(para(runs(markdownRuns((point ?? numbered)![1]!.trimStart())), "Body", `<w:numPr><w:ilvl w:val="0"/><w:numId w:val="${point ? 1 : 2}"/></w:numPr>`));
    } else open.push(line);
  }
  close();
  return out.join("");
}

/** What a component says, as paragraphs, where it is only words. Nothing where it is not. */
function wordsOf(part: SurfaceComponent & Record<string, unknown>): string | undefined {
  if (part.component === "Markdown") return markdown(said(part.text));
  if (part.component === "Text") {
    const style = { h1: "Heading2", h2: "Heading2", h3: "Heading3", h4: "Heading3", h5: "Heading3", caption: "Caption" }[said(part.variant)] ?? "Body";
    return para(run(said(part.text)), style);
  }
  if (part.component === "Stat") return para(run(said(part.label), { color: "666666", size: 18 }), "Body", '<w:spacing w:after="0"/>') + para(run(said(part.value), { bold: true, size: 44 }), "Body");
  return undefined;
}

/**
 * Writes a report as a Word file. The answer says which figures are in the file as a picture of themselves, which
 * as a table, and which only as a line.
 */
export async function reportToDocx(given: ReportDocument, _catalog: Catalog, options: DocxOptions = {}): Promise<DocxResult> {
  const report = upgradeReport(given);
  const font = options.font ?? "Arial";
  const sheet = SHEETS[report.paper ?? "a4"];
  const textWidth = sheet.w - 2 * SIDE;
  const pictured: DocxResult["pictured"] = [];
  const tabled: DocxResult["tabled"] = [];
  const charted: DocxResult["charted"] = [];
  let charts = 0;
  const leftOut: DocxResult["leftOut"] = [];
  const files: [string, Uint8Array | string][] = [];
  const media = new Map<Uint8Array, string>();
  const body: string[] = [];
  let drawn = 0;

  const picture = (found: PptxPicture, shows: string, width: number) => {
    let rel = media.get(found.bytes);
    if (!rel) {
      rel = `rId${media.size + 20}`;
      media.set(found.bytes, rel);
      files.push([`word/media/image${media.size}.${found.type === "jpeg" ? "jpg" : found.type}`, found.bytes]);
    }
    const cx = width * TWIP;
    const cy = Math.round(cx * (found.width && found.height ? found.height / found.width : 9 / 16));
    const id = ++drawn;
    return para(
      `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${id}" name="Figure ${id}" descr="${xmlText(shows)}"/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="${id}" name="Figure ${id}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${rel}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`,
      "Figure",
    );
  };

  /** A chart of Word's own, as wide as given, with the workbook that holds its numbers. */
  const chart = (data: OfficeChartData, shows: string, width: number) => {
    const n = ++charts;
    files.push([`word/charts/chart${n}.xml`, officeChartXml(data, { text: "111827", muted: "6B7280", border: "D1D5DB", series: options.seriesColors ?? OFFICE_CHART_SERIES, font }, "rId1", 9)]);
    files.push([`word/charts/_rels/chart${n}.xml.rels`, `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/package" Target="../embeddings/Microsoft_Excel_Sheet${n}.xlsx"/></Relationships>`]);
    files.push([`word/embeddings/Microsoft_Excel_Sheet${n}.xlsx`, zip(officeChartWorkbook(data))]);
    const cx = width * TWIP;
    const id = ++drawn;
    return para(
      `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${Math.round(cx * 0.58)}"/><wp:docPr id="${id}" name="Chart ${id}" descr="${xmlText(shows)}"/><wp:cNvGraphicFramePr/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/chart"><c:chart xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" r:id="rIdChart${n}"/></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`,
      "Figure",
    );
  };

  const table = (columns: string[], rows: Record<string, unknown>[], width: number) => {
    const each = Math.floor(width / columns.length);
    const numeric = columns.map((column) => rows.every((row) => row[column] == null || typeof row[column] === "number"));
    const shown = (value: unknown) => (value == null ? "" : typeof value === "number" ? value.toLocaleString("en-US", { maximumFractionDigits: 2 }) : value instanceof Date ? value.toISOString().slice(0, 10) : String(value));
    const named = (column: string) => column.replace(/_/g, " ").replace(/^./, (first) => first.toUpperCase());
    const cell = (text: string, head: boolean, right: boolean) =>
      `<w:tc><w:tcPr><w:tcW w:w="${each}" w:type="dxa"/>${head ? '<w:shd w:val="clear" w:color="auto" w:fill="F3F4F6"/>' : ""}</w:tcPr><w:p><w:pPr><w:pStyle w:val="Cell"/>${right ? '<w:jc w:val="right"/>' : ""}</w:pPr>${run(text, { bold: head })}</w:p></w:tc>`;
    const row = (cells: string, head = false) => `<w:tr><w:trPr><w:cantSplit/>${head ? "<w:tblHeader/>" : ""}</w:trPr>${cells}</w:tr>`;
    return `<w:tbl><w:tblPr><w:tblW w:w="${each * columns.length}" w:type="dxa"/><w:tblBorders><w:top w:val="single" w:sz="4" w:space="0" w:color="D1D5DB"/><w:bottom w:val="single" w:sz="4" w:space="0" w:color="D1D5DB"/><w:insideH w:val="single" w:sz="4" w:space="0" w:color="E5E7EB"/></w:tblBorders><w:tblCellMar><w:left w:w="100" w:type="dxa"/><w:right w:w="100" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>${columns.map(() => `<w:gridCol w:w="${each}"/>`).join("")}</w:tblGrid>${row(columns.map((column, at) => cell(named(column), true, numeric[at]!)).join(""), true)}${rows
      .map((line) => row(columns.map((column, at) => cell(shown(line[column]), false, numeric[at]!)).join("")))
      .join("")}</w:tbl>`;
  };

  const asOf = options.dataAsOf && !Number.isNaN(Date.parse(options.dataAsOf)) ? `Data as of ${new Date(options.dataAsOf).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}` : undefined;
  const byline = [report.author, report.date, asOf].filter(Boolean).join(" \u00B7 ");
  body.push(para(run(report.title), "Title"));
  if (report.subtitle) body.push(para(run(report.subtitle), "Subtitle"));
  if (byline) body.push(para(run(byline), "Byline"));
  const outline = reportOutline(report);
  if (report.look?.contents && outline.length > 0) {
    body.push(para(run("Contents"), "ContentsTitle"));
    for (const item of outline) body.push(para(run(item.text), "Body", `<w:ind w:left="${(item.level - 1) * 360}"/><w:spacing w:after="40"/>`));
    body.push(para('<w:r><w:br w:type="page"/></w:r>'));
  }

  let mark = 0;
  for (const block of report.blocks) {
    if (block.kind === "heading") {
      const id = ++mark;
      body.push(para(`<w:bookmarkStart w:id="${id}" w:name="${xmlText(block.id.replace(/[^A-Za-z0-9_]/g, "_").slice(0, 40))}"/>${run(block.text)}<w:bookmarkEnd w:id="${id}"/>`, `Heading${block.level ?? 1}`));
    } else if (block.kind === "text") body.push(markdown(block.text));
    else if (block.kind === "break") body.push(para('<w:r><w:br w:type="page"/></w:r>'));
    else {
      const parts = canvasItemComponents(report, block.component) as (SurfaceComponent & Record<string, unknown>)[];
      const part = parts[0];
      if (!part) continue;
      const width = block.width === "half" ? Math.round(textWidth / 2) : textWidth;
      const line = (why: string) => {
        leftOut.push({ block: block.id, component: part.component, why });
        body.push(para(run(`[${part.component}${said(part.title) ? `: ${said(part.title)}` : ""}, not exported]`, { italic: true, color: "666666" }), "Figure"));
      };
      const words = parts.length === 1 ? wordsOf(part) : undefined;
      if (part.component === "Image") {
        const found = await Promise.resolve(options.image?.(said(part.src))).catch(() => undefined);
        if (found) body.push(picture(found, said(part.alt), width));
        else line("The host gave no bytes for this picture.");
      } else if (words) body.push(words);
      else {
        let done = false;
        const written = /Table/.test(part.component) ? writtenRows(part) : undefined;
        if (written || (options.rows && typeof part.sql === "string" && typeof part.sourceId === "string" && /Grid|Table/.test(part.component) && !Array.isArray(part.y))) {
          const rows = written ? written.rows : await Promise.resolve(options.rows!(part.sourceId as string, part.sql as string)).catch(() => undefined);
          const columns = written ? written.columns : rows?.[0] ? Object.keys(rows[0]).slice(0, 8) : [];
          if (rows && columns.length > 0) {
            const most = options.maxRows ?? 200;
            body.push(table(columns, rows.slice(0, most), width));
            tabled.push({ block: block.id, component: part.component, rows: Math.min(rows.length, most), of: rows.length });
            done = true;
          }
        }
        if (!done && options.rows && options.charts !== "pictures" && part.component === "Chart" && typeof part.sql === "string" && typeof part.sourceId === "string") {
          const rows = await Promise.resolve(options.rows(part.sourceId, part.sql)).catch(() => undefined);
          const data = rows ? officeChartData(part, rows) : undefined;
          if (data && !("why" in data)) {
            body.push(chart(data, block.caption ?? said(part.title) ?? part.component, width));
            charted.push({ block: block.id, component: part.component });
            done = true;
          }
        }
        if (!done) {
          const shot = await Promise.resolve(options.snapshot?.(report, block.component)).catch(() => undefined);
          if (shot) {
            pictured.push({ block: block.id, component: part.component });
            body.push(picture(shot, block.caption ?? said(part.title) ?? part.component, width));
          } else line(options.snapshot ? "No picture of it could be taken." : "It has no shape in Word, and the host takes no pictures.");
        }
      }
      if (block.caption) body.push(para(run(block.caption), "Caption"));
    }
  }

  const look = report.look ?? {};
  const headed = Boolean(look.header);
  const footed = Boolean(look.footer || look.numbers);
  const field = (name: string) => `<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> ${name} </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:t>1</w:t></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r>`;
  const section = `<w:sectPr>${headed ? '<w:headerReference w:type="default" r:id="rId3"/>' : ""}${footed ? '<w:footerReference w:type="default" r:id="rId4"/>' : ""}<w:pgSz w:w="${sheet.w}" w:h="${sheet.h}"/><w:pgMar w:top="${ENDS}" w:right="${SIDE}" w:bottom="${ENDS}" w:left="${SIDE}" w:header="567" w:footer="567" w:gutter="0"/></w:sectPr>`;
  const add = (name: string, text: string) => files.push([name, text]);
  add("word/document.xml", `${HEAD}<w:document ${W}><w:body>${body.join("")}${section}</w:body></w:document>`);
  if (headed) add("word/header1.xml", `${HEAD}<w:hdr ${W}>${para(run(look.header!), "Margin")}</w:hdr>`);
  if (footed) add("word/footer1.xml", `${HEAD}<w:ftr ${W}>${para(`${run(look.footer ?? "")}${look.numbers ? `<w:r><w:tab/></w:r>${field("PAGE")}${run(" of ")}${field("NUMPAGES")}` : ""}`, "Margin", `<w:tabs><w:tab w:val="right" w:pos="${textWidth}"/></w:tabs>`)}</w:ftr>`);

  const style = (id: string, name: string, props: { size: number; bold?: boolean; color?: string; before?: number; after?: number; keep?: boolean; outline?: number; center?: boolean; line?: number }) =>
    `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${name}"/><w:qFormat/><w:pPr>${props.keep ? "<w:keepNext/><w:keepLines/>" : ""}<w:spacing w:before="${props.before ?? 0}" w:after="${props.after ?? 0}" w:line="${props.line ?? 276}" w:lineRule="auto"/>${props.center ? '<w:jc w:val="center"/>' : ""}${
      props.outline !== undefined ? `<w:outlineLvl w:val="${props.outline}"/>` : ""
    }</w:pPr><w:rPr>${props.bold ? "<w:b/>" : ""}<w:color w:val="${props.color ?? "111827"}"/><w:sz w:val="${props.size}"/></w:rPr></w:style>`;
  add(
    "word/styles.xml",
    `${HEAD}<w:styles ${W}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="${xmlText(font)}" w:hAnsi="${xmlText(font)}" w:cs="${xmlText(font)}"/><w:sz w:val="21"/><w:lang w:val="en-US"/></w:rPr></w:rPrDefault></w:docDefaults>${[
      style("Body", "Body Text", { size: 21, after: 160, line: 320 }),
      style("Title", "Title", { size: 52, bold: true, after: 80, line: 240 }),
      style("Subtitle", "Subtitle", { size: 28, color: "4B5563", after: 80 }),
      style("Byline", "Byline", { size: 18, color: "6B7280", after: 480 }),
      style("ContentsTitle", "Contents Title", { size: 28, bold: true, after: 160 }),
      style("Heading1", "heading 1", { size: 34, bold: true, before: 400, after: 120, keep: true, outline: 0, line: 252 }),
      style("Heading2", "heading 2", { size: 27, bold: true, before: 320, after: 100, keep: true, outline: 1, line: 252 }),
      style("Heading3", "heading 3", { size: 23, bold: true, before: 240, after: 80, keep: true, outline: 2, line: 252 }),
      style("Caption", "caption", { size: 18, color: "6B7280", before: 60, after: 240 }),
      style("Figure", "Figure", { size: 21, before: 160, after: 40, keep: true, center: true }),
      style("Cell", "Table Cell", { size: 19, before: 50, after: 50, line: 252 }),
      style("Margin", "Page Margin", { size: 17, color: "6B7280" }),
    ].join("")}</w:styles>`,
  );
  const level = (format: string, text: string) => `<w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="${format}"/><w:lvlText w:val="${text}"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="480" w:hanging="300"/></w:pPr></w:lvl>`;
  add(
    "word/numbering.xml",
    `${HEAD}<w:numbering ${W}><w:abstractNum w:abstractNumId="0"><w:multiLevelType w:val="singleLevel"/>${level("bullet", "\u2022")}</w:abstractNum><w:abstractNum w:abstractNumId="1"><w:multiLevelType w:val="singleLevel"/>${level("decimal", "%1.")}</w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num><w:num w:numId="2"><w:abstractNumId w:val="1"/></w:num></w:numbering>`,
  );
  const rel = (id: string, type: string, target: string) => `<Relationship Id="${id}" Type="${REL}/${type}" Target="${target}"/>`;
  add(
    "word/_rels/document.xml.rels",
    `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${rel("rId1", "styles", "styles.xml")}${rel("rId2", "numbering", "numbering.xml")}${headed ? rel("rId3", "header", "header1.xml") : ""}${footed ? rel("rId4", "footer", "footer1.xml") : ""}${[...media.values()]
      .map((id, at) => rel(id, "image", `media/${files.find(([name]) => name.startsWith(`word/media/image${at + 1}.`))![0].slice(5)}`))
      .join("")}${Array.from({ length: charts }, (_, at) => rel(`rIdChart${at + 1}`, "chart", `charts/chart${at + 1}.xml`)).join("")}</Relationships>`,
  );
  add("_rels/.rels", `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${rel("rId1", "officeDocument", "word/document.xml")}<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`);
  add("docProps/core.xml", `${HEAD}<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>${xmlText(report.title)}</dc:title>${report.author ? `<dc:creator>${xmlText(report.author)}</dc:creator>` : ""}</cp:coreProperties>`);
  const part = (name: string, kind: string) => `<Override PartName="/word/${name}.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.${kind}+xml"/>`;
  add(
    "[Content_Types].xml",
    `${HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="jpg" ContentType="image/jpeg"/><Default Extension="gif" ContentType="image/gif"/>${part("document", "document.main")}${part("styles", "styles")}${part("numbering", "numbering")}${headed ? part("header1", "header") : ""}${footed ? part("footer1", "footer") : ""}${
      charts > 0 ? `<Default Extension="xlsx" ContentType="${OFFICE_WORKBOOK_TYPE}"/>${Array.from({ length: charts }, (_, at) => `<Override PartName="/word/charts/chart${at + 1}.xml" ContentType="${OFFICE_CHART_TYPE}"/>`).join("")}` : ""
    }<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>`,
  );
  files.sort(([a], [b]) => Number(b === "[Content_Types].xml") - Number(a === "[Content_Types].xml"));
  return { file: zip(files), pictured, charted, tabled, leftOut };
}

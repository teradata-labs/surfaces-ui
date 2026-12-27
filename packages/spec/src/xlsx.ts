import { OFFICE_CHART_SERIES, OFFICE_CHART_TYPE, type OfficeChartData, type OfficeChartLook, officeChartData, officeChartXml } from "./officeChart.js";
import { zip } from "./pptx.js";

/**
 * The data behind a document as an Excel workbook: a sheet for each table with a table of Excel's own (sorted and
 * filtered there), a sheet for each chart with the numbers it plots and a chart of Excel's own on them, and a first
 * sheet that says what each holds and the query it came from. Written fresh; nothing here reads a workbook.
 */
type Row = Record<string, unknown>;

/** One table of rows, on a sheet of its own. */
export interface XlsxTable {
  /** What the sheet is called. Made to fit Excel's rules (31 characters, none of `[]:*?/\`) and unique. */
  name: string;
  rows: readonly Row[];
  /** The columns in order. Left out, those of the first row, then any a later row adds. */
  columns?: readonly string[];
  /** The query the rows came from, written on the first sheet beside the table's name. */
  sql?: string;
  /** Where it was read from: a source's name. */
  source?: string;
}

/** One chart, on a sheet of its own with the numbers it plots. */
export interface XlsxChart {
  name: string;
  data: OfficeChartData;
  /** The table its numbers were worked out from, by name, said on the first sheet. */
  from?: string;
}

export interface XlsxOptions {
  /** The workbook's title, at the head of the first sheet. */
  title?: string;
  /** When the data was read: a date and time a program reads (written "31 Dec 2025", in UTC), or the words to write. */
  dataAsOf?: string;
  /** The colours and the typeface of the charts, as `officeLook` reads them from a theme. */
  look?: Partial<OfficeChartLook>;
}

export interface XlsxResult {
  /** The .xlsx file. */
  file: Uint8Array;
  /** The sheets in order, with what each holds. */
  sheets: { name: string; holds: "about" | "table" | "chart"; rows: number }[];
}

export const XLSX_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
/** The most rows a sheet holds, with its header. */
export const XLSX_ROWS = 1_048_576;

const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const MAIN = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const PACKAGE = "http://schemas.openxmlformats.org/package/2006/relationships";
const DRAWING = "http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing";
const SHEET = "application/vnd.openxmlformats-officedocument.spreadsheetml";

const esc = (text: string) =>
  text
    // Characters XML 1.0 has no place for would make the whole file unreadable.
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

function letters(at: number): string {
  let out = "";
  for (let n = at + 1; n > 0; n = Math.floor((n - 1) / 26)) out = String.fromCharCode(65 + ((n - 1) % 26)) + out;
  return out;
}

const rels = (list: readonly [id: string, type: string, target: string][]) =>
  `${HEAD}<Relationships xmlns="${PACKAGE}">${list.map(([id, type, target]) => `<Relationship Id="${id}" Type="${REL}/${type}" Target="${target}"/>`).join("")}</Relationships>`;

/** A cell: a number as a number, yes or no as that, anything else as the words it is read as. Style 1 is a heading. */
function cell(ref: string, value: unknown, style = 0): string {
  const s = style ? ` s="${style}"` : "";
  if (value === null || value === undefined || value === "") return "";
  if (typeof value === "number") return Number.isFinite(value) ? `<c r="${ref}"${s}><v>${value}</v></c>` : "";
  // A whole number too large for a cell to keep exactly is written as its digits.
  if (typeof value === "bigint") return value >= -9007199254740991n && value <= 9007199254740991n ? `<c r="${ref}"${s}><v>${value}</v></c>` : cell(ref, String(value), style);
  if (typeof value === "boolean") return `<c r="${ref}"${s} t="b"><v>${value ? 1 : 0}</v></c>`;
  const text = value instanceof Date ? value.toISOString() : typeof value === "object" ? JSON.stringify(value) : String(value);
  // A cell holds 32,767 characters.
  return `<c r="${ref}"${s} t="inlineStr"><is><t xml:space="preserve">${esc(text.slice(0, 32767))}</t></is></c>`;
}

const widthOf = (value: unknown) => (value === null || value === undefined ? 0 : (typeof value === "object" ? JSON.stringify(value) : String(value)).length);
const cols = (widths: readonly number[]) => `<cols>${widths.map((width, at) => `<col min="${at + 1}" max="${at + 1}" width="${Math.min(60, Math.max(8, width + 3))}" customWidth="1"/>`).join("")}</cols>`;

/** Names that fit a sheet and are told apart, whatever the tables and charts were called. */
function namer() {
  const taken = new Set<string>();
  return (asked: string) => {
    // Words kept, one space between them, with no apostrophe at either end: split and joined, so no pattern runs long on a long name.
    const words = asked.slice(0, 200).split(/[\s[\]:*?/\\]/).filter(Boolean).join(" ");
    let from = 0;
    let to = words.length;
    while (from < to && words[from] === "'") from++;
    while (to > from && words[to - 1] === "'") to--;
    const base = words.slice(from, to).trim().slice(0, 31) || "Sheet";
    let name = base;
    for (let n = 2; taken.has(name.toLowerCase()); n++) name = `${base.slice(0, 31 - String(n).length - 1)} ${n}`;
    taken.add(name.toLowerCase());
    return name;
  };
}

/** A workbook of tables and charts. */
export function workbookToXlsx(tables: readonly XlsxTable[], charts: readonly XlsxChart[] = [], options: XlsxOptions = {}): XlsxResult {
  const look: OfficeChartLook = { text: "111827", muted: "4B5563", border: "D1D5DB", series: OFFICE_CHART_SERIES, font: "Arial", ...options.look };
  const name = namer();
  const about = name("About");
  const files: [string, string][] = [];
  const types: string[] = [];
  const sheets: XlsxResult["sheets"] = [];
  const listed: unknown[][] = [];
  const called = new Map<string, string>();
  let parts = 0;

  const sheet = (at: number, body: string, links: [string, string, string][] = []) => {
    files.push([`xl/worksheets/sheet${at}.xml`, `${HEAD}<worksheet xmlns="${MAIN}" xmlns:r="${REL}">${body}</worksheet>`]);
    if (links.length > 0) files.push([`xl/worksheets/_rels/sheet${at}.xml.rels`, rels(links)]);
    types.push(`<Override PartName="/xl/worksheets/sheet${at}.xml" ContentType="${SHEET}.worksheet+xml"/>`);
  };

  tables.forEach((table) => {
    const at = sheets.length + 2;
    const sheetName = name(table.name);
    called.set(table.name, sheetName);
    // A table of Excel's own wants a heading in every column, each unlike the others.
    const seen = new Set<string>();
    const keys = table.columns ? [...table.columns] : [...table.rows.reduce((all, row) => (Object.keys(row).forEach((key) => all.add(key)), all), new Set<string>())];
    const heads = keys.map((key, column) => {
      const base = (key.trim() || `Column ${column + 1}`).slice(0, 255);
      let head = base;
      for (let n = 2; seen.has(head.toLowerCase()); n++) head = `${base} ${n}`;
      seen.add(head.toLowerCase());
      return head;
    });
    const rows = table.rows.slice(0, XLSX_ROWS - 1);
    const widths = heads.map((head, column) => rows.slice(0, 200).reduce((most, row) => Math.max(most, widthOf(row[keys[column]!])), head.length));
    const lines = [`<row r="1">${heads.map((head, column) => cell(`${letters(column)}1`, head, 1)).join("")}</row>`];
    rows.forEach((row, line) => lines.push(`<row r="${line + 2}">${keys.map((key, column) => cell(`${letters(column)}${line + 2}`, row[key])).join("")}</row>`));
    const tabled = heads.length > 0 && rows.length > 0;
    const ref = `A1:${letters(Math.max(heads.length, 1) - 1)}${rows.length + 1}`;
    if (tabled) {
      const n = ++parts;
      files.push([
        `xl/tables/table${n}.xml`,
        `${HEAD}<table xmlns="${MAIN}" id="${n}" name="Table${n}" displayName="Table${n}" ref="${ref}" totalsRowShown="0"><autoFilter ref="${ref}"/><tableColumns count="${heads.length}">${heads.map((head, column) => `<tableColumn id="${column + 1}" name="${esc(head)}"/>`).join("")}</tableColumns><tableStyleInfo name="TableStyleLight1" showFirstColumn="0" showLastColumn="0" showRowStripes="1" showColumnStripes="0"/></table>`,
      ]);
      types.push(`<Override PartName="/xl/tables/table${n}.xml" ContentType="${SHEET}.table+xml"/>`);
    }
    sheet(
      at,
      `<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>${heads.length > 0 ? cols(widths) : ""}<sheetData>${lines.join("")}</sheetData>${tabled ? '<tableParts count="1"><tablePart r:id="rId1"/></tableParts>' : ""}`,
      tabled ? [["rId1", "table", `../tables/table${parts}.xml`]] : [],
    );
    sheets.push({ name: sheetName, holds: "table", rows: rows.length });
    listed.push([sheetName, "Table", rows.length, table.source ?? "", table.sql ?? ""]);
  });

  charts.forEach((chart, order) => {
    const at = sheets.length + 2;
    const n = order + 1;
    const sheetName = name(chart.name);
    const { data } = chart;
    // The numbers it plots, as the chart reads them: the categories down column A, a series in each column after.
    const lines = [`<row r="1">${cell("A1", data.xTitle ?? " ", 1)}${data.series.map((each, column) => cell(`${letters(column + 1)}1`, each.name, 1)).join("")}</row>`];
    data.categories.forEach((category, line) => lines.push(`<row r="${line + 2}">${cell(`A${line + 2}`, category)}${data.series.map((each, column) => cell(`${letters(column + 1)}${line + 2}`, each.values[line])).join("")}</row>`));
    const widths = [data.categories.reduce((most, each) => Math.max(most, each.length), 8), ...data.series.map((each) => Math.max(each.name.length, 10))];
    const quoted = `'${sheetName.replace(/'/g, "''")}'!`;
    // The chart is the one a slide or a page of Word gets, reading this sheet in place of a workbook kept inside it.
    const xml = officeChartXml(data, look, "rId0")
      .replace(/Sheet1!/g, esc(quoted))
      .replace(/<c:externalData[^>]*>.*?<\/c:externalData>/, "");
    files.push([`xl/charts/chart${n}.xml`, xml]);
    const left = data.series.length + 2;
    const tall = Math.max(18, Math.min(34, data.horizontal ? data.categories.length * 2 + 6 : 20));
    files.push([
      `xl/drawings/drawing${n}.xml`,
      `${HEAD}<xdr:wsDr xmlns:xdr="${DRAWING}" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><xdr:twoCellAnchor><xdr:from><xdr:col>${left}</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>1</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from><xdr:to><xdr:col>${left + 10}</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>${tall + 1}</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:to><xdr:graphicFrame macro=""><xdr:nvGraphicFramePr><xdr:cNvPr id="2" name="${esc(sheetName)}"/><xdr:cNvGraphicFramePr/></xdr:nvGraphicFramePr><xdr:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></xdr:xfrm><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/chart"><c:chart xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:r="${REL}" r:id="rId1"/></a:graphicData></a:graphic></xdr:graphicFrame><xdr:clientData/></xdr:twoCellAnchor></xdr:wsDr>`,
    ]);
    files.push([`xl/drawings/_rels/drawing${n}.xml.rels`, rels([["rId1", "chart", `../charts/chart${n}.xml`]])]);
    types.push(`<Override PartName="/xl/charts/chart${n}.xml" ContentType="${OFFICE_CHART_TYPE}"/>`, `<Override PartName="/xl/drawings/drawing${n}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>`);
    sheet(at, `${cols(widths)}<sheetData>${lines.join("")}</sheetData><drawing r:id="rId1"/>`, [["rId1", "drawing", `../drawings/drawing${n}.xml`]]);
    sheets.push({ name: sheetName, holds: "chart", rows: data.categories.length });
    listed.push([sheetName, "Chart", data.categories.length, chart.from ? `From ${called.get(chart.from) ?? chart.from}` : "", data.title ?? ""]);
  });

  // The first sheet: what the workbook is, and what each sheet holds and came from.
  const heads = ["Sheet", "Holds", "Rows", "From", "Query or title"];
  const top = [options.title ? `<row r="1">${cell("A1", options.title, 1)}</row>` : "", options.dataAsOf ? `<row r="2">${cell("A2", `Data as of ${Number.isNaN(Date.parse(options.dataAsOf)) ? options.dataAsOf : new Date(options.dataAsOf).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })}`)}</row>` : ""];
  const body = [`<row r="4">${heads.map((head, column) => cell(`${letters(column)}4`, head, 1)).join("")}</row>`, ...listed.map((line, row) => `<row r="${row + 5}">${line.map((value, column) => cell(`${letters(column)}${row + 5}`, value)).join("")}</row>`)];
  const widths = heads.map((head, column) => listed.reduce((most, line) => Math.max(most, widthOf(line[column])), head.length));
  sheet(1, `${cols(widths)}<sheetData>${top.join("")}${body.join("")}</sheetData>`);
  sheets.unshift({ name: about, holds: "about", rows: listed.length });

  files.push(
    [
      "[Content_Types].xml",
      `${HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${SHEET}.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="${SHEET}.styles+xml"/>${types.join("")}</Types>`,
    ],
    ["_rels/.rels", rels([["rId1", "officeDocument", "xl/workbook.xml"]])],
    ["xl/workbook.xml", `${HEAD}<workbook xmlns="${MAIN}" xmlns:r="${REL}"><sheets>${sheets.map((each, at) => `<sheet name="${esc(each.name)}" sheetId="${at + 1}" r:id="rId${at + 1}"/>`).join("")}</sheets></workbook>`],
    ["xl/_rels/workbook.xml.rels", rels([...sheets.map((_, at): [string, string, string] => [`rId${at + 1}`, "worksheet", `worksheets/sheet${at + 1}.xml`]), [`rId${sheets.length + 1}`, "styles", "styles.xml"]])],
    [
      "xl/styles.xml",
      `${HEAD}<styleSheet xmlns="${MAIN}"><fonts count="2"><font><sz val="11"/><name val="${esc(look.font)}"/></font><font><b/><sz val="11"/><name val="${esc(look.font)}"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`,
    ],
  );
  // The package's own parts lead, as programs that read one expect.
  const lead = ["[Content_Types].xml", "_rels/.rels", "xl/workbook.xml"];
  files.sort((a, b) => (lead.indexOf(a[0]) + 1 || 9) - (lead.indexOf(b[0]) + 1 || 9));
  return { file: zip(files), sheets };
}

/** Every component a document holds, wherever it keeps them: a deck's slides, a report's or a page's own list. */
function componentsOf(document: unknown, into: Row[] = [], seen = new Set<unknown>()): Row[] {
  if (!document || typeof document !== "object" || seen.has(document)) return into;
  seen.add(document);
  if (Array.isArray(document)) for (const each of document) componentsOf(each, into, seen);
  else {
    const part = document as Row;
    if (typeof part.component === "string" && typeof part.id === "string") into.push(part);
    for (const value of Object.values(part)) if (value && typeof value === "object") componentsOf(value, into, seen);
  }
  return into;
}

export interface DocumentWorkbookOptions extends XlsxOptions {
  /** The rows a query answers with, from the host's data: the same reader the other files take. */
  rows(sourceId: string, sql: string): Promise<readonly Row[] | undefined> | readonly Row[] | undefined;
  /** Tables to put in whether or not anything reads them: the document's own, by name. */
  tables?: readonly XlsxTable[];
}

/**
 * The workbook of a deck, a report or a page: a sheet for each query its components run, a chart sheet for each
 * chart that plots on one scale, and the tables the host names besides. A query that answers nothing is left out
 * and named in `leftOut`.
 */
export async function documentToXlsx(document: { title?: string }, options: DocumentWorkbookOptions): Promise<XlsxResult & { leftOut: { component: string; why: string }[] }> {
  const tables: XlsxTable[] = [...(options.tables ?? [])];
  const charts: XlsxChart[] = [];
  const leftOut: { component: string; why: string }[] = [];
  const asked = new Map<string, { name: string; rows: readonly Row[] } | undefined>();
  // The table a query reads whole, `SELECT * FROM name`: read word by word, so a long query costs no more than its length.
  const named = (sql: string) => {
    const words = sql.slice(0, 400).trim().split(/\s+/);
    if (words.at(-1) === ";") words.pop();
    if (words.length !== 4 || words[0]!.toLowerCase() !== "select" || words[1] !== "*" || words[2]!.toLowerCase() !== "from") return undefined;
    let name = words[3]!;
    if (name.endsWith(";")) name = name.slice(0, -1);
    if (name.length > 1 && name.startsWith('"') && name.endsWith('"')) name = name.slice(1, -1);
    return /^\w+$/.test(name) ? name : undefined;
  };
  for (const part of componentsOf(document)) {
    const { sourceId, sql } = part;
    if (typeof sourceId !== "string" || typeof sql !== "string") continue;
    const key = `${sourceId}\n${sql}`;
    if (!asked.has(key)) {
      const rows = await options.rows(sourceId, sql);
      const own = named(sql);
      const have = own ? tables.find((table) => table.name === own) : undefined;
      if (!rows) asked.set(key, undefined);
      else if (have) asked.set(key, { name: have.name, rows });
      else {
        const table = { name: own ?? (typeof part.title === "string" ? part.title : typeof part.label === "string" ? part.label : String(part.id)), rows, sql, source: sourceId };
        tables.push(table);
        asked.set(key, table);
      }
    }
    const answer = asked.get(key);
    if (!answer) leftOut.push({ component: String(part.id), why: "Its query answered with no rows to read." });
    else if (part.component === "Chart") {
      const data = officeChartData(part, answer.rows as Row[]);
      if ("why" in data) leftOut.push({ component: String(part.id), why: data.why });
      else charts.push({ name: `${data.title ?? (typeof part.label === "string" ? part.label : String(part.id))} chart`, data, from: answer.name });
    }
  }
  return { ...workbookToXlsx(tables, charts, { title: document.title, ...options }), leftOut };
}

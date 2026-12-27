import { type Catalog, type ReportDocument, type SurfaceComponent, canvasItemComponents, reportOutline, upgradeReport } from "@surfaces-ui/document";
import { marks } from "./marks.js";
import { type PptxPicture, writtenRows } from "./pptx.js";

/*
 * A report as one HTML file: a page that opens in any browser with nothing beside it. Its styles and its pictures
 * are inside the file, its headings are headings with addresses of their own, and its contents are links to them.
 * A table of the host's data is a table; a chart is a picture the host takes of it, or a labelled line where the
 * host takes none.
 *
 * The file holds no script and asks nothing of the network, so it can be mailed, kept in a folder of documentation
 * or put on any web server as it is.
 */

export interface HtmlOptions {
  /** The bytes of a picture a figure names. Left out, or answering nothing, the figure is a line saying what it shows. */
  image?(name: string): Promise<PptxPicture | undefined> | PptxPicture | undefined;
  /** A picture of a figure that has no shape in HTML alone (a chart), as it is drawn here. Given the id of its component. */
  snapshot?(report: ReportDocument, component: string): Promise<PptxPicture | undefined> | PptxPicture | undefined;
  /** The rows a table reads, from the host's data. With it a table is a table, holding every row up to `maxRows`. */
  rows?(sourceId: string, sql: string): Promise<Record<string, unknown>[] | undefined> | Record<string, unknown>[] | undefined;
  /** The most rows of a table written. 500 where none is given. */
  maxRows?: number;
  /** When the report's numbers were read, as an ISO date: written under its title. */
  dataAsOf?: string;
  /** The typefaces of every word, as CSS. The reader's own interface typeface where none is named. */
  font?: string;
  /** The language of the words, as an HTML `lang`. "en" where none is given. */
  lang?: string;
}

export interface HtmlResult {
  /** The .html file, as text. */
  file: string;
  /** Figures in the file as a picture of themselves. */
  pictured: { block: string; component: string }[];
  /** Figures in the file as a table, with how many of its rows were written. */
  tabled: { block: string; component: string; rows: number; of: number }[];
  /** Figures the file holds only a line for, and why. */
  leftOut: { block: string; component: string; why: string }[];
}

export const HTML_TYPE = "text/html";

/** Text as it is safe to write between tags and inside a quoted attribute. */
export function htmlText(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

const said = (value: unknown) => (typeof value === "string" ? value : typeof value === "number" ? String(value) : "");

/** An address a link may have: the web, mail, or a place in this page. Anything else (a script) is written as words only. */
const safeAddress = (address: string) => /^(https?:\/\/|mailto:|#)/i.test(address.trim());

/** One line of Markdown: bold, italic, code and links. */
function inline(text: string, depth = 0): string {
  // Marks inside marks are read a few levels down; deeper than that the words are written as they are.
  if (depth > 6) return htmlText(text);
  const within = (words: string) => inline(words, depth + 1);
  return marks(text)
    .map((mark) => {
      if (mark.kind === "bold") return `<strong>${within(mark.text)}</strong>`;
      if (mark.kind === "italic") return `<em>${within(mark.text)}</em>`;
      if (mark.kind === "code") return `<code>${htmlText(mark.text)}</code>`;
      if (mark.kind === "link") return safeAddress(mark.address!) ? `<a href="${htmlText(mark.address!.trim())}">${within(mark.text)}</a>` : within(mark.text);
      return htmlText(mark.text);
    })
    .join("");
}

const cells = (line: string) =>
  line
    .trim()
    .replace(/^\||\|$/g, "")
    .split("|")
    .map((cell) => cell.trim());

/**
 * Markdown as HTML: headings (starting at `headingStart`, under the report's own), lists, fenced code, tables written
 * with bars, quotes and paragraphs. HTML written in the Markdown is shown as the words it is, never run.
 */
export function markdownToHtml(text: string, headingStart = 4): string {
  const out: string[] = [];
  let open: string[] = [];
  let list: { kind: "ul" | "ol"; items: string[] } | undefined;
  const close = () => {
    if (open.length > 0) out.push(`<p>${inline(open.join(" "))}</p>`);
    open = [];
    if (list) out.push(`<${list.kind}>${list.items.map((item) => `<li>${inline(item)}</li>`).join("")}</${list.kind}>`);
    list = undefined;
  };
  const lines = text.split("\n");
  for (let at = 0; at < lines.length; at++) {
    const raw = lines[at]!;
    const line = raw.trim();
    const fence = /^(```|~~~)\s*([\w+-]*)$/.exec(line);
    if (fence) {
      close();
      const code: string[] = [];
      for (at++; at < lines.length && lines[at]!.trim() !== fence[1]; at++) code.push(lines[at]!);
      out.push(`<pre${fence[2] ? ` data-language="${htmlText(fence[2])}"` : ""}><code>${htmlText(code.join("\n"))}</code></pre>`);
      continue;
    }
    if (line.includes("|") && /^\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?$/.test((lines[at + 1] ?? "").trim())) {
      close();
      const head = cells(line);
      const body: string[][] = [];
      for (at += 2; at < lines.length && lines[at]!.includes("|") && lines[at]!.trim(); at++) body.push(cells(lines[at]!));
      at--;
      out.push(
        `<div class="table"><table><thead><tr>${head.map((cell) => `<th>${inline(cell)}</th>`).join("")}</tr></thead><tbody>${body.map((row) => `<tr>${head.map((_, column) => `<td>${inline(row[column] ?? "")}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`,
      );
      continue;
    }
    const heading = /^(#{1,6})\s(.*)$/.exec(line);
    const point = /^[-*+]\s(.*)$/.exec(line);
    const numbered = /^\d{1,9}[.)]\s(.*)$/.exec(line);
    const quote = /^>\s?(.*)$/.exec(line);
    if (!line) close();
    else if (heading) {
      close();
      const level = Math.min(6, headingStart + heading[1]!.length - 1);
      out.push(`<h${level}>${inline(heading[2]!.trimStart())}</h${level}>`);
    } else if (point || numbered) {
      const kind = point ? "ul" : "ol";
      if (open.length > 0 || (list && list.kind !== kind)) close();
      list ??= { kind, items: [] };
      list.items.push((point ?? numbered)![1]!.trimStart());
    } else if (quote) {
      close();
      const said = [quote[1]!];
      for (; at + 1 < lines.length && /^>\s?/.test(lines[at + 1]!.trim()); at++) said.push(lines[at + 1]!.trim().replace(/^>\s?/, ""));
      out.push(`<blockquote><p>${inline(said.join(" "))}</p></blockquote>`);
    } else if (/^(-{3,}|\*{3,}|_{3,})$/.test(line)) {
      close();
      out.push("<hr>");
    } else {
      if (list) close();
      open.push(line);
    }
  }
  close();
  return out.join("\n");
}

function base64(bytes: Uint8Array): string {
  const letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  let out = "";
  for (let at = 0; at < bytes.length; at += 3) {
    const a = bytes[at]!;
    const b = bytes[at + 1];
    const c = bytes[at + 2];
    out += letters[a >> 2]! + letters[((a & 3) << 4) | ((b ?? 0) >> 4)]! + (b === undefined ? "=" : letters[((b & 15) << 2) | ((c ?? 0) >> 6)]!) + (c === undefined ? "=" : letters[c & 63]!);
  }
  return out;
}

/** An address for a heading, made of its words: lower case, joined with dashes, and unlike any before it. */
function anchors() {
  const taken = new Set<string>();
  return (text: string, fallback: string) => {
    const made =
      text
        .toLowerCase()
        .normalize("NFKD")
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "")
        .slice(0, 60) || fallback;
    let name = made;
    for (let n = 2; taken.has(name); n++) name = `${made}-${n}`;
    taken.add(name);
    return name;
  };
}

const STYLE = `
:root { color-scheme: light dark; --text: #111827; --soft: #4b5563; --faint: #6b7280; --line: #e5e7eb; --fill: #f3f4f6; --page: #ffffff; --link: #1d4ed8; }
@media (prefers-color-scheme: dark) { :root { --text: #ecedf2; --soft: #c3c6d1; --faint: #a4a7b5; --line: #2a2c35; --fill: #17181d; --page: #0f1013; --link: #9aa2ff; } }
* { box-sizing: border-box; }
html { -webkit-text-size-adjust: 100%; }
body { margin: 0; background: var(--page); color: var(--text); font: 16px/1.6 var(--font); }
main { max-width: 46rem; margin: 0 auto; padding: 3rem 1.25rem 5rem; }
header.top { margin-bottom: 2.5rem; }
h1 { font-size: 2.25rem; line-height: 1.15; margin: 0 0 .5rem; letter-spacing: -.01em; }
.subtitle { font-size: 1.25rem; color: var(--soft); margin: 0 0 .5rem; }
.byline { font-size: .875rem; color: var(--faint); margin: 0; }
nav.contents { border: 1px solid var(--line); border-radius: 8px; padding: 1rem 1.25rem; margin: 0 0 2.5rem; }
nav.contents h2 { font-size: 1rem; margin: 0 0 .5rem; }
nav.contents ol { list-style: none; margin: 0; padding: 0; }
nav.contents li { margin: .2rem 0; }
nav.contents li[data-level="2"] { padding-left: 1.25rem; }
nav.contents li[data-level="3"] { padding-left: 2.5rem; }
h2 { font-size: 1.6rem; line-height: 1.25; margin: 2.5rem 0 .75rem; }
h3 { font-size: 1.25rem; line-height: 1.3; margin: 2rem 0 .5rem; }
h4 { font-size: 1.05rem; margin: 1.5rem 0 .5rem; }
h5, h6 { font-size: 1rem; margin: 1.25rem 0 .5rem; }
h2, h3, h4, h5, h6 { scroll-margin-top: 1rem; break-after: avoid; }
p, ul, ol, blockquote, pre { margin: 0 0 1rem; }
ul, ol { padding-left: 1.5rem; }
li { margin: .2rem 0; }
a { color: var(--link); text-underline-offset: 2px; }
code { font: .875em ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; background: var(--fill); border-radius: 4px; padding: .1em .3em; }
pre { background: var(--fill); border: 1px solid var(--line); border-radius: 8px; padding: .9rem 1rem; overflow-x: auto; }
pre code { background: none; padding: 0; }
blockquote { border-left: 3px solid var(--line); padding-left: 1rem; color: var(--soft); }
hr { border: 0; border-top: 1px solid var(--line); margin: 2rem 0; }
figure { margin: 1.5rem 0; break-inside: avoid; }
figure[data-width="half"] { max-width: 50%; }
/* A picture of a chart is taken on a light page and may be see-through: it keeps a light ground wherever it is read. */
figure img { display: block; max-width: 100%; height: auto; border-radius: 6px; background: #ffffff; }
figcaption { font-size: .875rem; color: var(--faint); margin-top: .5rem; }
.table { overflow-x: auto; margin: 0 0 1rem; }
figure .table { margin: 0; }
table { border-collapse: collapse; width: 100%; font-size: .9rem; }
th, td { text-align: left; padding: .45rem .7rem; border-bottom: 1px solid var(--line); vertical-align: top; }
th { background: var(--fill); font-weight: 600; white-space: nowrap; }
td.n, th.n { text-align: right; font-variant-numeric: tabular-nums; }
.stat .label { font-size: .875rem; color: var(--faint); margin: 0; }
.stat .value { font-size: 2rem; font-weight: 700; line-height: 1.2; margin: 0 0 1rem; }
.left-out { color: var(--faint); font-style: italic; }
.more { font-size: .8rem; color: var(--faint); margin: .4rem 0 0; }
.break { border: 0; border-top: 1px dashed var(--line); margin: 3rem 0; }
footer.foot { margin-top: 4rem; padding-top: 1rem; border-top: 1px solid var(--line); font-size: .8rem; color: var(--faint); }
@media (max-width: 40rem) { figure[data-width="half"] { max-width: 100%; } h1 { font-size: 1.8rem; } }
@media print {
  :root { color-scheme: light; --text: #111827; --soft: #4b5563; --faint: #6b7280; --line: #e5e7eb; --fill: #f3f4f6; --page: #ffffff; --link: #111827; }
  main { max-width: none; padding: 0; }
  .break { border: 0; margin: 0; break-after: page; }
  nav.contents { break-after: page; }
  a { text-decoration: none; }
}
`.trim();

/**
 * Writes a report as one HTML file. The answer says which figures are in the file as a picture of themselves, which
 * as a table, and which only as a line.
 */
export async function reportToHtml(given: ReportDocument, _catalog: Catalog, options: HtmlOptions = {}): Promise<HtmlResult> {
  const report = upgradeReport(given);
  const pictured: HtmlResult["pictured"] = [];
  const tabled: HtmlResult["tabled"] = [];
  const leftOut: HtmlResult["leftOut"] = [];
  const body: string[] = [];
  const anchor = anchors();

  const picture = (found: PptxPicture, shows: string) =>
    `<img src="data:image/${found.type};base64,${base64(found.bytes)}" alt="${htmlText(shows)}"${found.width && found.height ? ` width="${Math.round(found.width)}" height="${Math.round(found.height)}"` : ""}>`;

  const table = (columns: string[], rows: Record<string, unknown>[], of: number) => {
    const numeric = columns.map((column) => rows.every((row) => row[column] == null || typeof row[column] === "number"));
    const shown = (value: unknown) => (value == null ? "" : typeof value === "number" ? value.toLocaleString("en-US", { maximumFractionDigits: 2 }) : value instanceof Date ? value.toISOString().slice(0, 10) : String(value));
    const named = (column: string) => column.replace(/_/g, " ").replace(/^./, (first) => first.toUpperCase());
    const cls = (at: number) => (numeric[at] ? ' class="n"' : "");
    return `<div class="table"><table><thead><tr>${columns.map((column, at) => `<th scope="col"${cls(at)}>${htmlText(named(column))}</th>`).join("")}</tr></thead><tbody>${rows
      .map((row) => `<tr>${columns.map((column, at) => `<td${cls(at)}>${htmlText(shown(row[column]))}</td>`).join("")}</tr>`)
      .join("")}</tbody></table></div>${of > rows.length ? `<p class="more">The first ${rows.length.toLocaleString("en-US")} of ${of.toLocaleString("en-US")} rows.</p>` : ""}`;
  };

  /** What a component says, as HTML, where it is only words. Nothing where it is not. */
  const wordsOf = (part: SurfaceComponent & Record<string, unknown>): string | undefined => {
    if (part.component === "Markdown") return markdownToHtml(said(part.text));
    if (part.component === "Text") {
      const variant = said(part.variant);
      const tag = { h1: "h3", h2: "h3", h3: "h4", h4: "h4", h5: "h5" }[variant];
      return tag ? `<${tag}>${htmlText(said(part.text))}</${tag}>` : `<p${variant === "caption" ? ' class="more"' : ""}>${htmlText(said(part.text))}</p>`;
    }
    if (part.component === "Stat") return `<div class="stat"><p class="label">${htmlText(said(part.label))}</p><p class="value">${htmlText(said(part.value))}</p></div>`;
    return undefined;
  };

  const outline = reportOutline(report);
  const names = new Map<string, string>();
  for (const item of outline) names.set(item.id, anchor(item.text, item.id));

  for (const block of report.blocks) {
    if (block.kind === "heading") {
      const level = (block.level ?? 1) + 1;
      body.push(`<h${level} id="${htmlText(names.get(block.id) ?? anchor(block.text, block.id))}">${htmlText(block.text)}</h${level}>`);
    } else if (block.kind === "text") body.push(markdownToHtml(block.text));
    else if (block.kind === "break") body.push('<hr class="break">');
    else {
      const parts = canvasItemComponents(report, block.component) as (SurfaceComponent & Record<string, unknown>)[];
      const part = parts[0];
      if (!part) continue;
      let inner: string;
      const line = (why: string) => {
        leftOut.push({ block: block.id, component: part.component, why });
        return `<p class="left-out">[${htmlText(part.component)}${said(part.title) ? `: ${htmlText(said(part.title))}` : ""}, not exported]</p>`;
      };
      const words = parts.length === 1 ? wordsOf(part) : undefined;
      if (part.component === "Image") {
        const found = await Promise.resolve(options.image?.(said(part.src))).catch(() => undefined);
        inner = found ? picture(found, said(part.alt)) : line("The host gave no bytes for this picture.");
      } else if (words) inner = words;
      else {
        let made: string | undefined;
        const written = /Table/.test(part.component) ? writtenRows(part) : undefined;
        if (written || (options.rows && typeof part.sql === "string" && typeof part.sourceId === "string" && /Grid|Table/.test(part.component) && !Array.isArray(part.y))) {
          const rows = written ? written.rows : await Promise.resolve(options.rows!(part.sourceId as string, part.sql as string)).catch(() => undefined);
          const columns = written ? written.columns : rows?.[0] ? Object.keys(rows[0]) : [];
          if (rows && columns.length > 0) {
            const most = options.maxRows ?? 500;
            made = table(columns, rows.slice(0, most), rows.length);
            tabled.push({ block: block.id, component: part.component, rows: Math.min(rows.length, most), of: rows.length });
          }
        }
        if (!made) {
          const shot = await Promise.resolve(options.snapshot?.(report, block.component)).catch(() => undefined);
          if (shot) {
            pictured.push({ block: block.id, component: part.component });
            made = picture(shot, block.caption ?? (said(part.title) || part.component));
          } else made = line(options.snapshot ? "No picture of it could be taken." : "It has no shape in HTML alone, and the host takes no pictures.");
        }
        inner = made;
      }
      body.push(`<figure${block.width === "half" ? ' data-width="half"' : ""}>${inner}${block.caption ? `<figcaption>${htmlText(block.caption)}</figcaption>` : ""}</figure>`);
    }
  }

  const look = report.look ?? {};
  const asOf = options.dataAsOf && !Number.isNaN(Date.parse(options.dataAsOf)) ? `Data as of ${new Date(options.dataAsOf).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}` : undefined;
  const byline = [report.author, report.date, asOf].filter(Boolean).join(" \u00B7 ");
  const contents =
    look.contents && outline.length > 0
      ? `<nav class="contents" aria-labelledby="contents-title"><h2 id="contents-title">Contents</h2><ol>${outline.map((item) => `<li data-level="${item.level}"><a href="#${htmlText(names.get(item.id)!)}">${htmlText(item.text)}</a></li>`).join("")}</ol></nav>`
      : "";
  const foot = [look.header, look.footer].filter(Boolean).join(" \u00B7 ");
  const font = options.font ?? 'system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';
  const file = `<!doctype html>
<html lang="${htmlText(options.lang ?? "en")}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${htmlText(report.title)}</title>
${report.author ? `<meta name="author" content="${htmlText(report.author)}">\n` : ""}${report.subtitle ? `<meta name="description" content="${htmlText(report.subtitle)}">\n` : ""}<style>
:root { --font: ${font.replace(/[<>{};]/g, "")}; }
${STYLE}
</style>
</head>
<body>
<main>
<header class="top">
<h1>${htmlText(report.title)}</h1>
${report.subtitle ? `<p class="subtitle">${htmlText(report.subtitle)}</p>\n` : ""}${byline ? `<p class="byline">${htmlText(byline)}</p>\n` : ""}</header>
${contents}
${body.join("\n")}
${foot ? `<footer class="foot">${htmlText(foot)}</footer>\n` : ""}</main>
</body>
</html>
`;
  return { file, pictured, tabled, leftOut };
}

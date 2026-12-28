import { type Catalog, type ReportDocument, type SurfaceComponent, canvasItemComponents, reportOutline, upgradeReport } from "@surfaces-ui/document";
import { type PptxPicture, writtenRows } from "./pptx.js";

/*
 * A report as Markdown: the form documentation is kept in beside code, in a wiki or in a repository. Its text is
 * already Markdown and is written as it is; its headings are Markdown headings; a table of the host's data is a
 * table. Markdown holds no pictures of its own, so a picture is a file to be saved beside the text, named in it by
 * a relative address.
 */

export interface MarkdownOptions {
  /** The bytes of a picture a figure names. Left out, or answering nothing, the figure is a line saying what it shows. */
  image?(name: string): Promise<PptxPicture | undefined> | PptxPicture | undefined;
  /** A picture of a figure that has no shape in Markdown (a chart), as it is drawn here. Given the id of its component. */
  snapshot?(report: ReportDocument, component: string): Promise<PptxPicture | undefined> | PptxPicture | undefined;
  /** The rows a table reads, from the host's data. With it a table is a table, holding every row up to `maxRows`. */
  rows?(sourceId: string, sql: string): Promise<Record<string, unknown>[] | undefined> | Record<string, unknown>[] | undefined;
  /** The most rows of a table written. 200 where none is given. */
  maxRows?: number;
  /** When the report's numbers were read, as an ISO date: written under its title. */
  dataAsOf?: string;
  /** The folder the pictures are named in, relative to the text. "images" where none is given; "" for beside the text. */
  pictures?: string;
}

export interface MarkdownResult {
  /** The .md file, as text. */
  file: string;
  /** The pictures the text names, to be saved at `path` relative to it. */
  pictures: { path: string; bytes: Uint8Array; type: PptxPicture["type"] }[];
  /** Figures in the file as a picture of themselves. */
  pictured: { block: string; component: string }[];
  /** Figures in the file as a table, with how many of its rows were written. */
  tabled: { block: string; component: string; rows: number; of: number }[];
  /** Figures the file holds only a line for, and why. */
  leftOut: { block: string; component: string; why: string }[];
}

export const MARKDOWN_TYPE = "text/markdown";

const said = (value: unknown) => (typeof value === "string" ? value : typeof value === "number" ? String(value) : "");
/** Words on one line, with what Markdown would read as marks written plainly. */
const plain = (text: string) => text.replace(/\s+/g, " ").trim().replace(/([\\`*_[\]<>|])/g, "\\$1");
const cell = (text: string) => text.replace(/\s+/g, " ").trim().replace(/\\/g, "\\\\").replace(/\|/g, "\\|").replace(/</g, "&lt;");

/** The address GitHub and most readers give a heading: its words in lower case, joined with dashes. */
function anchors() {
  const taken = new Map<string, number>();
  return (text: string) => {
    const made = text
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s-]/gu, "")
      .trim()
      .replace(/\s/g, "-");
    const seen = taken.get(made) ?? 0;
    taken.set(made, seen + 1);
    return seen === 0 ? made : `${made}-${seen}`;
  };
}

/** Lowers every Markdown heading in a text by `by` levels, outside fenced code, so it sits under the report's own headings. */
function lowered(text: string, by: number): string {
  let fenced: string | undefined;
  return text
    .split("\n")
    .map((line) => {
      const fence = /^\s*(```|~~~)/.exec(line)?.[1];
      if (fence && (!fenced || fenced === fence)) fenced = fenced ? undefined : fence;
      if (fenced && !fence) return line;
      const heading = /^(#{1,6})(\s.*)$/.exec(line);
      return heading ? `${"#".repeat(Math.min(6, heading[1]!.length + by))}${heading[2]}` : line;
    })
    .join("\n");
}

/**
 * Writes a report as Markdown. The answer holds the text, the pictures to save beside it, and which figures are in
 * the file as a picture, which as a table, and which only as a line.
 */
export async function reportToMarkdown(given: ReportDocument, _catalog: Catalog, options: MarkdownOptions = {}): Promise<MarkdownResult> {
  const report = upgradeReport(given);
  const pictures: MarkdownResult["pictures"] = [];
  const pictured: MarkdownResult["pictured"] = [];
  const tabled: MarkdownResult["tabled"] = [];
  const leftOut: MarkdownResult["leftOut"] = [];
  const out: string[] = [];
  const folder = (options.pictures ?? "images")
    .split("/")
    .filter((part, n) => part !== "" && !(n === 0 && part === "."))
    .join("/");
  const saved = new Map<Uint8Array, string>();

  const picture = (found: PptxPicture, name: string, shows: string) => {
    let path = saved.get(found.bytes);
    if (!path) {
      const base = name.replace(/[^A-Za-z0-9_-]+/g, "-").replace(/^-|-$/g, "") || `figure-${pictures.length + 1}`;
      path = `${folder ? `${folder}/` : ""}${base}.${found.type === "jpeg" ? "jpg" : found.type}`;
      for (let n = 2; pictures.some((each) => each.path === path); n++) path = `${folder ? `${folder}/` : ""}${base}-${n}.${found.type === "jpeg" ? "jpg" : found.type}`;
      saved.set(found.bytes, path);
      pictures.push({ path, bytes: found.bytes, type: found.type });
    }
    return `![${plain(shows)}](${path})`;
  };

  const table = (columns: string[], rows: Record<string, unknown>[], of: number) => {
    const numeric = columns.map((column) => rows.every((row) => row[column] == null || typeof row[column] === "number"));
    const shown = (value: unknown) => (value == null ? "" : typeof value === "number" ? value.toLocaleString("en-US", { maximumFractionDigits: 2 }) : value instanceof Date ? value.toISOString().slice(0, 10) : String(value));
    const named = (column: string) => column.replace(/_/g, " ").replace(/^./, (first) => first.toUpperCase());
    const line = (cells: string[]) => `| ${cells.join(" | ")} |`;
    return [line(columns.map((column) => cell(named(column)))), line(numeric.map((right) => (right ? "---:" : "---"))), ...rows.map((row) => line(columns.map((column) => cell(shown(row[column]))))), ...(of > rows.length ? ["", `_The first ${rows.length.toLocaleString("en-US")} of ${of.toLocaleString("en-US")} rows._`] : [])].join("\n");
  };

  const wordsOf = (part: SurfaceComponent & Record<string, unknown>): string | undefined => {
    if (part.component === "Markdown") return lowered(said(part.text), 3);
    if (part.component === "Text") {
      const variant = said(part.variant);
      const marks = { h1: "###", h2: "###", h3: "####", h4: "####", h5: "#####" }[variant];
      return marks ? `${marks} ${plain(said(part.text))}` : variant === "caption" ? `_${plain(said(part.text))}_` : plain(said(part.text));
    }
    if (part.component === "Stat") return `**${plain(said(part.value))}**  \n${plain(said(part.label))}`;
    return undefined;
  };

  const asOf = options.dataAsOf && !Number.isNaN(Date.parse(options.dataAsOf)) ? `Data as of ${new Date(options.dataAsOf).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}` : undefined;
  const byline = [report.author, report.date, asOf].filter(Boolean).join(" \u00B7 ");
  out.push(`# ${plain(report.title)}`);
  if (report.subtitle) out.push(`_${plain(report.subtitle)}_`);
  if (byline) out.push(plain(byline));
  const outline = reportOutline(report);
  if (report.look?.contents && outline.length > 0) {
    const anchor = anchors();
    out.push("## Contents", outline.map((item) => `${"  ".repeat(item.level - 1)}- [${plain(item.text)}](#${anchor(item.text)})`).join("\n"));
  }

  for (const block of report.blocks) {
    if (block.kind === "heading") out.push(`${"#".repeat((block.level ?? 1) + 1)} ${plain(block.text)}`);
    else if (block.kind === "text") out.push(lowered(block.text.trim(), 3));
    else if (block.kind === "break") out.push("---");
    else {
      const parts = canvasItemComponents(report, block.component) as (SurfaceComponent & Record<string, unknown>)[];
      const part = parts[0];
      if (!part) continue;
      const line = (why: string) => {
        leftOut.push({ block: block.id, component: part.component, why });
        return `_[${part.component}${said(part.title) ? `: ${plain(said(part.title))}` : ""}, not exported]_`;
      };
      const words = parts.length === 1 ? wordsOf(part) : undefined;
      let made: string | undefined;
      if (part.component === "Image") {
        const found = await Promise.resolve(options.image?.(said(part.src))).catch(() => undefined);
        made = found ? picture(found, said(part.src), said(part.alt)) : line("The host gave no bytes for this picture.");
      } else if (words) made = words;
      else {
        const written = /Table/.test(part.component) ? writtenRows(part) : undefined;
        if (written || (options.rows && typeof part.sql === "string" && typeof part.sourceId === "string" && /Grid|Table/.test(part.component) && !Array.isArray(part.y))) {
          const rows = written ? written.rows : await Promise.resolve(options.rows!(part.sourceId as string, part.sql as string)).catch(() => undefined);
          const columns = written ? written.columns : rows?.[0] ? Object.keys(rows[0]) : [];
          if (rows && columns.length > 0) {
            const most = options.maxRows ?? 200;
            made = table(columns, rows.slice(0, most), rows.length);
            tabled.push({ block: block.id, component: part.component, rows: Math.min(rows.length, most), of: rows.length });
          }
        }
        if (!made) {
          const shot = await Promise.resolve(options.snapshot?.(report, block.component)).catch(() => undefined);
          if (shot) {
            pictured.push({ block: block.id, component: part.component });
            made = picture(shot, block.component, block.caption ?? (said(part.title) || part.component));
          } else made = line(options.snapshot ? "No picture of it could be taken." : "It has no shape in Markdown, and the host takes no pictures.");
        }
      }
      out.push(made);
      if (block.caption) out.push(`_${plain(block.caption)}_`);
    }
  }
  const foot = [report.look?.header, report.look?.footer].filter(Boolean).join(" \u00B7 ");
  if (foot) out.push("---", `_${plain(foot)}_`);
  return { file: `${out.join("\n\n")}\n`, pictures, pictured, tabled, leftOut };
}

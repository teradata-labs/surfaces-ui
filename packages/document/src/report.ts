import { z } from "zod";
import { canvasItemComponents, heldBy } from "./canvas.js";
import type { Catalog, ValidationIssue } from "./catalog.js";
import { A2UI_VERSION } from "./dynamic.js";
import type { Surface, SurfaceComponent } from "./surface.js";
import { upgradeComponent } from "./upgrade.js";
import type { ThemeRequest } from "@surfaces-ui/tokens";
import { type DocumentThemeOptions, checkedTheme } from "./documentTheme.js";

/*
 * A report: something written to be read from the top, flowing down the screen and across sheets of paper. Its
 * blocks are in reading order: headings, text, and figures, a figure being any component of the catalog (a chart,
 * a table, a picture). Nothing in it is placed: a paragraph added pushes the rest down, and where a sheet ends is
 * worked out when it is printed. A deck is for what is presented; a report is for what is handed over and read.
 */

/** The sheet a report is printed on. */
export const REPORT_PAPERS = ["a4", "letter"] as const;
export type ReportPaper = (typeof REPORT_PAPERS)[number];

interface ReportBlockBase {
  /** Unique in the report; letters, digits, `-` and `_`. A heading's is its address (`#<id>`). */
  id: string;
}

/** A heading: 1 opens a part of the report, 2 and 3 divide it. */
export interface ReportHeading extends ReportBlockBase {
  kind: "heading";
  text: string;
  level?: 1 | 2 | 3;
}

/** Words, written as Markdown: paragraphs, lists, bold and italic, links. */
export interface ReportText extends ReportBlockBase {
  kind: "text";
  text: string;
}

/** A component of the catalog, set in the run of the text: a chart, a table, a picture, a row of numbers. */
export interface ReportFigure extends ReportBlockBase {
  kind: "figure";
  /** The id of the component it shows, among the report's `components`; whatever that holds comes with it. */
  component: string;
  /** A line under it saying what it shows. */
  caption?: string;
  /** How wide it is set: the width of the text (the default), or half of it, in the middle. */
  width?: "full" | "half";
}

/** What follows starts on a new sheet when the report is printed. Nothing on screen. */
export interface ReportBreak extends ReportBlockBase {
  kind: "break";
}

export type ReportBlock = ReportHeading | ReportText | ReportFigure | ReportBreak;
export const REPORT_BLOCK_KINDS = ["heading", "text", "figure", "break"] as const;

/** What every sheet carries when a report is printed: a line at its head and its foot, and its number. */
export interface ReportLook {
  header?: string;
  footer?: string;
  /** Number the sheets, at the foot. */
  numbers?: boolean;
  /** List the report's headings after its title. */
  contents?: boolean;
}

/** A report as a document: plain JSON, so it can be saved, versioned, reviewed, sent to an agent and edited by one. */
export interface ReportDocument {
  id: string;
  title: string;
  /** A line under the title: what the report is about, or who it is for. */
  subtitle?: string;
  /** Who wrote it, and when, as they are to be read: "Solutions team", "December 2026". */
  author?: string;
  date?: string;
  /** The catalog its figures' components come from. */
  catalogId: string;
  a2ui?: string;
  theme?: ThemeRequest;
  paper?: ReportPaper;
  look?: ReportLook;
  /** What it says, in reading order. */
  blocks: ReportBlock[];
  /** The components its figures show and whatever they hold, as a page lists them. None may have the id "root". */
  components: SurfaceComponent[];
  /** Values the components bind to with `{ "@path": … }`. */
  data?: unknown;
}

/** The most blocks a report holds, and characters a heading, a block of text and a caption run to. */
export const REPORT_LIMITS = { blocks: 600, heading: 200, text: 20000, caption: 300, line: 120 } as const;

const BLOCK_ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;
const id = z.string().regex(BLOCK_ID, "A block's id is letters, digits, - and _, 64 at most.");
const blockSchema = z.discriminatedUnion("kind", [
  z.strictObject({ id, kind: z.literal("heading"), text: z.string().min(1, "A heading needs words.").max(REPORT_LIMITS.heading), level: z.union([z.literal(1), z.literal(2), z.literal(3)]).optional() }),
  z.strictObject({ id, kind: z.literal("text"), text: z.string().max(REPORT_LIMITS.text) }),
  z.strictObject({ id, kind: z.literal("figure"), component: z.string().min(1), caption: z.string().max(REPORT_LIMITS.caption).optional(), width: z.enum(["full", "half"]).optional() }),
  z.strictObject({ id, kind: z.literal("break") }),
]);
const line = z.string().max(REPORT_LIMITS.line).optional();
const reportSchema = z.strictObject({
  id: z.string().min(1),
  title: z.string().min(1, "A report needs a title.").max(REPORT_LIMITS.heading),
  subtitle: z.string().max(REPORT_LIMITS.caption).optional(),
  author: line,
  date: line,
  catalogId: z.string().min(1),
  a2ui: z.string().optional(),
  theme: z.record(z.string(), z.unknown()).optional(),
  paper: z.enum(REPORT_PAPERS).optional(),
  look: z.strictObject({ header: line, footer: line, numbers: z.boolean().optional(), contents: z.boolean().optional() }).optional(),
  blocks: z.array(blockSchema).max(REPORT_LIMITS.blocks),
  components: z.array(z.looseObject({ id: z.string().min(1), component: z.string() })),
  data: z.unknown().optional(),
});

const shapeIssues = (error: z.ZodError): ValidationIssue[] => error.issues.map((issue) => ({ path: `/${issue.path.join("/")}`, message: issue.message }));

/** A report in the current A2UI version. Safe on every report taken from storage. */
export function upgradeReport(report: ReportDocument): ReportDocument {
  if (report.a2ui === A2UI_VERSION) return report;
  return { ...report, a2ui: A2UI_VERSION, components: report.components.map(upgradeComponent) };
}

/** Reads a report from outside (a file, storage, an agent): the document, or every problem with its shape. */
export function parseReport(input: unknown): { report: ReportDocument } | { problems: ValidationIssue[] } {
  const parsed = reportSchema.safeParse(input);
  if (!parsed.success) return { problems: shapeIssues(parsed.error) };
  return { report: upgradeReport(parsed.data as unknown as ReportDocument) };
}

/**
 * Every problem in a report: its shape, two blocks with one id, a figure with no component, and each component
 * checked against the catalog. A report that passes can be drawn.
 */
export function validateReport(given: ReportDocument, catalog: Catalog): ValidationIssue[] {
  const shape = reportSchema.safeParse(given);
  if (!shape.success) return shapeIssues(shape.error);
  const report = upgradeReport(given);
  const issues: ValidationIssue[] = [];
  if (report.catalogId !== catalog.id) issues.push({ path: "/catalogId", message: `The report is for catalog "${report.catalogId}", not "${catalog.id}".` });
  const ids = new Set<string>();
  for (const component of report.components) {
    if (component.id === "root") issues.push({ path: "/components/root", message: 'No component of a report may have the id "root": a report has no one root.' });
    if (ids.has(component.id)) issues.push({ path: `/components/${component.id}`, message: "Two components have this id." });
    ids.add(component.id);
    for (const issue of catalog.validateComponent(component)) issues.push({ path: `/components/${component.id}${issue.path}`, message: issue.message });
  }
  for (const component of report.components) {
    for (const held of heldBy(component)) if (!ids.has(held)) issues.push({ path: `/components/${component.id}`, message: `Refers to "${held}", which is not in the report.` });
  }
  const seen = new Set<string>();
  const shown = new Set<string>();
  for (const [index, block] of report.blocks.entries()) {
    const at = `/blocks/${index}`;
    if (seen.has(block.id)) issues.push({ path: `${at}/id`, message: `Two blocks have the id "${block.id}".` });
    seen.add(block.id);
    if (block.kind !== "figure") continue;
    if (!ids.has(block.component)) issues.push({ path: at, message: `Shows "${block.component}", which is not among the components.` });
    if (shown.has(block.component)) issues.push({ path: at, message: `Two figures show "${block.component}".` });
    shown.add(block.component);
  }
  return issues;
}

/**
 * One figure as a surface, ready for `SurfaceView`: its component stands as the root, and every other component of
 * the report comes with it, so what it holds is found.
 */
export function reportFigureSurface(given: ReportDocument, component: string): Surface {
  const report = upgradeReport(given);
  const components = Object.fromEntries(report.components.map((each) => [each.id, each]));
  const own = components[component];
  return {
    surfaceId: `${report.id}:${component}`,
    catalogId: report.catalogId,
    a2ui: A2UI_VERSION,
    components: own ? { ...components, root: { ...own, id: "root" } } : components,
    data: report.data ?? {},
    ...(report.theme ? { theme: { ...report.theme } } : {}),
  };
}

/** One line of a report's contents: a heading, and how deep it is. */
export interface ReportOutlineItem {
  id: string;
  text: string;
  level: 1 | 2 | 3;
}

/** The report's headings, in order: its table of contents. */
export function reportOutline(report: Pick<ReportDocument, "blocks">): ReportOutlineItem[] {
  return report.blocks.flatMap((block) => (block.kind === "heading" ? [{ id: block.id, text: block.text, level: block.level ?? 1 }] : []));
}

/** Everything a report says as plain words, a block to a line: what a search reads, and a rough count of its length. */
export function reportWords(report: Pick<ReportDocument, "title" | "subtitle" | "blocks">): string {
  return [report.title, report.subtitle, ...report.blocks.map((block) => (block.kind === "heading" || block.kind === "text" ? block.text : block.kind === "figure" ? block.caption : undefined))].filter(Boolean).join("\n");
}

/** One change to a report. An agent or an editor changing a report answers with a list of these. */
export type ReportEdit =
  /**
   * Adds a block, or replaces the one with the same id. `index` is where a new one goes; left out, at the end. A
   * figure's `components` are the component it shows and whatever that holds: they join the report with it.
   */
  | { op: "set"; block: ReportBlock; index?: number; components?: SurfaceComponent[] }
  /** Removes a block; a figure's component, and whatever that holds, goes with it. */
  | { op: "remove"; id: string }
  /** Moves a block to a place in the report. */
  | { op: "move"; id: string; index: number }
  /** Changes some props of a component a figure shows. A prop set to null is removed. */
  | { op: "update"; id: string; props: Record<string, unknown> }
  /** Changes what the report says of itself: any of its title, subtitle, author, date, paper and look. An empty string takes a line away. */
  | { op: "about"; title?: string; subtitle?: string; author?: string; date?: string; paper?: ReportPaper; look?: ReportLook }
  /** How the whole report looks: the whole request, replacing what was there. Left out or empty, the look of the page around it. One a theme refuses is refused whole. */
  | { op: "theme"; theme?: ThemeRequest };

export interface ReportEditResult {
  report: ReportDocument;
  /** Edits that were refused, each with why. The report holds every edit that was not. */
  issues: ValidationIssue[];
}

/** Applies edits in order. One that would leave the report invalid is refused and reported, and the rest still apply. */
export function editReport(given: ReportDocument, edits: ReportEdit[], catalog: Catalog, options: DocumentThemeOptions = {}): ReportEditResult {
  let report = upgradeReport(given);
  const issues: ValidationIssue[] = [];
  const place = (index: number | undefined, length: number) => Math.max(0, Math.min(length, index ?? length));
  const without = (components: SurfaceComponent[], root: string) => {
    const gone = new Set(canvasItemComponents({ components }, root).map((component) => component.id));
    return components.filter((component) => !gone.has(component.id));
  };
  for (const [n, edit] of edits.entries()) {
    const at = `/${n}`;
    let next: ReportDocument | undefined;
    if (edit.op === "theme") {
      const checked = checkedTheme(edit.theme, options.themes);
      if (checked.problems.length > 0) {
        issues.push(...checked.problems.map((message) => ({ path: `${at}/theme`, message })));
        continue;
      }
      const { theme: _was, ...rest } = report;
      next = checked.theme ? { ...rest, theme: checked.theme } : rest;
    } else if (edit.op === "about") {
      const { op: _op, look, ...lines } = edit;
      const changed: Record<string, unknown> = { ...report };
      for (const [name, value] of Object.entries(lines)) {
        if (value === undefined) continue;
        if (value === "" && name !== "title") delete changed[name];
        else changed[name] = value;
      }
      if (look !== undefined) {
        const kept = Object.fromEntries(Object.entries(look).filter(([, value]) => value !== undefined && value !== "" && value !== false));
        if (Object.keys(kept).length > 0) changed.look = kept;
        else delete changed.look;
      }
      next = changed as unknown as ReportDocument;
    } else if (edit.op === "update") {
      const index = report.components.findIndex((component) => component.id === edit.id);
      if (index < 0) {
        issues.push({ path: at, message: `There is no component "${edit.id}" in the report.` });
        continue;
      }
      const changed: Record<string, unknown> = { ...report.components[index]! };
      for (const [prop, value] of Object.entries(edit.props ?? {})) {
        if (prop === "id" || prop === "component") continue;
        if (value === null) delete changed[prop];
        else changed[prop] = value;
      }
      next = { ...report, components: report.components.map((component, i) => (i === index ? (changed as SurfaceComponent) : component)) };
    } else if (edit.op === "set") {
      const index = report.blocks.findIndex((block) => block.id === edit.block?.id);
      const blocks = [...report.blocks];
      let components = report.components;
      // A figure replaced by one showing something else lets go of what it showed.
      const before = blocks[index];
      if (before?.kind === "figure" && (edit.block.kind !== "figure" || edit.block.component !== before.component)) components = without(components, before.component);
      if (index >= 0 && edit.index === undefined) blocks[index] = edit.block;
      else {
        if (index >= 0) blocks.splice(index, 1);
        blocks.splice(place(edit.index, blocks.length), 0, edit.block);
      }
      next = { ...report, blocks, components: [...components, ...(edit.components ?? [])] };
    } else {
      const index = report.blocks.findIndex((block) => block.id === edit.id);
      if (index < 0) {
        issues.push({ path: at, message: `There is no block "${edit.id}". The report has: ${report.blocks.map((block) => block.id).join(", ") || "nothing"}.` });
        continue;
      }
      const blocks = [...report.blocks];
      const [block] = blocks.splice(index, 1);
      if (edit.op === "move") {
        blocks.splice(place(edit.index, blocks.length), 0, block!);
        next = { ...report, blocks };
      } else next = { ...report, blocks, components: block!.kind === "figure" ? without(report.components, block!.component) : report.components };
    }
    const problems = validateReport(next, catalog);
    if (problems.length > 0) issues.push(...problems.map((problem) => ({ path: `${at}${problem.path}`, message: problem.message })));
    else report = upgradeReport(next);
  }
  return { report, issues };
}

/** A report with a title and nothing else. */
export function emptyReport(id: string, title: string, catalogId: string): ReportDocument {
  return { id, title, catalogId, a2ui: A2UI_VERSION, blocks: [], components: [] };
}

/** An id for a new block that no block of the report has: `stem`, `stem-2`, … */
export function freshReportBlockId(report: Pick<ReportDocument, "blocks" | "components">, stem: string): string {
  const taken = new Set([...report.blocks.map((block) => block.id), ...report.components.map((component) => component.id)]);
  const dashed = stem.toLowerCase().replace(/[^a-z0-9]+/g, "-");
  const base = dashed.slice(dashed.startsWith("-") ? 1 : 0, dashed.endsWith("-") && dashed.length > 1 ? -1 : undefined).slice(0, 40) || "block";
  let made = base;
  for (let n = 2; taken.has(made); n++) made = `${base}-${n}`;
  return made;
}

/** What an agent is told so that it can write a report: the document, its blocks, and how to write one that reads well. Goes with the catalog's own prompt. */
export function reportPromptLines(catalogId: string): string[] {
  return [
    "# Writing a report",
    "",
    "A report is one JSON document, read from the top and printed across pages. Answer with the whole document.",
    "",
    "```",
    `{ "id", "title", "subtitle"?, "author"?, "date"?, "catalogId": "${catalogId}", "a2ui": "${A2UI_VERSION}", "paper"?: "a4" | "letter", "look"?: { "header"?, "footer"?, "numbers"?, "contents"? }, "blocks": [ … ], "components": [ … ] }`,
    "```",
    "",
    "`blocks` is what it says, in reading order. Every block has an `id` (unique; letters, digits, - and _) and a `kind`:",
    "",
    "- `heading`: `text`, `level`? (1, the default, opens a part; 2 and 3 divide it).",
    "- `text`: `text`, written as Markdown: paragraphs, lists, **bold**, *italic*, links. Most of a report is this.",
    "- `figure`: `component` (the id of one of `components`), `caption`?, `width`? (`full`, the default, or `half`). A chart, a table or a picture set in the run of the text.",
    "- `break`: what follows starts on a new page in print.",
    "",
    "`components` is a flat list of catalog components, as on a page, but with no root: none may have the id \"root\". Each figure shows one of them, and no two figures show the same one.",
    "",
    "Write it to be read: open with what was found, not how; a heading every few paragraphs; a figure where a number needs to be seen, with a caption that says what to notice; say what follows from each figure in the text after it. Never place or size anything: the report flows.",
  ];
}

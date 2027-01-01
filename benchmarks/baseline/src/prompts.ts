import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { type EvalDef, stepRequest } from "./evals.ts";
import { TURNS, type Turn, turnIndex } from "./turns.ts";
import { type Fixtures, tableForPrompt, tableSchema } from "./fixtures.ts";
import type { Message } from "./gateway.ts";
import { type Skill, withSkill } from "./skill.ts";
import { tableSpec } from "./tables.ts";
import { htmlPatches } from "./extract.ts";
import { FORM_FUNCTIONS, analyticsCatalog, catalogPrompt, formsCatalog } from "@surfaces-ui/spec";
import { elementDocs, elementIndex, holdsOthers } from "./elementdocs.ts";

/**
 * `elements` is an HTML page too: the model writes its own HTML and CSS and places catalog components in it as custom elements
 * (`<sf-chart>`, `<sf-metric>`), drawn by the library's page script (`surfaces.defineElements`, from 0.13.0).
 */
export type Side = "surfaces" | "html" | "elements";
/** The sides whose reply is one HTML file. */
export const writesHtml = (side: string): boolean => side === "html" || side === "elements";
export const SIDES: Side[] = ["surfaces", "html"];

const here = path.dirname(fileURLToPath(import.meta.url));
export const REPO = path.resolve(here, "../../..");

/**
 * Where a catalog's prompt is read from. BENCH_PROMPT_FILE names another of the analytics catalog's generated prompts
 * (agent-prompt-core.md, agent-prompt-full.md); BENCH_SITE_PROMPT_FILE another of the site catalog's (page-prompt.md).
 * The forms catalog's is written in the process, so its entry says how.
 */
const promptFile = (catalog: EvalDef["catalog"]): string =>
  catalog === "forms"
    ? "catalogPrompt(formsCatalog, { functions: FORM_FUNCTIONS }), written in the process"
    : path.join("docs/catalog", catalog === "site" ? `site/${process.env.BENCH_SITE_PROMPT_FILE ?? "agent-prompt.md"}` : catalog === "app" ? "app/agent-prompt.md" : (process.env.BENCH_PROMPT_FILE ?? "agent-prompt.md"));

/** The prompt Surfaces UI ships for agents: the app catalog's, or the site catalog's for the landing page. Nothing is added to it. */
const shipped = new Map<string, string>();
export function shippedPrompt(catalog: EvalDef["catalog"], repo = REPO): string {
  // Read once per process: a run must send the same prompt for every call, even if the checkout is being edited (a resumed run
  // finds its sessions by a hash that includes it). `shippedPromptRecord` says exactly what was read.
  // The forms catalog has no generated file: its prompt is written here as docs/agent-integration.md says a developer writes it.
  if (catalog === "forms") {
    if (!shipped.has("forms")) shipped.set("forms", catalogPrompt(formsCatalog, { functions: [...FORM_FUNCTIONS] }));
    return shipped.get("forms")!;
  }
  const file = path.join(repo, promptFile(catalog));
  if (!shipped.has(file)) shipped.set(file, readFileSync(file, "utf8"));
  return shipped.get(file)!;
}

/** What the run was given, for its record: the file, how long it is and its sha-256. */
export function shippedPromptRecord(repo = REPO): Record<string, { file: string; chars: number; sha256: string }> {
  return Object.fromEntries((["analytics", "site", "app", "forms"] as const).map((k) => {
    const text = shippedPrompt(k, repo);
    return [k, { file: promptFile(k), chars: text.length, sha256: createHash("sha256").update(text).digest("hex") }];
  }));
}

/**
 * What the library has for a model writing a custom page: its skill for such pages and the looks reference the skill names,
 * unchanged, then the component reference in the library's own short form (`elementsReference`). The whole generated
 * reference is 150k characters and says of itself "do not read it all", so it is not sent whole.
 */
export const ELEMENTS_GUIDE_FILES = ["docs/plans/evidence/html-elements/skill-draft/SKILL.md", "docs/plans/evidence/html-elements/skill-draft/reference/looks.md"];

/**
 * The components written out in full for the elements side: the ones the library's short agent prompt writes out (the
 * polish branch's `docs/catalog/agent-prompt.md`), less those with no element (layout: a page's own HTML), plus the two
 * pieces of page furniture main added. Every other component is one line of the index, read with `component_docs`.
 */
export const ELEMENTS_CORE = ["Text", "Icon", "Divider", "Masthead", "SectionHead", "SideNav", "TextField", "NumberField", "ChoicePicker", "CheckBox", "DateTimeInput", "Slider", "Form", "Stat", "KeyValue", "Metric", "Badge", "Progress", "DataGrid", "Chart", "PivotTable", "QueryResult", "Markdown", "Image", "CodeBlock", "Table", "Link", "Checklist", "Chips", "DecisionCard", "Sparkline", "BulletGraph", "SmallMultiples", "CohortGrid", "MetricTree", "GeoMap", "DateRangePicker", "FilterSearch", "FilterSelect", "ExportButton", "TreeTable", "StepFlow", "FilterBar"];

const firstSentence = (text: string): string => {
  const end = text.search(/\.(\s|$)/);
  const sentence = end === -1 ? text : text.slice(0, end + 1);
  return sentence.length > 180 ? `${sentence.slice(0, 177)}…` : sentence;
};

/**
 * How much of the reference is written out: `core` (the default) writes `ELEMENTS_CORE` in full and lists the rest;
 * `index` writes none in full, as a skill would that keeps one file per component: every component is one line, read
 * with `component_docs` before it is used. `--elements-reference`, or BENCH_ELEMENTS_REFERENCE.
 */
export type ElementsReference = "core" | "index";
export const elementsReferenceMode = (): ElementsReference => (process.env.BENCH_ELEMENTS_REFERENCE === "index" ? "index" : "core");

/** The reference the skill calls `reference/catalog.md`, short: the core components in full, then an index of the rest; or the index alone. */
export function elementsReference(mode: ElementsReference = elementsReferenceMode()): string {
  const all = Object.keys(analyticsCatalog.components).filter((name) => !holdsOthers(name));
  const core = mode === "index" ? [] : ELEMENTS_CORE.filter((name) => all.includes(name));
  const rest = all.filter((name) => !core.includes(name));
  const line = (name: string) => `- ${name}: ${firstSentence(analyticsCatalog.components[name]!.description)}`;
  const mapping = "The example is the component as JSON, then as a tag; a tag is written by the rules above (`DataGrid` is `<sf-data-grid>`, `xGrain` is `x-grain`, a list, object or binding is JSON in the attribute). `binding` is `{ \"@path\": \"/data/path\" }`.";
  if (mode === "index")
    return ["## The components", "", "One line each. **Before you place one, read its props and an example with the `component_docs` tool**: ask for all the components your page uses, up to eight in a call, and never guess a prop. " + mapping, "", elementIndex()].join("\n");
  return [
    "# Components",
    "",
    `Every component a page may place as an element, with its props and one example. ${mapping}`,
    "",
    ...core.flatMap((name) => [elementDocs(name), ""]),
    "## Also in the catalog",
    "",
    "These have elements too. Before you use one, read its props and an example with the `component_docs` tool, when you have one. When you have none, build with the components written out above. Never guess a component's props.",
    "",
    ...rest.map(line),
  ].join("\n");
}

const guides = new Map<string, string>();
export function elementsGuide(repo = REPO): string {
  if (!guides.has(repo)) {
    const [skill, looks] = ELEMENTS_GUIDE_FILES.map((f) => readFileSync(path.join(repo, f), "utf8"));
    const body = skill!.replace(/^\uFEFF?---[ \t]*\r?\n[\s\S]*?\r?\n---[ \t]*(?:\r?\n|$)/, "").trim();
    guides.set(repo, `${body}\n\n---\n\nreference/looks.md\n\n${looks!.trim()}\n\n---\n\nreference/catalog.md\n\n${elementsReference()}`);
  }
  return guides.get(repo)!;
}
export function elementsGuideRecord(repo = REPO): { files: string[]; reference: ElementsReference; core: string[]; referenceChars: number; chars: number; sha256: string } {
  const text = elementsGuide(repo);
  return { files: ELEMENTS_GUIDE_FILES, reference: elementsReferenceMode(), core: elementsReferenceMode() === "index" ? [] : ELEMENTS_CORE, referenceChars: elementsReference().length, chars: text.length, sha256: createHash("sha256").update(text).digest("hex") };
}

/** Where the page script is, said to the elements side: files beside the page, as the tables are. ECharts is the page's to load. */
export const ELEMENTS_SCRIPTS = 'The Surfaces UI page script and its stylesheet are served beside the page too: surfaces/surfaces-page.css and surfaces/surfaces-page.js (before that script, load ECharts 6 from https://cdn.jsdelivr.net/npm/echarts@6/dist/echarts.min.js; an older ECharts draws charts with no axis labels).';

const SURFACES_REPLY = "Reply with the A2UI messages only, one JSON object per message, in one ```json code block.";
const HTML_REPLY = "Reply with one complete HTML file in one ```html code block. You may load libraries from a CDN.";
const HTML_REWRITE_REPLY = "Reply with the complete updated HTML file in one ```html code block.";
/** Patch edits: the changes only, in the form an editor's replace tool takes. */
const HTML_PATCH_REPLY =
  "Reply with the changes only, not the whole file, as one or more blocks of this form in one ```text code block:\n<<<<<<< SEARCH\n(lines exactly as they are in the file now)\n=======\n(the lines that replace them)\n>>>>>>> REPLACE\nEach SEARCH text must be in the file exactly once, character for character; keep it short but unique. The blocks are applied in order.";
const htmlEditReply = (): string => (htmlPatches() ? HTML_PATCH_REPLY : HTML_REWRITE_REPLY);
const SURFACES_EDIT_REPLY = "Reply with the A2UI messages that make the change, one JSON object per message, in one ```json code block.";

function dataBlock(def: EvalDef, fixtures: Fixtures): string {
  return def.tables.map((name) => tableForPrompt(tableSpec(name), fixtures[name]!.rows)).join("\n");
}

/** Where a data page's rows are, said the same way to both sides: only the place and the way in differ. */
export function whereTheDataIs(side: Side, def: EvalDef): string {
  if (def.catalog === "site") return `This is a page of text, not a data page: write the figures you need into it from the data below.${side === "elements" ? ` ${ELEMENTS_SCRIPTS}` : ""}`;
  const tables = def.tables.join(", ");
  if (side === "elements")
    return `The tables are files served beside the page by a static web server: data/<table>.json (an array of objects, one per row) and data/<table>.csv, for ${tables}. Load them with fetch() and hand the rows to surfaces.defineElements({ tables }), so the elements read them with source "page". ${ELEMENTS_SCRIPTS} There is nothing else on the server. The rows are shown below so you can read them; the page should load them from there, not copy them in.`;
  const place =
    side === "html"
      ? `The tables are files served beside the page by a static web server: data/<table>.json (an array of objects, one per row) and data/<table>.csv, for ${tables}. Load them with fetch(); there is nothing else on the server.`
      : `The tables are in the data source "${def.source}" (DuckDB; use "${def.source}" as the sourceId and write SQL over ${tables}).`;
  return `${place} The rows are shown below so you can read them; the page should load them from there, not copy them in.`;
}

/** The first message of a build: the brief, where the data is, and the data itself. Both sides see the same rows. */
export function buildMessages(side: Side, def: EvalDef, fixtures: Fixtures, repo = REPO, skill?: Skill): Message[] {
  // A brief with no table (a form, a plan to approve, a catalog with nothing that queries) is the brief and how to reply, and nothing about data.
  const user = def.tables.length ? `${def.build}\n\n${whereTheDataIs(side, def)}\n\n${writesHtml(side) ? HTML_REPLY : SURFACES_REPLY}\n\nThe data:\n\n${dataBlock(def, fixtures)}` : `${def.build}\n\n${writesHtml(side) ? HTML_REPLY : SURFACES_REPLY}`;
  // The skill, when there is one, is added after the shipped prompt (Surfaces) or alone (HTML): see `withSkill`.
  if (side === "html") return withSkill(side, [{ role: "user", content: user }], skill);
  if (side === "elements") return withSkill(side, [{ role: "system", content: elementsGuide(repo) }, { role: "user", content: user }], skill);
  return withSkill(side, [{ role: "system", content: shippedPrompt(def.catalog, repo) }, { role: "user", content: user }], skill);
}

/**
 * The conversation for step `turn` (an edit): the build exchange and every earlier edit as they happened, with the
 * model's own replies kept as they were, then this step's request. `replies` are the replies of the steps before it,
 * in order (the build's first).
 */
/** A step that was retried: the first reply, what was said about it, and the reply that stands. */
export interface Exchange {
  first: string;
  message: string;
  final: string;
}

export function editMessages(side: Side, def: EvalDef, fixtures: Fixtures, replies: (string | Exchange)[] | string, turn: Turn = "edit", repo = REPO, skill?: Skill): Message[] {
  return continueConversation(buildMessages(side, def, fixtures, repo, skill), writesHtml(side) ? htmlEditReply() : SURFACES_EDIT_REPLY, def, fixtures, replies, turn);
}

/** The first messages of a conversation, then each earlier reply (with its retry exchange, if it had one) and request in turn, then this step's request. */
function continueConversation(messages: Message[], reply: string, def: EvalDef, fixtures: Fixtures, replies: (string | Exchange)[] | string, turn: Turn): Message[] {
  const earlier = Array.isArray(replies) ? replies : [replies];
  const at = turnIndex(turn);
  if (earlier.length !== at) throw new Error(`Step ${turn} follows ${at} replies, not ${earlier.length}.`);
  for (let step = 1; step <= at; step++) {
    const answered = earlier[step - 1]!;
    if (typeof answered === "string") messages.push({ role: "assistant", content: answered });
    else messages.push({ role: "assistant", content: answered.first }, { role: "user", content: answered.message }, { role: "assistant", content: answered.final });
    if (step < at) messages.push({ role: "user", content: `${stepRequest(def, TURNS[step]!, fixtures)}\n\n${reply}` });
  }
  messages.push({ role: "user", content: `${stepRequest(def, turn, fixtures)}\n\n${reply}` });
  return messages;
}

export interface LiveSchema {
  loyalty: { qualified: string; columns: { name: string; type: string }[]; rows: number }[];
  telco: { qualified: string; columns: { name: string; type: string }[]; rows: number }[];
  bank?: { qualified: string; columns: { name: string; type: string }[]; rows: number }[];
  parts?: { qualified: string; columns: { name: string; type: string }[]; rows: number }[];
  /** The shaped tables (views in the account's own database, `views.ts`): the DuckDB side's tables of the holdout sets, as Teradata holds them. */
  bank_views?: { qualified: string; description?: string; columns: { name: string; type: string }[]; rows: number }[];
  parts_views?: { qualified: string; description?: string; columns: { name: string; type: string }[]; rows: number }[];
}

/** Which tables the live track shows: the real base tables, or the shaped ones (see `LiveTables` in `pull.ts`). */
export type LiveMode = "shaped" | "base";

/** The shaped tables of an eval's source, or undefined when the schema has none for it (the main set has no shaped tables). */
export const shapedTables = (schema: LiveSchema, source: string) => (source === "bank" ? schema.bank_views : source === "parts" ? schema.parts_views : undefined);

/** What the live-query track says about the columns it leaves out, for the sources that have some (`liveguard.ts`). */
const LIVE_HIDDEN_NOTE = "Some columns are left out of the tables below on purpose (names, the customer number, free-text notes, buyer codes, who reported a delay, engine serial numbers). Name the columns you need rather than writing SELECT *, which is refused on a table that has one of them.";

/** The live-query track's first message: the brief and the schema of the real tables (names, types, counts) and no rows. */
export function liveMessages(def: EvalDef, schema: LiveSchema, repo = REPO, mode: LiveMode = "base"): Message[] {
  const shaped = mode === "shaped" ? shapedTables(schema, def.source) : undefined;
  if (mode === "shaped" && !shaped?.length) throw new Error(`The live schema has no shaped tables for ${def.id}: run "node src/cli.ts views --set <set> --apply", then "pull --live-schema-only --set <set>", or use --live-tables base.`);
  if (shaped) {
    // The same way the DuckDB side's prompt describes a table (name, columns and types, what it is, how many rows), less the rows: Teradata's own types, and the database in the name.
    const described = shaped.map((t) => `Table ${t.qualified} (${t.columns.map((c) => `${c.name} ${c.type}`).join(", ")}) — ${t.description ?? ""} ${t.rows} rows.`.replace("—  ", "— ")).join("\n");
    return [
      { role: "system", content: shippedPrompt(def.catalog, repo) },
      {
        role: "user",
        content: `${def.build}\n\nThe tables are in the data source "teradata" (Teradata SQL: use "teradata" as the sourceId, use TOP rather than LIMIT, and write each table name with its database, as listed below). The page's components query it live; you are given the tables' shapes but no rows, so write queries that compute everything.\n\n${SURFACES_REPLY}\n\nThe data:\n\n${described}`,
      },
    ];
  }
  const tables = (schema[def.source] ?? []).map((t) => `${t.qualified}(${t.columns.map((c) => `${c.name} ${c.type}`).join(", ")}) — ${t.rows} rows`).join("\n");
  const hidden = def.source === "bank" || def.source === "parts" ? ` ${LIVE_HIDDEN_NOTE}` : "";
  return [
    { role: "system", content: shippedPrompt(def.catalog, repo) },
    {
      role: "user",
      content: `${def.build}\n\nThe data is in the data source "teradata" (Teradata SQL: use TOP rather than LIMIT, and name tables with their database as below). The page's components query it live; you are given the tables' shapes but no rows, so write queries that compute everything.${hidden}\n\n${SURFACES_REPLY}\n\nTables:\n${tables}`,
    },
  ];
}

/**
 * The live track's conversation for step `turn` (an edit): the live build exchange and every earlier edit as they happened, then this
 * step's request, in the same words as the DuckDB side's edit. `replies` are the replies of the steps before it (the build's first).
 */
export function liveEditMessages(def: EvalDef, schema: LiveSchema, fixtures: Fixtures, replies: (string | Exchange)[] | string, turn: Turn = "edit", repo = REPO, mode: LiveMode = "base"): Message[] {
  return continueConversation(liveMessages(def, schema, repo, mode), SURFACES_EDIT_REPLY, def, fixtures, replies, turn);
}

export { tableSchema };

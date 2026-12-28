import { type Theme, chartColorsFrom, contrast, defaultTheme, parseTheme, presetByName } from "@surfaces-ui/tokens";
import {
  type Catalog,
  type DeckDocument,
  type DocumentData,
  type LayoutNote,
  type ReportDocument,
  parseDeck,
  parseDocumentData,
  parseReport,
  validateDeck,
  validateReport,
} from "@surfaces-ui/spec";

/**
 * A document as a page holds it, and as records in a store a host keeps outside the page (a Claude artifact's
 * database): one record for each slide or block, so a change to one is one small write, whoever makes it.
 *
 *   doc/main          { kind, head, order }      the document without its slides or blocks, and their ids in order
 *   parts/<id>        { id, value }              one slide of a deck, or one block of a report
 *   tables/<name>     { name, table }            one table kept with the document
 *   pictures/<name>   { name, shows, asset? | address?, width?, height? }
 *   themes/<name>     { name, theme }            a theme of the document's own (a brand's), which `head.theme.preset` may name
 */
export type DocumentKind = "deck" | "report";

export interface HeldPicture {
  /** What it shows, for someone who cannot see it. */
  shows: string;
  /** Where the page loads it from. */
  address: string;
  /** The host's id for it, where the host keeps the file. */
  asset?: string;
  width?: number;
  height?: number;
}

/** A theme kept with the document (a brand's): what was written, and the whole theme read from it. */
export interface HeldTheme {
  name: string;
  /** Where its record is, as whoever wrote it chose: `themes/acme`. Saving writes it back there and nowhere else. */
  path: string;
  /** The record's `theme` as it was written, kept so saving the document never rewrites it. */
  given: Record<string, unknown>;
  theme: Theme;
}

export interface HeldDocument {
  kind: DocumentKind;
  document: DeckDocument | ReportDocument;
  data: DocumentData;
  pictures: Record<string, HeldPicture>;
  /** The document's own themes, which its `theme.preset` may name. */
  themes?: HeldTheme[];
  /** Why each theme record that could not be used was not: for the status, never written. */
  themeProblems?: string[];
  /** The theme records that could not be used, as they were: kept so saving the document does not delete what someone is still fixing. */
  unreadThemes?: StoreRecords;
}

/** The least contrast of a theme's words against its page: WCAG 2.2 AA for body text. */
const TEXT_CONTRAST = 4.5;

/**
 * A theme record, `{ name, theme }`, as a whole theme, or why it cannot be used. `theme` gives a brand's colours
 * for light and dark (`background`, `surface`, `text`, `muted`, `accent`, `onAccent`) and may give `radius`, `font`,
 * `density`, `display`, `chrome`, `dataFace` and `charts`; whatever it leaves out is the default theme's, except the
 * chart colours, which are then worked out from its accent. A name a built-in theme has is refused, and so is one
 * whose words could not be read on its page.
 */
export function themeFromRecord(path: string, record: StoreRecord): { held: HeldTheme } | { problem: string } {
  const name = typeof record.name === "string" ? record.name.trim() : "";
  const given = record.theme;
  if (!name || typeof given !== "object" || given === null || Array.isArray(given)) return { problem: "must be { name, theme }." };
  if (presetByName(name)) return { problem: `"${name}" is already the name of a built-in theme. Give it its own name.` };
  try {
    const parsed = parseTheme({ ...given, name }, defaultTheme);
    const theme: Theme = (given as { charts?: unknown }).charts === undefined ? { ...parsed, charts: chartColorsFrom(parsed) } : parsed;
    for (const mode of ["light", "dark"] as const) {
      if (contrast(theme[mode].text, theme[mode].background) < TEXT_CONTRAST) return { problem: `its ${mode} text (${theme[mode].text}) is too close to its ${mode} background (${theme[mode].background}) to read. Give colours at least ${TEXT_CONTRAST} to 1 apart.` };
    }
    return { held: { name, path, given: given as Record<string, unknown>, theme } };
  } catch (error) {
    return { problem: `${error instanceof Error ? error.message : String(error)}.` };
  }
}

export type StoreRecord = Record<string, unknown>;
export type StoreRecords = Record<string, StoreRecord>;

/** The largest picture kept in a record as its own bytes; a larger one needs the host to keep the file. */
export const INLINE_PICTURE_LIMIT = 150_000;

/** A name as one segment of a record's path: letters, digits and a few marks; anything else as `~` and its code. */
export function storeKey(name: string): string {
  const key = [...name].map((letter) => (/[A-Za-z0-9_.:@+-]/.test(letter) ? letter : `~${letter.codePointAt(0)!.toString(16)}~`)).join("");
  return key === "." || key === ".." || key === "" ? `~${key}` : key;
}

const partsOf = (held: Pick<HeldDocument, "kind" | "document">): { id: string }[] => (held.kind === "deck" ? (held.document as DeckDocument).slides : (held.document as ReportDocument).blocks);

/** The records a document is kept as. */
export function toRecords(held: HeldDocument): StoreRecords {
  const records: StoreRecords = {};
  const { slides: _slides, blocks: _blocks, ...head } = held.document as unknown as Record<string, unknown>;
  const parts = partsOf(held);
  records["doc/main"] = { kind: held.kind, head, order: parts.map((part) => part.id) };
  for (const part of parts) records[`parts/${storeKey(part.id)}`] = { id: part.id, value: part };
  for (const [name, table] of Object.entries(held.data.tables)) records[`tables/${storeKey(name)}`] = { name, table };
  for (const [name, picture] of Object.entries(held.pictures)) {
    const { address, ...rest } = picture;
    // A picture the host keeps is named by its id; one the page holds as its own bytes goes in whole only when small.
    if (picture.asset) records[`pictures/${storeKey(name)}`] = { name, ...rest };
    else if (address.startsWith("data:") && address.length <= INLINE_PICTURE_LIMIT) records[`pictures/${storeKey(name)}`] = { name, ...rest, address };
  }
  Object.assign(records, held.unreadThemes);
  for (const each of held.themes ?? []) records[each.path] = { name: each.name, theme: each.given };
  return records;
}

/** Where a picture the host keeps is loaded from. */
export const assetAddress = (asset: string) => `/_blob/${asset}`;

/**
 * The document the records make, checked as any document is, or every reason they make none: a part the order names
 * that is missing, a part no order names, a slide the catalog refuses. `undefined` when there is no `doc/main`.
 */
export function fromRecords(records: StoreRecords, catalog: Catalog): { held: HeldDocument } | { problems: string[] } | undefined {
  const main = records["doc/main"];
  if (!main) return undefined;
  const problems: string[] = [];
  const kind = main.kind === "report" ? "report" : main.kind === "deck" ? "deck" : undefined;
  if (!kind) return { problems: ['doc/main: "kind" must be "deck" or "report".'] };
  const order = Array.isArray(main.order) ? main.order.filter((id): id is string => typeof id === "string") : [];
  if (!Array.isArray(main.order)) problems.push('doc/main: "order" must list the ids of the parts, in order.');
  const byId = new Map<string, unknown>();
  for (const [path, record] of Object.entries(records)) {
    if (!path.startsWith("parts/")) continue;
    if (typeof record.id !== "string" || typeof record.value !== "object" || record.value === null) problems.push(`${path}: must be { id, value }.`);
    else if ((record.value as { id?: unknown }).id !== record.id) problems.push(`${path}: "value.id" must be "${record.id}", the record's own id.`);
    else byId.set(record.id, record.value);
  }
  const parts: unknown[] = [];
  for (const id of order) {
    if (byId.has(id)) parts.push(byId.get(id));
    else problems.push(`doc/main: "order" names "${id}", and there is no parts/${storeKey(id)}.`);
  }
  for (const id of byId.keys()) if (!order.includes(id)) problems.push(`parts/${storeKey(id)}: is not in doc/main's "order", so it is not shown. Add its id there, or delete the record.`);
  const head = typeof main.head === "object" && main.head !== null ? (main.head as Record<string, unknown>) : {};
  const whole = { ...head, [kind === "deck" ? "slides" : "blocks"]: parts };
  let document: DeckDocument | ReportDocument | undefined;
  if (kind === "deck") {
    const read = parseDeck(whole);
    const found = "problems" in read ? read.problems : validateDeck(read.deck, catalog);
    problems.push(...found.map((problem) => `${problem.path}: ${problem.message}`));
    if ("deck" in read) document = read.deck;
  } else {
    const read = parseReport(whole);
    const found = "problems" in read ? read.problems : validateReport(read.report, catalog);
    problems.push(...found.map((problem) => `${problem.path}: ${problem.message}`));
    if ("report" in read) document = read.report;
  }
  const tables: Record<string, unknown> = {};
  const pictures: Record<string, HeldPicture> = {};
  const themes: HeldTheme[] = [];
  const themeProblems: string[] = [];
  const unreadThemes: StoreRecords = {};
  for (const [path, record] of Object.entries(records)) {
    if (path.startsWith("themes/")) {
      // A theme that cannot be used never stops the document: it is drawn without it, and the status says why.
      const read = themeFromRecord(path, record);
      if ("problem" in read) {
        themeProblems.push(`${path}: ${read.problem}`);
        unreadThemes[path] = record;
      }
      else themes.push(read.held);
    } else if (path.startsWith("tables/")) {
      if (typeof record.name === "string" && record.table) tables[record.name] = record.table;
      else problems.push(`${path}: must be { name, table }.`);
    } else if (path.startsWith("pictures/")) {
      const address = typeof record.asset === "string" ? assetAddress(record.asset) : typeof record.address === "string" && record.address.startsWith("data:image/") ? record.address : undefined;
      if (typeof record.name !== "string" || !address) problems.push(`${path}: must be { name, shows, asset } for a picture the page uploaded.`);
      else
        pictures[record.name] = {
          shows: typeof record.shows === "string" ? record.shows : record.name,
          address,
          ...(typeof record.asset === "string" ? { asset: record.asset } : {}),
          ...(typeof record.width === "number" ? { width: record.width } : {}),
          ...(typeof record.height === "number" ? { height: record.height } : {}),
        };
    }
  }
  const data = parseDocumentData({ tables });
  if ("problems" in data) problems.push(...data.problems.map((problem) => `tables: ${problem.path}: ${problem.message}`));
  if (problems.length > 0 || !document || "problems" in data) return { problems: problems.length > 0 ? problems : ["The records make no document."] };
  return { held: { kind, document, data: data.data, pictures, ...(themes.length > 0 ? { themes } : {}), ...(themeProblems.length > 0 ? { themeProblems, unreadThemes } : {}) } };
}

/** What to write and what to delete to turn one set of records into another: only the records that differ. */
/**
 * A record as text, the same for two records that hold the same thing: a store gives a record back with its keys in
 * its own order and without the ones that held nothing, so neither may count as a change.
 */
function written(value: unknown): string {
  const plain = (each: unknown): unknown => {
    if (Array.isArray(each)) return each.map((item) => plain(item) ?? null);
    if (typeof each !== "object" || each === null) return each;
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(each).sort()) {
      const held = plain((each as Record<string, unknown>)[key]);
      if (held !== undefined) out[key] = held;
    }
    return out;
  };
  return JSON.stringify(plain(value)) ?? "";
}

export function recordChanges(before: StoreRecords, after: StoreRecords): { set: [string, StoreRecord][]; remove: string[] } {
  const set: [string, StoreRecord][] = [];
  for (const [path, record] of Object.entries(after)) if (written(before[path]) !== written(record)) set.push([path, record]);
  // The main record goes last, so an order never names a part that is not written yet.
  set.sort(([a], [b]) => Number(a === "doc/main") - Number(b === "doc/main"));
  return { set, remove: Object.keys(before).filter((path) => !(path in after) && !path.startsWith("status/")) };
}

/** Whether two sets of records hold the same document. */
export function sameRecords(a: StoreRecords, b: StoreRecords): boolean {
  const changes = recordChanges(a, b);
  return changes.set.length === 0 && changes.remove.length === 0;
}

/** The most problems and the most notes on how the document looks that the status record holds. */
export const STATUS_LIMIT = 40;

/**
 * Components of a deck's free slides that read the document's own tables (`"sourceId": "page"`) with a query the
 * page does not run. A document's table is read whole, `SELECT * FROM <name>`, and the component sorts, filters and
 * chooses columns; anything else draws an error where the rows should be, and goes into a file as "not exported".
 */
export function deckQueryNotes(deck: DeckDocument, tables: Record<string, unknown>): LayoutNote[] {
  const notes: LayoutNote[] = [];
  deck.slides.forEach((slide, index) => {
    if (slide.layout !== "free") return;
    for (const part of slide.canvas.components as { id: string; component: string; sourceId?: unknown; sql?: unknown }[]) {
      if (part.sourceId !== "page" || typeof part.sql !== "string") continue;
      const named = /^\s*select\s+\*\s+from\s+"?(\w+)"?\s*;?\s*$/i.exec(part.sql)?.[1];
      const names = Object.keys(tables);
      const known = names.length > 0 ? ` The document's tables: ${names.slice(0, 12).join(", ")}.` : "";
      const say = (message: string) => notes.push({ kind: "query", part: slide.id, number: index + 1, item: part.id, message: `Slide ${index + 1} ("${slide.title}"): ${message}` });
      if (!named) say(`"${part.id}" reads the document's tables with a query the page does not run, so it shows an error. Write "SELECT * FROM <table>" and nothing else: choose columns and order in the component's own props, or keep a table that already holds what it shows.${known}`);
      else if (!(named in tables)) say(`"${part.id}" reads the table "${named}", which the document does not have, so it shows an error. Write the table as a tables/${named} record, or name one it has.${known}`);
    }
  });
  return notes;
}

/**
 * What the page writes to `status/main` for the host's agent. `ok` is whether the records make a document that can
 * be drawn, and nothing else: `layout` is what looks wrong on the document that is shown (words cut off, words over
 * words), which never stops it being drawn or saved. While the records have problems the page still shows the
 * last good document, so notes on how that one looks would be about something the agent did not write: none are given.
 */
export function statusRecord(problems: readonly string[], layout: readonly { kind: string; part: string; number: number; item?: string; message: string }[], theme: readonly string[] = []): StoreRecord {
  const drawn = problems.length === 0;
  // `theme` is what the document's theme asked for and did not get as asked: left out of the look, or adjusted (a faint
  // accent, with the colour used in its place), and the document still drawn.
  return { ok: drawn, problems: problems.slice(0, STATUS_LIMIT), layout: drawn ? layout.slice(0, STATUS_LIMIT).map((note) => ({ ...note })) : [], theme: drawn ? theme.slice(0, STATUS_LIMIT) : [] };
}

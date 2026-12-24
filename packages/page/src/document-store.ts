import {
  type Catalog,
  type DeckDocument,
  type DocumentData,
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

export interface HeldDocument {
  kind: DocumentKind;
  document: DeckDocument | ReportDocument;
  data: DocumentData;
  pictures: Record<string, HeldPicture>;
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
  for (const [path, record] of Object.entries(records)) {
    if (path.startsWith("tables/")) {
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
  return { held: { kind, document, data: data.data, pictures } };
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

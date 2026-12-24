import { z } from "zod";
import type { Catalog, ValidationIssue } from "./catalog.js";
import { type DeckDocument, isFreeSlide, parseDeck, validateDeck } from "./deck.js";

/*
 * A deck with everything it needs to be opened somewhere else: the document, the pictures its slides name, and the
 * rows its charts and tables read. One JSON file, so it can be saved, sent, versioned and read by an agent. The
 * deck itself never holds a picture or a row: it names them, and the package is one place they can come from.
 */

export const DECK_PACKAGE_FORMAT = "surfaces-deck";
export const DECK_PACKAGE_VERSION = 1;

/** The kinds of picture a package holds. No SVG: a picture from a file is never run. */
export const DECK_PACKAGE_IMAGE_TYPES = ["image/png", "image/jpeg", "image/gif", "image/webp"] as const;

/** A picture in the package: its bytes, and what it shows. */
export interface DeckPackageImage {
  /** What the picture shows, for someone who cannot see it and for whoever picks one. */
  shows: string;
  type: (typeof DECK_PACKAGE_IMAGE_TYPES)[number];
  /** The file, in base64. */
  data: string;
  /** Its size in pixels, where known: a picture put on a slide starts in that shape. */
  width?: number;
  height?: number;
}

/** A table in the package: the rows as they were when they were saved. */
export interface DeckPackageTable {
  rows: Record<string, unknown>[];
  /** When the rows were read, as an ISO date and time. */
  asOf?: string;
  /** Where the rows came from: the host's data source and the query. With it a host that has that source can read them again. */
  from?: { sourceId: string; sql: string };
}

export interface DeckPackage {
  format: typeof DECK_PACKAGE_FORMAT;
  version: typeof DECK_PACKAGE_VERSION;
  deck: DeckDocument;
  /** The pictures, by the name a slide gives. */
  images?: Record<string, DeckPackageImage>;
  data?: {
    /** The `sourceId` a chart or a table names to read these rows. Left out, "page". Any other source is the host's own, read live. */
    source?: string;
    tables: Record<string, DeckPackageTable>;
  };
}

const NAME = /^[A-Za-z_][A-Za-z0-9_]{0,62}$/;
const packageSchema = z.strictObject({
  format: z.literal(DECK_PACKAGE_FORMAT),
  version: z.literal(DECK_PACKAGE_VERSION),
  deck: z.unknown(),
  images: z
    .record(
      z.string().min(1),
      z.strictObject({
        shows: z.string().min(1, "Say what the picture shows."),
        type: z.enum(DECK_PACKAGE_IMAGE_TYPES),
        data: z.string().regex(/^[A-Za-z0-9+/]*={0,2}$/, "A picture's data is base64."),
        width: z.number().positive().optional(),
        height: z.number().positive().optional(),
      }),
    )
    .optional(),
  data: z
    .strictObject({
      source: z.string().min(1).optional(),
      tables: z.record(
        z.string().regex(NAME, "A table's name is letters, digits and _, and starts with a letter."),
        z.strictObject({
          rows: z.array(z.record(z.string(), z.unknown())),
          asOf: z.string().refine((value) => !Number.isNaN(Date.parse(value)), "A date and time, as ISO 8601.").optional(),
          from: z.strictObject({ sourceId: z.string().min(1), sql: z.string().min(1) }).optional(),
        }),
      ),
    })
    .optional(),
});

/** Reads a package from outside (a file, an agent): the package, or every problem with its shape. */
export function parseDeckPackage(input: unknown): { package: DeckPackage } | { problems: ValidationIssue[] } {
  const parsed = packageSchema.safeParse(input);
  if (!parsed.success) return { problems: parsed.error.issues.map((issue) => ({ path: `/${issue.path.join("/")}`, message: issue.message })) };
  const deck = parseDeck(parsed.data.deck);
  if ("problems" in deck) return { problems: deck.problems.map((problem) => ({ path: `/deck${problem.path}`, message: problem.message })) };
  return { package: { ...(parsed.data as unknown as DeckPackage), deck: deck.deck } };
}

/** Every picture a deck names: its slides' pictures, the pictures on its free slides, and its logo. */
export function deckImageNames(deck: DeckDocument): string[] {
  const names = new Set<string>();
  if (deck.look?.logo) names.add(deck.look.logo.src);
  for (const slide of deck.slides) {
    for (const fixed of isFreeSlide(slide) ? (slide.from ? [slide.from] : []) : [slide]) if ("media" in fixed) names.add(fixed.media.src);
    if (isFreeSlide(slide)) for (const part of slide.canvas.components) if (part.component === "Image" && typeof part.src === "string") names.add(part.src);
  }
  return [...names];
}

/**
 * Every problem in a package: its deck's, as `validateDeck` finds them, and each picture a slide names that the
 * package does not hold. One that passes opens whole.
 */
export function validateDeckPackage(given: DeckPackage, catalog: Catalog): ValidationIssue[] {
  const issues = validateDeck(given.deck, catalog).map((issue) => ({ path: `/deck${issue.path}`, message: issue.message }));
  for (const name of deckImageNames(given.deck)) if (!given.images?.[name]) issues.push({ path: `/images/${name}`, message: `A slide names the picture "${name}", and the package does not hold it.` });
  return issues;
}

/** The pictures of a package as a list to pick from. */
export function deckPackageImages(given: DeckPackage): { name: string; shows: string; width?: number; height?: number }[] {
  return Object.entries(given.images ?? {}).map(([name, image]) => ({ name, shows: image.shows, ...(image.width && image.height ? { width: image.width, height: image.height } : {}) }));
}

/** The address of one of a package's pictures, for an `img`: its bytes, in the address itself. Nothing where it holds no such picture. */
export function deckPackageAddress(given: DeckPackage, name: string): string | undefined {
  const image = given.images?.[name];
  return image && (DECK_PACKAGE_IMAGE_TYPES as readonly string[]).includes(image.type) ? `data:${image.type};base64,${image.data}` : undefined;
}

/** The `sourceId` that reads a package's own rows. */
export const deckPackageSource = (given: Pick<DeckPackage, "data">) => given.data?.source ?? "page";

/** A package's rows by table, as a data source over a page's own rows takes them. */
export function deckPackageTables(given: Pick<DeckPackage, "data">): Record<string, Record<string, unknown>[]> {
  return Object.fromEntries(Object.entries(given.data?.tables ?? {}).map(([name, table]) => [name, table.rows]));
}

/** When a package's rows were read: the oldest of its tables', since a deck is only as fresh as its stalest number. Nothing where none says. */
export function deckPackageAsOf(given: Pick<DeckPackage, "data">): string | undefined {
  const stamps = Object.values(given.data?.tables ?? {}).flatMap((table) => (table.asOf ? [table.asOf] : []));
  return stamps.sort((a, b) => Date.parse(a) - Date.parse(b))[0];
}

export interface DeckRefreshResult {
  package: DeckPackage;
  /** The tables read again. */
  refreshed: string[];
  /** The tables left as they were, each with why: no place to read it from, or the reading failed. */
  kept: { table: string; why: string }[];
}

/**
 * Reads again every table that says where it came from, with the host's way of running a query, and stamps each
 * with the time. One that cannot be read keeps the rows it had, and is reported: a deck never loses numbers to a
 * failed refresh.
 */
export async function refreshDeckPackage(given: DeckPackage, run: (sourceId: string, sql: string) => Promise<Record<string, unknown>[]>, now: Date = new Date()): Promise<DeckRefreshResult> {
  const tables: Record<string, DeckPackageTable> = {};
  const refreshed: string[] = [];
  const kept: DeckRefreshResult["kept"] = [];
  for (const [name, table] of Object.entries(given.data?.tables ?? {})) {
    tables[name] = table;
    if (!table.from) {
      kept.push({ table: name, why: "It does not say where its rows came from." });
      continue;
    }
    try {
      const rows = await run(table.from.sourceId, table.from.sql);
      if (!Array.isArray(rows)) throw new Error("The query did not answer with rows.");
      tables[name] = { ...table, rows, asOf: now.toISOString() };
      refreshed.push(name);
    } catch (error) {
      kept.push({ table: name, why: error instanceof Error ? error.message : String(error) });
    }
  }
  return { package: given.data ? { ...given, data: { ...given.data, tables } } : given, refreshed, kept };
}

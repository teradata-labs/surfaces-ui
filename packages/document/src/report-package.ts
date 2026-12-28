import { z } from "zod";
import type { Catalog, ValidationIssue } from "./catalog.js";
import { DECK_PACKAGE_IMAGE_TYPES, type DeckPackageImage } from "./deck-package.js";
import { type DataRow, type DocumentData, documentDataAsOf, documentDataSchema, documentTables, refreshDocumentData } from "./doc-data.js";
import { type ReportDocument, parseReport, validateReport } from "./report.js";

/*
 * A report with everything it needs to be opened somewhere else: the document, the pictures its figures name, and
 * the rows its charts and tables read. One JSON file, so it can be saved, sent, versioned and read by an agent.
 * It is the same idea as a deck's package, and holds pictures and rows the same way.
 */

export const REPORT_PACKAGE_FORMAT = "surfaces-report";
export const REPORT_PACKAGE_VERSION = 1;

/** A picture in the package: its bytes, and what it shows. */
export type ReportPackageImage = DeckPackageImage;

export interface ReportPackage {
  format: typeof REPORT_PACKAGE_FORMAT;
  version: typeof REPORT_PACKAGE_VERSION;
  report: ReportDocument;
  /** The pictures, by the name a figure's picture gives. */
  images?: Record<string, ReportPackageImage>;
  /** The rows its charts and tables read. Any source but this one is the host's own, read live. */
  data?: DocumentData;
}

const packageSchema = z.strictObject({
  format: z.literal(REPORT_PACKAGE_FORMAT),
  version: z.literal(REPORT_PACKAGE_VERSION),
  report: z.unknown(),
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
  data: documentDataSchema.optional(),
});

/** Reads a package from outside (a file, an agent): the package, or every problem with its shape. */
export function parseReportPackage(input: unknown): { package: ReportPackage } | { problems: ValidationIssue[] } {
  const parsed = packageSchema.safeParse(input);
  if (!parsed.success) return { problems: parsed.error.issues.map((issue) => ({ path: `/${issue.path.join("/")}`, message: issue.message })) };
  const report = parseReport(parsed.data.report);
  if ("problems" in report) return { problems: report.problems.map((problem) => ({ path: `/report${problem.path}`, message: problem.message })) };
  return { package: { ...(parsed.data as unknown as ReportPackage), report: report.report } };
}

/** Every picture a report names: the `src` of each Image among its components. */
export function reportImageNames(report: Pick<ReportDocument, "components">): string[] {
  const names = new Set<string>();
  for (const part of report.components) if (part.component === "Image" && typeof part.src === "string") names.add(part.src);
  return [...names];
}

/** True for a picture's name that is an address of its own (the web, or its bytes), which needs nothing from a package. */
const standsAlone = (name: string) => /^(https?:|data:|blob:)/i.test(name);

/**
 * Every problem in a package: its report's, as `validateReport` finds them, and each picture a figure names that
 * the package does not hold. One that passes opens whole.
 */
export function validateReportPackage(given: ReportPackage, catalog: Catalog): ValidationIssue[] {
  const issues = validateReport(given.report, catalog).map((issue) => ({ path: `/report${issue.path}`, message: issue.message }));
  for (const name of reportImageNames(given.report)) if (!standsAlone(name) && !given.images?.[name]) issues.push({ path: `/images/${name}`, message: `A figure names the picture "${name}", and the package does not hold it.` });
  return issues;
}

/** The pictures of a package as a list to pick from. */
export function reportPackageImages(given: Pick<ReportPackage, "images">): { name: string; shows: string; width?: number; height?: number }[] {
  return Object.entries(given.images ?? {}).map(([name, image]) => ({ name, shows: image.shows, ...(image.width && image.height ? { width: image.width, height: image.height } : {}) }));
}

/** The address of one of a package's pictures, for an `img`: its bytes, in the address itself. Nothing where it holds no such picture. */
export function reportPackageAddress(given: Pick<ReportPackage, "images">, name: string): string | undefined {
  const image = given.images?.[name];
  return image && (DECK_PACKAGE_IMAGE_TYPES as readonly string[]).includes(image.type) ? `data:${image.type};base64,${image.data}` : undefined;
}

/** A package's rows by table, shaped by each table's steps, as a data source over a page's own rows takes them. */
export function reportPackageTables(given: Pick<ReportPackage, "data">): Record<string, DataRow[]> {
  return documentTables(given.data);
}

/** When a package's rows were read: the oldest of its tables'. Nothing where none says. */
export function reportPackageAsOf(given: Pick<ReportPackage, "data">): string | undefined {
  return documentDataAsOf(given.data);
}

export interface ReportRefreshResult {
  package: ReportPackage;
  /** The tables read again. */
  refreshed: string[];
  /** The tables left as they were, each with why. */
  kept: { table: string; why: string }[];
}

/** Reads again every table that says where it came from. One that cannot be read keeps the rows it had, and is reported. */
export async function refreshReportPackage(given: ReportPackage, run: (sourceId: string, sql: string) => Promise<DataRow[]>, now: Date = new Date()): Promise<ReportRefreshResult> {
  if (!given.data) return { package: given, refreshed: [], kept: [] };
  const { data, refreshed, kept } = await refreshDocumentData(given.data, run, now);
  return { package: { ...given, data }, refreshed, kept };
}

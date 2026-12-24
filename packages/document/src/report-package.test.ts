import { describe, expect, it } from "vitest";
import { REPORT_PACKAGE_FORMAT, REPORT_PACKAGE_VERSION, type ReportPackage, defineCatalog, dynamicString, emptyReport, parseReportPackage, refreshReportPackage, reportImageNames, reportPackageAddress, reportPackageAsOf, reportPackageImages, reportPackageTables, validateReportPackage } from "./index.js";

const catalog = defineCatalog({
  id: "urn:test:report-package:v1",
  title: "Own",
  description: "A made-up catalog.",
  components: {
    Image: { description: "A picture.", props: { src: dynamicString, alt: dynamicString }, example: { id: "a", component: "Image", src: "ward", alt: "A ward" } },
  },
});

const held: ReportPackage = {
  format: REPORT_PACKAGE_FORMAT,
  version: REPORT_PACKAGE_VERSION,
  report: {
    ...emptyReport("findings", "Findings", catalog.id),
    blocks: [
      { id: "ward-figure", kind: "figure", component: "ward-picture" },
      { id: "web-figure", kind: "figure", component: "web-picture" },
    ],
    components: [
      { id: "ward-picture", component: "Image", src: "ward", alt: "A ward" },
      { id: "web-picture", component: "Image", src: "https://example.com/a.png", alt: "From the web" },
    ],
  },
  images: { ward: { shows: "A ward", type: "image/png", data: "iVBORw0KGgo=", width: 40, height: 20 } },
  data: {
    tables: {
      stays: { rows: [{ payer: "Medicaid", stays: 2 }, { payer: "Medicare", stays: 5 }], asOf: "2026-12-01T10:00:00.000Z", from: { sourceId: "warehouse", sql: "SELECT 1" }, steps: [{ op: "filter", column: "stays", is: ">", value: 3 }] },
      notes: { rows: [{ note: "kept" }], asOf: "2026-11-01T10:00:00.000Z", file: { name: "notes.csv" } },
    },
  },
};

describe("a report's package", () => {
  it("is read whole from JSON, with its pictures and its rows as its figures read them", () => {
    const read = parseReportPackage(JSON.parse(JSON.stringify(held)));
    if ("problems" in read) throw new Error(JSON.stringify(read.problems));
    expect(validateReportPackage(read.package, catalog)).toEqual([]);
    expect(reportImageNames(read.package.report)).toEqual(["ward", "https://example.com/a.png"]);
    expect(reportPackageImages(read.package)).toEqual([{ name: "ward", shows: "A ward", width: 40, height: 20 }]);
    expect(reportPackageAddress(read.package, "ward")).toBe("data:image/png;base64,iVBORw0KGgo=");
    expect(reportPackageAddress(read.package, "nothing")).toBeUndefined();
    expect(reportPackageTables(read.package)).toEqual({ stays: [{ payer: "Medicare", stays: 5 }], notes: [{ note: "kept" }] });
    expect(reportPackageAsOf(read.package)).toBe("2026-11-01T10:00:00.000Z");
  });

  it("says what is wrong: a shape that is not a package, a report that is not one, a picture it does not hold", () => {
    expect(parseReportPackage({ ...held, format: "surfaces-deck" })).toHaveProperty("problems");
    const broken = parseReportPackage({ ...held, report: { ...held.report, blocks: "none" } });
    expect("problems" in broken && broken.problems[0]?.path.startsWith("/report")).toBe(true);
    expect(parseReportPackage({ ...held, images: { ward: { ...held.images!.ward, type: "image/svg+xml" } } })).toHaveProperty("problems");
    const { images: _gone, ...bare } = held;
    expect(validateReportPackage(bare, catalog)).toEqual([{ path: "/images/ward", message: 'A figure names the picture "ward", and the package does not hold it.' }]);
  });

  it("reads its tables again from where they came, and keeps the ones it cannot", async () => {
    const result = await refreshReportPackage(held, async () => [{ payer: "Medicaid", stays: 9 }], new Date("2026-12-24T09:00:00.000Z"));
    expect(result.refreshed).toEqual(["stays"]);
    expect(result.kept.map((each) => each.table)).toEqual(["notes"]);
    expect(reportPackageTables(result.package).stays).toEqual([{ payer: "Medicaid", stays: 9 }]);
    expect(result.package.data?.tables.stays?.asOf).toBe("2026-12-24T09:00:00.000Z");
    const { data: _none, ...bare } = held;
    expect(await refreshReportPackage(bare, async () => [])).toEqual({ package: bare, refreshed: [], kept: [] });
  });
});

import { describe, expect, it } from "vitest";
import { type ReportDocument, defineCatalog, dynamicString, editReport, emptyReport, freshReportBlockId, parseReport, reportFigureSurface, reportOutline, reportPromptLines, reportWords, validateReport } from "./index.js";

const catalog = defineCatalog({
  id: "urn:test:report:v1",
  title: "Own",
  description: "A made-up catalog.",
  components: {
    Words: { description: "Text.", props: { text: dynamicString }, example: { id: "a", component: "Words", text: "Hello" } },
    Box: { description: "Holds one thing.", props: { child: dynamicString }, example: { id: "b", component: "Box", child: "a" } },
  },
});

const report: ReportDocument = {
  ...emptyReport("findings", "Readmissions: what we found", catalog.id),
  subtitle: "For the care team",
  blocks: [
    { id: "summary", kind: "heading", text: "Summary" },
    { id: "summary-text", kind: "text", text: "One in five stays ends in a **readmission**." },
    { id: "rates", kind: "figure", component: "box", caption: "Rates by factor." },
    { id: "break", kind: "break" },
    { id: "method", kind: "heading", text: "Method", level: 2 },
  ],
  components: [
    { id: "box", component: "Box", child: "inside" },
    { id: "inside", component: "Words", text: "21.6%" },
  ],
};

describe("a report", () => {
  it("is read, checked and outlined", () => {
    const read = parseReport(JSON.parse(JSON.stringify(report)));
    if (!("report" in read)) throw new Error(JSON.stringify(read.problems));
    expect(validateReport(read.report, catalog)).toEqual([]);
    expect(reportOutline(report)).toEqual([
      { id: "summary", text: "Summary", level: 1 },
      { id: "method", text: "Method", level: 2 },
    ]);
    expect(reportWords(report)).toContain("Rates by factor.");
    expect(reportFigureSurface(report, "box").components.root).toMatchObject({ component: "Box", child: "inside" });
    expect(reportPromptLines(catalog.id).join("\n")).toContain("`kind`");
    expect("problems" in parseReport({ ...report, blocks: [{ id: "x", kind: "poem", text: "" }] })).toBe(true);
  });

  it("says what is wrong with one", () => {
    const messages = (broken: ReportDocument) => validateReport(broken, catalog).map((issue) => issue.message);
    expect(messages({ ...report, blocks: [...report.blocks, { id: "summary", kind: "text", text: "" }] })[0]).toContain('Two blocks have the id "summary"');
    expect(messages({ ...report, blocks: [...report.blocks, { id: "more", kind: "figure", component: "box" }] })[0]).toContain('Two figures show "box"');
    expect(messages({ ...report, blocks: [{ id: "f", kind: "figure", component: "nothing" }] })[0]).toContain("not among the components");
    expect(messages({ ...report, components: [{ id: "box", component: "Box", child: "gone" }] })[0]).toContain('Refers to "gone"');
  });

  it("is edited a block at a time, a figure's component coming and going with it", () => {
    const id = freshReportBlockId(report, "Summary");
    expect(id).toBe("summary-2");
    const added = editReport(
      report,
      [
        { op: "set", block: { id, kind: "figure", component: "note" }, index: 1, components: [{ id: "note", component: "Words", text: "A note." }] },
        { op: "set", block: { id: "summary", kind: "heading", text: "In short" } },
        { op: "move", id: "method", index: 0 },
        { op: "update", id: "inside", props: { text: "22%" } },
        { op: "about", subtitle: "", author: "Solutions", look: { numbers: true, footer: "" } },
      ],
      catalog,
    );
    expect(added.issues).toEqual([]);
    expect(added.report.blocks.map((block) => block.id)).toEqual(["method", "summary", id, "summary-text", "rates", "break"]);
    expect(added.report.components.find((component) => component.id === "inside")?.text).toBe("22%");
    expect(added.report).toMatchObject({ author: "Solutions", look: { numbers: true } });
    expect(added.report.subtitle).toBeUndefined();
    // A figure removed takes what it showed, and everything that held.
    const removed = editReport(added.report, [{ op: "remove", id: "rates" }, { op: "remove", id: "nothing" }], catalog);
    expect(removed.report.components.map((component) => component.id)).toEqual(["note"]);
    expect(removed.issues).toHaveLength(1);
    expect(removed.issues[0]!.message).toContain('There is no block "nothing"');
    // One the catalog refuses is not made, and the rest are.
    const refused = editReport(report, [{ op: "set", block: { id: "bad", kind: "figure", component: "odd" }, components: [{ id: "odd", component: "Chart" }] }, { op: "about", title: "Renamed" }], catalog);
    expect(refused.issues.length).toBeGreaterThan(0);
    expect(refused.report.title).toBe("Renamed");
    expect(refused.report.blocks).toHaveLength(report.blocks.length);
  });
});

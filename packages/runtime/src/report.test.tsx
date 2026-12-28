// @vitest-environment jsdom
import { type ReportDocument, defineCatalog, dynamicString, emptyReport } from "@surfaces-ui/document";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { type ComponentRenderer, ReportView } from "./index.js";
import { reportPageRule } from "./report.js";

afterEach(cleanup);

const catalog = defineCatalog({ id: "urn:test:report:v1", title: "Own", description: "Made up.", components: { Words: { description: "Text.", props: { text: dynamicString }, example: { id: "a", component: "Words", text: "Hello" } } } });
const renderers: Record<string, ComponentRenderer> = { Words: ({ props }) => <p>{String(props.text ?? "")}</p> };
const report: ReportDocument = {
  ...emptyReport("r", "What we found", catalog.id),
  author: "Solutions",
  look: { contents: true, header: 'The "plan"', numbers: true },
  blocks: [
    { id: "summary", kind: "heading", text: "Summary" },
    { id: "t", kind: "text", text: "First paragraph.\n\nSecond paragraph." },
    { id: "f", kind: "figure", component: "n", caption: "The rate." },
    { id: "b", kind: "break" },
    { id: "detail", kind: "heading", text: "Detail", level: 2 },
  ],
  components: [{ id: "n", component: "Words", text: "21.6%" }],
};

describe("ReportView", () => {
  it("draws a report in reading order, with its contents and its figures", () => {
    const { container } = render(<ReportView report={report} catalog={catalog} renderers={renderers} dataAsOf="2026-12-23T12:00:00Z" />);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("What we found");
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe("Summary");
    expect(screen.getByRole("heading", { level: 3 }).textContent).toBe("Detail");
    expect([...container.querySelectorAll(".sf-report-block")].map((block) => block.getAttribute("data-kind"))).toEqual(["heading", "text", "figure", "break", "heading"]);
    expect(container.querySelectorAll(".sf-report-text p")).toHaveLength(2);
    expect(screen.getByText("21.6%")).toBeTruthy();
    expect(container.querySelector("figcaption")?.textContent).toBe("The rate.");
    expect(screen.getByRole("link", { name: "Detail" }).getAttribute("href")).toBe("#detail");
    expect(container.querySelector(".sf-report-byline")?.textContent).toMatch(/^Solutions · Data as of .*2026$/);
  });

  it("writes the rule for its sheets, and lets an editor draw around a block", () => {
    expect(reportPageRule(report)).toContain('@top-left { content: "The \\"plan\\""; }');
    expect(reportPageRule(report)).toContain("size: A4");
    expect(reportPageRule({ paper: "letter" })).not.toContain("@bottom");
    const { container } = render(<ReportView report={report} catalog={catalog} renderers={renderers} blockProps={(block) => ({ "data-selected": block.id === "t" ? "" : undefined })} block={(block, drawn) => (block.id === "t" ? <textarea defaultValue="typing" /> : drawn)} />);
    expect(container.querySelector('[data-block="t"]')?.hasAttribute("data-selected")).toBe(true);
    expect(container.querySelector('[data-block="t"] textarea')).toBeTruthy();
  });
});

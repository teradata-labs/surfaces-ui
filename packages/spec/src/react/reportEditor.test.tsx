// @vitest-environment jsdom
import { type ReportDocument, emptyReport, validateReport } from "@surfaces-ui/document";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { analyticsCatalog } from "../analytics.js";
import { ReportEditor, analyticsRenderers } from "./index.js";

afterEach(cleanup);

const start: ReportDocument = {
  ...emptyReport("r", "What we found", analyticsCatalog.id),
  blocks: [
    { id: "summary", kind: "heading", text: "Summary" },
    { id: "t", kind: "text", text: "One in five." },
  ],
};
const tables = [{ source: "page", name: "factors", columns: [{ name: "factor" }, { name: "rate", numeric: true }] }];

function draw() {
  const onChange = vi.fn();
  function Host() {
    const [report, setReport] = useState(start);
    return (
      <ReportEditor
        report={report}
        onChange={(next) => {
          onChange(next);
          setReport(next);
        }}
        catalog={analyticsCatalog}
        renderers={analyticsRenderers}
        tables={tables}
      />
    );
  }
  render(<Host />);
  return onChange;
}
const last = (onChange: ReturnType<typeof vi.fn>) => onChange.mock.lastCall![0] as ReportDocument;

describe("ReportEditor", () => {
  it("types a block where it stands, and keeps it when it is left", () => {
    const onChange = draw();
    const block = document.querySelector('[data-block="t"]') as HTMLElement;
    fireEvent.click(block);
    fireEvent.click(block);
    const field = screen.getByLabelText("The text, as Markdown");
    fireEvent.change(field, { target: { value: "One in **five**." } });
    fireEvent.blur(field);
    expect(last(onChange).blocks[1]).toMatchObject({ kind: "text", text: "One in **five**." });
  });

  it("adds a heading, a chart and a new page after the block in hand, all valid", () => {
    const onChange = draw();
    fireEvent.click(document.querySelector('[data-block="summary"]') as HTMLElement);
    fireEvent.click(screen.getByRole("button", { name: "Chart" }));
    const charted = last(onChange);
    expect(charted.blocks.map((block) => block.kind)).toEqual(["heading", "figure", "text"]);
    expect(charted.components[0]).toMatchObject({ component: "Chart", sourceId: "page", x: "factor" });
    fireEvent.click(screen.getByRole("button", { name: "New page" }));
    expect(last(onChange).blocks.map((block) => block.kind)).toEqual(["heading", "figure", "break", "text"]);
    expect(validateReport(last(onChange), analyticsCatalog)).toEqual([]);
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(last(onChange).blocks).toHaveLength(3);
  });

  it("changes what the report says of itself, and removes a block", () => {
    const onChange = draw();
    fireEvent.change(screen.getByLabelText("Written by"), { target: { value: "Solutions" } });
    fireEvent.click(screen.getByLabelText("Number the pages"));
    expect(last(onChange)).toMatchObject({ author: "Solutions", look: { numbers: true } });
    fireEvent.click(document.querySelector('[data-block="t"]') as HTMLElement);
    fireEvent.click(screen.getByRole("button", { name: "Remove" }));
    expect(last(onChange).blocks.map((block) => block.id)).toEqual(["summary"]);
  });
});

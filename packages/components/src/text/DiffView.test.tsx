// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { DiffView, diffLines, parseUnifiedDiff } from "./DiffView.js";

afterEach(cleanup);

const kinds = (lines: { kind: string; text?: string }[]) => lines.map((l) => (l.kind === "gap" ? "…" : `${l.kind === "added" ? "+" : l.kind === "removed" ? "-" : " "}${l.text}`));

describe("diffLines", () => {
  it("finds the lines added and removed, with the unchanged ones around them", () => {
    expect(kinds(diffLines("a\nb\nc\n", "a\nB\nc\nd\n"))).toEqual([" a", "-b", "+B", " c", "+d"]);
  });

  it("leaves out unchanged lines far from a change, marking the gap", () => {
    const before = Array.from({ length: 20 }, (_, i) => `line ${i}`);
    const after = [...before];
    after[2] = "changed early";
    after[17] = "changed late";
    const lines = kinds(diffLines(before.join("\n"), after.join("\n"), { context: 1 }));
    expect(lines).toEqual([" line 1", "-line 2", "+changed early", " line 3", "…", " line 16", "-line 17", "+changed late", " line 18"]);
  });

  it("handles a text that is new, emptied or unchanged", () => {
    expect(kinds(diffLines("", "a\nb"))).toEqual(["+a", "+b"]);
    expect(kinds(diffLines("a\nb", ""))).toEqual(["-a", "-b"]);
    expect(diffLines("a\nb", "a\nb")).toEqual([]);
  });
});

describe("parseUnifiedDiff", () => {
  it("reads the hunks of a patch and drops its headers", () => {
    const patch = ["diff --git a/x b/x", "--- a/x", "+++ b/x", "@@ -1,2 +1,2 @@", " keep", "-old", "+new", "\\ No newline at end of file", "@@ -9 +9 @@", "-gone"].join("\n");
    expect(kinds(parseUnifiedDiff(patch))).toEqual([" keep", "-old", "+new", "…", "-gone"]);
  });
});

describe("DiffView", () => {
  it("says how much changed, marks each line with a sign and a word, and can be scrolled by keyboard", () => {
    const { container } = render(<DiffView label="notes.txt" numbers clipped lines={diffLines("a\nb\nc", "a\nB\nc")} />);
    const figure = screen.getByRole("figure", { name: "notes.txt" });
    expect(figure.querySelector("figcaption")?.textContent).toBe("1 added1 removed");
    const removed = container.querySelector('[data-kind="removed"].sf-diff-line')!;
    expect(removed.textContent).toContain("−");
    expect(removed.textContent).toContain("Removed:");
    expect(removed.querySelector(".sf-diff-number")?.textContent).toBe("2");
    expect(container.querySelector('[data-kind="added"].sf-diff-line .sf-diff-number')?.textContent).toBe("2");
    expect(container.querySelector("pre")?.getAttribute("tabindex")).toBe("0");
    expect(figure.textContent).toContain("More changes than shown here.");
  });
});

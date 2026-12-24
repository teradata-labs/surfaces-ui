import { describe, expect, it } from "vitest";
import { marks } from "./marks.js";

describe("the marks in a line of Markdown", () => {
  it("reads bold, italic, code and links in order, and leaves the rest as words", () => {
    expect(marks("A **bold** and *slanted* `code` [link](https://example.com) end")).toEqual([
      { kind: "text", text: "A " },
      { kind: "bold", text: "bold" },
      { kind: "text", text: " and " },
      { kind: "italic", text: "slanted" },
      { kind: "text", text: " " },
      { kind: "code", text: "code" },
      { kind: "text", text: " " },
      { kind: "link", text: "link", address: "https://example.com" },
      { kind: "text", text: " end" },
    ]);
    expect(marks("__bold__ _slanted_")).toEqual([
      { kind: "bold", text: "bold" },
      { kind: "text", text: " " },
      { kind: "italic", text: "slanted" },
    ]);
  });

  it("leaves a mark that is never closed, an empty one and a broken link as words", () => {
    expect(marks("2 * 3 and more")).toEqual([{ kind: "text", text: "2 * 3 and more" }]);
    expect(marks("**open and `code")).toEqual([{ kind: "text", text: "**open and `code" }]);
    expect(marks("`` and [words] (no) and [a](b c)")).toEqual([{ kind: "text", text: "`` and [words] (no) and [a](b c)" }]);
    expect(marks("****")).toEqual([{ kind: "italic", text: "*" }, { kind: "text", text: "*" }]);
  });

  it("does not close a mark on another line, and reads only the marks asked for", () => {
    expect(marks("**one\ntwo**")).toEqual([{ kind: "text", text: "**one\ntwo**" }]);
    expect(marks("**b** [l](x)", { links: true })).toEqual([
      { kind: "text", text: "**b** " },
      { kind: "link", text: "l", address: "x" },
    ]);
    expect(marks("**b** [l](x)", { emphasis: true })).toEqual([
      { kind: "bold", text: "b" },
      { kind: "text", text: " [l](x)" },
    ]);
  });

  // A pattern that tried every pair of marks would take minutes here; the wide limit only allows for a busy machine.
  it("takes time in step with the length of text that is all unclosed marks", () => {
    const started = performance.now();
    for (const hostile of ["__" + "**a".repeat(100_000), "[a](".repeat(100_000), "[".repeat(200_000) + "]", "`a".repeat(1) + "*_".repeat(100_000)]) marks(hostile);
    expect(performance.now() - started).toBeLessThan(10_000);
  });
});

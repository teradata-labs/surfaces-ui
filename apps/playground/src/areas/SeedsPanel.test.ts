import { describe, expect, it } from "vitest";
import { splitStatements } from "./SeedsPanel.js";

describe("splitStatements", () => {
  it("splits at a semicolon that ends a line, and leaves out a part that is only comments", () => {
    expect(splitStatements("CREATE TABLE a AS SELECT 1;\n\n-- a note\nSELECT ';' AS x;  \n-- the end\n  -- of it\n")).toEqual(["CREATE TABLE a AS SELECT 1", "-- a note\nSELECT ';' AS x"]);
    expect(splitStatements("-- only\n\n   -- comments;\n")).toEqual([]);
    expect(splitStatements("-- a\nSELECT 1")).toEqual(["-- a\nSELECT 1"]);
    expect(splitStatements("SELECT 1 -- a")).toEqual(["SELECT 1 -- a"]);
  });

  it("tells comments from statements as the pattern it replaced did", () => {
    const before = (text: string) =>
      text
        .split(/;[ \t]*(?:\r?\n|$)/)
        .map((s) => s.trim())
        .filter((s) => s.length > 0 && !/^(--[^\n]*\n?\s*)+$/.test(`${s}\n`));
    const parts = ["--", "-", "\n", " ", "x", ";\n", "\r\n", "-- a", "\t"];
    let seed = 5;
    const next = () => (seed = (seed * 1103515245 + 12345) % 2147483648);
    for (let i = 0; i < 3000; i++) {
      const text = Array.from({ length: next() % 9 }, () => parts[next() % parts.length]).join("");
      expect(splitStatements(text)).toEqual(before(text));
    }
  });

  it("reads a long run of comment marks once", () => {
    const started = performance.now();
    expect(splitStatements(`${"--".repeat(50_000)}\nx`)).toHaveLength(1);
    expect(splitStatements(`${"--\n".repeat(50_000)}x`)).toHaveLength(1);
    expect(splitStatements("--\n".repeat(50_000))).toEqual([]);
    expect(performance.now() - started).toBeLessThan(1000);
  });
});

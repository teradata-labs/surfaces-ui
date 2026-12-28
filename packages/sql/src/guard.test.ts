import { describe, expect, it } from "vitest";
import { guardText, trimStatement } from "./guard.js";

/** Runs it and fails if it took long: a pattern that goes back over a long run takes many seconds on these. */
function quick<T>(run: () => T): T {
  const started = performance.now();
  const result = run();
  expect(performance.now() - started).toBeLessThan(1000);
  return result;
}

describe("trimStatement", () => {
  it("removes the spaces and semicolons a statement ends in, and the spaces it starts with", () => {
    expect(trimStatement("  SELECT 1 ;\n; \t")).toBe("SELECT 1");
    expect(trimStatement("SELECT 1")).toBe("SELECT 1");
    expect(trimStatement("SELECT 1;\u00a0\u2028\ufeff;")).toBe("SELECT 1");
    expect(trimStatement(" ;; \n")).toBe("");
    expect(trimStatement("")).toBe("");
  });

  it("keeps a semicolon or a space that is not at the end", () => {
    expect(trimStatement("SELECT 1; SELECT 2;")).toBe("SELECT 1; SELECT 2");
    expect(trimStatement("SELECT ';  ' AS a ;")).toBe("SELECT ';  ' AS a");
    expect(trimStatement(";SELECT 1")).toBe(";SELECT 1");
  });

  it("gives what the pattern it replaced gave", () => {
    const before = (sql: string) => sql.replace(/[\s;]+$/, "").trim();
    const parts = ["SELECT 1", ";", " ", "\t", "\n", "\r\n", "\u00a0", "\u3000", "'a;'", "--x", "x"];
    let seed = 7;
    const next = () => (seed = (seed * 1103515245 + 12345) % 2147483648);
    for (let i = 0; i < 2000; i++) {
      const sql = Array.from({ length: next() % 8 }, () => parts[next() % parts.length]).join("");
      expect(trimStatement(sql)).toBe(before(sql));
    }
  });

  it("reads a long run of spaces or semicolons once", () => {
    for (const run of ["\t", " ", ";", "\n"]) {
      expect(quick(() => trimStatement(`SELECT 1${run.repeat(100_000)}x`))).toBe(`SELECT 1${run.repeat(100_000)}x`);
      expect(quick(() => trimStatement(`SELECT 1${run.repeat(100_000)}`))).toBe("SELECT 1");
    }
    expect(() => quick(() => guardText(`SELECT 1${"\t".repeat(100_000)}x;DROP TABLE t`))).toThrow("Only one statement");
  });
});

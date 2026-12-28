import { describe, expect, it } from "vitest";
import { columnType, firstBrackets, withoutBrackets } from "./types.js";

/** Runs it and fails if it took long: a pattern that goes back over a long run takes many seconds on these. */
function quick<T>(run: () => T): T {
  const started = performance.now();
  const result = run();
  expect(performance.now() - started).toBeLessThan(1000);
  return result;
}

describe("a Teradata type's name", () => {
  it("is read without what its brackets hold, and the first brackets give precision and scale", () => {
    expect(columnType("DECIMAL(18,2)")).toMatchObject({ family: "decimal", scale: 2 });
    expect(columnType("TIMESTAMP(6) WITH TIME ZONE").family).toBe("timestamptz");
    expect(columnType("number").family).toBe("float");
    expect(columnType("VARCHAR(100) CHARACTER SET UNICODE").family).toBe("text");
  });

  it("drops each bracketed part on one line, as the pattern it replaced did", () => {
    const before = (text: string) => text.replace(/\(.*?\)/g, "");
    const first = (text: string) => /\(([^)]*)\)/.exec(text)?.[1] ?? "";
    const parts = ["(", ")", "A", " ", "\n", "18,2", "((", "))", "\u2028"];
    let seed = 11;
    const next = () => (seed = (seed * 1103515245 + 12345) % 2147483648);
    for (let i = 0; i < 3000; i++) {
      const text = Array.from({ length: next() % 9 }, () => parts[next() % parts.length]).join("");
      expect(withoutBrackets(text)).toBe(before(text));
      expect(firstBrackets(text)).toBe(first(text));
    }
    expect(withoutBrackets("A(1)B(2,3)C")).toBe("ABC");
    expect(withoutBrackets("A(1\n2)B")).toBe("A(1\n2)B");
    expect(firstBrackets("A(1)B(2)")).toBe("1");
  });

  it("reads a long run of open brackets once", () => {
    for (const hostile of ["(".repeat(100_000), `(${"((".repeat(50_000)}`, `${"(".repeat(100_000)}\n)`, "()".repeat(50_000)]) {
      expect(quick(() => columnType(hostile)).family).toBe("text");
    }
  });
});

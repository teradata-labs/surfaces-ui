import { describe, expect, it } from "vitest";
import { typeFamily } from "./semantic-draft.js";
import { withoutDictionaries } from "./type-text.js";

/** Runs it and fails if it took long: a pattern that goes back over a long run takes many seconds on these. */
function quick<T>(run: () => T): T {
  const started = performance.now();
  const result = run();
  expect(performance.now() - started).toBeLessThan(1000);
  return result;
}

describe("a dictionary-encoded column's type", () => {
  it("is judged by its values, not the codes that index them", () => {
    expect(typeFamily({ arrowType: "Dictionary<Int32, Utf8>" })).toBe("text");
    expect(typeFamily({ arrowType: "Dictionary<Int8, Float64>" })).toBe("number");
    expect(typeFamily({ arrowType: "Int32", nativeType: "INTEGER" })).toBe("number");
    expect(withoutDictionaries("dictionary<int32, utf8> varchar")).toBe("utf8 varchar");
    expect(withoutDictionaries("list<dictionary<int8,utf8>>")).toBe("list<utf8>");
    expect(withoutDictionaries("dictionary<int8, >")).toBe(" ");
    expect(withoutDictionaries("dictionary<,utf8> dictionary<int8,> dictionary<int8>")).toBe("dictionary<,utf8> dictionary<int8,> dictionary<int8>");
  });

  it("is read as the pattern it replaced read it", () => {
    const before = (text: string) => text.replace(/dictionary<[^,>]+,\s*([^>]+)>/g, "$1");
    const parts = ["dictionary<", ",", ">", " ", "int8", "utf8", "\n", "<", "dictionary<int8, utf8>"];
    let seed = 3;
    const next = () => (seed = (seed * 1103515245 + 12345) % 2147483648);
    for (let i = 0; i < 5000; i++) {
      const text = Array.from({ length: next() % 10 }, () => parts[next() % parts.length]).join("");
      expect(withoutDictionaries(text)).toBe(before(text));
    }
  });

  it("reads a long type once", () => {
    for (const hostile of ["dictionary<".repeat(50_000), `dictionary<a,${" ".repeat(100_000)}`, `dictionary<${"a,".repeat(50_000)}`, "dictionary<a,>".repeat(20_000)]) {
      expect(quick(() => typeFamily({ arrowType: hostile }))).toBe("unknown");
    }
  });
});

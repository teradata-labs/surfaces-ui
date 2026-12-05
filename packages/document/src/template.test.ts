import { describe, expect, it } from "vitest";
import { standardFunctions } from "./functions.js";
import { splitPlace, templateParts } from "./template.js";

// What `formatString` did before the scan: the same answers for every template, only without the slow case.
const before = (template: string, fill: (inner: string) => string) => template.replace(/\$\{([^}]*)\}/g, (_, inner: string) => fill(inner));
const now = (template: string, fill: (inner: string) => string) => templateParts(template).map((p) => ("text" in p ? p.text : fill(p.inner))).join("");

describe("templateParts", () => {
  const samples = [
    "",
    "plain text",
    "${a}",
    "${a} and ${b|none}",
    "start ${a.b/c} end",
    "${}",
    "${|only words}",
    "unclosed ${a",
    "${a${b}",
    "}${a}}",
    "$${a}",
    "${a} ${b ${c}",
    "$ {a}",
    "${a|x|y}",
  ];

  it("reads every template as the regular expression did", () => {
    for (const sample of samples) expect(now(sample, (inner) => `[${inner}]`)).toBe(before(sample, (inner) => `[${inner}]`));
  });

  it("splits a place at its first bar, and trims only the words after it", () => {
    expect(splitPlace("region")).toEqual({ path: "region", fallback: "" });
    expect(splitPlace("region| not chosen ")).toEqual({ path: "region", fallback: "not chosen" });
    expect(splitPlace("a|b|c")).toEqual({ path: "a", fallback: "b|c" });
  });

  it("reads a template made to be slow in one pass", () => {
    for (const hostile of ["${{".repeat(60_000), "${{|".repeat(60_000), `\${${"{{".repeat(60_000)}`]) {
      const started = performance.now();
      const text = standardFunctions.formatString!.implementation({ value: hostile }, { data: {}, scope: "" } as never);
      expect(performance.now() - started).toBeLessThan(200);
      expect(text).toBe(hostile);
    }
  });
});

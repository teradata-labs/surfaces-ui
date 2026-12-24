import { describe, expect, it } from "vitest";
import { chartValues, readValueMap } from "./values.js";
import { toneOf } from "./tones.js";

describe("toneOf", () => {
  it("keeps the catalog's tones and maps the words authors write for them", () => {
    expect(["danger", "neutral", "info"].map(toneOf)).toEqual(["danger", "neutral", "info"]);
    for (const word of ["negative", "bad", "critical", "error", "alert", "late", " Late "]) expect(toneOf(word)).toBe("danger");
    for (const word of ["caution", "warn", "at-risk"]) expect(toneOf(word)).toBe("warning");
    for (const word of ["positive", "good", "ok"]) expect(toneOf(word)).toBe("success");
  });
  it("knows no other word", () => {
    for (const word of ["purple", "", 3, undefined, "constructor", "toString"]) expect(toneOf(word)).toBeUndefined();
  });
});

describe("a tone written as a synonym", () => {
  it("is drawn as the catalog tone in a values map, and the agent is told the name", () => {
    const { map, problems } = readValueMap({ LATE: { tone: "negative" }, OK: { tone: "success" } });
    expect(map?.LATE?.tone).toBe("danger");
    expect(problems).toEqual(['The tone "negative" for "LATE" is read as danger; write danger.']);
    const tones = { neutral: "n", info: "i", success: "s", warning: "w", danger: "d" };
    expect(chartValues(map!, [], tones).colors.LATE).toBe("d");
  });
  it("still refuses a word that means no tone", () => {
    expect(readValueMap({ A: { tone: "purple" } }).problems[0]).toMatch(/must be one of/);
  });
});

import { describe, expect, it } from "vitest";
import { withoutSyntheticNote } from "./overview-conversation.js";

describe("withoutSyntheticNote", () => {
  it("drops the note a description ends in, and leaves any other description alone", () => {
    const before = (text: string) => text.replace(/\s*Synthetic data\.?$/, "");
    for (const text of ["Claims by month. Synthetic data.", "Claims by month.  Synthetic data", "Synthetic data.", "Claims.Synthetic data.", "Synthetic data. Claims by month.", "Claims by month. Synthetic data..", "Claims by month. Synthetic data. ", "", "."]) {
      expect(withoutSyntheticNote(text)).toBe(before(text));
    }
    expect(withoutSyntheticNote("Claims by month. Synthetic data.")).toBe("Claims by month.");
  });

  it("reads a long run of spaces once", () => {
    const started = performance.now();
    expect(withoutSyntheticNote(`Claims${" ".repeat(100_000)}by month`)).toBe(`Claims${" ".repeat(100_000)}by month`);
    expect(withoutSyntheticNote(`Claims${" ".repeat(100_000)}Synthetic data.`)).toBe("Claims");
    expect(performance.now() - started).toBeLessThan(1000);
  });
});

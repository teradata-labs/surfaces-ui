import { describe, expect, it } from "vitest";
import { codeWords, wordsOf } from "./words.js";

describe("codeWords", () => {
  const read: [string, string][] = [
    ["URBAN_METRO", "Urban metro"],
    ["SUBURBAN", "Suburban"],
    ["HIGHWAY", "Highway"],
    ["in_progress", "In progress"],
    ["high-priority", "High priority"],
    ["coffee", "Coffee"],
    ["__NOT__STARTED_", "Not started"],
    ["  ON_HOLD ", "On hold"],
    ["LTE_ADVANCED", "LTE advanced"],
    ["EU_WEST", "EU west"],
    ["EMEA_SALES", "EMEA sales"],
    ["IT_SUPPORT", "IT support"],
    ["PRIORITY_VIP", "Priority VIP"],
    ["XYZ_PLAN", "Xyz plan"],
    ["us_east", "Us east"],
    // A level or a state of three letters is a word, not an abbreviation, so a column of severities reads alike.
    ["LOW", "Low"],
    ["MID", "Mid"],
    ["NEW", "New"],
    ["OFF", "Off"],
  ];
  it.each(read)("reads %s as %s", (code, words) => expect(codeWords(code)).toBe(words));

  const left = [
    "CELL_R1_001", "SKU-4411", "A12", "5G", "4G_LTE", "2026-03-05", "2026-03-05T10:00:00Z", "Q1_2026",
    "Coffee & Espresso", "iPhone", "Coca-Cola", "Urban_Metro", "in_Progress", "camelCase", "Gold", "New York",
    "NY", "USD", "ada@example.com", "https://example.com/a_b", "a/b", "12", "-5", "", "  ", "ZÜRICH_WEST", "_", "-",
  ];
  it.each(left)("leaves %j as it is", (value) => expect(codeWords(value)).toBe(value));

  it("leaves what is not text, and very long text, as it is", () => {
    expect(codeWords(5 as unknown as string)).toBe(5);
    expect(codeWords(null as unknown as string)).toBeNull();
    const long = "A".repeat(121);
    expect(codeWords(long)).toBe(long);
  });

  it("is deterministic and not changed by the viewer's locale (the Turkish dotted i)", () => {
    const lower = String.prototype.toLocaleLowerCase;
    String.prototype.toLocaleLowerCase = function (this: string) {
      return this.replace(/I/g, "ı").toLowerCase();
    };
    try {
      expect(codeWords("INACTIVE_ISSUE")).toBe("Inactive issue");
      expect(codeWords("in_progress")).toBe("In progress");
      expect(codeWords("IT_SUPPORT")).toBe("IT support");
    } finally {
      String.prototype.toLocaleLowerCase = lower;
    }
    expect(codeWords("INACTIVE_ISSUE")).toBe("Inactive issue");
  });

  it("wordsOf gives words only when they differ", () => {
    expect(wordsOf("URBAN_METRO")).toBe("Urban metro");
    expect(wordsOf("Gold")).toBeUndefined();
    expect(wordsOf("CELL_R1_001")).toBeUndefined();
    expect(wordsOf(4)).toBeUndefined();
  });
});

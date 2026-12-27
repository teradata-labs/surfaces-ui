import { describe, expect, it } from "vitest";
import { rowsToCsv } from "./export.js";

describe("rows held whole as CSV", () => {
  it("writes every column any row has, numbers in full, nothing for a missing value, and defuses a formula", () => {
    const text = rowsToCsv([
      { name: "Footwear, \"pro\"", revenue: 1203972.25, live: true },
      { name: "=SUM(A1)", revenue: null, live: false, when: new Date("2025-12-31T00:00:00Z"), more: { a: 1 } },
      { name: "-5 off", revenue: -5 },
    ]);
    expect(text.split("\r\n")).toEqual([
      "name,revenue,live,when,more",
      '"Footwear, ""pro""",1203972.25,true,,',
      `'=SUM(A1),,false,2025-12-31T00:00:00.000Z,"{""a"":1}"`,
      // Text that starts with a sign is defused; a number that does is a number.
      "'-5 off,-5,,,",
      "",
    ]);
  });

  it("keeps to the columns it is given, in their order", () => {
    expect(rowsToCsv([{ a: 1, b: 2, c: 3 }], ["c", "a"])).toBe("c,a\r\n3,1\r\n");
    expect(rowsToCsv([], ["a"])).toBe("a\r\n");
  });
});

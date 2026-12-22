import { describe, expect, it } from "vitest";
import { adviceLine, contextText } from "./context.js";

describe("what the app page tells the model", () => {
  it("keeps advice apart from what the person did, and says it is not an error", () => {
    const advice = new Map([["chart", adviceLine("the chart of signups", [{ message: "25 bars in a row hide the trend they make.", instead: "A line." }])]]);
    const text = contextText(["- Chose a row"], advice);
    expect(text).toContain("What the person did in the Surfaces app (context, not a request):\n- Chose a row");
    expect(text).toContain("Advice on what you drew (not errors");
    expect(text).toContain("- the chart of signups: 25 bars in a row hide the trend they make. Better: A line.");
    expect(text.indexOf("Chose a row")).toBeLessThan(text.indexOf("Advice on"));
  });
  it("says nothing when there is nothing", () => {
    expect(contextText([], new Map())).toBe("");
  });
});

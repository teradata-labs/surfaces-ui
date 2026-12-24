import { describe, expect, it } from "vitest";
import { statesRequired } from "./required.js";

describe("a label that already says it is required", () => {
  it.each(["Supplier (required)", "Supplier (Required)", "Supplier (required) ", "Plant - required", "Plant: required", "Plant required.", "Plant (required):"])("is known: %s", (label) => {
    expect(statesRequired(label)).toBe(true);
  });
  it.each(["Supplier", "Required fields", "Supplier (optional)", "Is a reply required by Friday?", ""])("is not: %s", (label) => {
    expect(statesRequired(label)).toBe(false);
  });
});

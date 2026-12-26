import { describe, expect, it } from "vitest";
import { answeredBy } from "./answered.js";

describe("what answered the deck's chat", () => {
  it("is the model's own name when the page named one and it answered", () => {
    expect(answeredBy({ text: "x", modelApplied: "claude-sonnet-5-5", modelTierApplied: "default" })).toBe("claude-sonnet-5-5");
  });

  it("is the kind of model when the host chose, since the host gives no name then", () => {
    expect(answeredBy({ text: "x", modelTierApplied: "default" })).toBe("Claude, default model");
    expect(answeredBy({ text: "x", modelTierApplied: "complex" })).toBe("Claude, most capable model");
    expect(answeredBy({ text: "x", modelTierApplied: "later" })).toBe("Claude, later model");
  });

  it("is nothing when the host says neither", () => {
    expect(answeredBy({ text: "x" })).toBeUndefined();
  });
});

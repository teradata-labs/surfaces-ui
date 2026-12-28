import * as document from "@surfaces-ui/document";
import * as runtime from "@surfaces-ui/runtime";
import { describe, expect, it } from "vitest";
import * as spec from "./index.js";
import * as react from "./react/index.js";

// The document model and the runtime moved to packages of their own. An import from @surfaces-ui/spec must still find
// every name it found before, so nothing that depends on spec changes.
describe("what moved out of spec is still exported from it", () => {
  it("exports everything @surfaces-ui/document does, as the same objects", () => {
    for (const [name, value] of Object.entries(document)) expect((spec as Record<string, unknown>)[name], name).toBe(value);
  });

  it("exports everything @surfaces-ui/runtime does from /react, with SurfaceView, AppView, DeckView, ReportView and CanvasView given this library's components", () => {
    for (const [name, value] of Object.entries(runtime)) {
      if (name === "SurfaceView" || name === "AppView" || name === "DeckView" || name === "ReportView" || name === "CanvasView") expect((react as Record<string, unknown>)[name], name).not.toBe(value);
      else expect((react as Record<string, unknown>)[name], name).toBe(value);
    }
    expect(typeof react.SurfaceView).toBe("function");
    expect(typeof react.AppView).toBe("function");
    expect(typeof react.DeckView).toBe("function");
  });

  it("keeps the two things that are about this library's own catalog", () => {
    expect(typeof spec.surfaceAgentPrompt).toBe("function");
    expect(typeof spec.surfaceKind).toBe("function");
  });
});

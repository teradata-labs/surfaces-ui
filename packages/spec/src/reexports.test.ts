import * as document from "@surfaces-ui/document";
import * as runtime from "@surfaces-ui/runtime";
import { describe, expect, it } from "vitest";
import * as spec from "./index.js";
import { NOT_FROM_DOCUMENT } from "./notFromDocument.js";
import * as react from "./react/index.js";
import { NOT_FROM_RUNTIME } from "./react/notFromRuntime.js";

// The document model and the runtime moved to packages of their own. An import from @surfaces-ui/spec must still find
// every name it found before, so nothing that depends on spec changes. What is passed on is listed by name
// (fromDocument.ts, react/fromRuntime.ts); passedOn.test.ts holds those lists to every export, types too.
describe("what moved out of spec is still exported from it", () => {
  it("exports what @surfaces-ui/document does, as the same objects, but for what it leaves out on purpose", () => {
    for (const [name, value] of Object.entries(document)) if (!(name in NOT_FROM_DOCUMENT)) expect((spec as Record<string, unknown>)[name], name).toBe(value);
  });

  it("exports what @surfaces-ui/runtime does from /react, with SurfaceView, AppView, DeckView, ReportView and CanvasView given this library's components", () => {
    expect(Object.keys(NOT_FROM_RUNTIME).sort()).toEqual(["AppView", "CanvasView", "DeckView", "ReportView", "SurfaceView"]);
    for (const [name, value] of Object.entries(runtime)) {
      if (name in NOT_FROM_RUNTIME) expect((react as Record<string, unknown>)[name], name).not.toBe(value);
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

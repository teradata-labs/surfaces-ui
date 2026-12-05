import { describe, expect, it } from "vitest";
import { optionsFromEnv, runEval } from "./run.js";

/**
 * The live eval: real models writing whole apps, then each app drawn in Chromium. It spends money, so it runs only
 * when asked for (`pnpm eval:apps`, which sets SURFACES_EVAL_APPS=1) and a key is set; everywhere else, CI included,
 * it is skipped.
 */
const live = process.env.SURFACES_EVAL_APPS === "1" && !!process.env.ANTHROPIC_API_KEY;

describe.skipIf(!live)("live app generation eval", () => {
  it("runs each brief on each model and checks every kept app in a browser", { timeout: 4 * 60 * 60 * 1000 }, async () => {
    const options = optionsFromEnv();
    const results = await runEval(options);
    // The eval measures; it does not pass or fail on what the models did. It fails only if it measured nothing.
    expect(results.runs.length + results.notRun.length).toBeGreaterThan(0);
  });
});

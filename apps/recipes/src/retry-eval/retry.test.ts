import { type ModelChunk, toolCallingAgent } from "@surfaces-ui/agent";
import { describe, expect, it } from "vitest";
import { SYSTEM, evalTools, retryReport, runRetryEval } from "./run.js";

/**
 * The harness checked with a scripted model, so it is known to measure right before a real model is put through it
 * (`retry.live.test.ts`). No model is called.
 */
describe("the retry eval's harness", () => {
  it("measures a retry that runs again in place and an answer corrected in place", async () => {
    const { tools, priceCalls } = evalTools();
    let calls = 0;
    const replies: ModelChunk[][] = [
      [
        { type: "tool_call", call: { id: "c1", name: "count_orders", input: {} } },
        { type: "tool_call", call: { id: "c2", name: "check_prices", input: { quarter: "2026-Q3" } } },
      ],
      [{ type: "text", delta: "Orders fell from 5,310 to 4,120. I could not check prices: the check timed out." }],
      [{ type: "tool_call", call: { id: "c3", name: "revise_answer", input: { find: "I could not check prices: the check timed out.", replace: "Prices held steady, so the fall is fewer orders.", reason: "The price check was run again" } } }],
      [{ type: "text", delta: "" }],
    ];
    const agent = toolCallingAgent({
      system: SYSTEM,
      tools,
      draws: false,
      revises: true,
      generatedBy: "a scripted model",
      complete: async function* () {
        calls++;
        yield* replies.shift() ?? [];
      },
    });
    const result = await runRetryEval("scripted", agent);
    expect(result.stopped).toBeUndefined();
    expect(result.failed).toEqual({ tool: "check_prices", retryable: true });
    expect(priceCalls()).toBe(2);
    expect(result.rerunInPlace).toBe(true);
    expect(result.rerunStatus).toBe("done");
    expect(result.edits).toEqual([{ find: "I could not check prices: the check timed out.", replace: "Prices held steady, so the fall is fewer orders.", reason: "The price check was run again", matched: "exact" }]);
    expect(result.revisions).toBe(1);
    expect(result.addedText).toBe("");
    expect(result.finalAnswer).toBe("Orders fell from 5,310 to 4,120. Prices held steady, so the fall is fewer orders.");
    expect(calls).toBe(4);
    expect(retryReport([result])).toContain("| scripted | a scripted model | yes | yes (done) | exact | none |");
  });

  it("says why it stopped when nothing failed", async () => {
    const agent = toolCallingAgent({
      system: SYSTEM,
      draws: false,
      complete: async function* () {
        yield { type: "text", delta: "Fewer orders." };
      },
    });
    const result = await runRetryEval("scripted", agent);
    expect(result.stopped).toBe("No step failed, so there was nothing to retry.");
  });
});

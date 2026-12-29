import { type Price, estimateCachedCall, estimateCall, estimateTokens } from "./cost.ts";
import { needsCacheMarks } from "./gateway.ts";
import { stepRequest } from "./evals.ts";
import type { Fixtures } from "./fixtures.ts";
import { JUDGE_MODEL } from "./judge.ts";
import { type LiveMode, type LiveSchema, type Side, buildMessages, liveMessages } from "./prompts.ts";
import type { Chain } from "./runner.ts";
import type { Skill } from "./skill.ts";
import { TURNS, type TurnMode, liveTurnsFor, turnsFor } from "./turns.ts";

/** Output tokens assumed per reply until a real run has measured them. */
export interface Assumed {
  build: { surfaces: number; html: number; live: number };
  /** An edit of the Surfaces side sends only what changes; one of the HTML side sends the whole file again. */
  edit: { surfaces: number; html: number };
}
export const ASSUMED: Assumed = { build: { surfaces: 7000, html: 9000, live: 7000 }, edit: { surfaces: 2500, html: 9000 } };
/** How much longer than assumed each reply in the history counts in the ceiling: pessimistic by half again. */
const CEILING_HISTORY = 1.5;
/** Words that frame each request and its reply format, in tokens. */
const FRAME_TOKENS = 60;

/**
 * What docs mode (`--docs-tool`) adds to a Surfaces call, as assumptions until a real run has measured them: the model asks for
 * `calls` times `components` components (the mean listed component's docs are 1,663 characters), the tool's definition rides in
 * every request, and each call costs a short reply and some framing. See `docs.ts`.
 */
export interface DocsAssumed {
  calls: number;
  components: number;
  tokensPerComponent: number;
  /** The tool definition the library ships, in tokens (1,524 characters). */
  toolDefTokens: number;
  /** The model's reply that makes one call, and the framing around one result. */
  callOutput: number;
  framing: number;
}
export const DOCS_ESTIMATE: DocsAssumed = { calls: 1, components: 4, tokensPerComponent: 555, toolDefTokens: 508, callOutput: 100, framing: 80 };

export interface EstimateRow {
  calls: number;
  expected: number;
  ceiling: number;
  /** What the steps after the first edit cost: the chain's own addition to a build and one edit. */
  chainExtra: number;
  chainExtraCalls: number;
}

export interface Estimate {
  rows: Record<string, EstimateRow>;
  judgePages: number;
  judge: number;
  generation: number;
  chainExtra: number;
}

/**
 * Prices a plan from the real prompts, with prompt caching on as the gateway client sends it. Every step re-sends the whole history: the build's prompt, each earlier reply
 * (at the assumed length) and each earlier request, so the input grows, and an HTML chain, which rewrites the whole file
 * each time, grows faster than a Surfaces one. The ceiling counts every reply at `maxTokens` and the history half again
 * as long as assumed.
 */
export function estimate(options: { chains: Chain[]; fixtures: Fixtures; liveSchema?: LiveSchema; liveTables?: LiveMode; turns: TurnMode; maxTokens: number; prices?: Record<string, Price>; assumed?: Assumed; skill?: Skill; docs?: DocsAssumed }): Estimate {
  const assumed = options.assumed ?? ASSUMED;
  const rows: Record<string, EstimateRow> = {};
  let pages = 0;
  for (const c of options.chains) {
    const live = c.side === "live";
    const first = live ? liveMessages(c.eval, options.liveSchema ?? { loyalty: [], telco: [] }, undefined, options.liveTables) : buildMessages(c.side as Side, c.eval, options.fixtures, undefined, options.skill);
    const docs = c.side === "surfaces" || c.side === "elements" ? options.docs : undefined;
    // Docs mode: the tool definition is part of every request; the results of the calls are read again by the answer's request and by every later step.
    const docsAdded = docs ? docs.calls * (docs.components * docs.tokensPerComponent + docs.framing) : 0;
    const base = estimateTokens(first.map((m) => m.content as string).join("\n")) + (docs?.toolDefTokens ?? 0);
    const key = `${c.model} / ${c.side}`;
    const row = (rows[key] ??= { calls: 0, expected: 0, ceiling: 0, chainExtra: 0, chainExtraCalls: 0 });
    let history = 0;
    let historyCeiling = 0;
    let lastOut = 0;
    const marked = needsCacheMarks(c.model);
    for (const turn of live ? liveTurnsFor(options.turns) : turnsFor(options.turns)) {
      const at = TURNS.indexOf(turn);
      const requestTokens = at === 0 ? 0 : estimateTokens(stepRequest(c.eval, turn, options.fixtures)) + FRAME_TOKENS;
      const assumedSide = c.side === "elements" ? "html" : c.side;
      const out = at === 0 ? assumed.build[assumedSide as "surfaces" | "html" | "live"] : assumed.edit[(assumedSide === "live" ? "surfaces" : assumedSide) as "surfaces" | "html"];
      // Caching on: the build writes its whole prompt (pessimistic: the shipped prompt is often already cached by an
      // earlier call); each later step reads everything up to the previous request and writes the previous reply and
      // the new request. The ceiling stays uncached.
      let expected =
        at === 0
          ? estimateCachedCall(c.model, { read: 0, write: base, output: out }, marked, options.prices)
          : estimateCachedCall(c.model, { read: base + history - lastOut, write: lastOut + requestTokens, output: out }, marked, options.prices);
      let ceiling = estimateCall(c.model, base + historyCeiling + requestTokens, options.maxTokens, options.prices);
      if (docs) {
        // One request makes the calls (it writes what the step would have written, and replies with the calls); the next reads all of that, writes the results and answers.
        const toolReply = docs.calls * docs.callOutput;
        const firstRequest = at === 0 ? { read: 0, write: base } : { read: base + history - lastOut, write: lastOut + requestTokens };
        expected =
          estimateCachedCall(c.model, { ...firstRequest, output: toolReply }, marked, options.prices) +
          estimateCachedCall(c.model, { read: firstRequest.read + firstRequest.write + toolReply, write: docsAdded, output: out }, marked, options.prices);
        ceiling = estimateCall(c.model, base + historyCeiling + requestTokens, toolReply, options.prices) + estimateCall(c.model, base + historyCeiling + requestTokens + toolReply + docsAdded, options.maxTokens, options.prices);
      }
      row.calls++;
      row.expected += expected;
      row.ceiling += ceiling;
      if (at >= 2) {
        row.chainExtra += expected;
        row.chainExtraCalls++;
      }
      history += out + requestTokens + docsAdded;
      lastOut = out;
      historyCeiling += out * CEILING_HISTORY + requestTokens + docsAdded;
    }
    // A chain is judged at its last step only; the other modes judge every page.
    pages += live ? liveTurnsFor(options.turns).length : options.turns === "chain" ? 1 : turnsFor(options.turns).length;
  }
  const judge = pages * estimateCall(JUDGE_MODEL, 11_000, 400, options.prices);
  const all = Object.values(rows);
  return { rows, judgePages: pages, judge, generation: all.reduce((n, r) => n + r.expected, 0), chainExtra: all.reduce((n, r) => n + r.chainExtra, 0) };
}

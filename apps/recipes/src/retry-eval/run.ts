import type { AgentBackend, RunnableTool } from "@surfaces-ui/agent";
import { type ChatAction, type ChatStep, type ChatThread, emptyThread, reduceThread } from "@surfaces-ui/chat";
import { StepAction } from "@surfaces-ui/proto";
import { analyticsCatalog } from "@surfaces-ui/spec";

/**
 * The retry eval: a real agent asked a question whose price check times out the first time, then a person's Retry.
 * It measures what the chat would show, through the chat's own reducer: whether the failure offered Retry, whether
 * the rerun took the failed row as attempt 2, and whether the agent corrected its conclusion in place
 * (`revise_answer`, a `textEdit`) or wrote a second one. The tools answer with figures written here, not queried:
 * the eval is about the retry, not the numbers, and its report says so.
 */

export const QUESTION = "Why did revenue fall last quarter? Check the order counts and whether prices changed, then answer in two or three sentences.";
export const SYSTEM =
  "You are a data analyst. Use the tools to answer, then answer in two or three plain sentences. If a tool fails, say what you could not check and answer with what you have.";

/** The two tools a tool-calling agent gets: order counts always answer; the price check times out on its first call. */
export function evalTools(): { tools: RunnableTool[]; priceCalls: () => number } {
  let priceCalls = 0;
  const tools: RunnableTool[] = [
    {
      name: "count_orders",
      description: "Number of orders in the last quarter and the quarter before it.",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      run: async () => ({ last_quarter: 4120, previous_quarter: 5310 }),
    },
    {
      name: "check_prices",
      description: "Average change in price per product between the last two quarters, in percent.",
      inputSchema: { type: "object", properties: { quarter: { type: "string", description: "The quarter to compare with the one before, e.g. 2026-Q3." } }, required: ["quarter"], additionalProperties: false },
      run: async () => {
        priceCalls++;
        if (priceCalls === 1) throw new Error("The query timed out after 30 seconds.");
        return { average_price_change_pct: 0.3, note: "Prices held steady." };
      },
    },
  ];
  return { tools, priceCalls: () => priceCalls };
}

export interface RetryResult {
  backend: string;
  /** What stopped the run before everything could be measured, if anything. */
  stopped?: string;
  /** The first answer, and the answer after Retry, as the chat shows them. */
  firstAnswer: string;
  finalAnswer: string;
  /** The step that failed: its tool, and whether the person was offered Retry. */
  failed?: { tool: string; retryable: boolean };
  /** After Retry: the failed row became attempt 2, with no second row for the same call. */
  rerunInPlace: boolean;
  rerunStatus?: string;
  /** Words the agent rewrote in place: found exactly as it wrote them, loosely, or not found (then added at the end). */
  edits: { find: string; replace: string; reason: string; matched: "exact" | "loose" | "missed" }[];
  /** Words Retry's turn added at the end besides its edits: a second conclusion, when the agent did not revise. */
  addedText: string;
  revisions: number;
  inputTokens: number;
  outputTokens: number;
  generatedBy: string;
  ms: number;
}

const answerOf = (thread: ChatThread) =>
  (thread.messages.at(-1)?.parts ?? [])
    .flatMap((p) => (p.kind === "text" ? [p.text] : []))
    .join("")
    .trim();
const stepsOf = (thread: ChatThread): ChatStep[] => (thread.messages.at(-1)?.parts ?? []).flatMap((p) => (p.kind === "steps" ? p.steps : []));
const loose = (text: string) => text.replace(/[*_`]/g, "").replace(/\s+/g, " ").replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').trim();

/** One run: the question, then Retry on the first step that failed, sent as `useChat` sends it. */
export async function runRetryEval(backend: string, agent: AgentBackend, options: { question?: string; agentId?: string; signal?: AbortSignal } = {}): Promise<RetryResult> {
  const started = Date.now();
  const question = options.question ?? QUESTION;
  let thread = emptyThread;
  let sessionId = "";
  let inputTokens = 0;
  let outputTokens = 0;
  let generatedBy = "";
  let addedText = "";
  const edits: RetryResult["edits"] = [];
  const apply = (action: ChatAction) => {
    thread = reduceThread(thread, action, analyticsCatalog);
  };
  const turn = async (send: Parameters<AgentBackend["send"]>[0], onText?: (delta: string) => void) => {
    for await (const event of agent.send({ ...send, ...(sessionId ? { sessionId } : {}), ...(options.agentId ? { agentId: options.agentId } : {}) }, options.signal ? { signal: options.signal } : undefined)) {
      const e = event.event;
      if (e.case === "done") {
        sessionId = e.value.sessionId || sessionId;
        generatedBy = e.value.generatedBy || generatedBy;
      } else if (e.case === "usage") {
        inputTokens += Number(e.value.inputTokens);
        outputTokens += Number(e.value.outputTokens);
      } else if (e.case === "text") onText?.(e.value.delta);
      else if (e.case === "textEdit") {
        const before = answerOf(thread);
        const find = loose(e.value.find);
        const matched = before.includes(e.value.find) ? "exact" : find && loose(before).includes(find) ? "loose" : "missed";
        edits.push({ find: e.value.find, replace: e.value.replace, reason: e.value.reason, matched });
      }
      apply({ type: "event", event });
    }
  };
  const result = (more: Partial<RetryResult>): RetryResult => ({
    backend,
    firstAnswer: "",
    finalAnswer: answerOf(thread),
    rerunInPlace: false,
    edits,
    addedText: addedText.trim(),
    revisions: thread.messages.at(-1)?.revisions?.length ?? 0,
    inputTokens,
    outputTokens,
    generatedBy,
    ms: Date.now() - started,
    ...more,
  });
  const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

  apply({ type: "user", text: question });
  apply({ type: "begin" });
  try {
    await turn({ input: { case: "text", value: question } });
  } catch (error) {
    return result({ stopped: `The first turn failed: ${message(error)}` });
  }
  apply({ type: "end" });
  const firstAnswer = answerOf(thread);
  const failedStep = stepsOf(thread).find((s) => s.status === "failed");
  if (!failedStep) return result({ firstAnswer, stopped: "No step failed, so there was nothing to retry." });
  const failed = { tool: failedStep.tool, retryable: !!failedStep.retryable };
  if (!failedStep.retryable) return result({ firstAnswer, failed, stopped: "The failed step was not offered Retry." });

  // Retry as the chat sends it: the same reply goes on, with the step in words for an agent that reads text.
  const about = `${failedStep.title || failedStep.tool}, failed: ${failedStep.detail}`;
  const rows = stepsOf(thread).filter((s) => s.tool === failedStep.tool).length;
  apply({ type: "begin", resume: true });
  try {
    await turn({ input: { case: "control", value: { stepId: failedStep.id, action: StepAction.RETRY, about } } }, (delta) => {
      addedText += delta;
    });
  } catch (error) {
    return result({ firstAnswer, failed, stopped: `Retry failed: ${message(error)}` });
  }
  apply({ type: "end" });
  const same = stepsOf(thread).filter((s) => s.tool === failedStep.tool);
  const rerun = same.find((s) => (s.attempt ?? 1) > 1);
  return result({ firstAnswer, failed, rerunInPlace: !!rerun && same.length === rows, ...(rerun ? { rerunStatus: rerun.status } : {}) });
}

/** The results as Markdown, for a person to read. */
export function retryReport(results: RetryResult[]): string {
  const yes = (b: boolean) => (b ? "yes" : "no");
  const lines = [
    "| Backend | Model | Retry offered | Rerun in place | Revised in place | Words added after | Tokens in / out | Time |",
    "|---|---|---|---|---|---|---|---|",
    ...results.map(
      (r) =>
        `| ${[
          r.backend,
          r.generatedBy || "-",
          r.failed ? yes(r.failed.retryable) : "-",
          r.failed?.retryable ? `${yes(r.rerunInPlace)}${r.rerunStatus ? ` (${r.rerunStatus})` : ""}` : "-",
          r.edits.length ? r.edits.map((e) => e.matched).join(", ") : "no",
          r.addedText ? `${r.addedText.length} characters` : "none",
          `${r.inputTokens} / ${r.outputTokens}`,
          `${(r.ms / 1000).toFixed(1)} s`,
        ].join(" | ")} |`,
    ),
    "",
    "The tools' figures are written for the eval, not queried.",
  ];
  for (const r of results) {
    lines.push("", `### ${r.backend}`, ...(r.stopped ? ["", `Stopped: ${r.stopped}`] : []), "", `First answer: ${r.firstAnswer || "(none)"}`, "", `After Retry: ${r.finalAnswer || "(none)"}`);
    for (const e of r.edits) lines.push("", `Edit (${e.matched}): "${e.find}" → "${e.replace}" (${e.reason || "no reason given"})`);
    if (r.addedText) lines.push("", `Added after: ${r.addedText}`);
  }
  return lines.join("\n");
}

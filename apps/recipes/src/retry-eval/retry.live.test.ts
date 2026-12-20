import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import Anthropic from "@anthropic-ai/sdk";
import type { AgentBackend } from "@surfaces-ui/agent";
import { anthropicAgent } from "@surfaces-ui/agent-anthropic";
import { loomAgent } from "@surfaces-ui/agent-loom";
import { openAiCompatibleAgent } from "@surfaces-ui/agent-openai";
import { describe, expect, it } from "vitest";
import { type RetryResult, SYSTEM, evalTools, retryReport, runRetryEval } from "./run.js";

/**
 * The live retry eval (`pnpm eval:retry`): each backend whose settings are present is asked the eval's question, then
 * Retry is pressed on the step that failed. It spends a little money on a paid model, so it runs only when asked
 * (SURFACES_EVAL_RETRY=1); everywhere else, CI included, it is skipped.
 *
 * - Claude: ANTHROPIC_API_KEY (ANTHROPIC_MODEL, default claude-sonnet-5-5).
 * - An OpenAI-compatible API: OPENAI_API_KEY and OPENAI_MODEL (OPENAI_BASE_URL, default OpenAI's).
 * - A local model: SURFACES_LOCAL_MODEL_URL (such as http://localhost:11434/v1 for Ollama) and SURFACES_LOCAL_MODEL.
 * - Loom: SURFACES_TEST_LOOM_URL (SURFACES_TEST_LOOM_TOKEN, SURFACES_TEST_LOOM_AGENT, and SURFACES_RETRY_LOOM_QUESTION
 *   for a question that makes one of the Loom agent's own tools fail, since its tools are Loom's, not the eval's).
 *
 * The tool-calling backends get the eval's two tools, whose price check times out once. Results are written to
 * apps/recipes/.eval/retry/, which is not committed.
 */
const live = process.env.SURFACES_EVAL_RETRY === "1";
const env = process.env;

function backends(): { name: string; agent: AgentBackend; question?: string; agentId?: string }[] {
  const list: { name: string; agent: AgentBackend; question?: string; agentId?: string }[] = [];
  const common = () => ({ system: SYSTEM, tools: evalTools().tools, draws: false, revises: true });
  if (env.ANTHROPIC_API_KEY) {
    const model = env.ANTHROPIC_MODEL ?? "claude-sonnet-5-5";
    list.push({ name: `Claude (${model})`, agent: anthropicAgent({ client: new Anthropic(), model, effort: "low", ...common() }) });
  }
  if (env.OPENAI_API_KEY && env.OPENAI_MODEL) {
    const key = env.OPENAI_API_KEY;
    list.push({ name: `OpenAI-compatible (${env.OPENAI_MODEL})`, agent: openAiCompatibleAgent({ baseUrl: env.OPENAI_BASE_URL ?? "https://api.openai.com/v1", model: env.OPENAI_MODEL, headers: () => ({ Authorization: `Bearer ${key}` }), ...common() }) });
  }
  if (env.SURFACES_LOCAL_MODEL_URL && env.SURFACES_LOCAL_MODEL) {
    list.push({ name: `Local (${env.SURFACES_LOCAL_MODEL})`, agent: openAiCompatibleAgent({ baseUrl: env.SURFACES_LOCAL_MODEL_URL, model: env.SURFACES_LOCAL_MODEL, ...common() }) });
  }
  if (env.SURFACES_TEST_LOOM_URL) {
    const token = env.SURFACES_TEST_LOOM_TOKEN;
    list.push({
      name: "Loom",
      agent: loomAgent({ baseUrl: env.SURFACES_TEST_LOOM_URL, ...(token ? { token: () => token } : {}) }),
      ...(env.SURFACES_RETRY_LOOM_QUESTION ? { question: env.SURFACES_RETRY_LOOM_QUESTION } : {}),
      ...(env.SURFACES_TEST_LOOM_AGENT ? { agentId: env.SURFACES_TEST_LOOM_AGENT } : {}),
    });
  }
  return list;
}

describe.skipIf(!live)("live retry eval", () => {
  it("asks each configured backend, presses Retry, and reports what the chat showed", { timeout: 20 * 60 * 1000 }, async () => {
    const results: RetryResult[] = [];
    for (const backend of backends()) {
      results.push(await runRetryEval(backend.name, backend.agent, { ...(backend.question ? { question: backend.question } : {}), ...(backend.agentId ? { agentId: backend.agentId } : {}) }));
    }
    const report = retryReport(results);
    const dir = path.resolve(import.meta.dirname, "../../.eval/retry");
    mkdirSync(dir, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    writeFileSync(path.join(dir, `${stamp}.md`), `${report}\n`);
    writeFileSync(path.join(dir, `${stamp}.json`), `${JSON.stringify(results, null, 2)}\n`);
    console.log(report);
    // The eval measures; it fails only when no backend was set up, so there was nothing to measure.
    expect(results.length, "Set at least one backend's variables (see the comment at the top of this file).").toBeGreaterThan(0);
  });
});

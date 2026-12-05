// The adapter conformance suite against anthropicAgent, on recorded calls: no model is reached.
import fs from "node:fs";
import Anthropic from "@anthropic-ai/sdk";
import { agentBackendChecks, checkAgentBackend, vitestConformance } from "@surfaces-ui/data/conformance";
import { beforeAll, describe, it } from "vitest";
import { anthropicAgent } from "./index.js";

/** One streamed message that says "Hello.", as the Messages API sends it. */
const reply = (
  [
    ["message_start", { type: "message_start", message: { id: "msg_1", type: "message", role: "assistant", model: "claude-sonnet-5-5", content: [], stop_reason: null, usage: { input_tokens: 10, output_tokens: 0 } } }],
    ["content_block_start", { type: "content_block_start", index: 0, content_block: { type: "text", text: "" } }],
    ["content_block_delta", { type: "content_block_delta", index: 0, delta: { type: "text_delta", text: "Hello." } }],
    ["content_block_stop", { type: "content_block_stop", index: 0 }],
    ["message_delta", { type: "message_delta", delta: { stop_reason: "end_turn" }, usage: { output_tokens: 3 } }],
    ["message_stop", { type: "message_stop" }],
  ] as const
)
  .map(([name, data]) => `event: ${name}\ndata: ${JSON.stringify(data)}\n\n`)
  .join("");

/** Like the real `fetch`: a request whose signal is already aborted is refused. */
const answering = (respond: () => Response) =>
  (async (_url: RequestInfo | URL, init?: RequestInit) => {
    if (init?.signal?.aborted) throw new DOMException("This operation was aborted", "AbortError");
    return respond();
  }) as typeof globalThis.fetch;

vitestConformance({ beforeAll, describe, it }, "anthropicAgent on recorded calls", agentBackendChecks, async () => {
  const agent = anthropicAgent({ client: new Anthropic({ apiKey: "test-key", maxRetries: 0, fetch: answering(() => new Response(reply, { status: 200, headers: { "content-type": "text/event-stream" } })) }), system: "Be brief." });
  const failing = anthropicAgent({ client: new Anthropic({ apiKey: "test-key", maxRetries: 0, fetch: answering(() => Response.json({ type: "error", error: { type: "overloaded_error", message: "Overloaded" } }, { status: 529 })) }), system: "Be brief." });
  const report = await checkAgentBackend(agent, { subject: "agent-anthropic (recorded calls)", failing });
  if (process.env.SURFACES_CONFORMANCE_OUT) fs.appendFileSync(process.env.SURFACES_CONFORMANCE_OUT, `${JSON.stringify(report)}\n`);
  return report;
});

// The adapter conformance suite against openAiCompatibleAgent, on recorded calls: no model is reached.
import fs from "node:fs";
import { agentBackendChecks, checkAgentBackend, vitestConformance } from "@surfaces-ui/data/conformance";
import { beforeAll, describe, it } from "vitest";
import { openAiCompatibleAgent } from "./index.js";

const line = (chunk: unknown) => `data: ${JSON.stringify(chunk)}\n\n`;
const reply = [line({ model: "llama3.2", choices: [{ delta: { content: "Hello." }, finish_reason: "stop" }] }), line({ choices: [], usage: { prompt_tokens: 10, completion_tokens: 3 } }), "data: [DONE]\n\n"].join("");

/** Like the real `fetch`: a request whose signal is already aborted is refused. */
const answering = (respond: () => Response) =>
  (async (_url: RequestInfo | URL, init?: RequestInit) => {
    if (init?.signal?.aborted) throw new DOMException("This operation was aborted", "AbortError");
    return respond();
  }) as typeof globalThis.fetch;

vitestConformance({ beforeAll, describe, it }, "openAiCompatibleAgent on recorded calls", agentBackendChecks, async () => {
  const options = { baseUrl: "http://localhost:11434/v1", model: "llama3.2", system: "Be brief." };
  const agent = openAiCompatibleAgent({ ...options, fetch: answering(() => new Response(reply, { status: 200, headers: { "content-type": "text/event-stream" } })) });
  const failing = openAiCompatibleAgent({ ...options, fetch: answering(() => new Response("model not found", { status: 404 })) });
  const report = await checkAgentBackend(agent, { subject: "agent-openai (recorded calls)", failing });
  if (process.env.SURFACES_CONFORMANCE_OUT) fs.appendFileSync(process.env.SURFACES_CONFORMANCE_OUT, `${JSON.stringify(report)}\n`);
  return report;
});

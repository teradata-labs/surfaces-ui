// The adapter conformance suite against loomAgent, on recorded calls: no Loom server is reached.
import fs from "node:fs";
import { agentBackendChecks, checkAgentBackend, vitestConformance } from "@surfaces-ui/data/conformance";
import { beforeAll, describe, it } from "vitest";
import { loomAgent } from "./index.js";

const frames = [{ stage: 3, is_token_stream: true, partial_content: "Hello." }, { stage: 7, partial_content: "Hello." }];
const stream = () => new Response(frames.map((f) => `data: ${JSON.stringify(f)}\n\n`).join(""), { headers: { "Content-Type": "text/event-stream" } });

/** Like the real `fetch`: a request whose signal is already aborted is refused. */
const answering = (respond: (url: string) => Response) =>
  (async (url: string, init?: RequestInit) => {
    if (init?.signal?.aborted) throw new DOMException("This operation was aborted", "AbortError");
    return respond(url);
  }) as typeof fetch;

vitestConformance({ beforeAll, describe, it }, "loomAgent on recorded calls", agentBackendChecks, async () => {
  const agent = loomAgent({ baseUrl: "http://loom.test", fetch: answering((url) => (url.endsWith("/v1/sessions") ? Response.json({ id: "sess-1" }) : stream())) });
  const failing = loomAgent({ baseUrl: "http://loom.test", fetch: answering(() => new Response("upstream down", { status: 503 })) });
  const report = await checkAgentBackend(agent, { subject: "agent-loom (recorded calls)", failing });
  if (process.env.SURFACES_CONFORMANCE_OUT) fs.appendFileSync(process.env.SURFACES_CONFORMANCE_OUT, `${JSON.stringify(report)}\n`);
  return report;
});

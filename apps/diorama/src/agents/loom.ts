import { type AgentBackend, type SendInit } from "@surfaces-ui/agent";
import { loomAgent } from "@surfaces-ui/agent-loom";
import { type Recorder, traceAgent } from "@surfaces-ui/trace";

/**
 * Driving a Loom server from the page: a task goes to one of its agents through Loom's HTTP gateway, reached through
 * this page's own server (`/api/loom`, forwarded to LOOM_URL by the Vite dev server and the desktop app), and every
 * turn is recorded. Loom's stream reports each tool call as a step of the turn, which the story shows as a visit.
 * Watching Loom run anything, whoever started it, is the live feed's job instead: Loom exports its spans over OTLP.
 */
export function loomBackend(): AgentBackend & { describeAgents(): Promise<{ agents: { id: string; name: string; description: string }[] }> } {
  return loomAgent({ baseUrl: `${location.origin}/api/loom` });
}

export interface LoomAsk {
  id: string;
  agentId: string;
  title: string;
  detail: string;
}

/** Sends a task and follows it to the end, answering each question through `ask`. Returns the session's id. */
export async function driveLoom(
  recorder: Recorder,
  agent: AgentBackend,
  agentId: string,
  text: string,
  ask: (a: LoomAsk) => Promise<{ allow: boolean; reason?: string }>,
  signal: AbortSignal,
): Promise<{ sessionId: string; error?: string }> {
  const traced = traceAgent(agent, recorder);
  // Loom takes a session id the client chooses, so a question can be answered in the same session.
  const sessionId = crypto.randomUUID();
  let input: SendInit["input"] = { case: "text", value: text };
  for (;;) {
    let approval: LoomAsk | undefined;
    let error = "";
    for await (const e of traced.send({ sessionId, agentId, input }, { signal })) {
      const ev = e.event;
      if (ev.case === "approval") approval = { id: ev.value.id, agentId, title: ev.value.title, detail: ev.value.detail };
      else if (ev.case === "error") error = ev.value.message;
    }
    if (error || !approval) return { sessionId, ...(error ? { error } : {}) };
    const answer = await ask(approval);
    if (signal.aborted) return { sessionId };
    input = { case: "approval", value: { id: approval.id, allow: answer.allow, answer: answer.reason ?? "" } };
  }
}

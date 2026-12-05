// The adapter conformance suite against scriptedAgent.
import fs from "node:fs";
import { agentBackendChecks, checkAgentBackend, vitestConformance } from "@surfaces-ui/data/conformance";
import { beforeAll, describe, it } from "vitest";
import { agentEvent, scriptedAgent } from "./backend.js";

vitestConformance({ beforeAll, describe, it }, "scriptedAgent", agentBackendChecks, async () => {
  const agent = scriptedAgent((request) => [agentEvent.step({ id: "s1", title: "Think" }), agentEvent.text("Hello."), agentEvent.done(request.sessionId || "session-1", "script")], 1);
  const failing = scriptedAgent(() => [agentEvent.error("UNAVAILABLE", "The model could not be reached.")]);
  const report = await checkAgentBackend(agent, { subject: "scriptedAgent", failing });
  if (process.env.SURFACES_CONFORMANCE_OUT) fs.appendFileSync(process.env.SURFACES_CONFORMANCE_OUT, `${JSON.stringify(report)}\n`);
  return report;
});

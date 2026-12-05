import fs from "node:fs";
import type { Operations } from "@surfaces-ui/data";
import { checkOperations, conformanceOperations, operationsChecks, vitestConformance } from "@surfaces-ui/data/conformance";
import { createOperationHandler } from "@surfaces-ui/data/server";
import { beforeAll, describe, it } from "vitest";
import { httpOperations } from "./httpOperations.js";
import { type Session, operationsRoute } from "./route.js";

// The route and the client of this recipe, with the suite's own operations behind them: what is checked is the
// part a team writes, the route, the session and the client, and that nothing is lost between them.
const sessions: Record<string, { id: string; name: string }> = { "s-ana": { id: "u-ana", name: "Ana" }, "s-ben": { id: "u-ben", name: "Ben" } };
const session: Session = (request) => sessions[/(?:^|;\s*)session=([^;]+)/.exec(request.headers.get("cookie") ?? "")?.[1] ?? ""];

vitestConformance({ beforeAll, describe, it }, "operations through your own route keep every rule", operationsChecks, async () => {
  const POST = operationsRoute(createOperationHandler({ operations: conformanceOperations() }), session);
  const as = (cookie?: string): Operations =>
    httpOperations({ url: "https://app.example/api/operations", fetch: (url, init) => POST(new Request(url as string, { ...init, headers: { ...(init?.headers as Record<string, string>), ...(cookie ? { cookie: `session=${cookie}` } : {}) } })) });
  const report = await checkOperations(as("s-ana"), { subject: "own-operations recipe (route and httpOperations)", anonymous: as(), other: as("s-ben") });
  if (process.env.SURFACES_CONFORMANCE_OUT) fs.appendFileSync(process.env.SURFACES_CONFORMANCE_OUT, `${JSON.stringify(report)}\n`);
  return report;
});

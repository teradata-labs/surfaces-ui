import { approvalDigest } from "@surfaces-ui/data";
import { type ApprovalRequest, ApprovalRisk, OperationEffect, OperationStatus, type RunOperationResponse } from "@surfaces-ui/proto";
import { httpOperations } from "../../../../../apps/recipes/src/own-operations/httpOperations.js";

// The page that prints what a plain route handler answers. It is evidence for S1, not an interface.
// Who is signed in is a cookie the route reads; `as` sends another one to show what the server does with it.
const as = (session: string) => httpOperations({ url: "/api/operations", headers: () => ({ "x-evidence-session": session }) });
const ana = as("s-ana");
const $ = (id: string) => document.getElementById(id)!;
let waiting: ApprovalRequest | undefined;
let pressKey = "";

function item(list: string, text: string) {
  const li = document.createElement("li");
  li.textContent = text;
  $(list).append(li);
}

async function show(label: string, reply: RunOperationResponse) {
  const parts = [`${label}: ${OperationStatus[reply.status]}. ${reply.message}`];
  if (reply.runId) parts.push(`${reply.affected} changed.`);
  if (reply.errors.length > 0) parts.push(`Fields: ${reply.errors.map((e) => `${e.field} (${e.message})`).join("; ")}`);
  if (reply.approval) {
    const mine = await approvalDigest({ subject: reply.approval.subject });
    parts.push(`Asks: "${reply.approval.title}" ${ApprovalRisk[reply.approval.risk]}${reply.approval.reasonRequired ? ", a reason is required" : ""}. Subject ${JSON.stringify(reply.approval.subject)}. Digest worked out here ${mine === reply.approval.digest ? "matches" : "DOES NOT MATCH"} the server's.`);
  }
  item("replies", parts.join(" "));
}

const actions: Record<string, () => Promise<void>> = {
  async low() {
    const key = crypto.randomUUID();
    const args = { id: "T-2", resolution: "Reset link sent: marigold-4417", version: 1 };
    const reply = await ana.run({ operationId: "close-ticket", args, idempotencyKey: key, route: "/tickets/T-2" });
    await show("Close T-2", reply);
    const again = await ana.run({ operationId: "close-ticket", args, idempotencyKey: key });
    item("replies", `The same press sent again: ${again.runId === reply.runId ? "the first answer, so it ran once" : "A SECOND RUN"}.`);
    await show("Close T-2 again with the version read before", await ana.run({ operationId: "close-ticket", args, idempotencyKey: crypto.randomUUID() }));
  },
  async high() {
    pressKey = crypto.randomUUID();
    const reply = await ana.run({ operationId: "delete-ticket", args: { id: "T-1" }, idempotencyKey: pressKey });
    waiting = reply.approval;
    await show("Delete T-1, first call", reply);
  },
  async approve() {
    if (!waiting) return item("replies", "Nothing is waiting for approval. Ask first.");
    const answer = { id: waiting.id, allow: true, digest: waiting.digest };
    await show("Approved with no reason", await ana.run({ operationId: "delete-ticket", args: { id: "T-1" }, idempotencyKey: pressKey, approval: answer }));
    await show("Approved with a reason", await ana.run({ operationId: "delete-ticket", args: { id: "T-1" }, idempotencyKey: pressKey, approval: { ...answer, reason: "Raised twice" } }));
    waiting = undefined;
  },
  async other() {
    await show("Ben deletes Ana's T-3", await as("s-ben").run({ operationId: "delete-ticket", args: { id: "T-3" } }));
    await show("Signed out, close T-3", await as("").run({ operationId: "close-ticket", args: { id: "T-3", resolution: "x", version: 3 } }));
    await show("Bad arguments", await ana.run({ operationId: "close-ticket", args: { id: "three", table: "users" } }));
  },
  async log() {
    const { runs } = await ana.listRuns({ pageSize: 12 });
    $("runs").replaceChildren();
    for (const run of runs) item("runs", `${run.operationId}: ${OperationStatus[run.status]}, ${run.affected} changed${run.actor ? `, by ${run.actor.name}` : ", nobody signed in"}${run.reason ? `, reason given` : ""}, ${run.digest ? `${run.digest.slice(0, 19)}…` : "no digest"}`);
    item("replies", `Run log read: ${runs.length} lines.`);
  },
};

for (const [id, action] of Object.entries(actions)) {
  $(id).addEventListener("click", () => {
    void action().catch((error: unknown) => item("replies", `The call could not be made: ${error instanceof Error ? error.message : String(error)}`));
  });
}

const { operations: defined } = await ana.listOperations({});
for (const op of defined) item("definitions", `${op.id}: ${op.title}. ${OperationEffect[op.effect]}, ${ApprovalRisk[op.risk]} risk. Arguments: ${op.args.map((a) => a.name).join(", ")}. Changes ${op.target}.`);
document.body.dataset.ready = "true";

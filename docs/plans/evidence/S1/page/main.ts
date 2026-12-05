import { connectOperations } from "@surfaces-ui/client-connect";
import { approvalDigest } from "@surfaces-ui/data";
import { type ApprovalRequest, ApprovalRisk, FilterOperator, OperationEffect, OperationStatus, type RunOperationResponse } from "@surfaces-ui/proto";

// The page that prints what the dev server answers. It is evidence for S1, not an interface.
const baseUrl = new URLSearchParams(location.search).get("server") ?? "http://127.0.0.1:5220";
const operations = connectOperations({ baseUrl });
const $ = (id: string) => document.getElementById(id)!;
const NOTE = "Customer rang twice: marigold-4417";
const order = 41;
let waiting: ApprovalRequest | undefined;
let pressKey = "";

function item(list: string, text: string) {
  const li = document.createElement("li");
  li.textContent = text;
  $(list).append(li);
}

async function show(label: string, reply: RunOperationResponse) {
  const parts = [`${label}: ${OperationStatus[reply.status]}. ${reply.message}`];
  if (reply.runId) parts.push(`Run ${reply.runId}, ${reply.affected} changed.`);
  if (reply.errors.length > 0) parts.push(`Fields: ${reply.errors.map((e) => `${e.field} (${e.message})`).join("; ")}`);
  if (reply.skipped.length > 0) parts.push(`${reply.skipped.length} left alone, for example ${reply.skipped[0]!.key} (${reply.skipped[0]!.reason})`);
  if (reply.approval) {
    // The browser works the digest out again from what it would show, as the shell will.
    const mine = await approvalDigest({ subject: reply.approval.subject });
    parts.push(`Asks: "${reply.approval.title}" ${ApprovalRisk[reply.approval.risk]} risk, expires ${reply.approval.expiresAt}. Subject ${JSON.stringify(reply.approval.subject)}. Digest worked out here ${mine === reply.approval.digest ? "matches" : "DOES NOT MATCH"} the server's.`);
  }
  item("replies", parts.join(" "));
}

const answer = (request: ApprovalRequest) => ({ id: request.id, allow: true, digest: request.digest, decidedAt: new Date().toISOString() });

const actions: Record<string, () => Promise<void>> = {
  async low() {
    const key = crypto.randomUUID();
    const reply = await operations.run({ operationId: "add-order-note", args: { order_id: order, note: NOTE }, idempotencyKey: key, surfaceId: "evidence-s1", route: "/" });
    await show("Add a note", reply);
    const again = await operations.run({ operationId: "add-order-note", args: { order_id: order, note: NOTE }, idempotencyKey: key });
    item("replies", `The same press sent again: ${OperationStatus[again.status]}, ${again.runId === reply.runId ? `the first answer (run ${again.runId}), so it ran once` : "A SECOND RUN"}. Notes on the order: ${JSON.stringify(again.result)}.`);
  },
  async high() {
    pressKey = crypto.randomUUID();
    const reply = await operations.run({ operationId: "clear-order-notes", args: { order_id: order }, idempotencyKey: pressKey, surfaceId: "evidence-s1", route: "/" });
    waiting = reply.approval;
    await show("Clear notes, first call", reply);
  },
  async approve() {
    if (!waiting) return item("replies", "Nothing is waiting for approval. Ask first.");
    const reply = await operations.run({ operationId: "clear-order-notes", args: { order_id: order }, idempotencyKey: pressKey, approval: answer(waiting), surfaceId: "evidence-s1", route: "/" });
    await show("Clear notes, approved", reply);
    const reused = await operations.run({ operationId: "clear-order-notes", args: { order_id: order }, idempotencyKey: crypto.randomUUID(), approval: answer(waiting) });
    await show("The same approval used again", reused);
    waiting = undefined;
  },
  async changed() {
    const key = crypto.randomUUID();
    const first = await operations.run({ operationId: "clear-order-notes", args: { order_id: order }, idempotencyKey: key });
    const reply = await operations.run({ operationId: "clear-order-notes", args: { order_id: order + 1 }, idempotencyKey: key, approval: answer(first.approval!) });
    await show(`Approved for order ${order}, sent for order ${order + 1}`, reply);
  },
  async matching() {
    const key = crypto.randomUUID();
    const run = {
      operationId: "flag-orders",
      args: { why: "review" },
      idempotencyKey: key,
      matchingSourceId: "lake",
      matching: { baseSql: "SELECT * FROM orders", filters: [{ column: "order_id", operator: FilterOperator.LTE, values: [{ kind: { case: "intValue" as const, value: 12n } }] }] },
    };
    const first = await operations.run(run);
    await show("Flag orders 1 to 12, first call", first);
    if (first.approval) await show("Flag orders 1 to 12, approved", await operations.run({ ...run, approval: answer(first.approval) }));
    const wide = await operations.run({ ...run, idempotencyKey: crypto.randomUUID(), matching: { baseSql: "SELECT * FROM orders" } });
    await show("Flag every order (5,000 rows)", wide);
  },
  async invalid() {
    await show("Bad arguments", await operations.run({ operationId: "add-order-note", args: { order_id: "forty", table: "users" } }));
    await show("An operation nobody defined", await operations.run({ operationId: "drop-table", args: {} }));
  },
  async log() {
    const { runs } = await operations.listRuns({ pageSize: 12 });
    $("runs").replaceChildren();
    for (const run of runs) item("runs", `${run.id} ${run.operationId}: ${OperationStatus[run.status]}, ${run.affected} changed, ${run.skipped} left alone${run.approvalId ? `, approval ${run.approvalId}` : ""}${run.actor ? `, by ${run.actor.name}` : ", nobody signed in"}, ${run.digest ? `${run.digest.slice(0, 19)}…` : "no digest"}`);
    item("replies", `Run log read: ${runs.length} lines.`);
  },
};

for (const [id, action] of Object.entries(actions)) {
  $(id).addEventListener("click", () => {
    void action().catch((error: unknown) => item("replies", `The call could not be made: ${error instanceof Error ? error.message : String(error)}`));
  });
}

const { operations: defined } = await operations.listOperations({});
for (const op of defined) item("definitions", `${op.id}: ${op.title}. ${OperationEffect[op.effect]}, ${ApprovalRisk[op.risk]} risk${op.takesMatching ? ", takes matching rows" : ""}. Arguments: ${op.args.map((a) => a.name).join(", ") || "none"}. Changes ${op.target}.`);
document.body.dataset.ready = "true";

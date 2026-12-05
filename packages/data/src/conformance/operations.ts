import type { JsonObject, MessageInitShape } from "@bufbuild/protobuf";
import { type ApprovalRequest, ApprovalRisk, OperationStatus, type RunOperationRequestSchema, type RunOperationResponse } from "@surfaces-ui/proto";
import { approvalDigest } from "../approvals.js";
import { OperationError, type OperationSpec, type Operations, StaleOperationError } from "../operations.js";
import { type Check, type CheckInfo, type ConformanceReport, type RunOptions, calling, fail, refused, runChecks, show, skip } from "./report.js";

/** A value the checks send as an argument and then look for where it must never be: the run log and failure messages. */
const SECRET_ARG = "conformance-zebra-4417";
/** What the crashing operation's error says, which no caller may be shown. */
const SECRET_ERROR = "conformance-driver-detail-7731";

export const CONFORMANCE_OPERATIONS = { add: "conformance-add", remove: "conformance-remove", locked: "conformance-locked" } as const;

/**
 * The operations the checks run. Mount them in your own handler, beside your
 * own store and session, then give the page's `Operations` client to
 * `checkOperations`:
 *
 *   const handler = createOperationHandler({ operations: conformanceOperations(), store: yours });
 *
 * They change nothing outside the list they keep in memory. `conformance-add`
 * answers with how many times its code has run, which is how the checks see
 * that a repeated call did not run twice.
 */
export function conformanceOperations(): OperationSpec[] {
  const shelf = new Set<string>();
  let adds = 0;
  return [
    {
      id: CONFORMANCE_OPERATIONS.add,
      title: "Add an item",
      description: "Adds an item to the conformance shelf.",
      effect: "create",
      target: "conformance.shelf",
      args: [
        { name: "name", label: "Name", type: "text", required: true, maxLength: 40 },
        { name: "quantity", label: "Quantity", type: "integer", min: 0, max: 100 },
      ],
      allow: (ctx) => ctx.actor !== undefined,
      run(args) {
        adds++;
        if (args.name === "conformance-stale") throw new StaleOperationError();
        if (args.name === "conformance-full") throw new OperationError("The shelf is full.");
        if (args.name === "conformance-crash") throw new Error(`driver said: ${SECRET_ERROR}`);
        shelf.add(String(args.name));
        return { affected: 1, result: { runs: adds }, message: "Added." };
      },
    },
    {
      id: CONFORMANCE_OPERATIONS.remove,
      title: "Remove an item",
      description: "Removes an item from the conformance shelf for good.",
      effect: "delete",
      risk: "irreversible",
      reasonRequired: true,
      target: "conformance.shelf",
      args: [{ name: "name", label: "Name", type: "text", required: true, maxLength: 40 }],
      allow: (ctx) => ctx.actor !== undefined,
      run: (args) => ({ affected: shelf.delete(String(args.name)) ? 1 : 0, message: "Removed." }),
    },
    {
      id: CONFORMANCE_OPERATIONS.locked,
      title: "Locked",
      description: "Nobody may run this.",
      effect: "update",
      args: [],
      allow: () => false,
      run: () => ({ affected: 1 }),
    },
  ];
}

export interface OperationsConformanceOptions extends RunOptions {
  /**
   * The client as a page with nobody signed in would have it. With it, the
   * checks see that the server refuses a caller it does not know.
   */
  anonymous?: Operations;
  /** The client as a second signed-in person, for the checks that one person's approval and key are not another's. */
  other?: Operations;
}

interface Context {
  operations: Operations;
  anonymous?: Operations;
  other?: Operations;
  /** Makes each key and name this run uses its own, so a store that outlives the run does not answer from last time. */
  unique(label: string): string;
}

type RunInit = MessageInitShape<typeof RunOperationRequestSchema>;
const STATUS = (status: OperationStatus | undefined) => (status === undefined ? "nothing" : (OperationStatus[status] ?? String(status)));

async function run(client: Operations, request: RunInit): Promise<RunOperationResponse> {
  const reply = await calling("run", () => client.run(request));
  if (!reply || typeof reply.status !== "number") return fail(`run answered ${show(reply)}, which is not a RunOperationResponse. Over HTTP, read the reply with fromJson(RunOperationResponseSchema, body).`);
  return reply;
}

function expectStatus(reply: RunOperationResponse, want: OperationStatus, sent: string, why: string): void {
  if (reply.status !== want) fail(`${sent}. Expected status ${STATUS(want)}; got ${STATUS(reply.status)} with the message ${show(reply.message)}. ${why}`);
}

interface Extra {
  idempotencyKey?: string;
  approval?: { id: string; allow: boolean; digest?: string; reason?: string };
}
const add = (_ctx: Context, name: string, extra: Extra = {}): RunInit => ({ operationId: CONFORMANCE_OPERATIONS.add, args: { name, quantity: 1 }, ...extra });
const remove = (name: string, extra: Extra = {}): RunInit => ({ operationId: CONFORMANCE_OPERATIONS.remove, args: { name }, ...extra });
const yes = (request: ApprovalRequest, reason = "Conformance check") => ({ id: request.id, allow: true, digest: request.digest, reason });
const runsOf = (reply: RunOperationResponse) => Number((reply.result as JsonObject | undefined)?.runs ?? Number.NaN);

/** Asks to remove `name` and returns the approval request the server sent. */
async function asked(ctx: Context, client: Operations, name: string, key: string): Promise<ApprovalRequest> {
  const first = await run(client, remove(name, { idempotencyKey: key }));
  expectStatus(first, OperationStatus.NEEDS_APPROVAL, `Ran ${CONFORMANCE_OPERATIONS.remove} with no approval`, "An irreversible operation asks a person first, every time.");
  if (!first.approval) return fail(`Ran ${CONFORMANCE_OPERATIONS.remove} with no approval. The status is NEEDS_APPROVAL but the reply has no approval request to show the person.`);
  return first.approval;
}

const checks: Check<Context>[] = [
  {
    id: "define.list",
    title: "listOperations gives each operation's definition, with its risk worked out",
    async run(ctx) {
      const reply = await calling("listOperations", () => ctx.operations.listOperations({}));
      const byId = new Map(reply.operations.map((o) => [o.id, o]));
      const missing = Object.values(CONFORMANCE_OPERATIONS).filter((id) => !byId.has(id));
      if (missing.length > 0) fail(`listOperations gave [${reply.operations.map((o) => o.id).join(", ")}], without ${missing.join(", ")}. Mount conformanceOperations() in the handler the client reaches.`);
      const addDef = byId.get(CONFORMANCE_OPERATIONS.add)!;
      const removeDef = byId.get(CONFORMANCE_OPERATIONS.remove)!;
      if (addDef.risk !== ApprovalRisk.LOW || removeDef.risk !== ApprovalRisk.IRREVERSIBLE || removeDef.reasonRequired !== true) fail(`Expected ${CONFORMANCE_OPERATIONS.add} at risk LOW and ${CONFORMANCE_OPERATIONS.remove} at IRREVERSIBLE with reasonRequired; got ${ApprovalRisk[addDef.risk]}, and ${ApprovalRisk[removeDef.risk]} with reasonRequired ${removeDef.reasonRequired}. Serve the definitions operationDefinitions() gives, unchanged.`);
      const names = addDef.args.map((a) => a.name).join(", ");
      if (names !== "name, quantity") fail(`Expected ${CONFORMANCE_OPERATIONS.add} to take the arguments name, quantity; the definition lists [${names}].`);
      return `${reply.operations.length} operations.`;
    },
  },
  {
    id: "define.get",
    title: "getOperation gives one definition, and rejects for one that is not there",
    async run(ctx) {
      const reply = await calling("getOperation", () => ctx.operations.getOperation({ id: CONFORMANCE_OPERATIONS.remove }));
      if (reply.operation?.id !== CONFORMANCE_OPERATIONS.remove) fail(`getOperation of ${CONFORMANCE_OPERATIONS.remove} answered ${show(reply.operation?.id)}.`);
      await refused(
        () => ctx.operations.getOperation({ id: "conformance-no-such-operation" }),
        (value) => `getOperation of an id nobody defined answered ${show(value.operation?.id ?? null)}. Expected it to reject.`,
      );
      return "One found, one refused.";
    },
  },
  {
    id: "done.runs",
    title: "A low risk operation runs on one call and says what changed",
    async run(ctx) {
      const reply = await run(ctx.operations, add(ctx, ctx.unique("item")));
      expectStatus(reply, OperationStatus.DONE, `Ran ${CONFORMANCE_OPERATIONS.add} with good arguments, signed in`, "A low risk operation needs no approval.");
      if (reply.affected !== 1n || reply.message !== "Added." || !Number.isFinite(runsOf(reply))) fail(`The reply lost part of what the operation answered: expected affected 1, the message "Added." and a result with runs; got affected ${Number(reply.affected)}, message ${show(reply.message)}, result ${show(reply.result)}.`);
      if (!reply.runId) fail("The reply has no runId. Every call to a defined operation is given one, which is its line in the run log.");
      return `DONE, run ${reply.runId}.`;
    },
  },
  {
    id: "invalid.fields",
    title: "Bad arguments are answered by field, and nothing runs",
    async run(ctx) {
      const before = runsOf(await run(ctx.operations, add(ctx, ctx.unique("before"))));
      const reply = await run(ctx.operations, { operationId: CONFORMANCE_OPERATIONS.add, args: { quantity: 500, table: "users" } });
      expectStatus(reply, OperationStatus.INVALID, `Ran ${CONFORMANCE_OPERATIONS.add} with no name, quantity 500 and an argument it does not declare`, "Arguments are checked against their fields before anything else.");
      const fields = reply.errors.map((e) => e.field).sort().join(", ");
      if (fields !== "name, quantity, table") fail(`Expected an error for each of name (required), quantity (at most 100) and table (not an argument); got errors for [${fields}].`);
      const after = runsOf(await run(ctx.operations, add(ctx, ctx.unique("after"))));
      if (after !== before + 1) fail(`The operation's code ran ${after - before - 1} time(s) for a call with bad arguments. Nothing may run until every argument passes.`);
      return "Three fields named; nothing ran.";
    },
  },
  {
    id: "invalid.unknown-operation",
    title: "An operation the server does not have is answered INVALID, not thrown",
    async run(ctx) {
      const reply = await run(ctx.operations, { operationId: "conformance-no-such-operation", args: {} });
      expectStatus(reply, OperationStatus.INVALID, "Ran an operation id nobody defined", "run answers with a status for everything a person can cause; it rejects only when the call itself could not be made.");
      return "INVALID.";
    },
  },
  {
    id: "invalid.before-approval",
    title: "Arguments are checked before approval is asked for",
    async run(ctx) {
      const reply = await run(ctx.operations, { operationId: CONFORMANCE_OPERATIONS.remove, args: {} });
      expectStatus(reply, OperationStatus.INVALID, `Ran ${CONFORMANCE_OPERATIONS.remove} with no name`, "A person is never asked to approve something that could not run.");
      return "INVALID, with no approval request.";
    },
  },
  {
    id: "refused.allow",
    title: "A caller `allow` does not admit is refused",
    async run(ctx) {
      const reply = await run(ctx.operations, { operationId: CONFORMANCE_OPERATIONS.locked, args: {} });
      expectStatus(reply, OperationStatus.REFUSED, `Ran ${CONFORMANCE_OPERATIONS.locked}, whose allow is always false`, "allow runs on the server for every call.");
      if (reply.affected !== 0n) fail("A refused call reported rows affected.");
      return "REFUSED.";
    },
  },
  {
    id: "refused.anonymous",
    title: "With nobody signed in, an operation that needs to know who is running it is refused",
    async run(ctx) {
      if (!ctx.anonymous) return skip("No `anonymous` client was given.");
      const reply = await run(ctx.anonymous, add(ctx, ctx.unique("nobody")));
      expectStatus(reply, OperationStatus.REFUSED, `Ran ${CONFORMANCE_OPERATIONS.add} through the client with nobody signed in`, "The actor comes from the server's own session (runAs), never from the request; with no session there is no actor.");
      return `REFUSED: ${show(reply.message)}`;
    },
  },
  {
    id: "approval.asks",
    title: "An irreversible operation asks first, with a digest of exactly what would run",
    async run(ctx) {
      const name = ctx.unique("ask");
      const request = await asked(ctx, ctx.operations, name, ctx.unique("key"));
      const subject = request.subject as JsonObject | undefined;
      if (!subject || subject.operation !== CONFORMANCE_OPERATIONS.remove || (subject.args as JsonObject | undefined)?.name !== name) fail(`The approval's subject is ${show(subject)}. It must be { operation, args } as checked, which is what the person is shown.`);
      const digest = await approvalDigest({ subject: subject! });
      if (request.digest !== digest) fail(`The approval's digest is ${show(request.digest)}; approvalDigest({ subject }) of what it shows is ${show(digest)}. A page works the digest out again before it offers the button, so the subject must arrive exactly as the server made it.`);
      if (request.reasonRequired !== true || request.risk !== ApprovalRisk.IRREVERSIBLE || !request.id || Number.isNaN(Date.parse(request.expiresAt))) fail(`The approval request lost a field on the way: expected an id, risk IRREVERSIBLE, reasonRequired and an expiresAt time; got ${show({ id: request.id, risk: request.risk, reasonRequired: request.reasonRequired, expiresAt: request.expiresAt })}.`);
      return "NEEDS_APPROVAL, and the digest is the subject's.";
    },
  },
  {
    id: "approval.runs",
    title: "The same call with the person's answer runs",
    async run(ctx) {
      const name = ctx.unique("approved");
      await run(ctx.operations, add(ctx, name));
      const key = ctx.unique("key");
      const request = await asked(ctx, ctx.operations, name, key);
      const reply = await run(ctx.operations, remove(name, { idempotencyKey: key, approval: yes(request) }));
      expectStatus(reply, OperationStatus.DONE, "Sent the same arguments and key again with the answer { allow: true, digest, reason }", "The second call carries the same arguments, the same idempotency key and an answer with the request's digest.");
      if (reply.affected !== 1n) fail(`Expected the removal to report 1 affected; got ${Number(reply.affected)}.`);
      return "DONE.";
    },
  },
  {
    id: "approval.changed-arguments",
    title: "An answer for one thing does not run another, and is spent",
    async run(ctx) {
      const key = ctx.unique("key");
      const request = await asked(ctx, ctx.operations, ctx.unique("this"), key);
      const other = await run(ctx.operations, remove(ctx.unique("that"), { idempotencyKey: key, approval: yes(request) }));
      expectStatus(other, OperationStatus.REFUSED, "Approved the removal of one name, then sent the answer with another name", "The digest ties the approval to the exact arguments.");
      const again = await run(ctx.operations, remove(String(((request.subject as JsonObject).args as JsonObject).name), { idempotencyKey: key, approval: yes(request) }));
      expectStatus(again, OperationStatus.REFUSED, "Sent the same answer again with the right name", "An answer is used once, whichever way it went (the store's takeApproval must be true for one caller only).");
      return "REFUSED both times.";
    },
  },
  {
    id: "approval.wrong-digest",
    title: "An answer whose digest is not the request's is refused",
    async run(ctx) {
      const name = ctx.unique("digest");
      const key = ctx.unique("key");
      const request = await asked(ctx, ctx.operations, name, key);
      for (const digest of ["", "sha256:00"]) {
        const reply = await run(ctx.operations, remove(name, { idempotencyKey: key, approval: { id: request.id, allow: true, digest, reason: "x" } }));
        expectStatus(reply, OperationStatus.REFUSED, `Answered with the digest ${show(digest)}`, "The answer must carry the digest the request gave.");
      }
      return "REFUSED.";
    },
  },
  {
    id: "approval.once",
    title: "An answer used once is refused the second time, and one nobody asked for is refused",
    async run(ctx) {
      const name = ctx.unique("once");
      const key = ctx.unique("key");
      const request = await asked(ctx, ctx.operations, name, key);
      expectStatus(await run(ctx.operations, remove(name, { idempotencyKey: key, approval: yes(request) })), OperationStatus.DONE, "Answered the approval", "");
      const reused = await run(ctx.operations, remove(name, { idempotencyKey: ctx.unique("key"), approval: yes(request) }));
      expectStatus(reused, OperationStatus.REFUSED, "Sent the same answer again under a new key", "An approval is used once.");
      const invented = await run(ctx.operations, remove(name, { approval: { id: "conformance-no-such-approval", allow: true, digest: request.digest, reason: "x" } }));
      expectStatus(invented, OperationStatus.REFUSED, "Sent an answer to an approval id the server never made", "Only a request the server is waiting on can be answered.");
      return "REFUSED both.";
    },
  },
  {
    id: "approval.denied",
    title: "A no is refused; a missing reason is refused and can be answered again",
    async run(ctx) {
      const name = ctx.unique("denied");
      const first = await asked(ctx, ctx.operations, name, "");
      const no = await run(ctx.operations, remove(name, { approval: { id: first.id, allow: false } }));
      expectStatus(no, OperationStatus.REFUSED, "Answered allow: false", "");
      const key = ctx.unique("key");
      const second = await asked(ctx, ctx.operations, name, key);
      const silent = await run(ctx.operations, remove(name, { idempotencyKey: key, approval: yes(second, "  ") }));
      expectStatus(silent, OperationStatus.REFUSED, "Approved with a blank reason, where a reason is required", "");
      const said = await run(ctx.operations, remove(name, { idempotencyKey: key, approval: yes(second, "End of quarter") }));
      expectStatus(said, OperationStatus.DONE, "Answered the same request again, now with a reason", "A missing reason leaves the request standing, so the person can answer again.");
      return "Refused, refused, then DONE with a reason.";
    },
  },
  {
    id: "approval.other-key",
    title: "An answer under another idempotency key is refused",
    async run(ctx) {
      const name = ctx.unique("key-bound");
      const request = await asked(ctx, ctx.operations, name, ctx.unique("key"));
      const reply = await run(ctx.operations, remove(name, { idempotencyKey: ctx.unique("key"), approval: yes(request) }));
      expectStatus(reply, OperationStatus.REFUSED, "Asked under one idempotency key and answered under another", "An approval belongs to the press that asked for it.");
      return "REFUSED.";
    },
  },
  {
    id: "approval.other-person",
    title: "One person's approval is not another's",
    async run(ctx) {
      if (!ctx.other) return skip("No `other` client was given.");
      const name = ctx.unique("person-bound");
      const key = ctx.unique("key");
      const request = await asked(ctx, ctx.operations, name, key);
      const reply = await run(ctx.other, remove(name, { idempotencyKey: key, approval: yes(request) }));
      expectStatus(reply, OperationStatus.REFUSED, "One person was asked and a second person sent the answer", "The store keeps who was asked (WaitingApproval.actorId), from the server's session.");
      return "REFUSED.";
    },
  },
  {
    id: "stale.answers",
    title: "A record that changed since it was read is answered STALE",
    async run(ctx) {
      const reply = await run(ctx.operations, add(ctx, "conformance-stale"));
      expectStatus(reply, OperationStatus.STALE, `Ran ${CONFORMANCE_OPERATIONS.add} with the name that makes it throw StaleOperationError`, "The handler turns StaleOperationError into STALE with its message.");
      if (!reply.message) fail("A STALE reply has no message for the person.");
      return `STALE: ${show(reply.message)}`;
    },
  },
  {
    id: "failed.message",
    title: "An OperationError's sentence reaches the person; any other error's does not",
    async run(ctx) {
      const said = await run(ctx.operations, add(ctx, "conformance-full"));
      expectStatus(said, OperationStatus.FAILED, `Ran ${CONFORMANCE_OPERATIONS.add} with the name that makes it throw OperationError`, "");
      if (said.message !== "The shelf is full.") fail(`Expected the message "The shelf is full."; got ${show(said.message)}. An OperationError's message is written for the person and is passed on.`);
      const crashed = await run(ctx.operations, add(ctx, "conformance-crash"));
      expectStatus(crashed, OperationStatus.FAILED, `Ran ${CONFORMANCE_OPERATIONS.add} with the name that makes it throw a plain Error`, "");
      if (JSON.stringify(show(crashed)).includes(SECRET_ERROR) || crashed.message.includes(SECRET_ERROR)) fail(`The reply to a crash holds the error's own text ("${SECRET_ERROR}"). Any error that is not an OperationError is answered with a fixed sentence: its message may hold a value or a detail of the server.`);
      return "One sentence passed on, one kept back.";
    },
  },
  {
    id: "idempotency.once",
    title: "A repeat under the same idempotency key gets the first answer, and nothing runs again",
    async run(ctx) {
      const request = add(ctx, ctx.unique("press"), { idempotencyKey: ctx.unique("key") });
      const first = await run(ctx.operations, request);
      const again = await run(ctx.operations, request);
      if (again.runId !== first.runId || runsOf(again) !== runsOf(first)) fail(`Sent the same call twice under one idempotency key. Expected the first answer both times (run ${first.runId}, runs ${runsOf(first)}); the second was run ${again.runId}, runs ${runsOf(again)}. The store's getAnswer and putAnswer keep the first answer by key.`);
      const next = await run(ctx.operations, add(ctx, ctx.unique("next")));
      if (runsOf(next) !== runsOf(first) + 1) fail(`The operation's code ran ${runsOf(next) - runsOf(first) - 1} extra time(s) for the repeated call.`);
      return "Ran once.";
    },
  },
  {
    id: "idempotency.double-press",
    title: "Two calls at the same moment under one key run once",
    async run(ctx) {
      const request = add(ctx, ctx.unique("double"), { idempotencyKey: ctx.unique("key") });
      const [a, b] = await Promise.all([run(ctx.operations, request), run(ctx.operations, request)]);
      if (a.runId !== b.runId) fail(`Sent the same call twice at once under one idempotency key. Expected one run; got runs ${a.runId} and ${b.runId}. Across servers, the store must give the second caller the first one's answer.`);
      return "One run.";
    },
  },
  {
    id: "idempotency.not-for-refusals",
    title: "A key that got bad arguments can go on to succeed",
    async run(ctx) {
      const key = ctx.unique("key");
      const bad = await run(ctx.operations, { operationId: CONFORMANCE_OPERATIONS.add, args: {}, idempotencyKey: key });
      expectStatus(bad, OperationStatus.INVALID, "Sent no name", "");
      const good = await run(ctx.operations, add(ctx, ctx.unique("fixed"), { idempotencyKey: key }));
      expectStatus(good, OperationStatus.DONE, "Sent the same key again with the name filled in", "Only an answer from the operation's own code is kept under a key; INVALID, REFUSED and NEEDS_APPROVAL are not.");
      return "INVALID, then DONE.";
    },
  },
  {
    id: "idempotency.per-person",
    title: "One person's key is not another's",
    async run(ctx) {
      if (!ctx.other) return skip("No `other` client was given.");
      const key = ctx.unique("key");
      const mine = await run(ctx.operations, add(ctx, ctx.unique("mine"), { idempotencyKey: key }));
      const theirs = await run(ctx.other, add(ctx, ctx.unique("theirs"), { idempotencyKey: key }));
      if (mine.runId === theirs.runId) fail("Two people sent the same idempotency key and the second was given the first's answer. Answers are kept per operation and per actor.");
      return "Two runs.";
    },
  },
  {
    id: "log.lines",
    title: "The run log says which operation and how it ended, newest first, and never an argument value",
    async run(ctx) {
      const done = await run(ctx.operations, add(ctx, SECRET_ARG));
      const bad = await run(ctx.operations, { operationId: CONFORMANCE_OPERATIONS.add, args: { name: SECRET_ARG, quantity: 500 } });
      const log = await calling("listRuns", () => ctx.operations.listRuns({ operationId: CONFORMANCE_OPERATIONS.add, pageSize: 2 }));
      const ids = log.runs.map((r) => r.id);
      if (ids[0] !== bad.runId || ids[1] !== done.runId) fail(`Ran ${CONFORMANCE_OPERATIONS.add} twice (runs ${done.runId}, then ${bad.runId}) and asked listRuns for its two newest lines. Expected [${bad.runId}, ${done.runId}], newest first; got [${ids.join(", ")}].`);
      if (log.runs[0]!.status !== OperationStatus.INVALID || log.runs[1]!.status !== OperationStatus.DONE || log.runs[1]!.operationId !== CONFORMANCE_OPERATIONS.add || Number.isNaN(Date.parse(log.runs[1]!.startedAt))) fail(`A log line lost a field: expected statuses INVALID then DONE, the operation id and a startedAt time; got ${show(log.runs.map((r) => ({ status: STATUS(r.status), operationId: r.operationId, startedAt: r.startedAt })))}.`);
      if (!log.nextPageToken) fail("listRuns with pageSize 2 gave no nextPageToken, though the log has more lines.");
      const more = await calling("listRuns", () => ctx.operations.listRuns({ operationId: CONFORMANCE_OPERATIONS.add, pageSize: 2, pageToken: log.nextPageToken }));
      if (more.runs.some((r) => ids.includes(r.id))) fail("The second page of listRuns repeats a line of the first.");
      const all = await calling("listRuns", () => ctx.operations.listRuns({ pageSize: 500 }));
      if (show(all.runs).includes(SECRET_ARG) || JSON.stringify(all, (_k, v: unknown) => (typeof v === "bigint" ? String(v) : v)).includes(SECRET_ARG)) fail(`The run log holds an argument's value ("${SECRET_ARG}"). A log line says who, which operation, when and how it ended; it never holds a value.`);
      return `${all.runs.length} lines, none with a value.`;
    },
  },
];

/** Every check `checkOperations` runs, in order. */
export const operationsChecks: readonly CheckInfo[] = checks.map(({ id, title }) => ({ id, title }));

/**
 * Checks that `Operations` as a page reaches it keeps every rule the
 * portable handler does: your route, your store and your session in between.
 * The backend runs `createOperationHandler` over `conformanceOperations()`;
 * `operations` is the client for a signed-in person.
 */
export function checkOperations(operations: Operations, options: OperationsConformanceOptions = {}): Promise<ConformanceReport> {
  const stamp = `${Date.now().toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`;
  let n = 0;
  const context: Context = { operations, ...(options.anonymous ? { anonymous: options.anonymous } : {}), ...(options.other ? { other: options.other } : {}), unique: (label) => `${label}-${stamp}-${++n}` };
  return runChecks("Operations", checks, context, options);
}

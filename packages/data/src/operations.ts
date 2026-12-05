import { clone, create, type DescMessage, type JsonObject, type MessageInitShape, toJson } from "@bufbuild/protobuf";
import {
  type ApprovalRequest,
  ApprovalKind,
  ApprovalRequestSchema,
  ApprovalRisk,
  FieldErrorSchema,
  FormDefinitionSchema,
  type GetOperationRequestSchema,
  type GetOperationResponse,
  GetOperationResponseSchema,
  type ListOperationRunsRequestSchema,
  type ListOperationRunsResponse,
  ListOperationRunsResponseSchema,
  type ListOperationsRequestSchema,
  type ListOperationsResponse,
  ListOperationsResponseSchema,
  type OperationDefinition,
  OperationDefinitionSchema,
  OperationEffect,
  type OperationRun,
  OperationRunSchema,
  OperationStatus,
  PagingSchema,
  type RunOperationRequest,
  RunOperationRequestSchema,
  type RunOperationResponse,
  RunOperationResponseSchema,
  type SkippedRow,
  SkippedRowSchema,
  ViewQuerySchema,
} from "@surfaces-ui/proto";
import { approvalDigest, checkApproval } from "./approvals.js";
import type { CallOptions, DataSource } from "./datasource.js";
import { contentDigest } from "./digest.js";
import { type CheckedValues, type FormSpec, checkSubmission, formFields } from "./forms.js";
import { collect, toRows } from "./result.js";

type Unary<Req extends DescMessage, Res> = (request: MessageInitShape<Req>, options?: CallOptions) => Promise<Res>;

/**
 * Where an app sends a change. Separate from DataSource because it writes.
 * Operations, what they change and who may run them are defined by the
 * backend; a client names an operation and sends arguments, never SQL, a
 * table, a path or an address.
 */
export interface Operations {
  listOperations: Unary<typeof ListOperationsRequestSchema, ListOperationsResponse>;
  getOperation: Unary<typeof GetOperationRequestSchema, GetOperationResponse>;
  /**
   * Checks the arguments and the caller, asks for approval where the
   * operation needs it, and runs it. It answers with a status for everything
   * a person can cause; it rejects only when the call itself could not be made.
   */
  run: Unary<typeof RunOperationRequestSchema, RunOperationResponse>;
  /** What ran, newest first. Never the argument values. */
  listRuns: Unary<typeof ListOperationRunsRequestSchema, ListOperationRunsResponse>;
}

/** Who is running an operation, as the server's own session says. Never read from the request. */
export interface OperationActor {
  id: string;
  name: string;
}

/**
 * Operations on the server's side of the wire: `runAs` takes who the server
 * says is signed in. A server calls `runAs`; `run` is `runAs` with whoever
 * the backend's own `actor` option gives.
 */
export interface ServerOperations extends Operations {
  runAs(actor: OperationActor | undefined, request: MessageInitShape<typeof RunOperationRequestSchema>, options?: CallOptions): Promise<RunOperationResponse>;
}

/** One row an operation applies to, when it was given `matching`. */
export interface OperationRow {
  /** The row's value in the operation's `matchingKey` column, as text. */
  key: string;
  values: Record<string, unknown>;
}

/** What an operation's own code is told about the call. */
export interface OperationContext {
  /** Who the server says is signed in. Undefined where the server has no sign-in. */
  actor?: OperationActor;
  operationId: string;
  runId: string;
  surfaceId: string;
  route: string;
  signal?: AbortSignal;
  /**
   * For a run over `matching`: every row the query matched when the server
   * ran it again, less the rows `allow` refused. Never more than the batch limit.
   */
  rows?: OperationRow[];
}

/** What an operation's own code answers. */
export interface OperationOutcome {
  /** How many records changed. Defaults to the number of rows for a run over `matching`, less those skipped. */
  affected?: number;
  /** Small: the key of what was made, a count. Never rows. */
  result?: JsonObject;
  /** A sentence for the person. */
  message?: string;
  /** Rows left alone, and why. Any makes the run `PARTIAL`. */
  skipped?: { key: string; reason: string }[];
}

/** Thrown by an operation's `run` when the record changed since it was read, before it writes anything. The message is shown to the person. */
export class StaleOperationError extends Error {
  constructor(message = "This changed since you read it. Read it again, then try once more.") {
    super(message);
    this.name = "StaleOperationError";
  }
}

/**
 * Thrown by an operation's `run` to fail with a sentence for the person. Any
 * other error is answered with a plain "it failed", since its message may
 * hold a value or a detail of the server.
 */
export class OperationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "OperationError";
  }
}

/** An operation as plain config: what `surfaces.config.ts` declares, with the developer's own code. */
export interface OperationSpec {
  id: string;
  title?: string;
  /** What it does, for the person asked to approve and for an agent choosing an operation. */
  description?: string;
  effect: "create" | "update" | "delete" | "call";
  /** Shown to people so they know what changes, such as a source and table name. */
  target?: string;
  /** The arguments, declared and checked like a form's fields. */
  args: FormSpec["fields"];
  /**
   * `low` runs on a press; `high` and `irreversible` need a person's approval
   * each time. Left out: `low` for a create or an update of one record,
   * `high` for a delete, a call outside the data and anything that takes `matching`.
   */
  risk?: "low" | "high" | "irreversible";
  /** The person who approves must say why. */
  reasonRequired?: boolean;
  /** Sources whose views should read again after it runs. */
  refreshes?: string[];
  /** May be given `matching`: a read-only query whose rows it applies to. Needs `matchingKey`. */
  takesMatching?: boolean;
  /** The column of a matching row that is its key. */
  matchingKey?: string;
  /**
   * Whether this caller may run it, decided on the server for every call:
   * once for the call, and once more for each row of a run over `matching`
   * (a row it refuses is skipped). Left out, anyone who can reach the server may.
   */
  allow?(ctx: OperationContext, args: JsonObject, row?: OperationRow): boolean | Promise<boolean>;
  /**
   * The change itself. It must be safe for any caller `allow` admits, with
   * any arguments that pass their fields. Throw `StaleOperationError` when
   * the record changed since it was read, `OperationError` to fail with a
   * sentence for the person.
   */
  run(args: JsonObject, ctx: OperationContext): OperationOutcome | void | Promise<OperationOutcome | void>;
}

const OPERATION_ID = /^[a-z0-9][a-z0-9-]{0,80}$/;
const EFFECTS: Record<OperationSpec["effect"], OperationEffect> = { create: OperationEffect.CREATE, update: OperationEffect.UPDATE, delete: OperationEffect.DELETE, call: OperationEffect.CALL };
const RISKS: Record<NonNullable<OperationSpec["risk"]>, ApprovalRisk> = { low: ApprovalRisk.LOW, high: ApprovalRisk.HIGH, irreversible: ApprovalRisk.IRREVERSIBLE };

/** Turns operation config into the definitions any `Operations` backend serves. The code in it stays on the server. */
export function operationDefinitions(operations: OperationSpec[]): MessageInitShape<typeof OperationDefinitionSchema>[] {
  const seen = new Set<string>();
  return operations.map((op) => {
    if (!OPERATION_ID.test(op.id)) throw new Error(`Operation id "${op.id}" must be lower case letters, digits and dashes.`);
    if (seen.has(op.id)) throw new Error(`Two operations are called "${op.id}".`);
    seen.add(op.id);
    if (!Object.hasOwn(EFFECTS, op.effect)) throw new Error(`Operation "${op.id}": effect must be create, update, delete or call.`);
    if (op.risk !== undefined && !Object.hasOwn(RISKS, op.risk)) throw new Error(`Operation "${op.id}": risk must be low, high or irreversible.`);
    if (op.takesMatching && !op.matchingKey) throw new Error(`Operation "${op.id}" takes matching, so it must name the column that is a row's key (matchingKey).`);
    if (typeof op.run !== "function") throw new Error(`Operation "${op.id}" has no run function.`);
    const risk = op.risk ?? (op.effect === "delete" || op.effect === "call" || op.takesMatching ? "high" : "low");
    return {
      id: op.id,
      title: op.title ?? op.id,
      description: op.description ?? "",
      args: formFields(`Operation "${op.id}"`, op.args),
      effect: EFFECTS[op.effect],
      target: op.target ?? "",
      risk: RISKS[risk],
      reasonRequired: op.reasonRequired ?? false,
      refreshes: op.refreshes ?? [],
      takesMatching: op.takesMatching ?? false,
    };
  });
}

/**
 * Checks arguments against an operation's fields with the code that checks a
 * form, so a field means the same in both. An argument the operation does not
 * declare is an error. Used by every backend, and by `validateApp` on literals.
 */
export function checkOperationArgs(definition: Pick<OperationDefinition, "args">, args: JsonObject | undefined): CheckedValues {
  const known = new Set(definition.args.map((f) => f.name));
  const checked = checkSubmission(create(FormDefinitionSchema, { fields: definition.args }), args);
  return { values: checked.values, errors: checked.errors.map((e) => (known.has(e.field) ? e : create(FieldErrorSchema, { field: e.field, message: "This operation takes no such argument." }))) };
}

/** Whether an operation needs a person's approval each time it runs. */
export const operationNeedsApproval = (definition: Pick<OperationDefinition, "risk">) => definition.risk === ApprovalRisk.HIGH || definition.risk === ApprovalRisk.IRREVERSIBLE;

export interface MemoryOperationsOptions {
  operations: OperationSpec[];
  /** Who is signed in, for `run`. A server that knows per call uses `runAs` instead. */
  actor?(): OperationActor | undefined;
  /** Runs `matching` again, read-only, to find the rows. Without it a run over `matching` fails. */
  dataSource?: DataSource;
  /** The most rows one run over `matching` may reach. One past it is refused whole. Default 1,000. */
  batchLimit?: number;
  /** How long an approval request can be answered, in milliseconds. Default five minutes. */
  approvalTtlMs?: number;
  /** Called with each line of the run log as it is written, for a host that keeps it somewhere too. It holds no argument value. */
  onRun?(run: OperationRun): void;
  /** Called with what an operation's `run` threw, when it was not an `OperationError`. The error may hold values: do not log its message. */
  onError?(error: unknown, run: { runId: string; operationId: string }): void;
  now?(): Date;
  /** Makes run and approval ids. Defaults to a counter that restarts with the process. */
  newId?(kind: "run" | "approval"): string;
}

interface Pending {
  request: ApprovalRequest;
  operationId: string;
  actorId: string;
  idempotencyKey: string;
}

const MAX_KEPT = 5000;
/** The most characters of a surface id or a route the run log keeps. */
const LOGGED_TEXT = 200;
/** Keeps a map from growing without end: the oldest entries go first. */
function bounded<K, V>(map: Map<K, V>): void {
  for (const key of map.keys()) {
    if (map.size <= MAX_KEPT) break;
    map.delete(key);
  }
}

const APPROVAL_MESSAGES: Record<string, string> = {
  EXPIRED: "The approval ran out of time. Nothing ran. Ask again.",
  DIGEST_MISMATCH: "What was approved is not what would run. Nothing ran.",
  REASON_REQUIRED: "A reason is required. Nothing ran.",
};

/**
 * Operations whose bodies are functions and whose run log is kept in memory.
 * For tests, demos and as the core of a server's own: it does every check a
 * server must (arguments, the caller, approval against a digest of exactly
 * what will run, one run per idempotency key, a bounded batch).
 */
export function memoryOperations(options: MemoryOperationsOptions): ServerOperations & { runs(): OperationRun[] } {
  const definitions = operationDefinitions(options.operations).map((d) => create(OperationDefinitionSchema, d));
  const specs = new Map(options.operations.map((op, i) => [op.id, { spec: op, definition: definitions[i]! }]));
  const now = options.now ?? (() => new Date());
  const batchLimit = options.batchLimit ?? 1000;
  const ttl = options.approvalTtlMs ?? 5 * 60_000;
  let counter = 1;
  const newId = (kind: "run" | "approval") => options.newId?.(kind) ?? `${kind === "run" ? "run" : "apr"}-${counter++}`;
  const log: OperationRun[] = [];
  const pending = new Map<string, Pending>();
  // The first answer for each key, kept while it is being worked out too, so a double press runs once.
  const answered = new Map<string, Promise<RunOperationResponse>>();

  const respond = (init: MessageInitShape<typeof RunOperationResponseSchema>) => create(RunOperationResponseSchema, init);

  async function runOnce(actor: OperationActor | undefined, request: RunOperationRequest, entry: { spec: OperationSpec; definition: OperationDefinition }, callOptions: CallOptions | undefined): Promise<{ response: RunOperationResponse; ran: boolean }> {
    const { spec, definition } = entry;
    const started = now();
    const runId = newId("run");
    let digest = "";
    let approvalId = "";
    let reason = "";
    const finish = (init: MessageInitShape<typeof RunOperationResponseSchema>, ran = false) => {
      const response = respond({ ...init, runId });
      const run = create(OperationRunSchema, {
        id: runId,
        operationId: spec.id,
        ...(actor ? { actor } : {}),
        startedAt: started.toISOString(),
        status: response.status,
        digest,
        affected: response.affected,
        skipped: response.skipped.length,
        // Whatever a client typed here is kept short: the log is not a place to put a value.
        surfaceId: request.surfaceId.slice(0, LOGGED_TEXT),
        route: request.route.slice(0, LOGGED_TEXT),
        durationMs: BigInt(Math.max(0, now().getTime() - started.getTime())),
        approvalId,
        reason: reason.slice(0, 4 * LOGGED_TEXT),
      });
      log.unshift(run);
      if (log.length > MAX_KEPT) log.length = MAX_KEPT;
      options.onRun?.(run);
      return { response, ran };
    };

    // 1. The arguments, each against its field.
    const checked = checkOperationArgs(definition, request.args as JsonObject | undefined);
    if (checked.errors.length > 0) return finish({ status: OperationStatus.INVALID, errors: checked.errors, message: "Nothing ran. Fix the fields marked." });
    const args = checked.values;
    const ctx: OperationContext = { ...(actor ? { actor } : {}), operationId: spec.id, runId, surfaceId: request.surfaceId, route: request.route, ...(callOptions?.signal ? { signal: callOptions.signal } : {}) };

    // 2. The caller.
    const may = async (row?: OperationRow) => {
      if (!spec.allow) return true;
      try {
        return (await spec.allow(ctx, args, row)) === true;
      } catch {
        // A rule that could not be worked out admits nobody.
        return false;
      }
    };
    const refusal = actor ? "You may not run this. Nothing ran." : "Nobody is signed in here, and this operation needs to know who is running it. Nothing ran.";
    if (!(await may())) return finish({ status: OperationStatus.REFUSED, message: refusal });

    // 3. "Everyone who matches": the server reads the rows itself, and never runs part of a batch.
    const subject: JsonObject = { operation: spec.id, args };
    const skipped: SkippedRow[] = [];
    if (request.matching || request.matchingSourceId) {
      const matching = request.matching;
      const key = spec.matchingKey;
      if (!definition.takesMatching || !key) return finish({ status: OperationStatus.INVALID, errors: [{ field: "matching", message: "This operation does not take matching rows." }], message: "Nothing ran." });
      if (!matching || !request.matchingSourceId || !matching.baseSql) return finish({ status: OperationStatus.INVALID, errors: [{ field: "matching", message: "Matching needs a source and a query." }], message: "Nothing ran." });
      if (matching.groupBy.length > 0 || matching.aggregates.length > 0 || matching.buckets.length > 0 || matching.derived.length > 0 || matching.sample) {
        return finish({ status: OperationStatus.INVALID, errors: [{ field: "matching", message: "Matching must be a query of rows, not a summary or a sample." }], message: "Nothing ran." });
      }
      if (!options.dataSource) return finish({ status: OperationStatus.FAILED, message: "This server cannot read matching rows, so nothing ran." });
      let found: Record<string, unknown>[];
      try {
        // Every row that matches, whatever page the person was on; one more than the limit shows it was passed.
        const all = clone(ViewQuerySchema, matching);
        all.page = create(PagingSchema, { limit: batchLimit + 1, offset: 0n });
        const result = await collect(options.dataSource.execute({ sourceId: request.matchingSourceId, query: all }, callOptions));
        found = toRows(result.table);
      } catch {
        return finish({ status: OperationStatus.FAILED, message: "The matching rows could not be read, so nothing ran." });
      }
      if (found.length > batchLimit) return finish({ status: OperationStatus.REFUSED, message: `This matches more than ${batchLimit} rows, the most one run may change here. Nothing ran. Narrow it and try again.` });
      if (found.some((row) => row[key] === undefined || row[key] === null)) return finish({ status: OperationStatus.FAILED, message: `The matching rows have no "${key}" to tell them apart, so nothing ran.` });
      if (found.length === 0) return finish({ status: OperationStatus.DONE, message: "Nothing matches, so nothing changed." });
      const rows: OperationRow[] = [];
      for (const values of found) {
        const row = { key: String(values[key]), values };
        if (await may(row)) rows.push(row);
        else skipped.push(create(SkippedRowSchema, { key: row.key, reason: "You may not change this one." }));
      }
      if (rows.length === 0) return finish({ status: OperationStatus.REFUSED, message: "You may not change any of the rows that match. Nothing ran." });
      ctx.rows = rows;
      // The page is left out of what is approved: the run covers every row that matches.
      const query = clone(ViewQuerySchema, matching);
      delete query.page;
      subject.matching = { sourceId: request.matchingSourceId, query: await contentDigest(toJson(ViewQuerySchema, query)), rows: rows.length, skipped: skipped.length };
    }
    digest = await approvalDigest({ subject });

    // 4. Approval, tied to a digest of exactly what would run.
    if (operationNeedsApproval(definition)) {
      const answer = request.approval;
      if (!answer) {
        const rows = ctx.rows ? ` It applies to ${ctx.rows.length} ${ctx.rows.length === 1 ? "row" : "rows"}.` : "";
        const approval = create(ApprovalRequestSchema, {
          id: newId("approval"),
          kind: ApprovalKind.PERMISSION,
          title: `${definition.title}?`,
          detail: `${definition.description || definition.title}${definition.target ? ` Changes ${definition.target}.` : ""}${rows}`,
          subject,
          digest,
          expiresAt: new Date(started.getTime() + ttl).toISOString(),
          risk: definition.risk,
          reasonRequired: definition.reasonRequired,
        });
        for (const [id, p] of pending) if (Date.parse(p.request.expiresAt) <= started.getTime()) pending.delete(id);
        pending.set(approval.id, { request: approval, operationId: spec.id, actorId: actor?.id ?? "", idempotencyKey: request.idempotencyKey });
        bounded(pending);
        approvalId = approval.id;
        return finish({ status: OperationStatus.NEEDS_APPROVAL, approval, message: "A person must approve this first. Nothing ran." });
      }
      const waiting = pending.get(answer.id);
      if (!waiting || waiting.operationId !== spec.id || waiting.actorId !== (actor?.id ?? "") || waiting.idempotencyKey !== request.idempotencyKey) {
        return finish({ status: OperationStatus.REFUSED, message: "This approval is not one the server is waiting for; it may have been used already. Nothing ran. Ask again." });
      }
      approvalId = answer.id;
      const check = await checkApproval(waiting.request, answer, { now: started });
      if (!check.ok) {
        if (check.code === "EXPIRED") pending.delete(answer.id);
        return finish({ status: OperationStatus.REFUSED, message: APPROVAL_MESSAGES[check.code] ?? "The approval could not be accepted. Nothing ran." });
      }
      // An answer is used once, whichever way it went.
      pending.delete(answer.id);
      reason = answer.reason;
      if (!check.allow) return finish({ status: OperationStatus.REFUSED, message: "Not approved. Nothing ran." });
      if (waiting.request.digest !== digest) return finish({ status: OperationStatus.REFUSED, message: "What would run now is not what was approved: an argument or the matching rows changed. Nothing ran. Ask again." });
    }

    // 5. The change itself.
    try {
      const outcome = (await spec.run(args, ctx)) ?? {};
      for (const s of outcome.skipped ?? []) skipped.push(create(SkippedRowSchema, s));
      const affected = outcome.affected ?? (ctx.rows ? Math.max(0, ctx.rows.length - (outcome.skipped?.length ?? 0)) : 0);
      return finish(
        {
          status: skipped.length > 0 ? OperationStatus.PARTIAL : OperationStatus.DONE,
          message: outcome.message ?? (skipped.length > 0 ? `Done, except ${skipped.length} left alone.` : "Done."),
          ...(outcome.result ? { result: outcome.result } : {}),
          affected: BigInt(affected),
          skipped,
        },
        true,
      );
    } catch (error) {
      if (error instanceof StaleOperationError) return finish({ status: OperationStatus.STALE, message: error.message }, true);
      if (error instanceof OperationError) return finish({ status: OperationStatus.FAILED, message: error.message }, true);
      options.onError?.(error, { runId, operationId: spec.id });
      return finish({ status: OperationStatus.FAILED, message: "The operation failed. It may not have changed anything." }, true);
    }
  }

  function runAs(actor: OperationActor | undefined, init: MessageInitShape<typeof RunOperationRequestSchema>, callOptions?: CallOptions): Promise<RunOperationResponse> {
    const request = create(RunOperationRequestSchema, init);
    const entry = specs.get(request.operationId);
    // An id nobody defined is not logged: it is whatever a client typed.
    if (!entry) return Promise.resolve(respond({ status: OperationStatus.INVALID, message: `There is no operation "${request.operationId.slice(0, 81)}" here. Nothing ran.` }));
    if (!request.idempotencyKey) return runOnce(actor, request, entry, callOptions).then((r) => r.response);
    const key = `${entry.spec.id}\u0000${actor?.id ?? ""}\u0000${request.idempotencyKey}`;
    const first = answered.get(key);
    if (first) return first;
    const attempt = runOnce(actor, request, entry, callOptions);
    const answer = attempt.then((r) => r.response);
    answered.set(key, answer);
    bounded(answered);
    // Only an answer from the operation's own code is kept: a refusal, bad arguments or a request for approval may be tried again.
    const forget = () => {
      if (answered.get(key) === answer) answered.delete(key);
    };
    void attempt.then((r) => {
      if (!r.ran) forget();
    }, forget);
    return answer;
  }

  return {
    async listOperations() {
      return create(ListOperationsResponseSchema, { operations: definitions });
    },
    async getOperation(request) {
      const entry = specs.get(request.id ?? "");
      if (!entry) throw new Error(`No operation "${request.id}".`);
      return create(GetOperationResponseSchema, { operation: entry.definition });
    },
    run: (request, callOptions) => runAs(options.actor?.(), request, callOptions),
    runAs,
    async listRuns(request) {
      return pageOfRuns(request.operationId ? log.filter((r) => r.operationId === request.operationId) : log, request);
    },
    runs: () => [...log],
  };
}

/** One page of a run log that is already newest first. */
export function pageOfRuns(all: OperationRun[], request: { pageSize?: number; pageToken?: string }): ListOperationRunsResponse {
  const start = request.pageToken ? Math.max(0, Number(request.pageToken) || 0) : 0;
  const size = request.pageSize || 100;
  return create(ListOperationRunsResponseSchema, { runs: all.slice(start, start + size), nextPageToken: start + size < all.length ? String(start + size) : "" });
}

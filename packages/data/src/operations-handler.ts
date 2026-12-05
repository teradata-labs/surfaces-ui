import { clone, create, type JsonObject, type MessageInitShape, toJson } from "@bufbuild/protobuf";
import {
  type ApprovalRequest,
  ApprovalKind,
  ApprovalRequestSchema,
  GetOperationResponseSchema,
  type ListOperationRunsResponse,
  ListOperationRunsResponseSchema,
  ListOperationsResponseSchema,
  type OperationDefinition,
  OperationDefinitionSchema,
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
import {
  type OperationActor,
  type OperationContext,
  OperationError,
  type OperationRow,
  type OperationSpec,
  type ServerOperations,
  StaleOperationError,
  checkOperationArgs,
  operationDefinitions,
  operationNeedsApproval,
} from "./operations.js";
import { collect, toRows } from "./result.js";

type Awaitable<T> = T | Promise<T>;

/** An approval the server asked for and has not had answered: the request as sent, and what it is tied to. */
export interface WaitingApproval {
  request: ApprovalRequest;
  operationId: string;
  /** Who it was asked of; empty where nobody is signed in. */
  actorId: string;
  idempotencyKey: string;
}

/**
 * What the operation handler keeps between calls, as a small interface a
 * team writes over its own database or key-value store. Everything it is
 * given is a contract message: store it with `toJson` and read it back with
 * `fromJson`. Nothing it is given holds an argument value except a waiting
 * approval's subject, which is what the person is being shown.
 */
export interface OperationStore {
  /** The first answer given under an idempotency key, when there is one. */
  getAnswer(key: string): Awaitable<RunOperationResponse | undefined>;
  putAnswer(key: string, answer: RunOperationResponse): Awaitable<void>;
  getApproval(id: string): Awaitable<WaitingApproval | undefined>;
  putApproval(approval: WaitingApproval): Awaitable<void>;
  /**
   * Removes a waiting approval and says whether this call removed it. It
   * must be true for one caller only (a delete that reports its count), so
   * an answer is used once even when two servers get it at the same moment.
   */
  takeApproval(id: string): Awaitable<boolean>;
  /** Adds a line to the run log. */
  appendRun(run: OperationRun): Awaitable<void>;
  /** The run log, newest first. */
  listRuns(request: { operationId?: string; pageSize?: number; pageToken?: string }): Awaitable<ListOperationRunsResponse>;
}

/** One page of a run log that is already newest first. */
export function pageOfRuns(all: OperationRun[], request: { pageSize?: number; pageToken?: string }): ListOperationRunsResponse {
  const start = request.pageToken ? Math.max(0, Number(request.pageToken) || 0) : 0;
  const size = request.pageSize || 100;
  return create(ListOperationRunsResponseSchema, { runs: all.slice(start, start + size), nextPageToken: start + size < all.length ? String(start + size) : "" });
}

/** Keeps a map from growing without end: the oldest entries go first. */
function bounded<K, V>(map: Map<K, V>, most: number): void {
  for (const key of map.keys()) {
    if (map.size <= most) break;
    map.delete(key);
  }
}

/**
 * An `OperationStore` in this process's memory: at most `limit` (5,000) of
 * each thing, forgotten on a restart. For tests, demos and one server in
 * development. A server that restarts or runs as several copies needs its own.
 */
export function memoryOperationStore(options: { limit?: number; now?(): Date } = {}): OperationStore & { runs(): OperationRun[] } {
  const limit = options.limit ?? 5000;
  const now = options.now ?? (() => new Date());
  const answers = new Map<string, RunOperationResponse>();
  const approvals = new Map<string, WaitingApproval>();
  const log: OperationRun[] = [];
  return {
    getAnswer: (key) => answers.get(key),
    putAnswer(key, answer) {
      answers.set(key, answer);
      bounded(answers, limit);
    },
    getApproval: (id) => approvals.get(id),
    putApproval(approval) {
      for (const [id, waiting] of approvals) if (Date.parse(waiting.request.expiresAt) <= now().getTime()) approvals.delete(id);
      approvals.set(approval.request.id, approval);
      bounded(approvals, limit);
    },
    takeApproval: (id) => approvals.delete(id),
    appendRun(run) {
      log.unshift(run);
      if (log.length > limit) log.length = limit;
    },
    listRuns: (request) => pageOfRuns(request.operationId ? log.filter((r) => r.operationId === request.operationId) : log, request),
    runs: () => [...log],
  };
}

export interface OperationHandlerOptions {
  /** The operations, with the developer's own `allow` and `run`. */
  operations: OperationSpec[];
  /** Where answers, waiting approvals and the run log are kept. Default: this process's memory. */
  store?: OperationStore;
  /** Runs `matching` again, read-only, to find the rows. Without it a run over `matching` fails. */
  dataSource?: DataSource;
  /** The most rows one run over `matching` may reach. One past it is refused whole. Default 1,000. */
  batchLimit?: number;
  /** How long an approval request can be answered, in milliseconds. Default five minutes. */
  approvalTtlMs?: number;
  /**
   * Called with what an operation's `run` threw when it was not an
   * `OperationError`, and with a run log line that could not be written.
   * The error may hold values: do not log its message.
   */
  onError?(error: unknown, run: { runId: string; operationId: string }): void;
  now?(): Date;
  /** Makes run and approval ids. Default: random, so several servers never make the same one. */
  newId?(kind: "run" | "approval"): string;
}

/** The most characters of a surface id or a route the run log keeps. */
const LOGGED_TEXT = 200;

const APPROVAL_MESSAGES: Record<string, string> = {
  EXPIRED: "The approval ran out of time. Nothing ran. Ask again.",
  DIGEST_MISMATCH: "What was approved is not what would run. Nothing ran.",
  REASON_REQUIRED: "A reason is required. Nothing ran.",
};

/**
 * Every rule a server must keep when it runs an operation, as one function
 * with no server in it: no Connect, no engine, nothing of the dev server.
 * Call it from any handler that can tell who is signed in (a Next.js route,
 * a `fetch(Request)` handler, an Express route, a Connect service):
 *
 *   const operations = createOperationHandler({ operations: [...], store });
 *   const reply = await operations.runAs(actorFromYourSession, request);
 *
 * In order: the arguments against their fields, `allow`, the rows of
 * `matching` (read again here, bounded, `allow` per row), approval tied to a
 * digest of exactly what would run, then the operation's own code, once per
 * idempotency key. Every call to a defined operation adds a line to the run
 * log, which never holds an argument value.
 */
export function createOperationHandler(options: OperationHandlerOptions): ServerOperations {
  const definitions = operationDefinitions(options.operations).map((d) => create(OperationDefinitionSchema, d));
  const specs = new Map(options.operations.map((op, i) => [op.id, { spec: op, definition: definitions[i]! }]));
  const store = options.store ?? memoryOperationStore({ now: options.now });
  const now = options.now ?? (() => new Date());
  const batchLimit = options.batchLimit ?? 1000;
  const ttl = options.approvalTtlMs ?? 5 * 60_000;
  const newId = (kind: "run" | "approval") => options.newId?.(kind) ?? `${kind === "run" ? "run" : "apr"}-${globalThis.crypto.randomUUID()}`;
  // Calls still being worked out in this process, so a double press runs once. Answers already given are in the store.
  const running = new Map<string, Promise<RunOperationResponse>>();

  const respond = (init: MessageInitShape<typeof RunOperationResponseSchema>) => create(RunOperationResponseSchema, init);

  async function runOnce(actor: OperationActor | undefined, request: RunOperationRequest, entry: { spec: OperationSpec; definition: OperationDefinition }, callOptions: CallOptions | undefined): Promise<{ response: RunOperationResponse; ran: boolean }> {
    const { spec, definition } = entry;
    const started = now();
    const runId = newId("run");
    let digest = "";
    let approvalId = "";
    let reason = "";
    const finish = async (init: MessageInitShape<typeof RunOperationResponseSchema>, ran = false) => {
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
      try {
        await store.appendRun(run);
      } catch (error) {
        // By now the answer is decided, and the operation may have run: a log that cannot be written does not change it.
        options.onError?.(error, { runId, operationId: spec.id });
      }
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
        await store.putApproval({ request: approval, operationId: spec.id, actorId: actor?.id ?? "", idempotencyKey: request.idempotencyKey });
        approvalId = approval.id;
        return finish({ status: OperationStatus.NEEDS_APPROVAL, approval, message: "A person must approve this first. Nothing ran." });
      }
      const used = "This approval is not one the server is waiting for; it may have been used already. Nothing ran. Ask again.";
      const waiting = await store.getApproval(answer.id);
      if (!waiting || waiting.operationId !== spec.id || waiting.actorId !== (actor?.id ?? "") || waiting.idempotencyKey !== request.idempotencyKey) {
        return finish({ status: OperationStatus.REFUSED, message: used });
      }
      approvalId = answer.id;
      const check = await checkApproval(waiting.request, answer, { now: started });
      if (!check.ok) {
        if (check.code === "EXPIRED") await store.takeApproval(answer.id);
        return finish({ status: OperationStatus.REFUSED, message: APPROVAL_MESSAGES[check.code] ?? "The approval could not be accepted. Nothing ran." });
      }
      // An answer is used once, whichever way it went: only the call that takes the request goes on.
      if (!(await store.takeApproval(answer.id))) return finish({ status: OperationStatus.REFUSED, message: used });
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

  async function runAs(actor: OperationActor | undefined, init: MessageInitShape<typeof RunOperationRequestSchema>, callOptions?: CallOptions): Promise<RunOperationResponse> {
    const request = create(RunOperationRequestSchema, init);
    const entry = specs.get(request.operationId);
    // An id nobody defined is not logged: it is whatever a client typed.
    if (!entry) return respond({ status: OperationStatus.INVALID, message: `There is no operation "${request.operationId.slice(0, 81)}" here. Nothing ran.` });
    if (!request.idempotencyKey) return (await runOnce(actor, request, entry, callOptions)).response;
    const key = JSON.stringify([entry.spec.id, actor?.id ?? "", request.idempotencyKey]);
    const inFlight = running.get(key);
    if (inFlight) return inFlight;
    const attempt = (async () => {
      const first = await store.getAnswer(key);
      if (first) return first;
      const { response, ran } = await runOnce(actor, request, entry, callOptions);
      // Only an answer from the operation's own code is kept: a refusal, bad arguments or a request for approval may be tried again.
      if (ran) await store.putAnswer(key, response);
      return response;
    })();
    running.set(key, attempt);
    try {
      return await attempt;
    } finally {
      if (running.get(key) === attempt) running.delete(key);
    }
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
    // With nobody named, nobody is signed in. A server that knows who is calling uses `runAs`.
    run: (request, callOptions) => runAs(undefined, request, callOptions),
    runAs,
    async listRuns(request) {
      return store.listRuns({ operationId: request.operationId, pageSize: request.pageSize, pageToken: request.pageToken });
    },
  };
}

export interface MemoryOperationsOptions extends Omit<OperationHandlerOptions, "store"> {
  /** Who is signed in, for `run`. A server that knows per call uses `runAs` instead. */
  actor?(): OperationActor | undefined;
  /** Called with each line of the run log as it is written, for a host that keeps it somewhere too. It holds no argument value. */
  onRun?(run: OperationRun): void;
}

/**
 * Operations whose bodies are functions, with everything kept in memory. For
 * tests and demos, and for a page with no server: it behaves exactly as a
 * server does because it is `createOperationHandler` over
 * `memoryOperationStore`. Ids count up from 1 unless `newId` is given.
 */
export function memoryOperations(options: MemoryOperationsOptions): ServerOperations & { runs(): OperationRun[] } {
  const { actor, onRun, ...rest } = options;
  const memory = memoryOperationStore({ now: options.now });
  let counter = 1;
  const handler = createOperationHandler({
    newId: (kind) => `${kind === "run" ? "run" : "apr"}-${counter++}`,
    ...rest,
    store: {
      ...memory,
      appendRun(run) {
        memory.appendRun(run);
        onRun?.(run);
      },
    },
  });
  return { ...handler, run: (request, callOptions) => handler.runAs(actor?.(), request, callOptions), runs: memory.runs };
}

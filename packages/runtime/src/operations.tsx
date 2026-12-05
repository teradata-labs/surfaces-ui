import { type ReactNode, createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { SurfaceAction } from "@surfaces-ui/document";

// Operations as the shell sees them. The interface a backend implements is `Operations` in `@surfaces-ui/data`, and
// its messages are generated from `operations.proto`. This package may import neither (a team with its own component
// library installs it without the data layer), so it names only the fields it reads and writes. Any `Operations` fits
// (`memoryOperations`, a client over `fetch`, a team's own); `packages/spec` has the test that holds the two together.

/** JSON, as an operation's arguments and result are. */
export type RunJson = null | string | number | boolean | RunJson[] | { [key: string]: RunJson };
export type RunJsonObject = { [key: string]: RunJson };

/** `OperationStatus` on the wire. */
export const RUN_STATUS = { done: 1, partial: 2, invalid: 3, refused: 4, needsApproval: 5, stale: 6, failed: 7 } as const;
/** `ApprovalRisk` on the wire. */
export const RUN_RISK = { low: 1, high: 2, irreversible: 3 } as const;

/** What the server asks a person to approve (`ApprovalRequest`), as the shell reads it. */
export interface RunApproval {
  id: string;
  /** The question: "Delete ticket?" */
  title: string;
  /** What will happen. */
  detail: string;
  sql: string;
  /** What would run: `{ operation, args }` as the server checked them, and for `matching` the count of rows. */
  subject?: RunJsonObject;
  /** The server's digest of `sql` and `subject`. */
  digest: string;
  expiresAt: string;
  /** `RUN_RISK`: high, or irreversible, for which the person types a word first. */
  risk: number;
  reasonRequired: boolean;
}

/** What a person answered. The shell adds the request's id and the digest it checked; a dialog never supplies either. */
export interface RunAnswer {
  allow: boolean;
  reason?: string;
}

export interface RunRequest {
  operationId: string;
  args: RunJsonObject;
  surfaceId: string;
  route: string;
  idempotencyKey: string;
  approval?: { id: string; allow: boolean; reason: string; digest: string; decidedAt: string };
  matching?: object;
  matchingSourceId?: string;
}

export interface RunResponse {
  status: number;
  errors: readonly { field: string; message: string }[];
  message: string;
  result?: RunJsonObject;
  affected: bigint | number;
  skipped: readonly { key: string; reason: string }[];
  approval?: RunApproval;
  runId: string;
}

/**
 * The part of `Operations` (`@surfaces-ui/data`) the shell calls. Written as methods so that any implementation of
 * `Operations` can be passed as it is.
 */
export interface RunOperations {
  run(request: RunRequest, options?: { signal?: AbortSignal }): Promise<RunResponse>;
  getOperation(request: { id: string }, options?: { signal?: AbortSignal }): Promise<{ operation?: RunDefinition }>;
}

/**
 * An operation as the server defines it (`OperationDefinition`), as far as the shell reads it. A renderer that draws
 * from a definition (a record form, from its `args`) is handed the whole of what the backend answered
 * (`useOperationDefinition`) and reads the rest itself.
 */
export interface RunDefinition {
  id?: string;
  title: string;
  refreshes: readonly string[];
}

/**
 * How one control's operation stands, at `/@run/<component id>` in its page's data. The shell writes it; a page
 * reads it (`visibleWhen`, a binding) and cannot write it.
 */
export interface RunState {
  status: "running" | "approving" | "done" | "partial" | "invalid" | "refused" | "stale" | "failed";
  operation: string;
  /** The server's sentence for the person. */
  message?: string;
  /** For `invalid`: what is wrong, by argument. */
  errors?: Record<string, string>;
  /** Where each argument was read from, so an input bound to the same place can say what is wrong with it. */
  fields?: Record<string, string>;
  /** Small: the key of what was made, a count. */
  result?: RunJsonObject;
  affected?: number;
  skipped?: { key: string; reason: string }[];
  /** When this was written: a new run of the same control is a new time. */
  at: string;
}

/** The rows a run left alone, one group per reason, with at most `limit` keys each and how many more there were. */
export function skippedByReason(skipped: readonly { key: string; reason: string }[], limit = 10): { reason: string; count: number; keys: string[]; more: number }[] {
  const groups = new Map<string, string[]>();
  for (const row of skipped) groups.set(row.reason, [...(groups.get(row.reason) ?? []), row.key]);
  return [...groups].map(([reason, keys]) => ({ reason, count: keys.length, keys: keys.slice(0, limit), more: Math.max(0, keys.length - limit) }));
}

/** What a partial run did, for the receipt a person reads before the app goes on. */
export interface RunReceipt {
  operation: string;
  /** The operation's title. */
  title: string;
  message: string;
  affected: number;
  skipped: { key: string; reason: string }[];
  /** When the person approved it, and the reason they gave, for a run that needed approval. */
  approved?: { at: string; reason: string };
  /** The person has read it: the receipt goes and `then` runs. */
  done(): void;
}

/** Given with an action that has something to run later: `run`'s `then`. */
export interface ActionFollowUp {
  /**
   * Runs what the action said should follow, in the surface it came from. `data` is laid over the surface's data
   * first, by pointer, for values the surface has not been given yet (`/@run/<id>`).
   */
  then?(data?: Record<string, unknown>): void;
  /** Set on an action that an operation's `then` sent: the person already acted, so a shell does not ask again before it moves on. */
  after?: "run";
}

export interface OperationRunnerOptions {
  /**
   * Asks the person. It is called only after the digest has been checked against what it is given to show. It
   * resolves with their answer, or with nothing when they left without answering. With none, an operation that needs
   * approval is not run.
   */
  confirm?(request: RunApproval): Promise<RunAnswer | undefined>;
  /**
   * The digest of what is shown: `approvalDigest` from `@surfaces-ui/data`. It is recomputed here before approval
   * is offered, and approval is not offered when it differs from the server's, or when there is no way to check.
   */
  digest?(content: { sql: string; subject: RunJsonObject }): Promise<string>;
  /** The route the run came from, for the server's record. */
  route?(action: SurfaceAction): string;
  /** The query of the data component `matching` names, as a `ViewQuery`, and its source. */
  matching?(componentId: string, action: SurfaceAction): { sourceId: string; query: object } | undefined;
  /** How a control's run stands now: write it at `/@run/<componentId>` of that surface's data. Nothing clears it. */
  onState?(surfaceId: string, componentId: string, state: RunState | undefined): void;
  /** The operation changed these sources: views on them should read again (`notBefore`). */
  onRefresh?(sources: readonly string[], at: string): void;
  /** A sentence for a polite live region; an empty one, when a run starts, clears what the last run said. */
  announce?(message: string): void;
  /** Shows what a partial run skipped; resolves once the person has read it. */
  /**
   * Shows what a partial run skipped; resolves once the person has read it. Resolving `false` says they left without
   * reading it (they went to another page), and `then` is not run: it would take them somewhere they did not ask to go.
   */
  receipt?(receipt: Omit<RunReceipt, "done">): Promise<boolean | void>;
  /** For a trace: the operation, how it ended, the digest and the time. Never an argument's value. */
  record?(run: { operation: string; status: string; runId: string; digest: string; durationMs: number; surfaceId: string; componentId: string }): void;
  /** Makes the key that lets the server run one press once. Defaults to a random one. */
  newKey?(): string;
}

export interface OperationRunner {
  /**
   * Takes a `run` event and runs its operation; true when it took the event. Give it to `SurfaceView`'s `onAction`,
   * or call it first in a handler of your own and pass on what it does not take.
   */
  (action: SurfaceAction, more?: ActionFollowUp): boolean;
  /** For a run that ended `stale`: has the views the operation refreshes read again, and clears the message. */
  reread(surfaceId: string, componentId: string): void;
  /** An operation as the backend defines it, asked for once and kept. Nothing when the backend has none, or could not be reached. */
  definition(id: string): Promise<RunDefinition | undefined>;
}

const STATUS_NAME: Record<number, RunState["status"]> = { 1: "done", 2: "partial", 3: "invalid", 4: "refused", 6: "stale", 7: "failed" };
const isObject = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === "object" && !Array.isArray(value);
const randomKey = () => (typeof globalThis.crypto?.randomUUID === "function" ? globalThis.crypto.randomUUID() : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`);

/**
 * Runs the `run` action against any `Operations`: `memoryOperations`, a client over `fetch` to a team's own
 * route, the Connect client. The server decides everything that matters (the arguments, who may, whether a person
 * must approve); this carries the press there and the answer back:
 *
 * - one press is one idempotency key, and a second press while the first is out sends nothing;
 * - `NEEDS_APPROVAL`: the digest is recomputed from what would be shown, approval is offered only when it matches,
 *   and the same request goes again with the answer;
 * - `DONE` and `PARTIAL`: the sources the operation `refreshes` are reported, the message is announced, and `then`
 *   runs (after the receipt, for a partial run);
 * - `INVALID`, `REFUSED`, `STALE`, `FAILED`: the state says so, and nothing else changes.
 */
export function operationRunner(operations: RunOperations, given: OperationRunnerOptions | (() => OperationRunnerOptions) = {}): OperationRunner {
  // Read when used, so a host whose dialog or route changes between renders can hand over a function that reads the latest.
  const options: OperationRunnerOptions = typeof given !== "function" ? given : new Proxy({} as OperationRunnerOptions, { get: (_target, key) => given()[key as keyof OperationRunnerOptions] });
  const busy = new Set<string>();
  const definitions = new Map<string, Promise<RunDefinition | undefined>>();
  const refreshes = new Map<string, readonly string[]>();
  const definitionOf = (id: string) => {
    let found = definitions.get(id);
    if (!found) {
      found = operations.getOperation({ id }).then(
        (reply) => reply.operation,
        () => {
          // Asked again on the next run: the server may only have been out of reach.
          definitions.delete(id);
          return undefined;
        },
      );
      definitions.set(id, found);
    }
    return found;
  };

  /** Why approval cannot be offered for this request, or nothing when it can. */
  const notApprovable = async (approval: RunApproval | undefined, operation: string): Promise<string | undefined> => {
    if (!approval?.id) return "The server asked for approval and did not say what for, so nothing ran.";
    if (!options.confirm) return "This needs a person's approval, and this page has no way to ask for it. Nothing ran.";
    if (!options.digest) return "This needs a person's approval, and this page cannot check what it would be approving. Nothing ran.";
    const subject = approval.subject ?? {};
    let shown: string;
    try {
      shown = await options.digest({ sql: approval.sql ?? "", subject });
    } catch {
      return "This page could not check what it would be approving, so nothing ran.";
    }
    if (!approval.digest || shown !== approval.digest) return "What the server would run is not what this page was given to show, so approval was not offered. Nothing ran.";
    if (subject.operation !== operation) return "The server asked for approval of another operation than the one pressed, so approval was not offered. Nothing ran.";
    if (approval.expiresAt && Date.parse(approval.expiresAt) <= Date.now()) return "The approval ran out of time before it could be shown. Nothing ran. Try again.";
    return undefined;
  };

  const go = async (action: SurfaceAction, more: ActionFollowUp | undefined, key: string) => {
    const componentId = action.sourceComponentId;
    const operation = action.context.operation as string;
    const fields = isObject(action.context.fields) ? (Object.fromEntries(Object.entries(action.context.fields).filter(([, path]) => typeof path === "string")) as Record<string, string>) : {};
    const set = (state: Omit<RunState, "operation" | "at"> | undefined) => options.onState?.(action.surfaceId, componentId, state ? { ...state, operation, at: new Date().toISOString() } : undefined);
    const started = Date.now();
    let digest = "";
    let approved: { at: string; reason: string } | undefined;
    const record = (status: string, runId = "") => options.record?.({ operation, status, runId, digest, durationMs: Date.now() - started, surfaceId: action.surfaceId, componentId });
    set({ status: "running" });
    // What the last run said is over. A refusal is said by its control, so it must not sit under an older "done".
    options.announce?.("");
    try {
      const definition = definitionOf(operation);
      const request: RunRequest = {
        operationId: operation,
        args: (isObject(action.context.args) ? action.context.args : {}) as RunJsonObject,
        surfaceId: action.surfaceId,
        route: options.route?.(action) ?? "",
        idempotencyKey: (options.newKey ?? randomKey)(),
      };
      if (action.context.matching !== undefined) {
        const matching = typeof action.context.matching === "string" ? options.matching?.(action.context.matching, action) : undefined;
        if (!matching) {
          set({ status: "failed", message: "This page cannot tell the server which rows match, so nothing ran." });
          record("failed");
          return;
        }
        request.matching = matching.query;
        request.matchingSourceId = matching.sourceId;
      }
      let reply = await operations.run(request);
      if (reply.status === RUN_STATUS.needsApproval) {
        const approval = reply.approval;
        const problem = await notApprovable(approval, operation);
        if (problem || !approval) {
          set({ status: "failed", message: problem });
          record("not offered", reply.runId);
          return;
        }
        digest = approval.digest;
        set({ status: "approving" });
        const answer = await options.confirm!(approval);
        if (!answer) {
          // The person left without answering: nothing is sent, and the request runs out on the server.
          set(undefined);
          record("not answered", reply.runId);
          return;
        }
        set({ status: "running" });
        // The same arguments and the same key, with the answer. The digest is the one checked above, never the dialog's.
        reply = await operations.run({ ...request, approval: { id: approval.id, allow: answer.allow === true, reason: answer.reason ?? "", digest: approval.digest, decidedAt: new Date().toISOString() } });
        approved = { at: new Date().toISOString(), reason: answer.reason ?? "" };
        if (answer.allow !== true) {
          set(undefined);
          // The person's own no: said in the shell's words, whatever the server made of an answer with no reason in it.
          options.announce?.("Not approved. Nothing ran.");
          record("not approved", reply.runId);
          return;
        }
      }
      const status = STATUS_NAME[reply.status];
      record(status ?? "failed", reply.runId);
      if (status === "done" || status === "partial") {
        const skipped = reply.skipped.map((row) => ({ key: row.key, reason: row.reason }));
        const state = { status, message: reply.message, ...(reply.result ? { result: reply.result } : {}), affected: Number(reply.affected), ...(skipped.length ? { skipped } : {}) };
        set(state);
        const known = await definition;
        refreshes.set(key, known?.refreshes ?? []);
        if (known?.refreshes.length) options.onRefresh?.(known.refreshes, new Date().toISOString());
        if (reply.message) options.announce?.(reply.message);
        const read = status === "partial" ? await options.receipt?.({ operation, title: known?.title || operation, message: reply.message, affected: Number(reply.affected), skipped, ...(approved ? { approved } : {}) }) : undefined;
        if (read === false) return;
        more?.then?.({ [`/@run/${componentId.replace(/~/g, "~0").replace(/\//g, "~1")}`]: { ...state, operation } });
        return;
      }
      if (status === "invalid") {
        const errors = Object.fromEntries(reply.errors.map((error) => [error.field, error.message]));
        set({ status, message: reply.message || "Nothing ran.", errors, fields });
        return;
      }
      if (status === "stale") refreshes.set(key, (await definition)?.refreshes ?? []);
      // A second request for approval, or a status this shell does not know, is not something to act on.
      set({ status: status ?? "failed", message: status ? reply.message || "Nothing ran." : "The server gave an answer this page does not understand. Nothing is known to have changed." });
    } catch {
      // The error may hold a detail of the server or a value: it is not shown.
      set({ status: "failed", message: "The operation could not be reached, so it is not known whether anything changed. Check before trying again." });
      record("unreachable");
    } finally {
      busy.delete(key);
    }
  };

  const runner = ((action: SurfaceAction, more?: ActionFollowUp) => {
    if (action.name !== "run" || typeof action.context.operation !== "string" || action.context.operation === "") return false;
    const key = `${action.surfaceId}\n${action.sourceComponentId}`;
    // A second press while the first is out sends nothing.
    if (busy.has(key)) return true;
    busy.add(key);
    void go(action, more, key);
    return true;
  }) as OperationRunner;
  runner.reread = (surfaceId, componentId) => {
    const sources = refreshes.get(`${surfaceId}\n${componentId}`) ?? [];
    if (sources.length) options.onRefresh?.(sources, new Date().toISOString());
    options.onState?.(surfaceId, componentId, undefined);
  };
  runner.definition = definitionOf;
  return runner;
}

/** What the shell gives the components under it: when each source was last changed, and how to read again. */
interface OperationScopeValue {
  refreshed: Readonly<Record<string, string>>;
  reread?(surfaceId: string, componentId: string): void;
  /** Asks the backend for an operation's definition: `OperationRunner.definition`. */
  definition?(id: string): Promise<RunDefinition | undefined>;
  /** Definitions the host already holds (`Operations.listOperations`), read with no wait: a server render has them. */
  definitions?: readonly RunDefinition[];
  /** The shell says each finished operation's message in a live region of its own, so a control need not say it again. */
  announces?: boolean;
}

const Scope = createContext<OperationScopeValue>({ refreshed: {} });

/**
 * Gives the components inside it what operations changed. `AppView` draws one. A host running operations on a
 * surface of its own (`operationRunner`) draws one around its `SurfaceView`, with the times its `onRefresh` was told.
 */
export function OperationScope({ refreshed, reread, definition, definitions, announces, children }: OperationScopeValue & { children: ReactNode }) {
  const value = useMemo(() => ({ refreshed, reread, definition, definitions, announces }), [refreshed, reread, definition, definitions, announces]);
  return <Scope.Provider value={value}>{children}</Scope.Provider>;
}

/**
 * For a data component's renderer: the time an operation last changed this source, to pass as the component's
 * `notBefore` so it reads again and shows the change. Nothing until an operation that `refreshes` the source has run.
 */
export function useRefreshedAt(sourceId: unknown): string | undefined {
  const scope = useContext(Scope);
  return typeof sourceId === "string" && Object.hasOwn(scope.refreshed, sourceId) ? scope.refreshed[sourceId] : undefined;
}

/**
 * For a renderer that draws from an operation's definition (a record form draws its fields from the operation's
 * `args`): the definition as the backend gave it. It is there at once when the host handed the definitions over
 * (`AppView`'s `operationDefinitions`), and otherwise asked for once. `none` when nothing above can say (no
 * `operations`), `missing` when the backend has no such operation or could not be reached.
 */
export function useOperationDefinition<T extends object = RunDefinition>(id: string | undefined): { definition?: T; status: "loading" | "ready" | "missing" | "none" } {
  const scope = useContext(Scope);
  const held = id === undefined ? undefined : scope.definitions?.find((definition) => definition.id === id);
  const ask = scope.definition;
  const [asked, setAsked] = useState<{ id: string; definition: RunDefinition | undefined }>();
  useEffect(() => {
    if (id === undefined || held || !ask) return;
    let alive = true;
    void ask(id).then((definition) => {
      if (alive) setAsked({ id, definition });
    });
    return () => {
      alive = false;
    };
  }, [id, held, ask]);
  if (id === undefined) return { status: "none" };
  if (held) return { definition: held as unknown as T, status: "ready" };
  if (!ask) return { status: "none" };
  if (asked?.id !== id) return { status: "loading" };
  return asked.definition ? { definition: asked.definition as unknown as T, status: "ready" } : { status: "missing" };
}

/** The runs of the surface a renderer is drawn in: what `SurfaceView` reads at `/@run`. */
export const SurfaceRuns = createContext<{ surfaceId: string; states: Record<string, unknown> } | undefined>(undefined);

const asState = (value: unknown): RunState | undefined => (isObject(value) && typeof value.status === "string" && typeof value.operation === "string" ? (value as unknown as RunState) : undefined);

/**
 * For a control's renderer: how the operation this control ran stands (`/@run/<its id>`), and `reread` for one that
 * ended `stale`. While `running` or `approving` the control should be `aria-disabled` and say it is working; a
 * message for `refused`, `stale` and `failed` belongs beside it with `role="alert"`.
 */
export function useRunState(componentId: string): { state: RunState | undefined; reread?: () => void; announced?: boolean } {
  const runs = useContext(SurfaceRuns);
  const scope = useContext(Scope);
  const state = runs && Object.hasOwn(runs.states, componentId) ? asState(runs.states[componentId]) : undefined;
  const reread = scope.reread;
  return { state, ...(runs && reread && state?.status === "stale" ? { reread: () => reread(runs.surfaceId, componentId) } : {}), ...(scope.announces ? { announced: true } : {}) };
}

/**
 * For an input's renderer: what the server said is wrong with the value at `path` (the input's own binding), when
 * an operation given that value was answered `INVALID`. `first` is true for the first field the server named, which
 * is where focus goes; `at` changes with each answer.
 */
export function useRunFieldError(path: string | undefined): { message?: string; first: boolean; at?: string } {
  const runs = useContext(SurfaceRuns);
  if (!runs || !path) return { first: false };
  for (const value of Object.values(runs.states)) {
    const state = asState(value);
    if (state?.status !== "invalid" || !state.errors || !state.fields) continue;
    const named = Object.keys(state.errors);
    const field = named.find((name) => state.fields![name] === path);
    if (field !== undefined) return { message: state.errors[field], first: named.find((name) => state.fields![name] !== undefined) === field, at: state.at };
  }
  return { first: false };
}

export interface UseOperationRunsOptions extends Pick<OperationRunnerOptions, "confirm" | "digest" | "route" | "matching" | "record" | "newKey"> {}

export interface OperationRuns {
  /** Give to `onAction`: true when it took the event. */
  handle: OperationRunner;
  /** Each surface's runs by component id: lay a surface's own into its data at `@run`. */
  runs: Readonly<Record<string, Readonly<Record<string, RunState>>>>;
  /** When each source was last changed, for `OperationScope`. */
  refreshed: Readonly<Record<string, string>>;
  /** What to say in a polite live region. */
  said: string;
  /** A partial run's receipt, while the person has not read it. */
  receipt: RunReceipt | undefined;
  /** Takes the receipt away when the person has gone to another page: its run's `then` is not run. */
  dismissReceipt(): void;
}

/**
 * The state a shell keeps to run operations: what `AppView` uses, for a host that draws surfaces itself. With no
 * `operations` it takes no event, so `run` goes to the host like any other.
 */
export function useOperationRuns(operations: RunOperations | undefined, options: UseOperationRunsOptions = {}): OperationRuns {
  const latest = useRef(options);
  latest.current = options;
  const [runs, setRuns] = useState<Record<string, Record<string, RunState>>>({});
  const [refreshed, setRefreshed] = useState<Record<string, string>>({});
  const [said, setSaid] = useState({ text: "", times: 0 });
  const [receipt, setReceipt] = useState<RunReceipt>();
  const answerReceipt = useRef<((read: boolean) => void) | undefined>(undefined);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  const runner = useMemo(() => {
    if (!operations) return undefined;
    return operationRunner(operations, () => ({
      ...latest.current,
      onState: (surfaceId, componentId, state) => {
        if (!alive.current) return;
        setRuns((current) => {
          const { [componentId]: _gone, ...rest } = current[surfaceId] ?? {};
          return { ...current, [surfaceId]: state ? { ...rest, [componentId]: state } : rest };
        });
      },
      onRefresh: (sources, at) => {
        if (alive.current) setRefreshed((current) => ({ ...current, ...Object.fromEntries(sources.map((source) => [source, at])) }));
      },
      announce: (text) => {
        if (alive.current) setSaid((current) => ({ text, times: current.times + 1 }));
      },
      receipt: (given) =>
        new Promise<boolean>((resolve) => {
          if (!alive.current) return resolve(true);
          answerReceipt.current = (read) => {
            answerReceipt.current = undefined;
            setReceipt(undefined);
            resolve(read);
          };
          setReceipt({ ...given, done: () => answerReceipt.current?.(true) });
        }),
    }));
  }, [operations]);
  const idle = useCallback(() => false, []) as unknown as OperationRunner;
  const dismissReceipt = useCallback(() => answerReceipt.current?.(false), []);
  // The same sentence twice in a row is still said twice: a no-break space makes it new text.
  return { handle: runner ?? Object.assign(idle, { reread: () => {}, definition: async () => undefined }), runs, refreshed, said: said.text ? `${said.text}${said.times % 2 ? "" : " "}` : "", receipt, dismissReceipt };
}

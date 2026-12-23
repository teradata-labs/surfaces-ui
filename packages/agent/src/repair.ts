import type { JsonObject } from "@bufbuild/protobuf";
import { repairKind } from "./read.js";
import { type AgentBackend, type AgentCallOptions, type AgentEvent, type RepairNoteInit, type SendInit, agentEvent } from "./backend.js";
import type { DescribesAgents } from "./choices.js";
import { UNREAD_SURFACE } from "./fences.js";
import type { SurfaceIssue } from "./instead.js";

/** What `withRepair` needs to know of a catalog: how to check one message. `analyticsCatalog` and every `defineCatalog` result fit. */
export interface RepairCatalog {
  validateMessage(message: unknown): SurfaceIssue[];
}

export interface RepairOptions {
  /** The catalog a reply's messages are checked against. */
  catalog: RepairCatalog;
  /**
   * How many times the agent is asked again, without the person doing anything, when a reply still has problems after
   * what could be read was read. Default 1; 0 turns it off; at most 3.
   */
  maxRepairs?: number;
}

/** The most repair calls one turn may make, whatever is asked for. */
export const MAX_REPAIRS = 3;
/** The default number of repair calls. */
export const DEFAULT_REPAIRS = 1;

/** What the agent is told in a repair call, before the problems (`turnText` writes them under their own heading). */
export const REPAIR_REQUEST = "Your last reply could not be drawn as written, so it was not drawn as intended. Send the whole reply again, with the problems below corrected. Do not explain this; the person will see only the corrected reply.";

/** One problem with a reply, as it is told to the agent and kept in the event. */
export interface ReplyProblem {
  code: string;
  surfaceId: string;
  path: string;
  message: string;
}

const COMPONENT_PATH = /^\/(updateComponents|createSurface)\/components\//;
const MOST_PROBLEMS = 20;

function surfaceOf(message: unknown): string {
  if (!message || typeof message !== "object") return "";
  for (const verb of ["createSurface", "updateComponents", "updateDataModel", "deleteSurface"]) {
    const inner = (message as Record<string, unknown>)[verb];
    if (inner && typeof inner === "object" && typeof (inner as { surfaceId?: unknown }).surfaceId === "string") return (inner as { surfaceId: string }).surfaceId;
  }
  return "";
}

/**
 * The problems a reply's messages have with the catalog, in the order met. A problem that carries `instead` is not one:
 * the message is drawn with what it says (`withInstead`) and left to the host to report. Reading problems the agent
 * already reported (`UNREAD_SURFACE`) are listed with what they said.
 */
export function replyProblems(messages: readonly unknown[], unread: readonly string[], catalog: RepairCatalog): ReplyProblem[] {
  const found: ReplyProblem[] = [];
  for (const message of messages) {
    for (const issue of catalog.validateMessage(message)) {
      if (issue.instead || issue.dropped) continue;
      found.push({ code: COMPONENT_PATH.test(issue.path) ? "VALIDATION_FAILED" : "INVALID_MESSAGE", surfaceId: surfaceOf(message), path: issue.path, message: issue.message });
    }
  }
  for (const message of unread) found.push({ code: "INVALID_MESSAGE", surfaceId: "", path: "/", message });
  return found;
}

const asNote = (p: ReplyProblem): RepairNoteInit => ({ code: p.code, message: p.message, where: p.path, surfaceId: p.surfaceId });
const same = (a: ReplyProblem, b: ReplyProblem) => a.code === b.code && a.surfaceId === b.surfaceId && a.path === b.path && a.message === b.message;

/** The request for a repair call: the same conversation, the problems as surface errors, the repair notes beside them. */
export function repairRequest(request: SendInit, sessionId: string, problems: readonly ReplyProblem[], read: readonly RepairNoteInit[]): SendInit {
  const first = problems.find((p) => p.surfaceId)?.surfaceId ?? request.surfaces?.[0]?.surfaceId ?? "";
  type State = NonNullable<SendInit["surfaces"]>[number];
  // What the person did since the last turn was told with it; the repair call is the same turn again, and says it once.
  const surfaces: { surfaceId: string; dataModel?: unknown; controls?: unknown; expects?: unknown; activity: unknown[] }[] = (request.surfaces ?? []).map((s) => ({ surfaceId: s.surfaceId ?? "", dataModel: s.dataModel, controls: s.controls, expects: s.expects, activity: [] }));
  if (read.length > 0) {
    const notes = read.map((n) => ({ componentId: n.where ?? "", kind: repairKind(n.code as never), summary: n.message, at: new Date().toISOString() }));
    const at = surfaces.find((s) => s.surfaceId === first);
    if (at) at.activity = notes;
    else surfaces.push({ surfaceId: first, activity: notes });
  }
  return {
    ...request,
    sessionId,
    input: { case: "text", value: REPAIR_REQUEST },
    references: [],
    surfaces: surfaces as unknown as State[],
    surfaceErrors: problems.slice(0, MOST_PROBLEMS).map((p) => ({ surfaceId: p.surfaceId, code: p.code, path: p.path, message: p.message })),
  } as SendInit;
}

interface Attempt {
  /** Errors about unreadable blocks, kept back: a corrected reply makes them no longer true. */
  held: AgentEvent[];
  unread: string[];
  messages: JsonObject[];
  done?: AgentEvent;
  /** The stream stopped for a reason that is not the reply's problems: an error, or a pause for a person. */
  stopped: boolean;
  read: RepairNoteInit[];
}

const createdSurface = (message: unknown): string | undefined => {
  const created = message && typeof message === "object" ? (message as { createSurface?: { surfaceId?: unknown } }).createSurface : undefined;
  return typeof created?.surfaceId === "string" ? created.surfaceId : undefined;
};

/**
 * Gives any `AgentBackend` one more try at a reply the catalog refuses. A turn runs as it always does: its text,
 * steps, usage and surfaces go through as they arrive, so a surface builds up while the model writes it. Each surface
 * message is also checked (`catalog.validateMessage`) as the turn ends; when any has problems, or the agent said a
 * block could not be read, the agent is called again in the same session with the problems (`turnText` writes them as
 * it writes any surface error) and the repair notes, up to `maxRepairs` times.
 *
 * The corrected reply replaces what the failed attempt drew: when the repair call sends a `createSurface` for a surface
 * an earlier attempt of this turn created, a `deleteSurface` for it goes first (a `createSurface` for a surface that
 * exists is an error in the surface model), and what follows is the corrected surface, streamed as it arrives. A repair
 * call that sends only `updateComponents` or `updateDataModel` changes the surface it names, and nothing is deleted. A
 * surface the repair call does not send again stays as it was. A person may briefly see the failed surface, with its
 * refused component's notice, before it is corrected.
 *
 * What a host sees, in order: the turn's own events; a `repair` event `retry` (the problems sent back); the repair
 * call's steps, usage (summed with the earlier calls', so the turn's usage counts both) and surfaces; a `repair` event
 * `retried` (what was `cleared`, what `notes` still stand); then `done`. Text the repair call writes is dropped when
 * the first attempt already said something, since the person is told once. An error about an unreadable block is held
 * to the end, sent only if the last attempt still has it.
 *
 * Not retried: a turn that stopped on an error (cancelled, unavailable, a refusal), one waiting on a person's
 * approval, one aborted by its signal, and anything a host's own contract refuses (that happens after the stream, in
 * the client). Tools the first attempt ran are not run again by this wrapper; the repair call is an ordinary turn of
 * the same session, so a model that calls a tool again does, and its steps are shown. Still invalid after the last
 * call: what the last attempt drew stands and its errors go through as they would without this wrapper, so the
 * client's own checks refuse or report them, and the next turn tells the agent.
 *
 * An agent that already checks in the turn (`toolCallingAgent` with `checkSurface` sends problems back to the model
 * before any surface is drawn) leaves this nothing to do. With `maxRepairs: 0` the agent is returned as it is.
 */
export function withRepair<T extends AgentBackend>(agent: T, options: RepairOptions): T {
  const max = Math.max(0, Math.min(MAX_REPAIRS, Math.floor(options.maxRepairs ?? DEFAULT_REPAIRS)));
  if (max === 0) return agent;
  const wrapped: AgentBackend & Partial<DescribesAgents> = {
    async *send(request: SendInit, callOptions?: AgentCallOptions): AsyncIterable<AgentEvent> {
      const signal = callOptions?.signal;
      let said = false;
      let usage: { input: bigint; output: bigint; cost?: number } | undefined;
      /** Surfaces this turn has created, so that a corrected `createSurface` can clear the one it replaces. */
      const created = new Set<string>();

      /** One call of the agent, its events passed through except errors about reading and `done`. */
      async function* attempt(input: SendInit, repairing: boolean, earlier: typeof usage): AsyncGenerator<AgentEvent, Attempt> {
        const out: Attempt = { held: [], unread: [], messages: [], stopped: false, read: [] };
        for await (const next of agent.send(input, callOptions)) {
          const event = next.event;
          if (event.case === "surface") {
            out.messages.push(event.value);
            const id = createdSurface(event.value);
            if (id !== undefined) {
              if (repairing && created.has(id)) yield agentEvent.surface({ version: (event.value as { version?: string }).version ?? "1.0", deleteSurface: { surfaceId: id } });
              created.add(id);
            }
            yield next;
          } else if (event.case === "error" && event.value.code === UNREAD_SURFACE) {
            out.held.push(next);
            out.unread.push(event.value.message);
          } else if (event.case === "done") out.done = next;
          else if (event.case === "text") {
            if (event.value.delta.trim()) {
              if (repairing && said) continue;
              if (!repairing) said = true;
            }
            yield next;
          } else if (event.case === "usage") {
            // The conversation's usage as the last call left it, plus what the calls before it spent.
            const total = { input: event.value.inputTokens + (earlier?.input ?? 0n), output: event.value.outputTokens + (earlier?.output ?? 0n) };
            usage = { ...total, ...(event.value.costUsd !== undefined || earlier?.cost !== undefined ? { cost: (event.value.costUsd ?? 0) + (earlier?.cost ?? 0) } : {}) };
            yield earlier ? agentEvent.usage({ ...event.value, inputTokens: total.input, outputTokens: total.output, ...(usage.cost !== undefined ? { costUsd: usage.cost } : {}) }) : next;
          } else {
            if (event.case === "error" || event.case === "approval") out.stopped = true;
            if (event.case === "repair" && event.value.kind === "read") out.read.push(...event.value.notes.map((n) => ({ code: n.code, message: n.message, where: n.where, surfaceId: n.surfaceId })));
            yield next;
          }
        }
        return out;
      }

      let current = yield* attempt(request, false, undefined);
      const release = function* (made: Attempt): Generator<AgentEvent> {
        yield* made.held;
        if (made.done) yield made.done;
      };
      let problems = current.stopped || !current.done ? [] : replyProblems(current.messages, current.unread, options.catalog);
      let repairs = 0;
      while (problems.length > 0 && repairs < max && !signal?.aborted) {
        repairs++;
        const sessionId = request.sessionId || sessionOf(current.done) || "";
        yield agentEvent.repair("retry", problems.slice(0, MOST_PROBLEMS).map(asNote), { attempt: repairs });
        const next: Attempt = yield* attempt(repairRequest(request, sessionId, problems, current.read), true, usage);
        if (next.stopped || !next.done) {
          // The repair call failed for its own reasons: what the first attempt made stands, as it would have, and the failure is told.
          yield* release(current);
          return;
        }
        const after = replyProblems(next.messages, next.unread, options.catalog);
        yield agentEvent.repair("retried", after.slice(0, MOST_PROBLEMS).map(asNote), { attempt: repairs, cleared: problems.filter((p) => !after.some((q) => same(p, q))).slice(0, MOST_PROBLEMS).map(asNote) });
        current = next;
        problems = after;
      }
      yield* release(current);
    },
  };
  const describe = (agent as Partial<DescribesAgents>).describeAgents;
  if (describe) wrapped.describeAgents = (...args: Parameters<DescribesAgents["describeAgents"]>) => describe.apply(agent, args);
  return wrapped as T;
}

function sessionOf(done: AgentEvent | undefined): string | undefined {
  return done?.event.case === "done" ? done.event.value.sessionId : undefined;
}

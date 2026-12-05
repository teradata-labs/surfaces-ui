import type { MessageInitShape } from "@bufbuild/protobuf";
import type { SendRequestSchema, SendResponse } from "@surfaces-ui/proto";
import { type Check, type CheckInfo, type ConformanceReport, type RunOptions, calling, fail, messageOf, runChecks, show, skip } from "./report.js";

/**
 * `AgentBackend` from `@surfaces-ui/agent`, written out here so this package
 * need not depend on that one. Any `AgentBackend` fits.
 */
export interface AgentBackendLike {
  send(request: MessageInitShape<typeof SendRequestSchema>, options?: { signal?: AbortSignal }): AsyncIterable<SendResponse>;
}

export interface AgentBackendConformanceOptions extends RunOptions {
  /** What to say to the agent. Default "Say hello in one short sentence." */
  prompt?: string;
  /**
   * The same adapter set up so that its turn fails: a wrong address, a model
   * that is not there. With it, the checks see that a failure arrives as an
   * `error` event a chat can show, not as a thrown error.
   */
  failing?: AgentBackendLike;
}

interface Context {
  agent: AgentBackendLike;
  failing?: AgentBackendLike;
  prompt: string;
}

type Event = SendResponse["event"];
const KINDS = ["text", "step", "surface", "approval", "usage", "suggestions", "error", "done"];

async function turn(agent: AgentBackendLike, request: MessageInitShape<typeof SendRequestSchema>, signal?: AbortSignal): Promise<Event[]> {
  return calling("send", async () => {
    const out: Event[] = [];
    for await (const event of agent.send(request, signal ? { signal } : undefined)) out.push(event.event);
    return out;
  });
}

const kinds = (events: Event[]) => `[${events.map((e) => e.case ?? "nothing").join(", ")}]`;
const text = (ctx: Context) => ({ input: { case: "text" as const, value: ctx.prompt } });

/** The last event of a finished turn, which must be `done` or `error` and the only one of either. */
function ending(events: Event[], sent: string): Event {
  const last = events.at(-1);
  if (!last) return fail(`${sent}. The stream ended with no events. A turn ends with a done event, or with an error event if it failed.`);
  if (last.case !== "done" && last.case !== "error") return fail(`${sent}. The stream ended on a ${last.case ?? "nameless"} event: ${kinds(events)}. The last event of a turn is done, or error if the turn failed (agentEvent.done(sessionId, generatedBy), errorEvent(error)).`);
  const early = events.slice(0, -1).findIndex((e) => e.case === "done" || e.case === "error");
  if (early >= 0) return fail(`${sent}. A ${events[early]!.case} event came at place ${early + 1} of ${events.length}, with more after it: ${kinds(events)}. done or error ends the turn: nothing follows it.`);
  return last;
}

const checks: Check<Context>[] = [
  {
    id: "turn.ends",
    title: "A turn's stream ends with one done event, or one error event",
    async run(ctx) {
      const events = await turn(ctx.agent, text(ctx));
      const last = ending(events, "Sent one message");
      if (last.case === "error") fail(`Sent one message. The turn failed with the error event ${show(last.value)}. The checks need a turn that works: this one must end with done.`);
      return `${events.length} events, ending with done.`;
    },
  },
  {
    id: "turn.events",
    title: "Every event is one the contract names, with its fields filled in",
    async run(ctx) {
      const events = await turn(ctx.agent, text(ctx));
      for (const [i, event] of events.entries()) {
        const at = `Event ${i + 1} of ${events.length}`;
        if (!event.case || !KINDS.includes(event.case)) return fail(`${at} has no kind the contract names (${show(event.case)}). An event is one of ${KINDS.join(", ")}; make them with agentEvent from @surfaces-ui/agent.`);
        if (event.case === "text" && typeof event.value.delta !== "string") fail(`${at} is a text event whose delta is ${show(event.value.delta)}. delta is the text to append.`);
        if (event.case === "step" && (!event.value.id || !event.value.title)) fail(`${at} is a step with ${!event.value.id ? "no id" : "no title"}. Events with the same id update the same step, and the title is what a person reads.`);
        if (event.case === "error" && (!event.value.code || !event.value.message)) fail(`${at} is an error event with ${!event.value.code ? "no code" : "no message"}.`);
        if (event.case === "approval" && (!event.value.id || !event.value.digest)) fail(`${at} is an approval request with ${!event.value.id ? "no id" : "no digest"}. The digest (approvalDigest) ties the person's answer to exactly what would run.`);
      }
      if (!events.some((e) => e.case === "text" || e.case === "surface" || e.case === "step" || e.case === "approval")) fail(`The turn said nothing: ${kinds(events)}. A turn that works yields text, a step, a surface or an approval request before done.`);
      return kinds(events);
    },
  },
  {
    id: "turn.session",
    title: "done carries a session id, and the next turn keeps it",
    async run(ctx) {
      const first = ending(await turn(ctx.agent, text(ctx)), "Sent a first message");
      if (first.case !== "done") return fail(`The first turn failed: ${show(first.value)}.`);
      if (!first.value.sessionId) fail("The done event has no sessionId. The agent returns the conversation's id in done; the next send carries it, which is how a chat stays one conversation.");
      const second = ending(await turn(ctx.agent, { sessionId: first.value.sessionId, ...text(ctx) }), `Sent a second message with sessionId "${first.value.sessionId}"`);
      if (second.case !== "done") return fail(`The second turn failed: ${show(second.value)}.`);
      if (second.value.sessionId !== first.value.sessionId) fail(`Sent a second message with sessionId "${first.value.sessionId}"; its done event says "${second.value.sessionId}". A turn sent with a session id stays in that session.`);
      return `Two turns in session ${first.value.sessionId}.`;
    },
  },
  {
    id: "abort.before",
    title: "A turn sent with a signal already aborted does not run",
    async run(ctx) {
      const controller = new AbortController();
      controller.abort();
      let events: Event[];
      try {
        events = await turn(ctx.agent, text(ctx), controller.signal);
      } catch (error) {
        return `Threw: ${messageOf((error as { thrown?: unknown }).thrown ?? error)}`;
      }
      if (events.at(-1)?.case === "done") fail(`Sent a message with a signal that was already aborted. Expected the stream to end with an error event (code CANCELLED) or to throw; it ran to done: ${kinds(events)}. Pass options.signal to the request and check signal.aborted before each event.`);
      return `Ended with ${kinds(events)}.`;
    },
  },
  {
    id: "abort.during",
    title: "Aborting during a turn ends its stream",
    async run(ctx) {
      const controller = new AbortController();
      const stream = ctx.agent.send(text(ctx), { signal: controller.signal })[Symbol.asyncIterator]();
      let after = 0;
      try {
        await stream.next();
        controller.abort();
        for (;;) {
          const next = await stream.next();
          if (next.done) break;
          after++;
        }
      } catch {
        return "Threw after the abort.";
      } finally {
        await stream.return?.().catch(() => undefined);
      }
      // A stream that never ends is caught by the check's own time limit.
      return `Ended ${after} ${after === 1 ? "event" : "events"} after the abort.`;
    },
  },
  {
    id: "error.event",
    title: "A turn that fails ends with an error event, not a thrown error",
    async run(ctx) {
      if (!ctx.failing) return skip("No `failing` adapter was given.");
      let events: Event[];
      try {
        events = await turn(ctx.failing, text(ctx));
      } catch (error) {
        return fail(`The failing adapter's send threw (${messageOf((error as { thrown?: unknown }).thrown ?? error)}). A chat reads the stream: catch the failure and yield errorEvent(error) from @surfaces-ui/agent as the last event.`);
      }
      const last = ending(events, "Sent one message to the failing adapter");
      if (last.case !== "error") return fail(`The failing adapter's turn ended with done: ${kinds(events)}. Expected an error event.`);
      if (!last.value.code || !last.value.message) fail(`The error event is ${show(last.value)}. It needs a code (UNAVAILABLE, FAILED, CANCELLED and the like) and a message a person can read.`);
      return `error ${last.value.code}: ${show(last.value.message.slice(0, 100))}`;
    },
  },
];

/** Every check `checkAgentBackend` runs, in order. */
export const agentBackendChecks: readonly CheckInfo[] = checks.map(({ id, title }) => ({ id, title }));

/**
 * Checks an `AgentBackend`'s stream: how a turn ends, what its events hold,
 * the session id, stopping, and how a failure arrives. It sends about six
 * short turns, so against a live model it costs a little.
 */
export function checkAgentBackend(agent: AgentBackendLike, options: AgentBackendConformanceOptions = {}): Promise<ConformanceReport> {
  return runChecks("AgentBackend", checks, { agent, ...(options.failing ? { failing: options.failing } : {}), prompt: options.prompt ?? "Say hello in one short sentence." }, options);
}

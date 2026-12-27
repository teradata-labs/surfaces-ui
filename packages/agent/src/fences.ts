import type { JsonObject } from "@bufbuild/protobuf";
import { JsonValueReader, type ReadProblem, type Recovery, mentionsMessage, messageTarget, messagesOf, textTarget } from "./read.js";
import { type AgentEvent, agentEvent } from "./backend.js";

const OPEN = "```a2ui";
const CLOSE = "```";
/** Fences a model that was not told about `a2ui` uses for the same thing. Read only when what is inside is A2UI. */
const JSONISH = new Set(["", "json", "jsonc", "jsonl", "ndjson", "json5"]);

/** The code of the `error` event sent for a block that could not be read. */
export const UNREAD_SURFACE = "INVALID_SURFACE";

/** The sentence an `UNREAD_SURFACE` error starts with: what is told to the agent on its next turn names each problem after it. */
const UNREAD_MESSAGE = "Part of the agent's change to the page could not be read, so it was not applied. Ask it to send the change again.";

/**
 * Lets any text-only model draw UI. The model writes A2UI messages as JSON
 * inside a fenced block:
 *
 *     ```a2ui
 *     {"version":"1.0","createSurface":{...}}
 *     {"version":"1.0","updateComponents":{...}}
 *     ```
 *
 * This wraps a stream of events, removes those blocks from the text, and
 * emits each message as a `surface` event as soon as it is complete, so a
 * surface builds up while the reply is still streaming. A message is asked
 * for one to a line, but models also write one over many lines, or a list of
 * them, so a message ends where its brackets close, not where a line does.
 *
 * What is read, and what is repaired, is `JsonValueReader`'s (`@surfaces-ui/document`): a stray closing
 * bracket, a trailing comma or a comment is left out and reported in one `repair` event (`read`) when the block
 * closes; a bracket missing inside a message, single quotes and the like are never guessed. A block fenced as
 * `json`, `jsonl` or with no language is read too when it holds A2UI messages, and is left in the text when it does
 * not. Text in a block that is not a message is never dropped quietly: when the block ends, one `error` event
 * (`UNREAD_SURFACE`) says a change could not be read, and what was wrong.
 *
 * A block that could not be read, followed by a block that starts the same surface again, is two attempts at one
 * thing: the later replaces the earlier (`deleteSurface` for what the earlier drew, a `repair` event saying so), and
 * the earlier's error is not sent. The error of a block no later block replaces is sent before the next event that
 * is not text, or at the end.
 */
export async function* extractSurfaces(events: AsyncIterable<AgentEvent>): AsyncIterable<AgentEvent> {
  let pending = "";
  let inside: "stream" | "hold" | undefined;
  /** True while a code block that is none of ours is copied through as text. */
  let foreign = false;
  /** Whether what is at the start of `pending` begins a line. */
  let lineStart = true;
  let reader = new JsonValueReader();
  /** A block that is read as a whole at its close: its opening line, and the lines so far. */
  let held = { opening: "", lines: [] as string[] };
  let blocks = 0;
  let openingLine = false;
  /** The block in progress: what it drew, what was wrong. */
  let current = freshBlock();
  /** The last block that could not be read, kept until the next block shows whether it was replaced. */
  let broken: { block: Block; target: string | undefined } | undefined;

  interface Block {
    problems: ReadProblem[];
    recoveries: Recovery[];
    /** The surfaces its messages created, which a replacing attempt must remove. */
    created: Set<string>;
    first: string | undefined;
    raw: string;
    emitted: number;
  }
  function freshBlock(): Block {
    return { problems: [], recoveries: [], created: new Set(), first: undefined, raw: "", emitted: 0 };
  }

  function* flushBroken(): Generator<AgentEvent> {
    if (!broken) return;
    const { block } = broken;
    broken = undefined;
    yield agentEvent.error(UNREAD_SURFACE, unreadText(block.problems));
  }

  /** A message the block read: if it starts again what an earlier unreadable block started, that block is replaced. */
  function* emit(message: JsonObject): Generator<AgentEvent> {
    const target = messageTarget(message);
    if (current.first === undefined) {
      current.first = target;
      if (broken && target !== undefined && broken.target === target) {
        const before = broken.block;
        for (const surface of before.created) yield agentEvent.surface({ version: "1.0", deleteSurface: { surfaceId: surface } });
        yield agentEvent.repair("read", [
          { code: "earlier_attempt_dropped", where: `block ${blocks - 1}`, message: `An earlier block could not be read, and block ${blocks} sends the same ${target.split(":")[0]} for "${target.split(":").slice(1).join(":")}" again, so only the later one was used. Send one block, once.` },
        ]);
        broken = undefined;
      }
    }
    const inner = (message as Record<string, unknown>).createSurface;
    if (inner && typeof inner === "object" && typeof (inner as { surfaceId?: unknown }).surfaceId === "string") current.created.add((inner as { surfaceId: string }).surfaceId);
    current.emitted++;
    yield agentEvent.surface(message);
  }

  function* take(line: string): Generator<AgentEvent> {
    current.raw += line + "\n";
    const step = reader.feed(line + "\n");
    current.recoveries.push(...step.recoveries);
    const read = messagesOf(step.values, `block ${blocks}`);
    current.problems.push(...step.problems, ...read.problems);
    for (const message of read.messages) yield* emit(message as JsonObject);
  }

  function* close(cutOff: boolean): Generator<AgentEvent> {
    const last = reader.end(cutOff);
    current.recoveries.push(...last.recoveries);
    current.problems.push(...last.problems);
    const block = current;
    if (block.recoveries.length > 0) yield agentEvent.repair("read", block.recoveries.map((r) => ({ code: r.code, message: r.message, where: r.where })));
    if (block.problems.length > 0) {
      // Not sent yet: a block after this one may start the same surface again, and then this error is not true any more.
      if (broken) yield* flushBroken();
      broken = { block, target: block.first ?? textTarget(block.raw) };
    }
    current = freshBlock();
    reader = new JsonValueReader();
    inside = undefined;
  }

  /** Returns whether the block was ours (it held A2UI messages). */
  function* closeHeld(opening: string, body: string, closing: string, cutOff: boolean): Generator<AgentEvent, boolean> {
    // A block fenced as plain JSON is ours only when it holds A2UI messages; otherwise it is the reply's own words.
    if (!mentionsMessage(body)) {
      yield agentEvent.text(opening + body + closing);
      inside = undefined;
      return false;
    }
    blocks++;
    reader = new JsonValueReader(`block ${blocks}`);
    for (const line of body.split("\n")) yield* take(line.trim());
    yield* close(cutOff);
    return true;
  }

  function* drain(final: boolean): Generator<AgentEvent> {
    for (;;) {
      if (!inside) {
        if (foreign) {
          // Another kind of code block: its lines go through as text, and its closing fence is not an opening one.
          const end = pending.indexOf("\n");
          if (end === -1) {
            if (final && pending) yield agentEvent.text(pending);
            if (final) pending = "";
            return;
          }
          const line = pending.slice(0, end + 1);
          pending = pending.slice(end + 1);
          yield agentEvent.text(line);
          if (line.trim() === CLOSE) foreign = false;
          lineStart = true;
          continue;
        }
        const tick = pending.indexOf("```");
        if (tick === -1) {
          // Keep back a tail that could be the start of a fence split across deltas.
          const keep = final ? 0 : longestPrefixAtEnd(pending, CLOSE);
          const out = pending.slice(0, pending.length - keep);
          pending = pending.slice(pending.length - keep);
          if (out) {
            yield agentEvent.text(out);
            lineStart = out.endsWith("\n");
          }
          return;
        }
        const newline = pending.indexOf("\n", tick);
        const info = newline === -1 ? pending.slice(tick + 3) : pending.slice(tick + 3, newline);
        const atLineStart = tick === 0 ? lineStart : pending[tick - 1] === "\n";
        if (info.startsWith("a2ui")) {
          // The a2ui fence: read as it streams. (As ever, it may follow words on the same line.)
          if (tick > 0) yield agentEvent.text(pending.slice(0, tick));
          pending = pending.slice(tick + OPEN.length);
          inside = "stream";
          openingLine = true;
          blocks++;
          reader = new JsonValueReader(`block ${blocks}`);
          continue;
        }
        if (newline === -1 && !final) {
          // The opening line is not complete: what follows the fence is not known yet.
          if (tick > 0) {
            yield agentEvent.text(pending.slice(0, tick));
            lineStart = pending[tick - 1] === "\n";
            pending = pending.slice(tick);
          }
          return;
        }
        if (atLineStart && JSONISH.has((info.trim().split(/\s+/)[0] ?? "").toLowerCase()) && newline !== -1) {
          if (tick > 0) yield agentEvent.text(pending.slice(0, tick));
          held = { opening: pending.slice(tick, newline + 1), lines: [] };
          pending = pending.slice(newline + 1);
          inside = "hold";
          continue;
        }
        if (atLineStart && newline !== -1) {
          // Another kind of block (sql, python, a table): not ours.
          yield agentEvent.text(pending.slice(0, newline + 1));
          pending = pending.slice(newline + 1);
          lineStart = true;
          foreign = true;
          continue;
        }
        // A run of backticks in the middle of a line, or at the end of the reply: words.
        yield agentEvent.text(pending.slice(0, tick + 3));
        pending = pending.slice(tick + 3);
        lineStart = false;
        continue;
      }
      const newline = pending.indexOf("\n");
      if (newline === -1) return;
      const line = pending.slice(0, newline);
      pending = pending.slice(newline + 1);
      if (line.trim() === CLOSE) {
        let ours = true;
        if (inside === "stream") yield* close(false);
        else ours = yield* closeHeld(held.opening, held.lines.map((l) => l + "\n").join(""), line + "\n", false);
        // A fence is normally followed by a line break that belongs to it.
        if (ours && pending.startsWith("\n")) pending = pending.slice(1);
        lineStart = true;
        continue;
      }
      if (inside === "stream") {
        // What is left of the line the fence opened on is not part of the block.
        const first = openingLine;
        openingLine = false;
        if (!(first && line.trim() === "")) yield* take(line.trim());
      } else held.lines.push(line);
    }
  }

  /** The text has ended: read what is left of a block, and send an error no later block replaced. */
  function* finish(): Generator<AgentEvent> {
    if (inside) {
      // The reply ended inside a block: read what is left of it.
      const last = pending;
      pending = "";
      if (inside === "stream") {
        if (last.trim() !== CLOSE && last.trim() !== "") yield* take(last.trim());
        yield* close(last.trim() !== CLOSE);
      } else {
        if (last.trim() !== CLOSE) held.lines.push(last);
        yield* closeHeld(held.opening, held.lines.join("\n"), last.trim() === CLOSE ? last : "", last.trim() !== CLOSE);
      }
    } else yield* drain(true);
    yield* flushBroken();
  }

  for await (const next of events) {
    if (next.event.case === "text") {
      pending += next.event.value.delta;
      yield* drain(false);
    } else if (next.event.case === "done") {
      // The turn is over: no more text is coming, so a closing fence with no line break after it is a closing fence.
      yield* finish();
      yield next;
    } else {
      // Flush text before anything else so order is preserved.
      if (!inside) yield* drain(true);
      yield* flushBroken();
      yield next;
    }
  }
  yield* finish();
}

function unreadText(problems: readonly ReadProblem[]): string {
  const shown = problems.slice(0, 5).map((p) => `- ${p.message}`);
  const more = problems.length > shown.length ? [`- … and ${problems.length - shown.length} more.`] : [];
  return [UNREAD_MESSAGE, ...shown, ...more].join("\n");
}

function longestPrefixAtEnd(text: string, marker: string): number {
  for (let length = Math.min(marker.length - 1, text.length); length > 0; length--) {
    if (text.endsWith(marker.slice(0, length))) return length;
  }
  return 0;
}

/**
 * Reading an agent's reply as A2UI messages, forgivingly but never by guessing. One place for every reader of text or
 * loosely structured input (`extractSurfaces`, `render_surface`'s arguments, a model's tool-call JSON, a host that
 * keeps replies), so the same broken reply is read the same way everywhere and every repair is reported.
 *
 * What is read (a form, not a repair; nothing is reported): one object, a list of them, JSON Lines, objects one after
 * another, objects separated by commas, in one code block or several, with any language word or none, with prose
 * around them.
 *
 * What is repaired (always reported, in `recoveries`), because only one reading exists and no value changes:
 * - `stray_closer`: a `}` or `]` that closes nothing, between messages, after the last, or a `}` inside a list;
 * - `stray_comma`: a comma with no message before it (a leading one, or two in a row);
 * - `trailing_comma`: a comma just before `}` or `]`;
 * - `comment_removed`: `//` and `/* *\/` comments outside strings;
 * - `bom_removed`: a byte order mark or zero-width space before the text;
 * - `earlier_attempt_dropped`: a block that could not be read, followed by a complete one for the same surface.
 *
 * What is never guessed (reported in `problems`, nothing from it is used): a bracket missing inside a message (it
 * could be closed in more than one place), unquoted keys, single-quoted strings, curly quotes, raw line breaks in a
 * string, `undefined`, and text that is not JSON. A reply that stops inside a message is `cut_off`: the messages
 * before it stand, the unfinished one is dropped and said so.
 */

/** A message as read: an object, whatever its keys. Whether it is an A2UI message is the catalog's check. */
export type ReadObject = JsonObject;
type JsonObject = { [key: string]: unknown };

export type RecoveryCode = "stray_closer" | "stray_comma" | "trailing_comma" | "comment_removed" | "bom_removed" | "earlier_attempt_dropped" | "text_arguments" | "single_message";

/** Something that was wrong and was put right: what, in a sentence the agent can learn from, and where. */
export interface Recovery {
  code: RecoveryCode;
  message: string;
  where: string;
}

export type ReadProblemCode = "cut_off" | "invalid_json" | "unexpected_text" | "not_a_message" | "unclosed_message" | "no_messages";

/** Something that could not be read: nothing of it is used. */
export interface ReadProblem {
  code: ReadProblemCode;
  message: string;
  where: string;
}

/** The note kind a recovery is told to the agent under on its next turn (`repair.stray_closer`). */
export const repairKind = (code: RecoveryCode): string => `repair.${code}`;

/** The heading `turnText` writes over the recoveries of the agent's last reply. */
export const REPAIR_HEADING = "Your last reply was repaired (it was read as below; write it correctly next time):";

const VERBS = ["createSurface", "updateComponents", "updateDataModel", "deleteSurface"] as const;
const hasVerb = (value: unknown): boolean => !!value && typeof value === "object" && !Array.isArray(value) && VERBS.some((verb) => Object.hasOwn(value, verb));
const isObject = (value: unknown): value is JsonObject => !!value && typeof value === "object" && !Array.isArray(value);

const snippet = (text: string, at: number, width = 48): string => {
  const from = Math.max(0, at - width / 2);
  const cut = text.slice(from, at + width / 2).replace(/\s+/g, " ").trim();
  return `${from > 0 ? "…" : ""}${cut}${at + width / 2 < text.length ? "…" : ""}`;
};

/** What a parse error is most likely to be, said so the writer can correct it. Never used to repair. */
function parseHint(text: string, error: unknown): string {
  const reason = error instanceof Error ? error.message : String(error);
  if (/[“”‘’]/.test(text)) return "It uses curly quotes (“ ”); JSON needs straight double quotes (\").";
  if (/'[^'\n]*'\s*:/.test(text) || /:\s*'[^'\n]*'/.test(text)) return "It uses single quotes; JSON strings and keys need double quotes (\").";
  if (/[{,]\s*[A-Za-z_][\w-]*\s*:/.test(text.replace(/"(?:[^"\\]|\\.)*"/g, '""'))) return "A key is not in double quotes; JSON keys need them.";
  if (/\bundefined\b|\bNaN\b/.test(text.replace(/"(?:[^"\\]|\\.)*"/g, '""'))) return "It holds undefined or NaN, which JSON does not have; leave the prop out.";
  const at = /position (\d+)/.exec(reason);
  const near = at ? ` near \`${snippet(text, Number(at[1]))}\`` : "";
  return `It is not valid JSON${near}: ${reason.replace(/ in JSON at position \d+.*$/, "").replace(/\(line \d+ column \d+\)/, "").trim()}.`;
}

/** What one `feed` found, in order of appearance. */
export interface ReadStep {
  /** Each top-level value that parsed (an object, or a list). */
  values: unknown[];
  recoveries: Recovery[];
  problems: ReadProblem[];
}

/**
 * A reader of JSON values that arrive in pieces: `feed` text as it streams, `end` when it stops. A value is
 * returned the moment its brackets close, so a surface can build up while a reply is still being written. Pure state;
 * no I/O. `where` strings are `line N` within what was fed, after `label` when given.
 */
export class JsonValueReader {
  private stack: string[] = [];
  private buffer = "";
  private inString = false;
  private escaped = false;
  private line = 1;
  private startLine = 1;
  private pendingSlash = false;
  private comment: "line" | "block" | undefined;
  private blockStar = false;
  /** A comma inside a value, held until the next thing shows whether it was a trailing one, with the space after it. */
  private held: { comma: boolean; space: string } = { comma: false, space: "" };
  /** At the top level: whether the last thing seen was a value (a comma then separates, rather than being stray). */
  private afterValue = false;
  private garbage = "";
  private garbageLine = 0;
  private started = false;
  private seen = new Set<string>();
  /** Repairs made inside the value being read: told only if the value is read, since one that is dropped was not repaired. */
  private inValue: Recovery[] = [];
  readonly label: string;

  constructor(label = "") {
    this.label = label;
  }

  private where(line = this.line): string {
    return `${this.label ? `${this.label}, ` : ""}line ${line}`;
  }

  /** Reports a kind of repair once per place it first happens and then counts the rest into that one note. */
  private recover(step: ReadStep, code: RecoveryCode, message: string, line = this.line): void {
    const key = `${code}:${line}`;
    if (this.seen.has(key)) return;
    this.seen.add(key);
    (this.stack.length > 0 ? this.inValue : step.recoveries).push({ code, message, where: this.where(line) });
  }

  feed(chunk: string): ReadStep {
    const step: ReadStep = { values: [], recoveries: [], problems: [] };
    let text = chunk;
    if (!this.started) {
      this.started = true;
      const stripped = text.replace(/^[﻿​]+/, "");
      if (stripped.length !== text.length) {
        this.recover(step, "bom_removed", "A byte order mark or zero-width space before the text was left out.");
        text = stripped;
      }
    }
    for (const char of text) this.take(char, step);
    return step;
  }

  /** The text stopped. `cutOff` says the reply itself ended (an output limit), rather than its block closing. */
  end(cutOff = false): ReadStep {
    const step: ReadStep = { values: [], recoveries: [], problems: [] };
    this.flushGarbage(step);
    if (this.pendingSlash) {
      this.pendingSlash = false;
      this.garbage += "/";
      this.flushGarbage(step);
    }
    if (this.stack.length > 0) {
      const open = this.stack.length;
      step.problems.push(
        cutOff
          ? { code: "cut_off", message: `The reply was cut off inside a message that starts at ${this.where(this.startLine)}, so that message was dropped. The messages before it are complete. Send only what is missing, shorter.`, where: this.where(this.startLine) }
          : { code: "unclosed_message", message: `The message that starts at ${this.where(this.startLine)} is never closed (${open} bracket${open === 1 ? "" : "s"} still open at the end of the block), so it was dropped. Close every { and [ it opens; nothing is guessed.`, where: this.where(this.startLine) },
      );
    }
    this.stack = [];
    this.inValue = [];
    this.buffer = "";
    this.inString = false;
    this.comment = undefined;
    this.held = { comma: false, space: "" };
    return step;
  }

  private flushGarbage(step: ReadStep): void {
    const text = this.garbage.trim();
    this.garbage = "";
    if (text) step.problems.push({ code: "unexpected_text", message: `Text that is not a message was found between messages (${this.where(this.garbageLine)}: \`${snippet(text, 0, 60)}\`), so it was not used. Only JSON objects belong in the block.`, where: this.where(this.garbageLine) });
  }

  private emit(step: ReadStep): void {
    const text = this.buffer;
    this.buffer = "";
    const made = this.inValue;
    this.inValue = [];
    try {
      step.values.push(JSON.parse(text) as unknown);
      step.recoveries.push(...made);
    } catch (error) {
      step.problems.push({ code: "invalid_json", message: `The message at ${this.where(this.startLine)} was not read and was dropped. ${parseHint(text, error)}`, where: this.where(this.startLine) });
    }
    this.afterValue = true;
  }

  private release(): string {
    const out = (this.held.comma ? "," : "") + this.held.space;
    this.held = { comma: false, space: "" };
    return out;
  }

  private take(char: string, step: ReadStep): void {
    if (char === "\n") this.line++;
    // Comments, outside strings only.
    if (this.comment) {
      if (this.comment === "line") {
        if (char === "\n") {
          this.comment = undefined;
          if (this.stack.length > 0) this.buffer += "\n";
        }
      } else if (this.blockStar && char === "/") {
        this.comment = undefined;
        this.blockStar = false;
      } else this.blockStar = char === "*";
      return;
    }
    if (this.pendingSlash) {
      this.pendingSlash = false;
      if (char === "/" || char === "*") {
        this.comment = char === "/" ? "line" : "block";
        this.blockStar = false;
        this.recover(step, "comment_removed", "A comment (// or /* */) was left out. JSON has no comments.");
        return;
      }
      // A slash that starts no comment: it is text.
      this.take_("/", step);
    }
    if (this.inString) {
      this.buffer += char;
      if (this.escaped) this.escaped = false;
      else if (char === "\\") this.escaped = true;
      else if (char === '"') this.inString = false;
      // JSON has no string over a line break: an open one must not swallow the rest, and the parse will say so.
      else if (char === "\n") this.inString = false;
      return;
    }
    if (char === "/") {
      this.pendingSlash = true;
      return;
    }
    this.take_(char, step);
  }

  private take_(char: string, step: ReadStep): void {
    const depth = this.stack.length;
    const space = char === " " || char === "\t" || char === "\n" || char === "\r";
    if (depth === 0) {
      if (space) {
        // Prose is one problem for the line it is on, not one for each word.
        if (char === "\n") this.flushGarbage(step);
        else if (this.garbage) this.garbage += char;
        return;
      }
      if (char === "{" || char === "[") {
        this.flushGarbage(step);
        this.stack.push(char);
        this.buffer = char;
        this.startLine = this.line;
        return;
      }
      if (char === "}" || char === "]") {
        this.flushGarbage(step);
        this.recover(step, "stray_closer", `A closing ${char} with nothing open to close was left out (${this.where()}). Close each message once.`);
        return;
      }
      if (char === ",") {
        this.flushGarbage(step);
        if (this.afterValue) this.afterValue = false;
        else this.recover(step, "stray_comma", `A comma with no message before it was left out (${this.where()}).`);
        return;
      }
      if (!this.garbage) this.garbageLine = this.line;
      this.garbage += char;
      return;
    }
    // Inside a value.
    if (char === '"') {
      this.buffer += this.release() + char;
      this.inString = true;
      return;
    }
    if (space) {
      if (this.held.comma) this.held.space += char;
      else this.buffer += char;
      return;
    }
    if (char === ",") {
      // A comma right after another is kept as it is, so the parse refuses it and says so.
      this.buffer += this.release();
      this.held = { comma: true, space: "" };
      return;
    }
    if (char === "}" || char === "]") {
      if (this.held.comma) {
        this.recover(step, "trailing_comma", `A comma before a closing ${char} was left out (${this.where()}). JSON does not allow a comma after the last item.`);
        this.buffer += this.held.space;
        this.held = { comma: false, space: "" };
      }
      const top = this.stack.at(-1);
      const match = char === "}" ? "{" : "[";
      if (top === match) {
        this.stack.pop();
        this.buffer += char;
      } else if (char === "}" && top === "[") {
        // A `}` where a list is open closes nothing: leaving it out changes no value.
        this.recover(step, "stray_closer", `A closing } inside a list, with no object open to close, was left out (${this.where()}). Close each object once.`);
        return;
      } else {
        // `]` while an object is open: a `}` is missing, which could be put in more than one place. Kept, so the parse refuses it.
        this.stack.pop();
        this.buffer += char;
      }
      if (this.stack.length === 0) this.emit(step);
      return;
    }
    this.buffer += this.release();
    if (char === "{" || char === "[") this.stack.push(char);
    this.buffer += char;
  }
}

/** Every value in a piece of text, read the same way a stream of it would be. */
export function readJsonValues(text: string, label = ""): ReadStep & { pending: boolean } {
  const reader = new JsonValueReader(label);
  const step = reader.feed(text);
  const last = reader.end();
  return { values: [...step.values, ...last.values], recoveries: [...step.recoveries, ...last.recoveries], problems: [...step.problems, ...last.problems], pending: false };
}

/** The objects in what a block held: an object, or a list of them. Anything else is a problem. */
export function messagesOf(values: unknown[], where: string): { messages: JsonObject[]; problems: ReadProblem[] } {
  const messages: JsonObject[] = [];
  const problems: ReadProblem[] = [];
  for (const value of values) {
    if (isObject(value)) messages.push(value);
    else if (Array.isArray(value) && value.length > 0 && value.every(isObject)) messages.push(...value);
    else problems.push({ code: "not_a_message", message: `A list that does not hold only objects was found at ${where} and was not used. A message is a JSON object with \`version\` and one of ${VERBS.join(", ")}.`, where });
  }
  return { messages, problems };
}

export interface ReadOptions {
  /**
   * Problems with one message, as the catalog finds them (`(m) => catalog.validateMessage(m)`). Given, a block with a
   * problem in it counts as a failed attempt when a later block for the same surface has none.
   */
  check?: (message: JsonObject) => readonly unknown[];
}

export interface ReadResult {
  messages: JsonObject[];
  recoveries: Recovery[];
  problems: ReadProblem[];
  /** The text outside the code blocks. */
  prose: string;
  /** How many code blocks held messages. */
  blocks: number;
}

interface Block {
  lang: string;
  body: string;
  closed: boolean;
  line: number;
}

const READABLE_LANGS = new Set(["", "a2ui", "json", "jsonc", "jsonl", "ndjson", "json5"]);

/** The fenced blocks of a reply, and the text outside them. A fence left open at the end is a block that was cut off. */
export function codeBlocks(text: string): { blocks: Block[]; prose: string } {
  const blocks: Block[] = [];
  const prose: string[] = [];
  let current: { lang: string; lines: string[]; line: number; ticks: number } | undefined;
  const lines = text.split("\n");
  lines.forEach((line, index) => {
    const open = /^ {0,3}(`{3,})\s*([\w+-]*)[^\n`]*$/.exec(line);
    if (!current) {
      if (open) current = { lang: (open[2] ?? "").toLowerCase(), lines: [], line: index + 1, ticks: open[1]!.length };
      else prose.push(line);
      return;
    }
    const close = /^ {0,3}(`{3,})\s*$/.exec(line);
    if (close && close[1]!.length >= current.ticks) {
      blocks.push({ lang: current.lang, body: current.lines.join("\n"), closed: true, line: current.line });
      current = undefined;
    } else current.lines.push(line);
  });
  if (current) blocks.push({ lang: current.lang, body: current.lines.join("\n"), closed: false, line: current.line });
  return { blocks, prose: prose.join("\n").trim() };
}

const MENTIONS_VERB = /\b(createSurface|updateComponents|updateDataModel|deleteSurface)\b/;
const SIGNATURE_VERB = /"(createSurface|updateComponents|updateDataModel|deleteSurface)"\s*:\s*\{/;
const SIGNATURE_SURFACE = /"surfaceId"\s*:\s*"((?:[^"\\]|\\.)*)"/;

/** True when text names an A2UI verb at all: what tells a code block of messages from one of other things. */
export const mentionsMessage = (text: string): boolean => MENTIONS_VERB.test(text);

/** What a message is for: its verb and surface (`createSurface:main`), when it names both. */
export function messageTarget(message: unknown): string | undefined {
  if (!isObject(message)) return undefined;
  const verb = VERBS.find((v) => Object.hasOwn(message, v));
  const inner = verb ? message[verb] : undefined;
  return verb && isObject(inner) && typeof inner.surfaceId === "string" ? `${verb}:${inner.surfaceId}` : undefined;
}

/** The same from the text of a message that could not be read: its first verb and the first surface id after it. */
export function textTarget(text: string): string | undefined {
  const verb = SIGNATURE_VERB.exec(text)?.[1];
  const surface = verb ? SIGNATURE_SURFACE.exec(text.slice(text.indexOf(verb)))?.[1] : undefined;
  return verb && surface !== undefined ? `${verb}:${surface}` : undefined;
}

/** What an attempt was at: the first message's verb and surface, from what was read, else from the text of the block. */
function signature(block: Block, messages: JsonObject[]): string | undefined {
  return messageTarget(messages[0]) ?? textTarget(block.body);
}

interface Attempt {
  block: Block;
  messages: JsonObject[];
  recoveries: Recovery[];
  problems: ReadProblem[];
  index: number;
}

/**
 * The A2UI messages in a reply, in the order written. A reply is its code blocks (or, with none, the whole text when
 * it starts with a message), each read by `JsonValueReader`. Several blocks are the parts of one reply and are read in
 * order, with one exception: when a block could not be read (or, given `check`, has problems the later one has not) and
 * a later block starts with the same verb for the same surface and was read whole, the later one is a second attempt
 * at the same thing and the earlier is dropped, and said so. When both are fine they are both parts of the reply and both stand
 * (a second `createSurface` for a surface that exists is then refused where messages are applied, as it always was).
 */
export function readMessages(given: string, options: ReadOptions = {}): ReadResult {
  const reply = given.replace(/^[\ufeff\u200b]+/, "");
  const marks: Recovery[] = reply.length !== given.length ? [{ code: "bom_removed", message: "A byte order mark or zero-width space before the text was left out.", where: "the start of the reply" }] : [];
  const { blocks: found, prose: outside } = codeBlocks(reply);
  let blocks = found.filter((block) => READABLE_LANGS.has(block.lang));
  let prose = outside;
  // A language-less or `json` block that holds no A2UI message at all is the reply's own words (an example, some data).
  blocks = blocks.filter((block) => block.lang === "a2ui" || MENTIONS_VERB.test(block.body));
  const skipped = found.filter((block) => !blocks.includes(block));
  if (skipped.length > 0) prose = [prose, ...skipped.map((block) => block.body)].join("\n").trim();
  if (found.length === 0 && /^\s*[﻿​]*[{[]/.test(reply)) blocks = [{ lang: "", body: reply, closed: true, line: 1 }];
  const attempts: Attempt[] = blocks.map((block, index) => {
    const label = blocks.length > 1 ? `block ${index + 1}` : "";
    const reader = new JsonValueReader(label);
    const step = reader.feed(block.body);
    const last = reader.end(!block.closed);
    const { messages, problems } = messagesOf([...step.values, ...last.values], label ? `${label}` : "the reply");
    return { block, messages, recoveries: [...step.recoveries, ...last.recoveries], problems: [...step.problems, ...last.problems, ...problems], index };
  });
  const withProblems = (attempt: Attempt) => options.check ? attempt.messages.some((message) => options.check!(message).length > 0) : false;
  const kept: Attempt[] = [];
  const dropped: Recovery[] = [];
  for (const attempt of attempts) {
    const now = signature(attempt.block, attempt.messages);
    // A later block takes the place of an earlier one for the same surface when it was read whole, and the earlier
    // either could not be read (it gives nothing the later does not) or had problems with the catalog that the later has not.
    if (attempt.problems.length === 0 && now !== undefined && attempt.messages.length > 0) {
      const later = withProblems(attempt);
      for (let i = kept.length - 1; i >= 0; i--) {
        const before = kept[i]!;
        const unread = before.problems.length > 0;
        if ((unread || (withProblems(before) && !later)) && signature(before.block, before.messages) === now) {
          const why = before.problems[0]?.code === "cut_off" ? "was cut off" : unread ? "could not be read" : "had problems with the catalog";
          dropped.push({ code: "earlier_attempt_dropped", message: `An earlier block (block ${before.index + 1}) ${why}, and block ${attempt.index + 1} sends the same ${now.split(":")[0]} for "${now.split(":").slice(1).join(":")}" completely, so only the later one was used. Send one block, once.`, where: `block ${before.index + 1}` });
          kept.splice(i, 1);
        }
      }
    }
    kept.push(attempt);
  }
  const messages = kept.flatMap((a) => a.messages);
  const problems = kept.flatMap((a) => a.problems);
  if (messages.length === 0 && problems.length === 0) problems.push({ code: "no_messages", message: "No A2UI messages were found in the reply. Write them as JSON objects in one ```json code block.", where: "the reply" });
  return { messages, recoveries: [...marks, ...kept.flatMap((a) => a.recoveries), ...dropped], problems, prose, blocks: blocks.length };
}

/**
 * The `messages` a tool call carried, when it is not the list it should be. A list is returned as it is. A single
 * message object is a list of one; text holding JSON is read as a reply would be. Either is reported. Anything else
 * is not read, and `undefined` says so.
 */
export function readToolMessages(input: unknown, options: ReadOptions = {}): { messages: unknown[]; recoveries: Recovery[]; problems: ReadProblem[] } | undefined {
  if (Array.isArray(input)) return { messages: input, recoveries: [], problems: [] };
  if (isObject(input) && hasVerb(input)) {
    return { messages: [input], recoveries: [{ code: "single_message", message: "`messages` was one message, not a list; it was read as a list of one. Send a list.", where: "messages" }], problems: [] };
  }
  if (typeof input === "string" && input.trim()) {
    const read = readMessages(/```/.test(input) ? input : "```json\n" + input + "\n```", options);
    return { messages: read.messages, recoveries: [{ code: "text_arguments", message: "`messages` was text holding JSON, not a list; it was read as the list it says. Send a list, not a string.", where: "messages" }, ...read.recoveries], problems: read.problems };
  }
  return undefined;
}

/** One line for each recovery, as `turnText` and a tool result write them. */
export function recoveryLines(recoveries: readonly Recovery[]): string[] {
  return recoveries.map((r) => `- ${r.message}${r.where ? ` (${r.where})` : ""}`);
}

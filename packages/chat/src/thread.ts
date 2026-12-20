import type { AgentEvent } from "@surfaces-ui/agent";
import type { JsonObject } from "@bufbuild/protobuf";
import { ApprovalKind, ApprovalRisk, PlanItemStatus, StepKind, StepStatus } from "@surfaces-ui/proto";
import { type Catalog, type SurfaceMessage, type Surfaces, applyMessage, isComponentIssue, upgradeMessage, upgradeSurface } from "@surfaces-ui/spec";
import type { DataRef } from "@surfaces-ui/components";

export interface ChatStep {
  id: string;
  title: string;
  /** "preparing": the model is still writing the call. "waiting": on a person or another step. */
  status: "preparing" | "running" | "done" | "failed" | "waiting" | "cancelled";
  tool: string;
  /** More to show when opened: the SQL run, an error message. */
  detail: string;
  durationMs: number;
  /** The step this one is part of: a task's tool calls, a sub-agent's checks. Drawn nested under it. */
  parentId?: string;
  kind?: "tool" | "task" | "agent" | "check" | "test";
  /** Who did it, when more than one agent works on a turn. */
  agent?: string;
  /** The arguments, shown when the step is opened. */
  input?: JsonObject;
  /** What it produced, in words and counts; never row values. */
  result?: { summary: string; rowCount?: number; surfaceId?: string };
  /** How far along, 0 to 1 (below 0: cannot tell), with a note. */
  progress?: { fraction: number; note: string };
  /** What the agent said just before this step. */
  saidBefore?: string;
  /** Keeps running after the turn ends. */
  background?: boolean;
  planItemId?: string;
  /** What a check or test found. */
  verdict?: { outcome: "confirmed" | "partial" | "ruled_out" | "passed" | "failed"; reason: string; share?: number };
  /** A client may offer to run it again. */
  retryable?: boolean;
  /** The agent asks for it to be in view: the steps above it open. */
  reveal?: boolean;
  /** Which run this is, from 1, once it has been run again: the agent's count, or the client's when a failed step starts again. */
  attempt?: number;
  /** What the call was given (its input, or the detail it started with), kept so a rerun with a new id can be told apart. */
  given?: string;
  /** How the earlier runs of a rerun step ended, oldest first: why each failed, and how long it took. */
  earlier?: { attempt: number; status: "failed" | "cancelled"; detail: string; durationMs: number }[];
  /** When the client last heard about it, in ms since the epoch, so a parent's summary can follow its latest change. */
  updatedAt?: number;
  /** When the client first saw it running, in ms since the epoch, for a timer. */
  startedAt?: number;
}

export interface ChatPlanItem {
  id: string;
  title: string;
  status: "pending" | "in_progress" | "done" | "blocked" | "cancelled";
  note: string;
}

/** The work an agent means to do for a reply, a few items a person can follow. */
export interface ChatPlan {
  id: string;
  title: string;
  items: ChatPlanItem[];
}

export interface ChatApproval {
  id: string;
  kind: "permission" | "choice" | "input";
  title: string;
  detail: string;
  /** SQL the agent wants to run, when that is what needs approval. */
  sql: string;
  options: string[];
  /** What exactly is being approved, shown as JSON. */
  subject?: JsonObject;
  /** "sha256:…" of `{ sql, subject }`; the card refuses to offer approval when it does not match. */
  digest: string;
  /** ISO time after which it cannot be approved. Empty for no limit. */
  expiresAt: string;
  risk: "low" | "high" | "irreversible" | "";
  /** The person may change the SQL or subject before approving. */
  editable: boolean;
  reasonRequired: boolean;
  /** Different people who must allow it. */
  approvalsRequired: number;
  /** Decisions already made, when several people must decide. */
  approvals: ChatDecision[];
  /** What the request was based on, for the person to see. */
  basis: string;
  /** Set once the person has answered. */
  answer?: ChatApprovalAnswer;
}

/** Who decided, as the host identified them. */
export interface ChatActor {
  id: string;
  name: string;
}

export interface ChatDecision {
  by?: ChatActor;
  /** ISO time. */
  at: string;
  allow: boolean;
  reason: string;
}

export interface ChatApprovalAnswer extends ChatDecision {
  /** The chosen option or typed answer. */
  text: string;
  /** "sha256:…" of what was approved, edits included. */
  digest: string;
  editedSql?: string;
  editedSubject?: JsonObject;
}

/** One button in an actions part. What a press does is the host's to decide. */
export interface ChatButton {
  /** Reaches the host with the press; need only be unique within its row. */
  id: string;
  label: string;
  /** "primary" for the one thing most people will do; "danger" for what cannot be taken back. */
  variant?: "primary" | "danger";
  /** Shown but cannot be pressed. It stays reachable by keyboard so its reason can be read. */
  disabled?: boolean;
  /** Why it cannot be pressed (or, when it can, what it does). Its tooltip, and read with it. */
  reason?: string;
  /** A fuller name when the label alone is ambiguous: "Apply “Bold” from the chat". */
  ariaLabel?: string;
}

/** One of several alternatives in an actions part, with buttons of its own. */
export interface ChatChoice {
  id: string;
  title: string;
  detail?: string;
  buttons: ChatButton[];
}

/**
 * What a person can do about a reply, drawn under it: one set of buttons
 * ("Show on the page", "Discard", "Apply"), or several alternatives one row
 * each with buttons for the whole set after them ("Discard all"). Presses go
 * to `MessageList`'s `onPartAction`. Once handled, the host sets `outcome`,
 * which replaces every button.
 */
export interface ChatActions {
  id: string;
  title?: string;
  detail?: string;
  /** Alternatives to choose between, one row each. */
  choices?: ChatChoice[];
  /** Buttons for the whole set, after any choices. */
  buttons?: ChatButton[];
  /** What became of it ("Applied.", "Discarded."). Replaces the buttons. */
  outcome?: string;
}

/**
 * Something a person attached to a message that is not a table or a file of data: a picture, usually. The host
 * keeps the bytes; the thread keeps this description, which is what the message list shows.
 */
export interface ChatAttachment {
  /** Tells it apart, and lets the host find what it kept. Default: the name. */
  id?: string;
  /** The file's name, shown under or beside the thumbnail. */
  name: string;
  /** Its media type, such as "image/png". A thumbnail is drawn only for an `image/*` type. */
  mediaType: string;
  /** Its size in bytes, when known. */
  size?: number;
  /**
   * An address a small picture of it can be drawn from (a `blob:` URL the host made, a raster `data:image/` URL, an
   * http(s) or same-origin address). It comes from the host, never from a model: nothing an agent wrote is put here, and
   * an address that is not one of those kinds is ignored. A blob URL does not outlive the page, so a thread kept
   * across reloads shows the name alone until the host supplies a preview again.
   */
  preview?: string;
}

/** One piece of a reply, in the order it arrived. */
export type ChatPart =
  | { kind: "text"; text: string }
  /** Tables and columns a person attached to their message, by name. */
  | { kind: "references"; references: DataRef[] }
  /** Pictures and other files a person attached to their message that are not data (`ChatAttachment`). */
  | { kind: "attachments"; attachments: ChatAttachment[] }
  | { kind: "steps"; steps: ChatStep[] }
  /** The agent's plan for this reply. One per reply; a newer plan replaces it in place. */
  | { kind: "plan"; plan: ChatPlan }
  /** A component the agent drew. `surfaceId` is the key into `ChatThread.surfaces`. */
  | { kind: "surface"; surfaceId: string }
  | { kind: "approval"; approval: ChatApproval }
  /** Buttons the host offers under a reply. Added by the host, never by an agent's events. */
  | { kind: "actions"; actions: ChatActions }
  /** A message the agent suggests the person send to another conversation, and why (a help agent, to the main one). */
  | { kind: "handoff"; text: string; reason: string }
  | { kind: "error"; code: string; message: string };

export interface ChatMessage {
  id: number;
  role: "user" | "assistant";
  parts: ChatPart[];
  /** The model or agent that answered. Always shown. */
  generatedBy: string;
  streaming: boolean;
  /** What the agent is doing, in words, while the reply is on its way. Without it, the chat says so from the reply's own parts. */
  progress?: string;
  /** How the person rated this reply, when they did. */
  rating?: ReplyRating;
  /** The reply was finished once and goes on (a retry, an answer to an approval): its work stays folded while it does. */
  resumed?: boolean;
  /** Words the agent rewrote in place (`TextEdit`), oldest first: what they said before, what they say now, and why. */
  revisions?: ChatRevision[];
}

/** One change an agent made to words its reply already held. */
export interface ChatRevision {
  before: string;
  after: string;
  reason: string;
}

/** A person's rating of one reply. */
export type ReplyRating = "good" | "poor";

export interface ChatUsage {
  inputTokens: number;
  outputTokens: number;
  contextTokens: number;
  contextLimit: number;
  costUsd?: number;
}

export interface ChatThread {
  messages: ChatMessage[];
  /** Agent-drawn surfaces, keyed by message and the agent's own surface ID. */
  surfaces: Surfaces;
  /** "waiting" means the agent paused for the person's answer. */
  status: "idle" | "streaming" | "waiting";
  sessionId: string;
  usage?: ChatUsage;
  /** Things the person might say next. */
  suggestions: string[];
  /**
   * Help chats beside this conversation, each about one reply and keyed by that reply's id ("0" is help about no reply
   * in particular). They are kept and deleted with the conversation and never hold help chats of their own.
   */
  asides?: Record<string, ChatThread>;
}

export type ChatAction =
  | { type: "user"; text: string; references?: DataRef[]; attachments?: ChatAttachment[] }
  /** A turn has started; the reply is added to the latest assistant message when `resume` is set. */
  | { type: "begin"; resume?: boolean }
  | { type: "event"; event: AgentEvent }
  | { type: "answered"; id: string; answer: ChatApprovalAnswer }
  | { type: "end" }
  /** The person rated a reply, or (with no rating) took their rating back. */
  | { type: "rate"; messageId: number; rating?: ReplyRating }
  /** A help chat about a reply as it now stands; an empty one is forgotten. */
  | { type: "aside"; messageId: number; thread: ChatThread }
  | { type: "reset" }
  /** Replaces the thread with one loaded from storage (checked with `parseThread` first). */
  | { type: "restore"; thread: ChatThread };

export const emptyThread: ChatThread = { messages: [], surfaces: {}, status: "idle", sessionId: "", suggestions: [] };

const STEP_STATUS: Partial<Record<StepStatus, ChatStep["status"]>> = {
  [StepStatus.RUNNING]: "running",
  [StepStatus.DONE]: "done",
  [StepStatus.FAILED]: "failed",
  [StepStatus.PREPARING]: "preparing",
  [StepStatus.WAITING]: "waiting",
  [StepStatus.CANCELLED]: "cancelled",
};

const STEP_KIND: Partial<Record<StepKind, NonNullable<ChatStep["kind"]>>> = {
  [StepKind.TOOL]: "tool",
  [StepKind.TASK]: "task",
  [StepKind.AGENT]: "agent",
  [StepKind.CHECK]: "check",
  [StepKind.TEST]: "test",
};

const PLAN_STATUS: Partial<Record<PlanItemStatus, ChatPlanItem["status"]>> = {
  [PlanItemStatus.PENDING]: "pending",
  [PlanItemStatus.IN_PROGRESS]: "in_progress",
  [PlanItemStatus.DONE]: "done",
  [PlanItemStatus.BLOCKED]: "blocked",
  [PlanItemStatus.CANCELLED]: "cancelled",
};

const VERDICTS = new Set(["confirmed", "partial", "ruled_out", "passed", "failed"]);

/** The fields of a step event that were sent, so an update changes only what it carries. */
function stepFields(value: Extract<AgentEvent["event"], { case: "step" }>["value"]): ChatStep {
  const kind = STEP_KIND[value.kind];
  // "ruled_out", "Ruled out" and "ruled-out" are one outcome.
  const outcome = value.verdict?.outcome.trim().toLowerCase().replace(/[\s-]+/g, "_");
  return {
    id: value.id,
    title: value.title,
    status: STEP_STATUS[value.status] ?? "running",
    tool: value.tool,
    detail: value.detail,
    durationMs: Number(value.durationMs),
    ...(value.parentId ? { parentId: value.parentId } : {}),
    ...(kind ? { kind } : {}),
    ...(value.agent ? { agent: value.agent } : {}),
    ...(value.input && Object.keys(value.input).length > 0 ? { input: value.input } : {}),
    ...(value.result && (value.result.summary || value.result.rowCount || value.result.surfaceId)
      ? {
          result: {
            summary: value.result.summary,
            ...(value.result.rowCount ? { rowCount: Number(value.result.rowCount) } : {}),
            ...(value.result.surfaceId ? { surfaceId: value.result.surfaceId } : {}),
          },
        }
      : {}),
    ...(value.progress ? { progress: { fraction: value.progress.fraction, note: value.progress.note } } : {}),
    ...(value.saidBefore ? { saidBefore: value.saidBefore } : {}),
    ...(value.background ? { background: true } : {}),
    ...(value.planItemId ? { planItemId: value.planItemId } : {}),
    ...(outcome && VERDICTS.has(outcome)
      ? { verdict: { outcome: outcome as NonNullable<ChatStep["verdict"]>["outcome"], reason: value.verdict!.reason, ...(value.verdict!.share ? { share: value.verdict!.share } : {}) } }
      : {}),
    ...(value.retryable ? { retryable: true } : {}),
    ...(value.reveal ? { reveal: true } : {}),
    ...(value.attempt > 0 ? { attempt: value.attempt } : {}),
  };
}

const MARKS = new Set(["*", "_", "`"]);
const QUOTES: Record<string, string> = { "\u2018": "'", "\u2019": "'", "\u201c": '"', "\u201d": '"' };
/** Text as a model would write it again from memory: no Markdown marks, one space for any run of spacing, plain quotes. */
function loose(text: string): { text: string; at: number[] } {
  let out = "";
  const at: number[] = [];
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (MARKS.has(c)) continue;
    if (/\s/.test(c)) {
      if (out.length === 0 || out.endsWith(" ")) continue;
      out += " ";
    } else out += QUOTES[c] ?? c;
    at.push(i);
  }
  return { text: out, at };
}
/**
 * Where an agent's words are in a reply's text, as [start, end]: exactly, or else read loosely (a model quoting itself
 * may change spacing, line breaks, bold or quotes). The last place wins. Bold or code marks around the words go with
 * them, so none are left behind.
 */
function findWords(text: string, find: string): [number, number] | undefined {
  const exact = text.lastIndexOf(find);
  if (exact >= 0) return [exact, exact + find.length];
  const hay = loose(text);
  const needle = loose(find).text.trim();
  if (!needle) return undefined;
  const i = hay.text.lastIndexOf(needle);
  if (i < 0) return undefined;
  let start = hay.at[i]!;
  let end = hay.at[i + needle.length - 1]! + 1;
  while (start > 0 && end < text.length && MARKS.has(text[start - 1]!) && text[start - 1] === text[end]) {
    start--;
    end++;
  }
  return [start, end];
}

/** JSON with its keys in order, so two inputs that hold the same compare equal. */
function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(",")}]`;
  if (value && typeof value === "object") return `{${Object.keys(value).sort().map((k) => `${JSON.stringify(k)}:${stableJson((value as Record<string, unknown>)[k])}`).join(",")}}`;
  return JSON.stringify(value) ?? "null";
}
/** What a call was given: its input, or what it started with as detail (a harness that sends the SQL that way). */
function givenOf(step: ChatStep): string | undefined {
  if (step.input) return stableJson(step.input);
  return (step.status === "running" || step.status === "preparing") && step.detail.trim() ? step.detail.trim() : undefined;
}

const ended = (s: ChatStep) => s.status === "failed" || s.status === "cancelled";
const starting = (s: ChatStep) => s.status === "running" || s.status === "preparing";

/**
 * A step that failed (or was cancelled), run again: the next attempt, in the same place. The failure is kept as an
 * earlier attempt, and what belonged to that run (its error, time, verdict, offer to retry) is cleared. The new run's
 * id is taken, so its later events find it.
 */
function nextAttempt(s: ChatStep, step: ChatStep): ChatStep {
  const attempt = step.attempt ?? (s.attempt ?? 1) + 1;
  const earlier = [...(s.earlier ?? []), { attempt: s.attempt ?? 1, status: s.status as "failed" | "cancelled", detail: s.detail, durationMs: s.durationMs }];
  const { retryable: _r, verdict: _v, result: _s, progress: _p, ...kept } = s;
  return { ...kept, ...step, title: step.title || s.title, tool: step.tool || s.tool, attempt, earlier, startedAt: Date.now(), given: s.given ?? givenOf(step) };
}

/**
 * Runs again under a new id (a model that calls the tool again, as most harnesses do) are drawn in the failed step's
 * place: one that names it (`retry_of`), or a call of the same tool with the same input after it failed, in the reply
 * being written. Only the latest such failure is taken, so two retries of one call do not both claim it.
 */
function linkRerun(thread: ChatThread, step: ChatStep, retryOf: string): ChatThread | undefined {
  const m = thread.messages.at(-1);
  if (m?.role !== "assistant") return undefined;
  const given = givenOf(step);
  if (!retryOf && !(step.tool && given)) return undefined;
  const all = m.parts.flatMap((p) => (p.kind === "steps" ? p.steps : []));
  const failed = all.findLast((s) => ended(s) && (retryOf ? s.id === retryOf : s.tool === step.tool && s.given === given));
  if (!failed) return undefined;
  const parts = m.parts.map((p) => (p.kind === "steps" ? { ...p, steps: p.steps.map((s) => (s === failed ? nextAttempt(s, step) : s)) } : p));
  return { ...thread, messages: thread.messages.map((x) => (x === m ? { ...m, parts } : x)) };
}

/** Finds the reply that holds a step, latest first: background work reports after its reply has ended. */
function updateStep(thread: ChatThread, step: ChatStep): ChatThread | undefined {
  for (let i = thread.messages.length - 1; i >= 0; i--) {
    const m = thread.messages[i]!;
    if (m.role !== "assistant" || !m.parts.some((p) => p.kind === "steps" && p.steps.some((s) => s.id === step.id))) continue;
    const merged = (s: ChatStep): ChatStep => {
      // A step that failed (or was cancelled) and starts again is its next attempt, in the same place: the failure is
      // kept as an earlier attempt, and what belonged to that run (its error, time, verdict, offer to retry) is cleared.
      if (ended(s) && starting(step)) return nextAttempt(s, step);
      const next: ChatStep = { ...s, ...step, title: step.title || s.title, detail: step.detail || s.detail, tool: step.tool || s.tool };
      // What the call was given is kept from the first event that says it, for telling a rerun apart later.
      const given = s.given ?? givenOf(step);
      if (given) next.given = given;
      // An update that leaves a field out keeps what was known; a running timer starts once.
      if (!step.durationMs) next.durationMs = s.durationMs;
      if (s.startedAt !== undefined) next.startedAt = s.startedAt;
      // A finished step's progress is whole, whatever was last reported.
      if (next.status === "done" && next.progress) next.progress = { ...next.progress, fraction: 1 };
      return next;
    };
    const parts = m.parts.map((p) => (p.kind === "steps" ? { ...p, steps: p.steps.map((s) => (s.id === step.id ? merged(s) : s)) } : p));
    return { ...thread, messages: thread.messages.map((x, j) => (j === i ? { ...m, parts } : x)) };
  }
  return undefined;
}
const APPROVAL_KIND: Partial<Record<ApprovalKind, ChatApproval["kind"]>> = {
  [ApprovalKind.PERMISSION]: "permission",
  [ApprovalKind.CHOICE]: "choice",
  [ApprovalKind.INPUT]: "input",
};

const APPROVAL_RISK: Partial<Record<ApprovalRisk, ChatApproval["risk"]>> = {
  [ApprovalRisk.LOW]: "low",
  [ApprovalRisk.HIGH]: "high",
  [ApprovalRisk.IRREVERSIBLE]: "irreversible",
};

const SCOPE = ":";
/** The key a message's surface is stored under, so two replies can both use "main". */
export const surfaceKey = (messageId: number, surfaceId: string) => `m${messageId}${SCOPE}${surfaceId}`;
/** The agent's own ID for a stored surface, to send back with an action. */
export const agentSurfaceId = (key: string) => key.slice(key.indexOf(SCOPE) + 1);

function updateLast(thread: ChatThread, change: (message: ChatMessage) => ChatMessage): ChatThread {
  const index = thread.messages.findLastIndex((m) => m.role === "assistant");
  if (index < 0) return thread;
  return { ...thread, messages: thread.messages.map((m, i) => (i === index ? change(m) : m)) };
}

function withPart(message: ChatMessage, part: ChatPart): ChatMessage {
  return { ...message, parts: [...message.parts, part] };
}

function applySurface(thread: ChatThread, raw: unknown, catalog: Catalog): ChatThread {
  const message = thread.messages.findLast((m) => m.role === "assistant");
  if (!message) return thread;
  const fail = (text: string) => updateLast(thread, (m) => withPart(m, { kind: "error", code: "INVALID_SURFACE", message: text }));
  // A malformed envelope is refused; a malformed component is applied and reported where it is drawn.
  const fatal = catalog.validateMessage(raw).filter((issue) => !isComponentIssue(issue));
  if (fatal.length > 0) return fail(`The agent sent a view this page cannot draw: ${fatal[0]!.path} ${fatal[0]!.message}`);
  // What is kept is in the current version, whichever the agent wrote.
  const record = upgradeMessage(raw) as Record<string, { surfaceId: string }>;
  const kind = (["createSurface", "updateComponents", "updateDataModel", "deleteSurface"] as const).find((k) => record[k]);
  if (!kind) return thread;
  const key = surfaceKey(message.id, record[kind]!.surfaceId);
  const scoped = { ...record, [kind]: { ...record[kind], surfaceId: key } } as unknown as SurfaceMessage;
  try {
    const surfaces = applyMessage(thread.surfaces, scoped);
    const shown = message.parts.some((p) => p.kind === "surface" && p.surfaceId === key);
    const next = { ...thread, surfaces };
    return kind === "createSurface" && !shown ? updateLast(next, (m) => withPart(m, { kind: "surface", surfaceId: key })) : next;
  } catch (error) {
    return fail(error instanceof Error ? error.message : String(error));
  }
}

/**
 * Folds user input and agent events into a thread. Pure: the same actions
 * always give the same thread, so a conversation can be replayed in tests.
 */
export function reduceThread(thread: ChatThread, action: ChatAction, catalog: Catalog): ChatThread {
  const nextId = (thread.messages.at(-1)?.id ?? 0) + 1;
  switch (action.type) {
    case "reset":
      return emptyThread;
    case "restore":
      return action.thread;
    case "user":
      return {
        ...thread,
        suggestions: [],
        messages: [
          ...thread.messages,
          { id: nextId, role: "user", parts: [
              { kind: "text", text: action.text },
              ...(action.references?.length ? [{ kind: "references" as const, references: action.references }] : []),
              ...(action.attachments?.length ? [{ kind: "attachments" as const, attachments: action.attachments }] : []),
            ], generatedBy: "", streaming: false },
        ],
      };
    case "begin": {
      const last = thread.messages.at(-1);
      if (action.resume && last?.role === "assistant") {
        return { ...updateLast(thread, (m) => ({ ...m, streaming: true, resumed: true })), status: "streaming", suggestions: [] };
      }
      return {
        ...thread,
        status: "streaming",
        suggestions: [],
        messages: [...thread.messages, { id: nextId, role: "assistant", parts: [], generatedBy: "", streaming: true }],
      };
    }
    case "rate":
      return {
        ...thread,
        messages: thread.messages.map((m) => {
          if (m.id !== action.messageId || m.role !== "assistant") return m;
          const { rating: _, ...rest } = m;
          return action.rating ? { ...rest, rating: action.rating } : rest;
        }),
      };
    case "aside": {
      const { [String(action.messageId)]: _, ...others } = thread.asides ?? {};
      const { asides: __, ...kept } = action.thread;
      const asides = action.thread.messages.length > 0 ? { ...others, [String(action.messageId)]: kept } : others;
      const { asides: ___, ...rest } = thread;
      return Object.keys(asides).length > 0 ? { ...rest, asides } : rest;
    }
    case "answered":
      return {
        ...thread,
        messages: thread.messages.map((m) => ({
          ...m,
          parts: m.parts.map((p) =>
            p.kind === "approval" && p.approval.id === action.id ? { ...p, approval: { ...p.approval, answer: action.answer } } : p,
          ),
        })),
      };
    case "end": {
      const waiting = thread.messages.at(-1)?.parts.some((p) => p.kind === "approval" && !p.approval.answer) ?? false;
      return { ...updateLast(thread, (m) => ({ ...m, streaming: false })), status: waiting ? "waiting" : "idle" };
    }
    case "event": {
      const event = action.event.event;
      switch (event.case) {
        case "text":
          return updateLast(thread, (m) => {
            const last = m.parts.at(-1);
            if (last?.kind === "text") return { ...m, parts: [...m.parts.slice(0, -1), { kind: "text", text: last.text + event.value.delta }] };
            return withPart(m, { kind: "text", text: event.value.delta });
          });
        case "textEdit": {
          const { find, replace, reason } = event.value;
          return updateLast(thread, (m) => {
            // The last place the words occur, in the last part that holds them: the agent is correcting what it said latest.
            const at = find ? m.parts.findLastIndex((p) => p.kind === "text" && findWords(p.text, find) !== undefined) : -1;
            if (at < 0) {
              // Not there (the words were never sent, or were already changed): the new words are added, so nothing is lost.
              if (!replace) return m;
              const last = m.parts.at(-1);
              const text = last?.kind === "text" ? `${last.text}${/\s$/.test(last.text) ? "" : "\n\n"}${replace}` : replace;
              return last?.kind === "text" ? { ...m, parts: [...m.parts.slice(0, -1), { kind: "text", text }] } : withPart(m, { kind: "text", text });
            }
            const part = m.parts[at] as Extract<ChatPart, { kind: "text" }>;
            const [start, end] = findWords(part.text, find)!;
            const text = part.text.slice(0, start) + replace + part.text.slice(end);
            // What it said before is kept as it was in the reply, not as the agent remembered it.
            const before = part.text.slice(start, end);
            return { ...m, parts: m.parts.map((p, j) => (j === at ? { kind: "text" as const, text } : p)), revisions: [...(m.revisions ?? []), { before, after: replace, reason }] };
          });
        }
        case "step": {
          const step = { ...stepFields(event.value), updatedAt: Date.now() };
          // An event for a step already shown updates it in place, even in an earlier reply (background work).
          const updated = updateStep(thread, step);
          if (updated) return updated;
          const rerun = linkRerun(thread, step, event.value.retryOf);
          if (rerun) return rerun;
          const given = givenOf(step);
          if (given) step.given = given;
          if (step.status === "running" || step.status === "preparing") step.startedAt = Date.now();
          return updateLast(thread, (m) => {
            const last = m.parts.at(-1);
            if (last?.kind === "steps") return { ...m, parts: [...m.parts.slice(0, -1), { kind: "steps", steps: [...last.steps, step] }] };
            return withPart(m, { kind: "steps", steps: [step] });
          });
        }
        case "plan": {
          const plan: ChatPlan = {
            id: event.value.id,
            title: event.value.title,
            items: event.value.items.map((item) => ({ id: item.id, title: item.title, status: PLAN_STATUS[item.status] ?? "pending", note: item.note })),
          };
          return updateLast(thread, (m) => {
            // One plan per reply: a newer one replaces it where it stands.
            if (m.parts.some((p) => p.kind === "plan")) return { ...m, parts: m.parts.map((p) => (p.kind === "plan" ? { kind: "plan", plan } : p)) };
            return withPart(m, { kind: "plan", plan });
          });
        }
        case "surface":
          return applySurface(thread, event.value, catalog);
        case "approval": {
          const approval: ChatApproval = {
            id: event.value.id,
            kind: APPROVAL_KIND[event.value.kind] ?? "permission",
            title: event.value.title,
            detail: event.value.detail,
            sql: event.value.sql,
            options: event.value.options,
            ...(event.value.subject ? { subject: event.value.subject } : {}),
            digest: event.value.digest,
            expiresAt: event.value.expiresAt,
            risk: APPROVAL_RISK[event.value.risk] ?? "",
            editable: event.value.editable,
            reasonRequired: event.value.reasonRequired,
            approvalsRequired: Math.max(1, event.value.approvalsRequired),
            approvals: event.value.approvals.map((r) => ({
              ...(r.decidedBy ? { by: { id: r.decidedBy.id, name: r.decidedBy.name } } : {}),
              at: r.decidedAt,
              allow: r.allow,
              reason: r.reason,
            })),
            basis: event.value.basis,
          };
          return updateLast(thread, (m) => withPart(m, { kind: "approval", approval }));
        }
        case "usage":
          return {
            ...thread,
            usage: {
              inputTokens: Number(event.value.inputTokens),
              outputTokens: Number(event.value.outputTokens),
              contextTokens: Number(event.value.contextTokens),
              contextLimit: Number(event.value.contextLimit),
              costUsd: event.value.costUsd,
            },
          };
        case "suggestions":
          return { ...thread, suggestions: event.value.items };
        case "handoff":
          return event.value.text.trim() ? updateLast(thread, (m) => withPart(m, { kind: "handoff", text: event.value.text.trim(), reason: event.value.reason })) : thread;
        case "error":
          return updateLast(thread, (m) => withPart(m, { kind: "error", code: event.value.code, message: event.value.message }));
        case "done":
          return { ...updateLast(thread, (m) => ({ ...m, generatedBy: event.value.generatedBy || m.generatedBy })), sessionId: event.value.sessionId || thread.sessionId };
        default:
          return thread;
      }
    }
  }
}

const PART_KINDS = new Set(["text", "references", "attachments", "steps", "plan", "surface", "approval", "actions", "handoff", "error"]);
const isRecord = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);

/**
 * Checks a thread loaded from storage before it is used, since anyone with
 * access to the storage can edit it. Returns undefined for anything that is
 * not a thread. A reply that was still streaming when the page closed is
 * marked as cut off; an approval nobody answered is still waiting. Surfaces
 * are checked against the catalog again when they are drawn.
 */
export function parseThread(input: unknown): ChatThread | undefined {
  if (!isRecord(input) || !Array.isArray(input.messages) || !isRecord(input.surfaces)) return undefined;
  const messages: ChatMessage[] = [];
  for (const raw of input.messages) {
    if (!isRecord(raw) || typeof raw.id !== "number" || (raw.role !== "user" && raw.role !== "assistant") || !Array.isArray(raw.parts)) return undefined;
    if (!raw.parts.every((p) => isRecord(p) && PART_KINDS.has(p.kind as string))) return undefined;
    const parts = raw.parts as ChatPart[];
    const cut = raw.streaming === true;
    messages.push({
      id: raw.id,
      role: raw.role,
      parts: cut ? [...parts, { kind: "error", code: "INTERRUPTED", message: "This reply was cut off when the page closed." }] : parts,
      generatedBy: typeof raw.generatedBy === "string" ? raw.generatedBy : "",
      streaming: false,
      ...(raw.rating === "good" || raw.rating === "poor" ? { rating: raw.rating } : {}),
    });
  }
  const waiting = messages.at(-1)?.parts.some((p) => p.kind === "approval" && !p.approval.answer) ?? false;
  // A help chat that does not read as a thread, or is about a reply that is gone, is dropped; the conversation is kept.
  const asides: Record<string, ChatThread> = {};
  if (isRecord(input.asides)) {
    for (const [key, raw] of Object.entries(input.asides)) {
      const aside = key === "0" || messages.some((m) => String(m.id) === key && m.role === "assistant") ? parseThread(raw) : undefined;
      if (aside && aside.messages.length > 0) {
        const { asides: _, ...own } = aside;
        asides[key] = own;
      }
    }
  }
  return {
    messages,
    // A thread kept before the move to A2UI v1.0 holds surfaces written for v0.9.
    surfaces: Object.fromEntries(Object.entries(input.surfaces as ChatThread["surfaces"]).map(([key, surface]) => [key, isRecord(surface) && isRecord(surface.components) ? upgradeSurface(surface) : surface])),
    status: waiting ? "waiting" : "idle",
    sessionId: typeof input.sessionId === "string" ? input.sessionId : "",
    ...(isRecord(input.usage) ? { usage: input.usage as unknown as ChatUsage } : {}),
    suggestions: Array.isArray(input.suggestions) ? input.suggestions.filter((s): s is string => typeof s === "string") : [],
    ...(Object.keys(asides).length > 0 ? { asides } : {}),
  };
}

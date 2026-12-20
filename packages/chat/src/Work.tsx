import { type FlowStep, ChartLoader, CodeBlock, HighlightedCode, QueryResult, type ResultView, StatusBadge, StepFlow, guessLanguage } from "@surfaces-ui/components";
import { useEffect, useId, useState } from "react";
import { ChatIcon } from "./icons.js";
import type { ChatPart, ChatPlan, ChatStep } from "./thread.js";

const count = new Intl.NumberFormat("en-US");
const STEP_MARK: Record<ChatStep["status"], string> = { preparing: "…", running: "…", done: "✓", failed: "!", waiting: "‖", cancelled: "–" };
const STEP_WORD: Record<ChatStep["status"], string> = { preparing: "writing the call", running: "running", done: "done", failed: "failed", waiting: "waiting", cancelled: "cancelled" };
const VERDICT: Record<NonNullable<ChatStep["verdict"]>["outcome"], { label: string; tone: "success" | "info" | "warning" | "neutral" | "danger" }> = {
  confirmed: { label: "Confirmed", tone: "info" },
  partial: { label: "Partial", tone: "warning" },
  ruled_out: { label: "Ruled out", tone: "neutral" },
  passed: { label: "Passed", tone: "success" },
  failed: { label: "Failed", tone: "danger" },
};

/** What a group of steps is called in a parent's summary: "3 checks", or "3 steps" when they are of different kinds. */
const KIND_WORDS: Partial<Record<NonNullable<ChatStep["kind"]>, [string, string]>> = { check: ["check", "checks"], test: ["test", "tests"], tool: ["tool call", "tool calls"], agent: ["agent", "agents"], task: ["task", "tasks"] };

/**
 * A step that needs the person: it waits on them, or it failed and they can retry it. Its parent opens on its own to show
 * it. A failed call the person cannot act on is counted in the head ("1 failed") but does not open the work: a
 * tool-calling agent often recovers from one by itself in its next turn.
 */
const needsPerson = (step: ChatStep) => step.status === "waiting" || (step.status === "failed" && !!step.retryable);
/** A step run again (a retry): its attempt replaces the failed run in the same row, marked "Attempt 2". */
const rerun = (step: ChatStep) => (step.attempt ?? 1) > 1;
/** A step's name, with which run it is once it has been run again: "Price changes (attempt 2)". */
const named = (step: ChatStep) => `${step.title || step.tool}${rerun(step) ? ` (attempt ${step.attempt})` : ""}`;

/** What every step in a group is called: "tool calls" when they are all plain tool calls (what any harness sends). */
function groupWords(steps: ChatStep[]): [string, string] {
  const kinds = new Set(steps.map((k) => k.kind ?? (k.tool ? "tool" : undefined)));
  const only = kinds.size === 1 ? [...kinds][0] : undefined;
  return (only && KIND_WORDS[only]) || ["step", "steps"];
}

/** A call that runs SQL: an input named `sql`, or a tool that runs queries (`run_query`). */
const sqlCall = (step: ChatStep) => (!!step.input && typeof step.input.sql === "string") || /sql|query/i.test(step.tool);
/**
 * The language of a step's text, so it is highlighted wherever it is shown: JSON or SQL when it reads as one, and SQL
 * from a call that runs SQL even when it is too short to tell (`SELECT 1`). A failure's words are words.
 */
function codeLanguage(step: ChatStep, text: string): string | undefined {
  if (!text.trim()) return undefined;
  return guessLanguage(text) ?? (step.status !== "failed" && sqlCall(step) ? "sql" : undefined);
}

/**
 * One line that tells calls of the same tool apart, for a step with no result of its own: what it was given (the SQL's
 * first line, or its input as compact JSON), with the language it is in so it is highlighted like any other code. Shown
 * cut to the row's width; the whole of it is under Detail.
 */
function peek(step: ChatStep): { text: string; language?: string } {
  // A verdict and its reason already say what a check found.
  if (step.verdict) return { text: "" };
  // An input that is one piece of text (a query) is that text, not JSON around it.
  const values = step.input ? Object.values(step.input) : [];
  const only = values.length === 1 && typeof values[0] === "string" ? values[0] : undefined;
  const json = !only && !!step.input;
  // A failed call's detail is its error, shown on the row; what it was given is kept apart (`given`) for the peek.
  const from = only ?? (step.input ? JSON.stringify(step.input) : step.status === "failed" ? (step.given ?? "") : step.detail) ?? "";
  // The language is read from the whole of it (one line of a query may not say it is one), or from what the call is: an
  // input named `sql`, or a tool that runs queries (`run_query`), is SQL even when it is too short to tell.
  const language = json ? "json" : codeLanguage(step, from);
  // JSON written over many lines (what a harness often sends) is put on one, so the peek is not just its "{".
  const text = language === "json" ? JSON.stringify(JSON.parse(from)) : from;
  const line = text.split("\n").map((l) => l.trim()).find(Boolean) ?? "";
  return { text: line.length > 160 ? `${line.slice(0, 160)}…` : line, ...(language ? { language } : {}) };
}
/**
 * The query a finished step ran, if it ran one: its detail, or an input of one string, that is a read (`SELECT` or
 * `WITH`, after any leading comments). Its result can be shown again from it.
 */
export function stepQuery(step: ChatStep): string | undefined {
  if (step.status !== "done") return undefined;
  const values = step.input ? Object.values(step.input) : [];
  for (const text of [step.detail, ...values]) {
    if (typeof text !== "string") continue;
    const statement = text.trim().replace(/^(?:--[^\n]*(?:\n|$)|\/\*[\s\S]*?\*\/|\s+)+/, "");
    if (/^(select|with)\b/i.test(statement)) return text.trim();
  }
  return undefined;
}

/** What a query's result offers in a chat: the rows, a chart of them, a report built on them, and the SQL. */
export const CHAT_RESULT_VIEWS: ResultView[] = ["grid", "chart", "report", "sql"];

/**
 * A query's result, run again on the chat's source only when a person opens it: under a step, and under an earlier
 * reply's answer, so a long conversation does not run every reply's query when it is opened.
 */
export function StepResult({ sql, sourceId, title, className }: { sql: string; sourceId: string; title: string; className?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <details className={`sf-chat-step-open sf-chat-step-result-view${className ? ` ${className}` : ""}`} onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary>
        Result
        <ChatIcon name="chevron" />
      </summary>
      {open && <QueryResult sourceId={sourceId} sql={sql} views={CHAT_RESULT_VIEWS} height={300} exportName={title} />}
    </details>
  );
}

/** A step in words, for an agent that reads text: "run_query, given -- prices?, failed: The query timed out". */
function stepAbout(step: ChatStep): string {
  const title = step.title || step.tool;
  const tool = step.tool && step.tool !== title ? ` (${step.tool})` : "";
  const given = peek(step).text;
  return `${title}${tool}${given ? `, given ${given}` : ""}, ${STEP_WORD[step.status]}${failure(step) ? `: ${failure(step)}` : ""}`;
}

/** A failed step's reason, when its detail is words (what a harness sends as the error), shown on the row. */
const failure = (step: ChatStep) => (step.status === "failed" && step.detail && !guessLanguage(step.detail) ? step.detail : "");
/** A step whose parents open on their own: one that needs the person, or one the agent asked to show (`reveal`). */
const opensParents = (step: ChatStep) => needsPerson(step) || !!step.reveal;

/** What happened last to a step, for its parent's line: "Smaller baskets: Partial", "Refresh: 4 of 10 days", "Price changes failed". */
function latestWords(step: ChatStep): string {
  const title = named(step);
  if (live(step)) return step.progress?.note ? `${title}: ${step.progress.note}` : step.status === "preparing" ? `${title}: starting` : `${title}: running`;
  if (step.status === "failed") return `${title} failed`;
  if (step.status === "waiting") return `${title} is waiting on you`;
  if (step.status === "cancelled") return `${title} cancelled`;
  if (step.verdict) return `${title}: ${VERDICT[step.verdict.outcome].label}`;
  if (step.result?.summary) return `${title}: ${step.result.summary}`;
  return `${title} done`;
}

const NUMBER_WORDS = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
const numberWord = (n: number) => NUMBER_WORDS[n] ?? String(n);
const sentence = (text: string) => {
  const t = text.trim();
  return t ? `${t[0]!.toUpperCase()}${t.slice(1)}${/[.!?]$/.test(t) ? "" : "."}` : "";
};
/** "Fewer orders is confirmed." and the like: what a finished step found, in a sentence or two. */
function proseOutcome(step: ChatStep): string {
  const title = named(step);
  const reason = step.verdict?.reason ? ` ${sentence(step.verdict.reason)}` : "";
  if (step.status === "failed") return `${title} failed.${step.detail && !guessLanguage(step.detail) ? ` ${sentence(step.detail)}` : ""}${step.retryable ? " You can retry it." : ""}`;
  if (step.status === "waiting") return `${title} is waiting on you.`;
  if (step.status === "cancelled") return `${title} was cancelled.`;
  if (step.verdict) {
    const said = { confirmed: "is confirmed", partial: "explains part of it", ruled_out: "is ruled out", passed: "passed", failed: "did not pass" }[step.verdict.outcome];
    return `${title} ${said}.${reason}`;
  }
  return `${title} is done.${step.result?.summary ? ` ${sentence(step.result.summary)}` : ""}`;
}
/**
 * A parent's line as sentences. While its steps run: the latest change, then what is still going ("Fewer orders is
 * confirmed. Order count fell in the same weeks. Two more checks are running."). After: what they came to ("All three
 * checks are done: one confirmed, one partial and one failed.").
 */
function proseLine(parent: ChatStep, kids: ChatStep[], all: ChatStep[], words: [string, string]): string {
  const [one, many] = words;
  const running = all.filter(live).length;
  if (running > 0 || live(parent)) {
    const latest = all.reduce((a, b) => ((b.updatedAt ?? 0) >= (a.updatedAt ?? 0) ? b : a));
    const title = named(latest);
    const now = live(latest) ? (latest.status === "preparing" ? `Starting ${title}.` : `${title} is running${latest.progress?.note ? ` (${latest.progress.note})` : ""}.`) : proseOutcome(latest);
    const others = live(latest) ? running - 1 : running;
    const left = others === 0 ? "" : others === 1 ? ` One more ${one} is running.` : ` ${sentence(numberWord(others)).slice(0, -1)} more ${many} are running.`;
    return `${now}${left}`;
  }
  const tally = new Map<string, number>();
  for (const k of kids) {
    const what = k.status === "failed" ? "failed" : k.status === "cancelled" ? "cancelled" : k.status === "waiting" ? "waiting on you" : k.verdict ? { confirmed: "confirmed", partial: "partial", ruled_out: "ruled out", passed: "passed", failed: "not passed" }[k.verdict.outcome] : "";
    if (what) tally.set(what, (tally.get(what) ?? 0) + 1);
  }
  const parts = [...tally].map(([what, n]) => `${numberWord(n)} ${what}`);
  const list = parts.length > 1 ? `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}` : parts[0];
  const done = kids.length === 1 ? `The ${one} is done` : kids.length === 2 ? `Both ${many} are done` : `All ${numberWord(kids.length)} ${many} are done`;
  return `${done}${list ? `: ${list}` : ""}.`;
}

const live = (step: ChatStep) => step.status === "running" || step.status === "preparing";
const clock = (ms: number) => {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
};
const duration = (ms: number) => (ms >= 1000 ? `${(ms / 1000).toFixed(1)} s` : `${count.format(ms)} ms`);

/** The time now, once a second while `on`. */
function useNow(on: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!on) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [on]);
  return now;
}

/** How a parent step's line reads: short ("1 of 3 checks done · Fewer orders: Confirmed") or prose (sentences). */
export type WorkLines = "short" | "prose";

export interface ToolStepsProps {
  steps: ChatStep[];
  /** How a parent step's line reads. Default "short". */
  lines?: WorkLines;
  /** A press on Retry for a step the agent marked retryable (`useChat`'s `control`). Without it, no button. */
  onControl?(stepId: string, action: "retry" | "cancel", about?: string): void;
  /** The source a step's query runs on again to show its result (table, chart, report builder, SQL). Without it, SQL only. */
  resultSource?: string;
}

/**
 * The work an agent did for a reply: tool calls, checks, tests, tasks and other agents' turns, a step under the one it
 * is part of. It starts folded behind a head that says for how long it has run and what it is doing, then a count once
 * all are done; it opens on a press, or on its own for a step that needs the person or that the agent asks to show. Each step opens to show its input and detail as code; a result is words and counts, never rows.
 */
export function ToolSteps({ steps, onControl, lines = "short", resultSource }: ToolStepsProps) {
  const working = steps.some((s) => live(s) && !s.background);
  const now = useNow(steps.some(live));
  const ids = new Set(steps.map((s) => s.id));
  // A step whose parent is in another part of the reply (text came between them) is drawn at the top here.
  const top = steps.filter((s) => !s.parentId || !ids.has(s.parentId));
  // Each parent's steps, found once per draw: a long run has hundreds of steps, and every row asks for them.
  const byParent = new Map<string, ChatStep[]>();
  for (const s of steps) {
    if (!s.parentId) continue;
    const list = byParent.get(s.parentId);
    if (list) list.push(s);
    else byParent.set(s.parentId, [s]);
  }
  const children = (id: string) => byParent.get(id) ?? [];
  const current = steps.findLast((s) => live(s) && !s.background);
  const started = Math.min(...steps.map((s) => s.startedAt ?? Number.POSITIVE_INFINITY));
  const base = useId();
  // A parent's steps are folded; the person opens them, or they open on their own when one needs the person. Once the
  // person has opened or closed a parent, that choice holds.
  const [chosen, setChosen] = useState<Record<string, boolean>>({});
  const belowCache = new Map<string, ChatStep[]>();
  const below = (id: string): ChatStep[] => {
    let all = belowCache.get(id);
    if (!all) belowCache.set(id, (all = children(id).flatMap((kid) => [kid, ...below(kid.id)])));
    return all;
  };
  // A parent opened because a step under it needed the person stays open (a retry must not fold it away under them)
  // until the person closes it.
  const asks = steps.filter((s) => chosen[s.id] === undefined && below(s.id).some(opensParents)).map((s) => s.id);
  const asking = asks.join(" ");
  // biome-ignore lint/correctness/useExhaustiveDependencies: `asking` is `asks` as a string, so this runs when it changes.
  useEffect(() => {
    if (asks.length > 0) setChosen((was) => ({ ...Object.fromEntries(asks.map((id) => [id, true])), ...was }));
  }, [asking]);
  // The work as a whole folds the same way: folded while it runs (its head says what it is doing), opened by the person
  // or by a step that needs them or that the agent asks to show, and then kept open until the person closes it.
  const [workChosen, setWorkChosen] = useState<boolean>();
  const signalled = steps.some(opensParents);
  useEffect(() => {
    if (signalled) setWorkChosen((was) => was ?? true);
  }, [signalled]);
  const workOpen = workChosen ?? signalled;

  /**
   * A parent's line follows the latest change under it while they run ("1 of 3 checks done · Smaller baskets: Partial",
   * then "· Price changes failed"), and counts them when all are done ("3 checks · 1 failed").
   */
  const summary = (parent: ChatStep, kids: ChatStep[]) => {
    const id = parent.id;
    const words = groupWords(kids);
    const noun = kids.length === 1 ? words[0] : words[1];
    const done = kids.filter((k) => k.status === "done").length;
    const failed = kids.filter((k) => k.status === "failed").length;
    const waiting = kids.filter((k) => k.status === "waiting").length;
    const extra = [failed ? `${failed} failed` : "", waiting ? `${waiting} waiting on you` : ""].filter(Boolean);
    const all = below(id);
    if (lines === "prose") return proseLine(parent, kids, all, words);
    // While the parent still runs, it is not finished even when nothing under it runs for a moment.
    if (!all.some(live) && !live(parent)) return [`${kids.length} ${noun}`, ...extra].join(" · ");
    // The step under it heard from last; on a tie, the later one in the list.
    const latest = all.reduce((a, b) => ((b.updatedAt ?? 0) >= (a.updatedAt ?? 0) ? b : a));
    return [`${done} of ${kids.length} ${noun} done`, latestWords(latest)].join(" · ");
  };

  const row = (step: ChatStep) => {
    const kids = children(step.id);
    const meta =
      step.background && live(step) && step.progress && step.progress.fraction >= 0
        ? `${Math.round(step.progress.fraction * 100)}%`
        : step.status === "done" || step.status === "failed"
          ? step.durationMs > 0
            ? duration(step.durationMs)
            : STEP_WORD[step.status]
          : live(step) && step.startedAt
            ? clock(now - step.startedAt)
            : STEP_WORD[step.status];
    // Detail holds only what the row does not already say: the tool's name when the title is not it, the input, and the
    // detail unless it is the failure shown on the row.
    const tool = step.tool && step.tool !== step.title ? step.tool : "";
    const detail = failure(step) ? "" : step.detail;
    const earlier = step.earlier ?? [];
    const given = peek(step);
    const opens = !!(step.input || detail || tool || earlier.length);
    const listId = `${base}-${step.id}`;
    const open = kids.length > 0 && (chosen[step.id] ?? below(step.id).some(opensParents));
    const title = step.title || step.tool;
    return (
      <li key={step.id} data-status={step.status} data-kind={step.kind}>
        {/* What the agent said before the step is its own line, so the step's mark stays beside its title. */}
        {step.saidBefore && <p className="sf-chat-step-said">{step.saidBefore}</p>}
        <div className="sf-chat-step">
          <span className="sf-chat-step-mark" aria-hidden="true">
            {STEP_MARK[step.status]}
          </span>
          <div className="sf-chat-step-body">
            <p className="sf-chat-step-line">
              {kids.length > 0 ? (
                <button type="button" className="sf-chat-step-toggle" aria-expanded={open} aria-controls={listId} onClick={() => setChosen((was) => ({ ...was, [step.id]: !open }))}>
                  <span className="sf-chat-step-title">{title}</span>
                  <ChatIcon name="chevron" />
                </button>
              ) : (
                // A title that is only the tool's name (what a harness sends) reads as the name it is.
                <span className="sf-chat-step-title" data-tool-name={!step.title || step.title === step.tool || undefined}>
                  {title}
                </span>
              )}
              {step.agent && <span className="sf-chat-step-agent">{step.agent} agent</span>}
              {/* Run again, it is the same step on its next attempt, not a new one: the failed run is under Detail. */}
              {rerun(step) && <span className="sf-chat-step-agent sf-chat-step-attempt">Attempt {step.attempt}</span>}
              {step.verdict && <StatusBadge label={VERDICT[step.verdict.outcome].label} tone={VERDICT[step.verdict.outcome].tone} {...(step.verdict.reason ? { description: step.verdict.reason } : {})} />}
              {step.background && <span className="sf-chat-step-agent">in the background</span>}
              <span className="sf-chat-step-meta">
                <span className="sf-a2-visually-hidden">{STEP_WORD[step.status]}, </span>
                {meta}
              </span>
            </p>
            {kids.length > 0 && <p className="sf-chat-step-result sf-chat-step-count">{summary(step, kids)}</p>}
            {step.result?.summary && <p className="sf-chat-step-result">{step.result.summary}</p>}
            {failure(step) && <p className="sf-chat-step-result sf-chat-step-failure">{failure(step)}</p>}
            {!step.result?.summary && !failure(step) && kids.length === 0 && given.text && (
              <p className="sf-chat-step-peek" title={given.text}>
                {/* Code is highlighted wherever it is shown, a one-line peek included; words stay words. */}
                {given.language ? <HighlightedCode code={given.text} language={given.language} /> : given.text}
              </p>
            )}
            {step.progress && live(step) && (
              <div className="sf-chat-step-progress" role="progressbar" aria-label={`${title}: progress`} aria-valuemin={0} aria-valuemax={100} {...(step.progress.fraction >= 0 ? { "aria-valuenow": Math.round(step.progress.fraction * 100) } : {})} aria-valuetext={step.progress.note || undefined}>
                <span style={{ inlineSize: `${Math.max(0, Math.min(1, step.progress.fraction)) * 100}%` }} />
              </div>
            )}
            {step.status === "failed" && step.retryable && onControl && (
              <p className="sf-chat-step-actions">
                <button type="button" className="sf-button" onClick={() => onControl(step.id, "retry", stepAbout(step))}>
                  Retry
                </button>
              </p>
            )}
            {resultSource && stepQuery(step) && <StepResult sql={stepQuery(step)!} sourceId={resultSource} title={title} />}
            {opens && (
              <details className="sf-chat-step-open">
                <summary>
                  {step.input ? "Input and detail" : "Detail"}
                  <ChatIcon name="chevron" />
                </summary>
                {tool && <p className="sf-chat-step-tool">Tool: {tool}</p>}
                {earlier.map((run) => (
                  <p key={run.attempt} className="sf-chat-step-detail sf-chat-step-earlier">
                    Attempt {run.attempt} {run.status}
                    {run.durationMs > 0 ? ` after ${duration(run.durationMs)}` : ""}
                    {run.detail && !guessLanguage(run.detail) ? `: ${run.detail}` : "."}
                  </p>
                ))}
                {step.input && <CodeBlock code={JSON.stringify(step.input, null, 2)} language="json" label={`${title}: input`} bare />}
                {/* What a tool answered is code as often as words: JSON and SQL are highlighted like any other code view. */}
                {detail && (codeLanguage(step, detail) ? <CodeBlock code={detail} language={codeLanguage(step, detail)} label={`${title}: detail`} bare /> : <p className="sf-chat-step-detail">{detail}</p>)}
              </details>
            )}
          </div>
        </div>
        {kids.length > 0 && (
          <ul className="sf-chat-steps" id={listId} hidden={!open} aria-label={`${title}: steps`}>
            {kids.map(row)}
          </ul>
        )}
      </li>
    );
  };

  const list = (
    <ul className="sf-chat-steps" aria-label="Steps">
      {top.map(row)}
    </ul>
  );
  // A failed step opens the work (`opensParents`): it may need the person (a retry), and folding it away hides that.
  const failed = steps.filter((s) => s.status === "failed").length;
  // Every group of steps has the same head, one call or many, so a reply from any harness reads the same way: "Working ·
  // 0:03 · run_query" while it runs, then "run_query" for one call or "3 tool calls · 1 failed" for several.
  const [one, many] = groupWords(steps);
  const only = steps.length === 1 ? steps[0]! : undefined;
  const done = only ? `${named(only)}${failed ? " failed" : ""}` : `${steps.length} ${steps.length === 1 ? one : many}${failed ? ` · ${failed} failed` : ""}`;
  const head = working ? `Working · ${clock(now - (Number.isFinite(started) ? started : now))}${current ? ` · ${named(current)}` : ""}` : done;
  return (
    <details className="sf-chat-work" open={workOpen} data-working={working || undefined}>
      <summary
        onClick={(event) => {
          // The person's press decides; React keeps `open` in step with it.
          event.preventDefault();
          setWorkChosen(!workOpen);
        }}
      >
        {/* Working: the small loader, and the words pulse. Done: the list of what was done. The chevron is at the end. */}
        {working ? <ChartLoader chart="bars" /> : <ChatIcon name="tasks" />}
        <span className="sf-chat-work-head">{head}</span>
        <ChatIcon name="chevron" />
      </summary>
      {list}
    </details>
  );
}

/**
 * Which parts of a finished reply are the work behind it, and which are its answer. The work is the plan, the steps and
 * the words the agent said between them (narration: "Next I'll compare the last two quarters"), up to its last step.
 * The answer is everything else: the words after the last step, every component it drew (wherever it drew it), and any
 * approval, actions or handoff, which stay where they are. With no words after the last step, the last words before it
 * are the answer. A reply with no steps, or with nothing to fold but one group of steps, has no work to pull apart
 * (`undefined`).
 */
export function replyWork(parts: ChatPart[]): Set<number> | undefined {
  const last = parts.findLastIndex((p) => p.kind === "steps");
  if (last < 0) return undefined;
  const work = new Set(parts.flatMap((p, i) => (i <= last && (p.kind === "steps" || p.kind === "plan" || p.kind === "text") ? [i] : [])));
  if (!parts.some((p, i) => i > last && p.kind === "text" && p.text.trim())) {
    const said = [...work].findLast((i) => parts[i]!.kind === "text");
    if (said !== undefined) work.delete(said);
  }
  const folded = [...work].map((i) => parts[i]!);
  if (folded.length === 1 && folded[0]!.kind === "steps") return undefined;
  return work;
}

export interface ReplyWorkProps {
  /** The reply's parts that are its work (`replyWork`), in order. */
  parts: ChatPart[];
  /** Draws one part: words, a plan or a group of steps, as the reply would. */
  draw(part: ChatPart, index: number): React.ReactNode;
  /** Draws the steps that need the person (one they can retry, one waiting on them) and those they retried, under the folded line. */
  drawAsks?(steps: ChatStep[]): React.ReactNode;
}

/**
 * The work behind a finished reply, folded under one line so the answer stands out: "Worked for 0:07 · 6 tool calls · 1
 * failed". It opens only on a press. A step that needs the person (one they can retry, or one waiting on them) is not
 * hidden in it: while it is folded, those steps alone are drawn under the line, with their Retry. Inside, the narration
 * and every group of steps read as they did while it ran.
 */
export function ReplyWork({ parts, draw, drawAsks }: ReplyWorkProps) {
  const steps = parts.flatMap((p) => (p.kind === "steps" ? p.steps : []));
  const [open, setOpen] = useState(false);
  // What the person must act on, and what they acted on: a step they retried keeps its row here, on its next attempt and
  // then with how it came out, in place of the failed run.
  const asks = steps.filter((s) => needsPerson(s) || rerun(s));
  const [one, many] = groupWords(steps);
  const failed = steps.filter((s) => s.status === "failed").length;
  const starts = steps.flatMap((s) => (s.startedAt ? [s.startedAt] : []));
  const ends = steps.flatMap((s) => (s.startedAt && s.durationMs > 0 ? [s.startedAt + s.durationMs] : s.updatedAt ? [s.updatedAt] : []));
  const took = starts.length && ends.length ? Math.max(...ends) - Math.min(...starts) : 0;
  const head = [took >= 1000 ? `Worked for ${clock(took)}` : "Worked", `${steps.length} ${steps.length === 1 ? one : many}`, ...(failed ? [`${failed} failed`] : [])].join(" · ");
  const fold = (
    <details className="sf-chat-work sf-chat-worked" open={open}>
      <summary
        onClick={(event) => {
          event.preventDefault();
          setOpen(!open);
        }}
      >
        <ChatIcon name="tasks" />
        <span className="sf-chat-work-head">{head}</span>
        <ChatIcon name="chevron" />
      </summary>
      <div className="sf-chat-worked-body">{parts.map((part, i) => draw(part, i))}</div>
    </details>
  );
  // Outside the fold, since a closed one hides what it holds.
  return (
    <>
      {fold}
      {!open && asks.length > 0 && drawAsks && <div className="sf-chat-worked-asks">{drawAsks(asks)}</div>}
    </>
  );
}

const PLAN_FLOW: Record<ChatPlan["items"][number]["status"], FlowStep["status"]> = { pending: "pending", in_progress: "current", done: "done", blocked: "waiting", cancelled: "skipped" };

export interface PlanCardProps {
  plan: ChatPlan;
}

/** The agent's plan for a reply, drawn as a `StepFlow`: how many items are done, and which one is under way. */
export function PlanCard({ plan }: PlanCardProps) {
  return (
    <StepFlow
      className="sf-chat-plan"
      label={plan.title || "Plan"}
      steps={plan.items.map((item) => ({ id: item.id, title: item.title, status: PLAN_FLOW[item.status], ...(item.note ? { detail: item.note } : {}) }))}
    />
  );
}

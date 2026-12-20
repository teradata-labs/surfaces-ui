import { type FlowStep, CodeBlock, StatusBadge, StepFlow, guessLanguage } from "@surfaces-ui/components";
import { useEffect, useState } from "react";
import type { ChatPlan, ChatStep } from "./thread.js";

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

export interface ToolStepsProps {
  steps: ChatStep[];
  /** A press on Retry for a step the agent marked retryable (`useChat`'s `control`). Without it, no button. */
  onControl?(stepId: string, action: "retry" | "cancel"): void;
}

/**
 * The work an agent did for a reply: tool calls, checks, tests, tasks and other agents' turns, a step under the one it
 * is part of. While any runs, a header says for how long and what it is doing; once all are done it folds to a count
 * and opens on a press. Each step opens to show its input and detail as code; a result is words and counts, never rows.
 */
export function ToolSteps({ steps, onControl }: ToolStepsProps) {
  const working = steps.some((s) => live(s) && !s.background);
  const now = useNow(steps.some(live));
  const ids = new Set(steps.map((s) => s.id));
  // A step whose parent is in another part of the reply (text came between them) is drawn at the top here.
  const top = steps.filter((s) => !s.parentId || !ids.has(s.parentId));
  const children = (id: string) => steps.filter((s) => s.parentId === id);
  const current = steps.findLast((s) => live(s) && !s.background);
  const started = Math.min(...steps.map((s) => s.startedAt ?? Number.POSITIVE_INFINITY));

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
    const opens = !!(step.input || step.detail || step.tool);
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
              <span className="sf-chat-step-title">{title}</span>
              {step.agent && <span className="sf-chat-step-agent">{step.agent} agent</span>}
              {step.verdict && <StatusBadge label={VERDICT[step.verdict.outcome].label} tone={VERDICT[step.verdict.outcome].tone} {...(step.verdict.reason ? { description: step.verdict.reason } : {})} />}
              {step.background && <span className="sf-chat-step-agent">in the background</span>}
              <span className="sf-chat-step-meta">
                <span className="sf-a2-visually-hidden">{STEP_WORD[step.status]}, </span>
                {meta}
              </span>
            </p>
            {step.result?.summary && <p className="sf-chat-step-result">{step.result.summary}</p>}
            {step.progress && live(step) && (
              <div className="sf-chat-step-progress" role="progressbar" aria-label={`${title}: progress`} aria-valuemin={0} aria-valuemax={100} {...(step.progress.fraction >= 0 ? { "aria-valuenow": Math.round(step.progress.fraction * 100) } : {})} aria-valuetext={step.progress.note || undefined}>
                <span style={{ inlineSize: `${Math.max(0, Math.min(1, step.progress.fraction)) * 100}%` }} />
              </div>
            )}
            {step.status === "failed" && step.retryable && onControl && (
              <p className="sf-chat-step-actions">
                <button type="button" className="sf-button" onClick={() => onControl(step.id, "retry")}>
                  Retry
                </button>
              </p>
            )}
            {opens && (
              <details className="sf-chat-step-open">
                <summary>{step.input ? "Input and detail" : "Detail"}</summary>
                {step.tool && <p className="sf-chat-step-tool">Tool: {step.tool}</p>}
                {step.input && <CodeBlock code={JSON.stringify(step.input, null, 2)} language="json" label={`${title}: input`} bare />}
                {/* What a tool answered is code as often as words: JSON and SQL are highlighted like any other code view. */}
                {step.detail && (guessLanguage(step.detail) ? <CodeBlock code={step.detail} language={guessLanguage(step.detail)} label={`${title}: detail`} bare /> : <p className="sf-chat-step-detail">{step.detail}</p>)}
              </details>
            )}
          </div>
        </div>
        {kids.length > 0 && <ul className="sf-chat-steps">{kids.map(row)}</ul>}
      </li>
    );
  };

  const list = (
    <ul className="sf-chat-steps" aria-label="Steps">
      {top.map(row)}
    </ul>
  );
  // A single plain step needs no header around it.
  if (steps.length === 1 && !steps[0]!.parentId && !steps[0]!.kind) return list;
  // A failed step stays in view: it may need the person (a retry), and folding it away hides that.
  const failed = steps.filter((s) => s.status === "failed").length;
  const head = working ? `Working · ${clock(now - (Number.isFinite(started) ? started : now))}${current ? ` · ${current.title}` : ""}` : `${steps.length} ${steps.length === 1 ? "step" : "steps"}${failed ? ` · ${failed} failed` : ""}`;
  return (
    <details className="sf-chat-work" open={working || failed > 0 || undefined} data-working={working || undefined}>
      <summary>
        <span>{head}</span>
      </summary>
      {list}
    </details>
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
